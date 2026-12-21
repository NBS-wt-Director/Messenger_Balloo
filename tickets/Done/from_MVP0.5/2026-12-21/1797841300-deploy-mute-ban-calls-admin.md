# Деплой `0ee6291` — мут/бан + звонки + админка (21.12.2026)

Команда владельца: «деплой» (21.12.2026). Батчи C → D → E → F1 → F2 → F3 → G
по `AGENTS.md` §4 и `KODA.md` §6. Объём: 9 коммитов `1c59187..0ee6291`.

## Диапазон и состав

| Тикет | Коммит | Что задеплоено |
|---|---|---|
| `1797749000` | `1c6acd8` | `ChatMute` + `ChatBanAppeal`, миграция `20261221000000_chat_mutes`, 9 эндпоинтов, UI `ChatInfoPanel`/`ChatBanScreen` (server + web) |
| `1797841100` | `e4fdcc3` | Кнопка «🔄 Обновить сессию» (`loadSession(true)`) (web-admin) |
| `1797841140` | `7712333` | Звонки по макетам: `.call-overlay*`, `.call-control--*`, `.incoming-call*`, `.page-title` (web) |
| `1797841120` | `186f637`, `0ee6291` | `styles/admin.css` (960 строк), `data-theme`/`lang` из cookie в `main.tsx`, 26 экранов (web-admin) |

Миграция в диапазоне одна: `20261221000000_chat_mutes` (аддитивная, 62 строки) —
проверено `git diff --stat 1c59187..0ee6291 -- packages/shared/prisma`.

## Результат

### Хэш из этапа B (до деплоя)

`HEAD=1c59187` на проде, ветка `main`; `web bundle: assets/index-DeHdVbWm.js`.

### Батч C — состояние до (read-only)

- `whoami=cfr_balloo`, `branch=main`, `HEAD=1c59187`;
- `fetch OK`, впереди коммитов: 12 (`3` старых docs + `9` этого автопилота);
- `web bundle: assets/index-DeHdVbWm.js`;
- контейнеры: `balloo-web Up 24 hours`, `web-admin/web-history/web-download/features Up 27 hours`,
  `server Up 36 hours (healthy)`, `minio Up 36 hours`, `postgres/redis Up 6 weeks`;
- диск: `/` (системный) 98 ГБ, занято 44 %; `/data/balloo` — `sdd` 3,6 ТБ, занято 2 %.

### Требование «ничего на системном диске» — проверено и закрыто

- `DockerRootDir=/data/balloo/docker` (реальный путь на `sdd`, не заглушка);
- тома `prod_postgres-data`, `prod_redis-data`, `prod_minio-data` — на `sdd`;
- **нарушение найдено:** bind `/backups` у postgres указывал на
  `/home/cfr_balloo/balloo/docker/prod/backups` (системный раздел) — мёртвый
  остаток старого compose, единственный файл `pre-service-api-2026-11-21-1405.sql`
  (165 КБ) перенесён в `/data/balloo/backups` (батч C.3, `cp -n` + `rm`);
  после переноса `du -sh /home/cfr_balloo/balloo` → `0`.
  Каталог-источник не удалён (bind живого контейнера); при следующем
  пересоздании postgres из compose репозитория bind встанет на
  `./backups` = `/data/balloo/repo/docker/prod/backups`.

### Батч D — код

`git checkout -B main origin/main` → `HEAD=0ee6291 ветка=main`;
`merge --ff-only` → `Already up to date`; `git status -sb` → только
`M docker/prod/.env.production` (ожидаемо: файл вне git по замыслу, в индекс
числится отслеживаемым, в образы не попадает — `--env-file` читается на хосте)
и 5 untracked `.env.production.bak-*` (не тронуты).

### Батч E — откатная точка + бэкап

- Теги (одинаковые `ID` с `:local`): `web:rollback-20261221` = `3753224d0851`,
  `web-admin:rollback-20261221` = `c1c67ca18cc1`, `server:rollback-20261221` = `30fd359851bc`;
- бэкап: `/data/balloo/backups/pre-deploy-20261221-.dump` — **359 699 Б** (на `sdd`);
- бандли ДО: web `DeHdVbWm`, features `BY_wHc8h`, admin `CE0_8uDv`,
  history `CldZTFfC`, download `DlwshL_I`.

