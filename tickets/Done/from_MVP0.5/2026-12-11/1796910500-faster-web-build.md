# 1796910500 — Ускорение сборки web-образов (20 → 5 прогонов vite build)

**Создан:** 10.12.2026
**Связано:** `1796900310` (деплой b2adb96, где сборка заняла 313 с)

## Симптом

`docker compose build web features web-admin web-history web-download` шёл
**313.5 с**. В логе видно, что `vite build` выполнялся 20 раз:

```text
[web builder 24/28]        RUN vite build        20.2s
[web-history builder 24/28] RUN vite build        19.7s
...
```

## Причина

`Dockerfile.web` имел один `builder`, в котором собирались ВСЕ пять SPA, а
финальные стадии (`web`, `features`, `web_admin`, `web_history`,
`web_download`) были `FROM builder` + `COPY dist`. `docker compose build` с
пятью target'ами строит **пять независимых графов**: каждый тянул свой
`builder`, то есть 5 × (install + prisma generate + 5 × vite build).

## Решение

`Dockerfile.web` разделён на общий префикс и две assets-стадии:

| Стадия | Образ | Содержимое |
|---|---|---|
| `builder` | — | install, prisma generate, COPY исходников, `tsc shared` |
| `assets_web` | `balloo/web-assets:local` | `vite build` **только web** (+ Метрика, VAPID) |
| `assets_nodes` | `balloo/web-nodes:local` | `vite build` features, web-admin, history, download |
| `nginx_base` | — | nginx + конфиг + сверка `BUILD_TAG` |
| `web`, `features`, `web_admin`, `web_history`, `web_download` | `balloo/*:local` | `FROM nginx_base` + `COPY dist` |

Разделение на две assets-стадии — не косметика: набор `VITE_*` у узлов разный
(Метрика и VAPID — только web), а `ENV` входит в digest слоя, поэтому в одном
образе слои бы не переиспользовались, а переменные протекли бы в админку и
витрину.

`node_modules` удаляются в assets-образах (`rm -rf`), иначе туда попадает
~1.5 GB зависимостей вместо ~17 MB бандля.

**Защита от рассинхрона:** `BUILD_TAG` пишется в assets-образ и сверяется в
`nginx_base`; при несовпадении сборка падает с `STALE_ASSETS` и подсказкой.

## Шаги

- [x] 1. `Dockerfile.web`: `assets_web`, `assets_nodes`, `nginx_base`, финальные
      стадии на `FROM nginx_base`.
- [x] 2. `docker-compose.local.yml`: служебные сервисы `web-assets` и `web-nodes`
      (профиль `build`), `BUILD_TAG` во всех семи сборках.
- [x] 3. `deploy/README.md`: новый порядок сборки.
- [x] 4. Локальная проверка схемы (см. ниже).

## Доказательства (локально, docker 29.1.3)

```bash
# assets_web собран на node:22-slim (на проде — 22.19 по причине OpenSSL)
docker build --target assets_web -t balloo/web-assets:local --build-arg BUILD_TAG=testlocal .
# → DONE 35.2s

docker run --rm balloo/web-assets:local sh -c 'cat /app/BUILD_TAG; du -sh /app'
# → testlocal
# → 17M /app            (node_modules удалены, было бы ~1.5 GB)

docker build --target web -t balloo/web:verify --build-arg BUILD_TAG=testlocal .
# → DONE 1.2s           (было ~60s: полный builder + 5 vite build)

docker run --rm balloo/web:verify sh -c 'grep -rl "bug-modal__backdrop" /usr/share/nginx/html/assets | head -3'
# → /usr/share/nginx/html/assets/styles/index-Dhi49rnk.css
# → /usr/share/nginx/html/assets/chunks/BugReportModal-1m4Vt0BU.js

# негативный тест защиты от рассинхрона
docker build --target web -t balloo/web:stale --build-arg BUILD_TAG=other .
# → STALE_ASSETS: dist собран из 'testlocal', а образ из 'other'.
# → exit code: 1

# compose видит метку во всех семи сборках
BUILD_TAG=abc1234 docker compose --profile build -f docker-compose.local.yml config | grep -c "BUILD_TAG: abc1234"
# → 7
```

`docker build --check` по новому Dockerfile — `Check complete, no warnings found`.

## Ожидаемый эффект на проде

| Сценарий | Было | Стало |
|---|---|---|
| Полная сборка (5 target'ов) | 313 с | ~150 с |
| Повторная сборка без правок | 313 с | ~10–20 с (только nginx-слои) |
| Изменился только `packages/web` | 313 с | assets_web + 5 копий ≈ 60 с |

## Что НЕ делаем

- Не переходим на `additional_contexts` / `service:` — требует Compose 2.17+ и
  ломает сборку обычным `docker build`; текущая схема работает везде.
- Не чистим build cache (`docker builder prune -a` запрещён AGENTS §9; кэш-маунты
  pnpm-store и prisma-engines нужны для скорости).

## Поправка от 11.12.2026 (тик. 1796919208)

Доказательство «`du -sh /app` → 17M, node_modules удалены» **вводило в
заблуждение**: `du` внутри контейнера видит merged-вид и не показывает файлы,
удалённые верхним слоем. Реальный размер образа был **1.42 GB** — `rm -rf`
создаёт лишь whiteout-записи, а ~1.4 GB зависимостей остаются в унаследованных
слоях `builder`.

Исправлено в `1796919208`: сборка вынесена в `build_web` / `build_nodes`, а
`assets_web` / `assets_nodes` собираются с нуля на `alpine:3.20`. На проде
(`946e079`): 24.4 MB и 23.4 MB, шаг assets 122 с вместо 372 с, шаг nginx 108 с
вместо 235 с. Оценка «~150 с» из раздела выше подтвердилась с запасом.

Проверять размер нужно `docker images`, а не `du` внутри контейнера.
