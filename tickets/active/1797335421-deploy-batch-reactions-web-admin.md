# Тикет 1797335421 — Деплой объединённым батчем: реакции (API + web + web-admin)

**Создан:** 15.12.2026 (unix 1797335421) по команде владельца «деплой … объединённым батчем».
**Цель деплоя (этап B):** `22ba43a` = `origin/main` на момент подготовки батча
(`f82d12c..22ba43a`). Батч D берёт фактический `origin/main`, поэтому при
появлении новых docs-коммитов цель сдвинется — важно только то, что в диапазоне
нет правок `packages/server`/`packages/shared/prisma` сверх перечисленных выше.
**Статус:** этапы A–B выполнены; батчи C–G — команды владельцу (SSH у ассистента нет).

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

### 15.12.2026 — этапы A и B

- **Этап A (префлайт):** `pnpm test` → `TEST_EXIT:0`; `pnpm build` → `BUILD_EXIT:0`;
  `pnpm db:migrate` → «34 migrations found … No pending migrations to apply».
- **Этап B (push):** `git push origin main` → `f82d12c..ab02e67  main -> main`.
  **Цель деплоя: `ab02e67`.**
- **Read-only замер прода до деплоя:** `web=200`, бандль `index-kqGWLJ5i.js`,
  `api_stories=200`, `admin=200`.
- Батчи C–G: команды в этом тикете, выполняет владелец (SSH у ассистента нет).
  Ожидается вывод в раздел «Результат батча» ниже.

## Результат батча

(заполняется выводом сервера владельца)