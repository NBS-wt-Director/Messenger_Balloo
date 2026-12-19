# Тикет 1797335421 — Деплой объединённым батчем: реакции (API + web + web-admin)

**Создан:** 15.12.2026 (unix 1797335421) по команде владельца «деплой … объединённым батчем».
**Цель деплоя (этап B):** `22ba43a` = `origin/main` на момент подготовки батча
(`f82d12c..22ba43a`). Батч D берёт фактический `origin/main`, поэтому при
появлении новых docs-коммитов цель сдвинется — важно только то, что в диапазоне
нет правок `packages/server`/`packages/shared/prisma` сверх перечисленных выше.
**Статус:** этапы A–B выполнены; батчи C–G **выполнены и подтверждены**
(вывод сервера + read-only curl + добор G: миграция применена, `global_reactions=20`,
логи чистые); осталась приёмка H владельца (браузер).

## Что едет на прод

| Пакет | Изменения | Пересборка |
|---|---|---|
| `shared` | `constants/permissions.ts` (коды модулей прав), Prisma-схема + миграция `20261215000000_reactions_permissions` (5 таблиц, сид 20 эмодзи, перенос текущих реакций в `reaction_events`, копия набора существующим группам/каналам) | в составе `server` |
| `server` | `reactionService`, `reactionController`, `middleware/permissions`, маршруты `/api/admin/reactions*`, `/api/admin/permissions*`, `/api/chats/:id/reactions*`, `audit_logs`, `reaction_events` в `addReaction`/`removeReaction`, копирование набора в `createChat`, `syncChatAdminRole` при смене роли | `server` |
| `ui` | `RightMenu` (дубли темы/языка), `ThemePickerGrid` (кнопка «Больше тем» на ячейках 11/12/15/16) | в составе `web-nodes` (web-admin импортирует `@balloo/ui`) |
| `web` | `ReactionPicker` (набор из API), `ChatReactionsSection`, вкладка «Реакции» в настройках группы/канала, панель ввода (баги приёмки 1–7), i18n-ключи | `web-assets` → `web` |
| `web-admin` | разделы «Реакции» и «Права администраторов», маршруты/меню/breadcrumb | `web-nodes` → `web-admin` |

**Миграция — аддитивная** (только `CREATE TABLE`/`INSERT`/`CREATE INDEX`, без `ALTER`/`DROP`).
Проверено: `git diff --stat origin/main..HEAD -- packages/shared/prisma` → `schema.prisma` +95, `migration.sql` +140.

## Этап A — префлайт локально (15.12.2026, выполнено)

| Проверка | Команда | Вывод |
|---|---|---|
| Трекаемое дерево | `git status --porcelain \| grep -v '^??'` | пусто (после коммита документов батча) |
| Тесты монорепо | `pnpm test` | `TEST_EXIT:0` |
| Сборка/типы монорепо | `pnpm build` | `BUILD_EXIT:0` (tsc + vite во всех пакетах, включая desktop) |
| Тесты по пакетам (этап 6 тик. `1797324754`) | — | server 70 сьютів/968 passed; web 83 файла/665 passed; shared 98 passed; web-admin 4 файла/36 passed |
| Миграция локально | `pnpm db:migrate` | «34 migrations found … No pending migrations to apply» |

## Этап B — push

```bash
git push origin main
```

Вывод (15.12.2026):

```text
f82d12c..ab02e67  main -> main
ab02e67..22ba43a  main -> main   (docs батча)
```

**Цель деплоя: `22ba43a`** (= `origin/main`; батч D берёт фактический `origin/main`).

## Read-only состояние прода ДО деплоя (локально, 15.12.2026)

```text
web=200            https://balloo.su/
assets/index-kqGWLJ5i.js   ← хэш бандля ДО (маркер: станет другим)
api_stories=200    https://api.balloo.su/api/stories (публичный)
admin=200          https://admin.balloo.su/
```

## Батчи C–G — выполняет владелец (один батч)

Параметры прода: хост `aedgar`, пользователь `cfr_balloo`, репозиторий
`/data/balloo/repo`, compose `docker/prod/docker-compose.local.yml --env-file .env.production`.

