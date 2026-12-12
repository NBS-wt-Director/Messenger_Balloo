# 1796919208 — assets-образы web весят 1.42 GB вместо ~30 MB

**Создан:** 10.12.2026
**Связано:** `1796910500` (разделение на `web-assets` / `web-nodes`), батч 2
деплоя `c41cd1a`.

## Симптом (прод, 10.12.2026)

Батч 2 развернулся корректно (HTTP 200 на 8090–8094, `metrika/vapid` только в
`balloo-web`, `bug-modal__backdrop` во всех пяти, `server` не пересоздан), но:

| Метрика | Ожидание | Факт |
|---|---|---|
| `docker images` `web-assets`/`web-nodes` | ~17 MB | **1.42 GB** каждый |
| шаг 1 `build web-assets web-nodes` | ~150 с | 372 с (export 82 с + unpack 144 с) |
| шаг 2 `build web features ...` | 5–10 с | 235 с (unpack 24 с × 5) |

`STALE_ASSETS` не срабатывал, откат не потребовался.

## Причина

`Dockerfile.web` делал `FROM builder` и удалял зависимости **следующим слоем**:

```dockerfile
FROM builder AS assets_web
RUN cd packages/web && vite build
RUN rm -rf /app/node_modules packages/*/node_modules   # ← отдельный слой
```

`rm -rf` не уменьшает образ: он лишь добавляет whiteout-записи, а ~1.4 GB
`node_modules` остаются в унаследованных слоях `builder`. Отсюда расхождение,
которое ввело в заблуждение при приёмке `1796910500`: `du -sh /app` внутри
контейнера показывает **17 MB** (merged-вид без удалённых файлов), а реальный
размер образа — **1.42 GB**. Каждая сборка выгружала и распаковывала эти
гигабайты.

## Решение

Сборка и упаковка разнесены: `vite build` выполняется в `build_web` /
`build_nodes` (внутри `builder`), а образы `assets_web` / `assets_nodes`
собираются **с нуля** на `alpine:3.20` и получают только `BUILD_TAG` + `dist`.

Потребители не меняются: `web_dist` / `nodes_dist` по-прежнему читают
`/app/BUILD_TAG` и `/app/packages/*/dist`, поэтому `docker-compose.local.yml`
и финальные стадии правки не требуют.

## Шаги

- [x] 1. `Dockerfile.web`: `build_web` → `assets_web`, `build_nodes` →
      `assets_nodes` (alpine + `COPY --from`).
- [x] 2. Локальная проверка: размер образов, содержимое, `STALE_ASSETS`.
- [x] 3. Прод: повторный прогон батча 2 → `web-assets`/`web-nodes` ~30 MB,
      шаг 1 ≈ 120 с, шаг 2 единицы секунд.
      Применено 11.12.2026 на `946e079`: 24.4 MB / 23.4 MB, 122 с / 108 с.
      «Шаг 2 = единицы секунд» не подтвердилось — см. «Где осталось время».

## Доказательства (локально, docker 29.1.3)

