# deploy/ — автозапуск прод-стека

## Сборка web-образов (тик. 1796900310)

Бандли собираются **один раз**, а не на каждый target. В `Dockerfile.web` две
assets-стадии:

| Стадия | Образ | Что собирает |
|---|---|---|
| `assets_web` | `balloo/web-assets:local` | `packages/web` (с Метрикой и VAPID) |
| `assets_nodes` | `balloo/web-nodes:local` | features, web-admin, web-history, web-download |

Финальные стадии `web`/`features`/`web_admin`/`web_history`/`web_download` — это
`nginx:alpine` + копирование готового `dist`, поэтому собираются за ~1 с.

```bash
cd /data/balloo/repo/docker/prod
DC="docker compose -f docker-compose.local.yml --env-file .env.production"
export BUILD_TAG=$(cd /data/balloo/repo && git rev-parse --short HEAD)

# 1. Один раз: оба assets-образа (pnpm install + 5 vite build)
$DC --profile build build web-assets web-nodes

# 2. Пять лёгких nginx-образов
$DC build web features web-admin web-history web-download
```

`BUILD_TAG` пишется в assets-образ и сверяется финальной стадией: если `dist`
собран из другого коммита, сборка падает с `STALE_ASSETS` и подсказкой
пересобрать assets. Без явного `BUILD_TAG` обе стороны получают `unknown` —
проверка проходит, но и не защищает: в деплой-батче задавайте его всегда.

Старый способ (полный builder на каждый target) давал 20 прогонов `vite build`
и 313 с; новый — 5 прогонов и ~150 с, а при неизменном коде всё берётся из кэша.

## Первый запуск: схема и сиды

При старте `prod-compose.yml` контейнер `server` сам применяет схему:
`prisma migrate deploy` (все миграции из `prisma/migrations/`) перед запуском
приложения. Отключение: `RUN_MIGRATIONS=0` в `.env.production`.
Тестовые данные (сидам) — только по запросу владельца:

```bash
docker exec balloo-server node prisma/seed.js
```


Здесь версионируются два файла, которые на сервере живут вне репозитория:

| Файл в git | Место на сервере |
|---|---|
| `deploy/balloo.service` | `/etc/systemd/system/balloo.service` |
| `deploy/balloo-deploy.sh` | `/usr/local/bin/balloo-deploy.sh` |

До появления этой папки оба файла существовали **только** на сервере — то есть потеря диска означала бы потерю автозапуска стека (риск зафиксирован в `tickets/prod-deploy-handoff-20260912.md`, §7).

## Это шаблон, а не снятая с сервера копия

Содержимое сервера здесь не проверялось (доступа к серверу у ассистента нет). Перед любой заменой — сверка, а не накладка вслепую.

## Порядок применения (выполняет владелец, по одной команде за шаг)

```bash
# 1. Посмотреть различия. Ничего не записывает.
diff -u /usr/local/bin/balloo-deploy.sh ~/balloo/deploy/balloo-deploy.sh
diff -u /etc/systemd/system/balloo.service ~/balloo/deploy/balloo.service

# 2. Бэкап живых копий.
sudo cp -a /usr/local/bin/balloo-deploy.sh ~/balloo-deploy.sh.bak.$(date +%Y%m%d-%H%M%S)
sudo cp -a /etc/systemd/system/balloo.service ~/balloo.service.bak.$(date +%Y%m%d-%H%M%S)

# 3. Установка (только если различия из п.1 осознанны).
sudo install -m 755 ~/balloo/deploy/balloo-deploy.sh /usr/local/bin/balloo-deploy.sh
sudo install -m 644 ~/balloo/deploy/balloo.service /etc/systemd/system/balloo.service
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/balloo.service

# 4. Проверка без пересоздания контейнеров (идемпотентность подтверждена этапом 4 прод-тикета).
sudo systemctl start balloo.service && systemctl is-active balloo.service
```

Откат: вернуть бэкапы из п.2, затем `sudo systemctl daemon-reload && sudo systemctl restart balloo.service`.

## Что делает скрипт

Ждёт готовности docker-демона (по 2 с, до 60 попыток — намеренно дольше `After=docker.service`, который не гарантирует готовности сокета), затем `docker compose -f docker-compose.local.yml --env-file .env.production up -d --remove-orphans` и `ps`. Остановка — `compose stop`: сеть `balloo-net` и тома не удаляются, потому что её шлюз `172.19.0.1` использует postfix-релей почты (`SMTP_HOST`).