### C — read-only факты

```bash
cd /data/balloo/repo
whoami; git rev-parse --short HEAD
df -h / | tail -1
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Status}}'
curl -s -o /dev/null -w 'web=%{http_code}\n' http://127.0.0.1:8090/
curl -s http://127.0.0.1:8090/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1
```

Ожидаемо: `cfr_balloo`; `HEAD=f82d12c`; ≥20G свободно; `balloo-server` Up healthy;
хэш бандля `index-kqGWLJ5i.js` (текущий прод).

### D — синхронизация кода

```bash
cd /data/balloo/repo
git fetch origin
git checkout -B main origin/main
git rev-parse --short HEAD
```

Ожидаемо: `HEAD` = цель деплоя (см. «Этап B»).

### E — теги отката + бэкап БД

```bash
cd /data/balloo/repo/docker/prod
TAG=rollback-$(date +%Y%m%d-%H%M%S)
docker tag balloo/server:local  balloo/server:$TAG
docker tag balloo/web:local     balloo/web:$TAG
docker tag balloo/web-admin:local balloo/web-admin:$TAG
docker images | grep -E "balloo/(server|web|web-admin)" | head -6
docker exec balloo-postgres pg_dump -U postgres balloo | gzip > /data/balloo/backups/pre-$(date +%Y%m%d-%H%M%S).sql.gz
ls -la /data/balloo/backups | tail -3
```

Ожидаемо: три тега с тем же imageid, что у `:local`; файл дампа >0 байт.
(Если в `.env.production` другой пользователь БД — подставить из `DATABASE_URL`.)

### F — сборки (порядок важен; `BUILD_TAG` в обе команды)

```bash
cd /data/balloo/repo/docker/prod
export BUILD_TAG=$(git -C /data/balloo/repo rev-parse --short HEAD)
echo "BUILD_TAG=$BUILD_TAG"
docker compose -f docker-compose.local.yml --env-file .env.production build server
docker compose -f docker-compose.local.yml --env-file .env.production --profile build build web-assets web-nodes
docker compose -f docker-compose.local.yml --env-file .env.production build web web-admin
```

Ожидаемо: `Image balloo/server:local Built`, `balloo/web-assets:local Built`,
`balloo/web-nodes:local Built`, `balloo/web:local Built`, `balloo/web-admin:local Built`;
в выводе `web`/`web-admin` — guard `STALE_ASSETS` пройден с `BUILD_TAG=$BUILD_TAG`
(не `unknown`).

> ⚠️ `--profile build build web-assets web-nodes` обязателен до `build web web-admin`:
> `vite build` живёт в стадиях `assets_web`/`assets_nodes`, финальные стадии только
> копируют готовый dist (`docker/Dockerfile.web:161-162,186,198`). Без этого шага
> получается новый nginx поверх старого dist при том же хэше бандля (инцидент 15.12.2026,
> тик. `1797271200`).

### F2 — пересоздание контейнеров (порядок: API → web)

```bash
cd /data/balloo/repo/docker/prod
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate server
sleep 30
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate web
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate web-admin
docker ps --format '{{.Names}}\t{{.Status}}'
```

Ожидаемо: `balloo-server` `Up … (healthy)`; затем `balloo-web`, `balloo-web-admin` Up;
`features`/`history`/`download`/`minio`/`postgres`/`redis` — аптайм как в C.

### G — доказательства