```bash
docker build --target assets_web -t balloo/web-assets:verify \
  --build-arg BUILD_TAG=verifytag -f docker/Dockerfile.web .
# → real 4m50,8s   (холодный builder: install + prisma generate + vite build)
# → assets_web 2/3 COPY BUILD_TAG 0.1s, 3/3 COPY dist 0.2s
# → exporting 2.7s, unpacking 0.1s     (было 82 с / 144 с)

docker images --format '{{.Repository}}:{{.Tag}}\t{{.Size}}' | grep web-assets
# → balloo/web-assets:verify	24.4MB        (было 1.42GB)

docker run --rm balloo/web-assets:verify sh -c 'cat /app/BUILD_TAG; du -sh /app; ls /app/packages'
# → verifytag
# → 8.1M	/app
# → web
docker run --rm balloo/web-assets:verify \
  sh -c 'grep -rl "bug-modal__backdrop" /app/packages/web/dist/assets | wc -l'
# → 3

docker build --target assets_nodes -t balloo/web-nodes:verify \
  --build-arg BUILD_TAG=verifytag -f docker/Dockerfile.web .
# → real 0m18,6s (builder уже в кэше)
# → balloo/web-nodes:verify	23.4MB     (было 1.42GB)
# → dist: web-admin 3.0M, web-download 1.9M, web-features 1.9M, web-history 1.7M

# финальные стадии не изменились и собираются из лёгких образов
docker build --target web -t balloo/web:verify \
  --build-arg WEB_ASSETS_IMAGE=balloo/web-assets:verify \
  --build-arg WEB_NODES_IMAGE=balloo/web-nodes:verify \
  --build-arg BUILD_TAG=verifytag -f docker/Dockerfile.web .
# → real 0m31,5s (тянет nginx:alpine) → 114MB
docker run --rm balloo/web:verify sh -c 'grep -rl "bug-modal__backdrop" /usr/share/nginx/html/assets | wc -l'
# → 3

docker build --target features -t balloo/features:verify \
  --build-arg WEB_ASSETS_IMAGE=balloo/web-assets:verify \
  --build-arg WEB_NODES_IMAGE=balloo/web-nodes:verify \
  --build-arg BUILD_TAG=verifytag -f docker/Dockerfile.web .
# → real 0m3,3s, маркер багрепорта: 3

# негативный тест защиты от рассинхрона
docker build --target web -t balloo/web:stale \
  --build-arg WEB_ASSETS_IMAGE=balloo/web-assets:verify \
  --build-arg WEB_NODES_IMAGE=balloo/web-nodes:verify \
  --build-arg BUILD_TAG=other -f docker/Dockerfile.web .
# → STALE_ASSETS: dist собран из 'verifytag', а образ из 'other'. → exit 1

# compose видит метку во всех семи сборках
BUILD_TAG=abc1234 docker compose --profile build -f docker/prod/docker-compose.local.yml config \
  | grep -c "BUILD_TAG: abc1234"
# → 7
```

`docker-compose.local.yml` и финальные стадии правки не потребовали: стадии
`assets_web`/`assets_nodes` сохранили пути `/app/BUILD_TAG` и
`/app/packages/*/dist`, которые читают `web_dist`/`nodes_dist`.

## Ожидаемый эффект на проде

| Метрика | Было (c41cd1a) | Стало |
|---|---|---|
| размер `web-assets` / `web-nodes` | 1.42 GB / 1.42 GB | ~24 MB / ~23 MB |
| шаг 1, холодный | 372 с | ~120–150 с (нет export/unpack гигабайт) |
| шаг 1, тёплый | 29 с | ~20 с |
| шаг 2 (5 nginx-образов) | 235 с | единицы секунд |

## Статус на проде: применено (11.12.2026, BUILD_TAG 946e079)

Первый прогон 22:02–22:03 10.12.2026 шёл **на старом Dockerfile** (прод собирал
`c41cd1a`, правка была только в рабочем дереве) — тогда `1.42GB` и 22 с / 57 с
(эффект кэша). После пуша `946e079` и `git checkout -B main origin/main`:

| Метрика | До | После |
|---|---|---|
| `web-assets` / `web-nodes` | 1.42 GB / 1.42 GB | **24.4 MB / 23.4 MB** |
| шаг 3 (assets), холодный с новыми стадиями | 372 с | **122 с** |
| шаг 4 (5 nginx-образов) | 235 с | **108 с** |
| `/app` внутри assets | — | 8.1M / 8.5M, `BUILD_TAG=946e079` |

Лог подтверждает новые стадии: `[web-assets build_web 1/2] … vite build`,
`[web-assets assets_web 2/3] COPY --from=build_web /app/BUILD_TAG`,
`[web-assets assets_web 3/3] COPY --from=build_web …/web/dist`. Старого
`RUN rm -rf /app/node_modules` больше нет.

### Где осталось время (честно)

Ожидание «шаг 4 = единицы секунд» **не подтвердилось**: 108 с. Причина не в
размере assets-образов, а в фиксированных накладных расходах на каждый из пяти
образов: `COPY dist` 7–10 с, `exporting layers` ~20 с, `unpacking` ~9 с,
`resolving provenance` 5–17 с. Плюс первая выгрузка `alpine:3.20` — 55 с
(разово). Это уже не гигабайты и не `vite build`; дальнейшее ускорение
потребовало бы `--provenance=false`/`COMPOSE_BAKE` и выходит за рамки тикета.

Шаг 3 = 122 с: `vite build` взят из кэша (все четыре `CACHED`), время ушло на
`COPY dist` (5 с × 5) и экспорт двух тонких образов (20 + 25 с).