### Батч F1 — server

`BUILD_TAG=0ee6291`; `Image balloo/server:local Built`;
`balloo-server Up 25 seconds (healthy)`, `restart=0`,
`imageid=sha256:a494076c29aab…` (новый, был `30fd359851bc`);
логи: `All migrations have been successfully applied.` / `[entrypoint] Migrations applied.`

### Батч F2 — web (двухшаговая сборка)

`BUILD_TAG=0ee6291`; `Image balloo/web-assets:local Built` → `Image balloo/web:local Built`;
`balloo-web Up`, `restart=0`, старт `2026-12-21T19:48:50Z`;
**хэш бандля: `DeHdVbWm` → `vGoQzGSB`** (код доехал);
маркеры в контейнере: `call-overlay__controls` → `3`, `call-control--hangup` → `3` (было `0`);
таблицы: `chat_ban_appeals`, `chat_mutes` (подтверждение миграции).

### Батч F3 — web-admin (двухшаговая сборка)

`BUILD_TAG=0ee6291`; `Image balloo/web-nodes:local Built` → `Image balloo/web-admin:local Built`;
`balloo-web-admin Up`, `restart=0`, старт `2026-12-21T20:04:58Z`;
**хэш бандля: `CE0_8uDv` → `Bn6cfLtR`**;
маркеры: `Обновить сессию` → `2` (было `0`), `admin-table|admin-chip` → `9`.

### Батч G — доказательства (после)

```text
HEAD=0ee6291
ПОРТ  web=assets/index-vGoQzGSB.js   admin=assets/index-Bn6cfLtR.js
ДОМЕН web=assets/index-vGoQzGSB.js   admin=assets/index-Bn6cfLtR.js   (порт = домен)
balloo.su 200 | admin.balloo.su 200 | features 200 | history 200 | download 200
порты 8090/8091/8092/8093/8094 → 200
POST /api/chats/x/members/y/mute    → 401 {"error":"Unauthorized","message":"Токен авторизации не предоставлен"}
POST /api/chats/x/members/y/unmute  → 401
docker ps: server Up 2 hours (healthy), web Up 48 minutes, web-admin Up 32 minutes,
           features/history/download Up 29 hours, minio 38h, postgres/redis 6 weeks
маркеры: web call-overlay__controls → 3; admin Обновить сессию → 2
```

`api.balloo.su/api/health` → `404` — **ошибка проверки, не дефект**: health живёт
на корне приложения (`app.get('/health')`, `packages/server/src/app.ts:97`), а не
под `/api`. `/health` снаружи закрыт хостовым nginx Basic Auth (`401 nginx/1.24.0`).
Живость API доказана ответом `401` с JSON-телом от Express на новых маршрутах.

### Прочие контейнеры

Не перезапускались: `features`/`history`/`download` — `Up 29 hours`,
`minio` — `38 hours`, `postgres`/`redis` — `6 weeks`.

## Статус

**Деплой подтверждён выводом сервера** (батч G). Ожидает:

1. ручная приёмка владельца — 4 строки в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` §21.12.2026;
2. повторный прогон аудита `1797841180` после приёмки.

## Откат (не выполнялся)

```bash
cd /data/balloo/repo/docker/prod
export COMPOSE="docker compose -f docker-compose.local.yml --env-file .env.production"
docker tag balloo/server:rollback-20261221 balloo/server:local
docker tag balloo/web:rollback-20261221 balloo/web:local
docker tag balloo/web-admin:rollback-20261221 balloo/web-admin:local
$COMPOSE up -d --no-deps --force-recreate server web web-admin
```

Миграция `chat_mutes` аддитивная — при откате кода таблицы остаются (не мешают
старому API). Сеть, тома, `postgres`, `.env`, хостовый nginx при откате не трогаем.

## Замечание на будущее (не блокировало деплой)

На диске ~50 тегов `rollback-*` и `33,11 ГБ` build cache (`docker system df`:
`Build Cache 1611 / 33.11GB / RECLAIMABLE 24.71GB`). Чистить `builder prune -a`
запрещено; старые теги по датам можно срезать отдельным батчем в удобном окне.