```bash
cd /data/balloo/repo/docker/prod
# 1. imageid и рестарты
docker inspect -f '{{.Image}} restart={{.RestartCount}}' balloo-server balloo-web balloo-web-admin
# 2. миграция в образе server
docker exec balloo-server ls /app/packages/shared/prisma/migrations | grep reactions_permissions
# 3. миграция применена в БД
docker exec balloo-postgres psql -U postgres -d balloo -c "select version from _prisma_migrations order by finished_at desc limit 3;"
docker exec balloo-postgres psql -U postgres -d balloo -c "select count(*) from global_reactions;"
# 4. новый код в dist
docker exec balloo-web grep -rl "chat-reactions-section\|reactions/admins" /usr/share/nginx/html/assets | head -3
docker exec balloo-web-admin grep -rl "admin-permissions\|reactions.manage" /usr/share/nginx/html/assets | head -3
# 5. хэши бандлей изменились
curl -s http://127.0.0.1:8090/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js' | head -1
curl -s -o /dev/null -w 'web=%{http_code}\n' http://127.0.0.1:8090/
curl -s -o /dev/null -w 'admin=%{http_code}\n' http://127.0.0.1:8092/
# 6. новые эндпоинты отвечают (401 без JWT = маршрут смонтирован)
curl -s -o /dev/null -w 'admin_reactions=%{http_code}\n' http://127.0.0.1:3100/api/admin/reactions
curl -s -o /dev/null -w 'chat_reactions=%{http_code}\n' http://127.0.0.1:3100/api/chats/x/reactions
```

Ожидаемо: `restart=0` у всех трёх; `20261215000000_reactions_permissions` в списке
миграций; в `_prisma_migrations` свежая строка; `global_reactions` = 20;
маркеры найдены в обоих dist; хэш `index-*.js` ≠ `index-kqGWLJ5i.js`;
`web=200`, `admin=200`; `admin_reactions=401`, `chat_reactions=401`.

### Запрещено (KODA.md §6)

`docker compose down`/`rm`/`network prune`; `up -d --build` на весь стек;
`systemctl restart docker`; `git clean -fd`/`reset --hard`; `docker builder prune -a`;
миграции/`prisma db push` «на всякий случай».

## Откат

```bash
cd /data/balloo/repo/docker/prod
docker tag balloo/server:rollback-<TAG>  balloo/server:local
docker tag balloo/web:rollback-<TAG>     balloo/web:local
docker tag balloo/web-admin:rollback-<TAG> balloo/web-admin:local
docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate web-admin web server
```

Миграция аддитивная — откат кода без отката БД безопасен (старый код не читает
новые таблицы). Дамп БД — `/data/balloo/backups/pre-*.sql.gz`.

## Этап H — браузерная приёмка (владелец)

Перед проверкой: DevTools → Application → Service Workers → Unregister → Ctrl+Shift+R.

1. `https://balloo.su/#/chats/<группа>` → 😊 у сообщения открывает пикер с набором
   чата; быстрые 10 + «+» показывает остальные.
2. Настройки группы → вкладка «Реакции»: набор, добавление эмодзи, удаление
   только неиспользованных (у использованных — «поставили N раз»), статистика по
   периодам, блок «Кто может управлять» (чекбоксы прав — только для owner).
3. То же для канала (`/#/channels/<id>` → настройки → «Реакции»).
4. `https://admin.balloo.su/` → пункт «Реакции»: набор, статистика, чаты с
   переопределённым набором; пункт «Права админов»: чекбоксы модулей (superadmin).
5. Панель ввода в чате: кнопки сверху, поле снизу ровно 3 строки; квадратная
   отправка; полукнопки над/под ней.
6. Консоль браузера без новых ошибок.

## Ход работы

### 15.12.2026 — добор G (выполнен владельцем, 23:58 +05)

- Бэкап: `pre-rollback-20261215-235851.sql.gz` — 123 174 байт (пост-фактум, после
  миграции; от неудачной попытки 17:59 остался пустой `…175931.sql.gz` 20 байт).
- `global_reactions = 20`; в `_prisma_migrations` свежая строка
  `20261215000000_reactions_permissions` (2026-12-15 13:06:15 UTC).
- `balloo-server Up 6 hours (healthy)`, `balloo-web`/`balloo-web-admin` Up 6 hours;
  в логах server совпадений `migrat|reactions|error` нет.

**Статус деплоя:** код `0179e9d` на проде **подтверждён полностью** (вывод сервера
C–G + добор G + read-only curl). Осталось: приёмка H владельца (браузер) — чек-лист
выше.

- **Этап A (префлайт):** `pnpm test` → `TEST_EXIT:0`; `pnpm build` → `BUILD_EXIT:0`;
  `pnpm db:migrate` → «34 migrations found … No pending migrations to apply».
- **Этап B (push):** `git push origin main` → `f82d12c..0179e9d  main -> main`.
  **Цель деплоя: `0179e9d`.**
- **Read-only замер прода до деплоя:** `web=200`, бандль `index-kqGWLJ5i.js`,
  `api_stories=200`, `admin=200`.

### 15.12.2026 — батчи C–G (выполнены владельцем)

- C: `cfr_balloo`, `HEAD=f82d12c`, 52G свободно, контейнеры как в «Результат».
- D: `f82d12c..0179e9d`, `HEAD=0179e9d`.
- E: теги отката созданы; **бэкап БД не выполнен** — `role "postgres" does not
  exist` (пользователь БД = `balloo`); добор — в «Результат батча».
- F: 5 образов собраны, `BUILD_TAG=0179e9d`, guard `STALE_ASSETS` пройден.
- F2: server → web → web-admin пересозданы.
- G: `restart=0` у всех трёх; миграция в образе server; маркеры `reactions/admins`
  (web) и `reactions.manage`/`AdminPermissionsScreen` (web-admin) найдены;
  бандль `index-kqGWLJ5i.js` → `index-Bkf-hbq7.js`.
- Read-only проверка прода с локальной машины: `web=200`, `admin=200`,
  `admin_reactions=401`, `chat_reactions=401`, `admin_permissions=401`.

**Вывод: код `0179e9d` на проде подтверждён выводом сервера (батч G) + read-only
curl.** Полный статус — после добора G (бэкап/миграция/логи) и приёмки H.

## Результат батча (вывод сервера владельца, 15.12.2026)

**Цель деплоя: `0179e9d`** (HEAD сервера после D — совпадает с `origin/main`).

### C — факты (до)

```text
cfr_balloo; HEAD=f82d12c; / 52G свободно
balloo-web Up 8 hours; balloo-server Up 2 days (healthy);
balloo-web-admin/web-download/web-history/features Up 3 days;
balloo-postgres/redis/minio Up 5 weeks (healthy)
бандль до: assets/index-kqGWLJ5i.js
```

### D — код

```text
f82d12c..0179e9d  main -> origin/main
HEAD = 0179e9d   (M docker/prod/.env.production — локальная правка секрета, сохранена)
```

### E — откатные теги + бэкап

- Теги `balloo/server:$TAG`, `balloo/web:$TAG`, `balloo/web-admin:$TAG` созданы
  (`TAG=rollback-<дата-время>`).
- ⚠️ **Бэкап БД НЕ выполнен:** `pg_dump -U postgres` → `FATAL: role "postgres" does not exist`
  (в БД пользователь `${POSTGRES_USER:-balloo}` = `balloo`). Добор — ниже.

### F — сборки (BUILD_TAG=0179e9d, guard STALE_ASSETS пройден)

```text
Image balloo/server:local    Built (manifest sha256:80395c81ff95…)
Image balloo/web-assets:local Built (manifest sha256:f42c797fa5af…)
Image balloo/web-nodes:local  Built (manifest sha256:f1fb5ed8d0dc…)
Image balloo/web:local       Built (manifest sha256:f956ab60d616…)
Image balloo/web-admin:local Built (manifest sha256:62fc7a9b9ece…)
[web nginx_base 4/4] RUN test "$(cat /tmp/BUILD_TAG)" = "0179e9d" || { echo "STALE_ASSETS…" }  → пройдено
```

### F2 — пересоздание (API → web)

```text
Container balloo-server Started   (19.3s)
Container balloo-web Started      (7.3s)
Container balloo-web-admin Started (8.5s)
```

### G — доказательства (вывод сервера)

```text
server     sha256:80395c81ff95… restart=0
web        sha256:f956ab60d616… restart=0
web-admin  sha256:62fc7a9b9ece… restart=0
/app/packages/shared/prisma/migrations: 20261215000000_reactions_permissions ✓
balloo-web: /usr/share/nginx/html/assets/index-Bkf-hbq7.js (маркер reactions/admins) ✓
balloo-web-admin: assets/AdminPermissionsScreen-BfAd8xVl.js (маркер reactions.manage) ✓
бандль после: assets/index-Bkf-hbq7.js (было index-kqGWLJ5i.js) ✓
```

**Read-only проверка прода с локальной машины (15.12.2026, после деплоя):**

```text
web=200                        https://balloo.su/   (assets/index-Bkf-hbq7.js)
admin=200                      https://admin.balloo.su/
admin_reactions=401            https://api.balloo.su/api/admin/reactions
chat_reactions=401             https://api.balloo.su/api/chats/x/reactions
admin_permissions=401          https://api.balloo.su/api/admin/permissions
```

(401 без JWT = маршрут смонтирован и защищён; 404 означал бы отсутствие маршрута.)

### Не доехало в батче (добор — 3 команды владельца) — ✅ ВЫПОЛНЕНО 15.12.2026 23:58

Результат добора — в разделе «Добор G — выполнен владельцем» ниже.

1. **Бэкап БД** (E) — не выполнен из-за роли `postgres`.
2. **Проверка миграции в БД** (`global_reactions = 20`, строка в `_prisma_migrations`).
3. **Здоровье server после миграции** (логи entrypoint).

```bash
cd /data/balloo/repo/docker/prod
# 1. бэкап правильным пользователем
TAG=rollback-$(date +%Y%m%d-%H%M%S)
docker exec balloo-postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' | gzip > /data/balloo/backups/pre-$TAG.sql.gz
ls -la /data/balloo/backups | tail -2
# 2. миграция применена
docker exec balloo-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select count(*) from global_reactions;"'
docker exec balloo-postgres sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select migration_name, finished_at from _prisma_migrations order by finished_at desc limit 2;"'
# 3. здоровье и логи
docker ps --format '{{.Names}}	{{.Status}}' | grep -E 'balloo-(server|web|web-admin)'
docker logs --tail 30 balloo-server 2>&1 | grep -iE 'migrat|reactions|error' | tail -10
```

### Добор G — выполнен владельцем (15.12.2026, 23:58 +05)

```text
бэкап: /data/balloo/backups/pre-rollback-20261215-235851.sql.gz — 123 174 байт
global_reactions = 20
_prisma_migrations: 20261215000000_reactions_permissions — 2026-12-15 13:06:15 UTC (18:06 +05)
                    20261213000000_story_frames          — 2026-12-13 06:17:28 UTC
balloo-server      Up 6 hours (healthy)
balloo-web         Up 6 hours
balloo-web-admin   Up 6 hours
логи server (grep migrat|reactions|error) — пусто (ошибок нет)
```

⚠️ **Нюансы добора (зафиксировано):**
1. Дамп `pre-rollback-20261215-235851.sql.gz` сделан **после** деплоя (миграция
   применена в 13:06 UTC = 18:06 +05, дамп — в 23:58 +05). Это бэкап состояния
   уже с миграцией, а не «до». Миграция аддитивная (только `CREATE TABLE`/`INSERT`),
   поэтому откат кода безопасен и без «до»-дампа; для отката данных к состоянию
   до миграции нужно удалить 5 новых таблиц (они не читаются старым кодом).
2. От первой неудачной попытки E (17:59) остался пустой файл
   `pre-rollback-20261215-175931.sql.gz` (20 байт — пустой gzip) — можно удалить.

**Итог G: всё подтверждено.** Миграция применена (13:06 UTC), сид 20 эмодзи на
месте, контейнеры healthy/Up с `restart=0`, ошибок в логах нет.

## Этап H — приёмка (владелец) — после добора G

Чек-лист — выше в разделе «Этап H — браузерная приёмка».
**Полная форма «адрес → что проверить → вердикт» — в
[`ручная_приёмка.md`](../../ручная_приёмка.md), раздел 9 (пункты 1–16).**
После вердикта владельца закрыть `1797324754`, `1797273600`, `1797273700`
и перенести в `Done/`.

> **Закрыт 19.12.2026 (автопилот `1797663801`):** батчи C–G выполнены и подтверждены
> выводом сервера; остаток — только приёмка H владельца (чек-лист
> `ручная_приёмка.md` раздел 9, задачи — `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` P-1.7/P-1.8).
> Тикет перенесён в `tickets/Done/from_MVP0.5/2026-12-19/`.