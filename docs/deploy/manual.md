# Manual деплоя Balloo (blue-green, бета-контур)

> **Кто читает:** Ксюша (AI-ассистент) и владелец.
> **Источник:** мета-тикет `tickets/active/1796969400-deploy-system-blue-green.md`,
> решения владельца `with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §25.
> **Приоритет:** `AGENTS.md` («Команда Деплой» §1–§7) → этот manual.
> **Обновлено:** 11.12.2026.
>
> ⚠️ **Документ написан до готовности бета-контура.** Команды, отмеченные
> «**не обкатано**», ещё ни разу не выполнялись на сервере — они собраны из
> существующих батчей (тик. `Done/from_MVP0.5/2026-12-11/1796970515` §6) и из параметров
> прода (`AGENTS.md` §1). Прогон по шагам — тикет
> `1796992111-bluegreen-manual-selfcheck`; после прогона отметки снимаются.

---

## 0. Предусловия

| Предмет | Значение | Источник |
|---|---|---|
| Хост / пользователь | `aedgar` / `cfr_balloo` | `AGENTS.md` §1 |
| Публичный IP | `188.73.176.34` | там же |
| Репозиторий на сервере | `/data/balloo/repo` | там же |
| Compose | `cd /data/balloo/repo/docker/prod`; `docker compose -f docker-compose.local.yml --env-file .env.production` | `KODA.md` §6 |
| Порты | web `127.0.0.1:8090`, server `127.0.0.1:3100` | `KODA.md` §6 |
| Бэкапы БД | `/data/balloo/backups`, symlink `LATEST.sql` | там же |
| Nginx на хосте | `/etc/nginx/sites-enabled/balloo-docker.conf` | там же |
| Свободный диск | перед сборкой `df -h /`; при < 4G сборку не начинать | `AGENTS.md` §1 |

Общие переменные (дальше в документе — `$COMPOSE`):

```bash
cd /data/balloo/repo/docker/prod
COMPOSE="docker compose -f docker-compose.local.yml --env-file .env.production"
```

**Доступ к серверу** — только руками владельца (решение №7): команды печатает
Ксюша, выполняет владелец, вывод возвращается в чат.

### Запреты (AGENTS.md «Команда Деплой» §4)

| Запрет | Причина |
|---|---|
| `docker compose down` / `rm` / `network prune` | сеть `balloo-net` с закреплённым шлюзом = `SMTP_HOST` postfix-релея |
| `up -d --build` на весь стек | пересоздание `server`/`postgres` = простой БД и разрыв WS |
| `systemctl restart docker` | уронит весь стек |
| `git clean -fd` / `git reset --hard` / `git checkout .` | снесут untracked-файлы прод-машины |
| `docker builder prune -a` | сброс кэша pnpm-store и prisma-engines |
| миграции / `prisma db push` «на всякий случай» | только если диапазон коммитов их содержит |
| тег `latest` | green и blue должны различаться тегом |

---

## 1. Health-контракт (основа переключения)

Проверки уже реализованы в `packages/server/src/app.ts`:

| Маршрут | Что проверяет | Ответ |
|---|---|---|
| `GET /health` | ничего (liveness) | `200 { status: 'ok', timestamp }` |
| `GET /health/ready` | PostgreSQL (`SELECT 1`), Redis (`ping`), MinIO (`listBuckets`) | `200 { status: 'ready', checks }` или `503 { status: 'not_ready', checks }` |
| `GET /api/service/health` | сервисный контур (`routes/service.ts:43`) | `200` |

Правила:

1. `deploy.sh` поднимает green и **не** переключает трафик, пока
   `/health/ready` не вернёт `200`.
2. Детали ошибок зависимостей наружу не отдаются (могут содержать host/port/SQL) —
   текст уходит в лог сервера.
3. `503` → деплой останавливается, трафик остаётся на текущем наборе.

```bash
# проверка readiness (локально или на сервере через порт сервера)
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3100/health/ready
# ожидаем 200; при 503 — смотреть логи
docker logs --tail 50 balloo-server
```

---

## 2. Первый деплой (прода без беты)

Порядок — батчи C→G, по одному на сообщение (`AGENTS.md` §4).

### C — read-only факты

```bash
cd /data/balloo/repo && whoami && git rev-parse --short HEAD \
  && git rev-list --count HEAD..origin/main \
  && docker ps --format '{{.Names}} {{.Status}}' | grep balloo- \
  && df -h / | tail -1
```

Ожидаем: пользователь `cfr_balloo`, `HEAD`, список контейнеров, свободный диск.

### D — код

```bash
cd /data/balloo/repo && git fetch origin && git checkout -B main origin/main \
  && git merge --ff-only origin/main && git rev-parse --short HEAD
```

`git checkout -B main origin/main` — обязательно: `git pull` на сервере может
попасть на старую локальную ветку (`AGENTS.md` §4, «ловушки»).

### E — откатная точка и бэкап БД (обязательно)

```bash
cd /data/balloo/repo
BK=/data/balloo/backups/pre-$(git rev-parse --short HEAD)-$(date +%Y%m%d-%H%M%S).sql.gz
docker tag balloo/server:local balloo/server:rollback-$(date +%Y%m%d)
docker exec balloo-postgres pg_dump -U balloo balloo | gzip > "$BK"
gunzip -t "$BK" && echo BACKUP_OK
ln -sfn "$BK" /data/balloo/backups/LATEST.sql
ls -l /data/balloo/backups/LATEST.sql
```

Без этого шага батч F не выдаётся.

> ⚠️ **Ловушка (сработала 11.12.2026).** `LATEST.sql` — **symlink** на
> `.sql.gz`-архив. Запись вида `pg_dump … > /data/balloo/backups/LATEST.sql`
> пишет **в цель symlink'а**, перезаписывая старый архив несжатым SQL: имя
> `.gz` остаётся, а `gunzip` на нём падает. Поэтому дамп всегда пишется в
> **новый файл с уникальным именем**, проверяется `gunzip -t`, и только потом
> symlink переставляется через `ln -sfn`. Бэкап обязателен, когда диапазон содержит
`packages/shared/prisma/**` (seed замещает строки) или миграции.

### F — сборка и пересоздание только изменённых сервисов

```bash
cd /data/balloo/repo/docker/prod
COMPOSE="docker compose -f docker-compose.local.yml --env-file .env.production"
$COMPOSE build server && $COMPOSE up -d --no-deps --force-recreate server
```

`--force-recreate` обязателен: имя образа не меняется (`balloo/server:local`),
без флага compose может оставить старый контейнер. `--env-file` нужен и на
`build`: `VITE_API_URL` запекается в бандль.

### G — доказательства

```bash
cd /data/balloo/repo/docker/prod
docker inspect -f '{{.State.Status}} restarts={{.RestartCount}}' balloo-server
docker logs --tail 80 balloo-server 2>&1 | grep -E "Seed completed|listening|Health check"
curl -s -o /dev/null -w '%{http_code}\n' https://api.balloo.su/health
curl -sI https://balloo.su | head -1
```

Успех = `HEAD` из D + `running restarts=0` + маркер нового кода ≥ 1 +
остальные `balloo-*` с тем же аптаймом, что в C (их не перезапускало).

---

## 3. Бета-контур `beta-*.balloo.su`

**Статус: не обкатано.** Зависит от тикетов `1796992101` (теги),
`1796992102` (beta-compose), `1796992103` (env/БД/bucket),
`1796992104` (nginx).

### 3.1. Подготовка окружения (один раз)

```bash
# БД для беты (секреты — в .env.beta, вне git)
docker exec balloo-postgres psql -U balloo -c "CREATE DATABASE balloo_staging;"
# bucket для медиа беты — консоль MinIO http://127.0.0.1:9001
#   bucket: balloo-media-beta, Access Policy: private
```

Файл `.env.beta` создаётся на сервере по образцу `.env.beta.example`; в git не
попадает (`.gitignore`), секреты не печатаются в чат.

### 3.2. Сборка и подъём набора `green`

```bash
cd /data/balloo/repo/docker/prod
COMPOSE_BETA="docker compose -f docker-compose.local.yml -f docker-compose.beta.yml --env-file .env.beta"
export IMAGE_TAG=green
$COMPOSE_BETA build server web && $COMPOSE_BETA up -d --no-deps --force-recreate server-beta web-beta
```

### 3.3. Проверка беты

```bash
$COMPOSE_BETA ps
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3101/health/ready
curl -sI -u "$BETA_USER:***" https://beta-api.balloo.su/health | head -1
```

Ожидаем: `200` на readiness; `401` без учётки и `200` с ней (basic-auth).

### 3.4. Смоук-тест на бете

```bash
for u in https://beta-features.balloo.su https://beta-history.balloo.su \
         https://beta-download.balloo.su https://beta-api.balloo.su/health; do
  printf '%s ' "$u"; curl -s -o /dev/null -w '%{http_code}\n' -u "$BETA_USER:***" "$u"
done
```

---

## 4. Переключение всех (blue → green)

Переключение — swap symlink'а конфигурации nginx, атомарно и без даунтайма.

```bash
# 1. green уже поднят и прошёл healthcheck (раздел 3.3)
# 2. атомарная подмена slots
cd /etc/nginx/sites-enabled
ln -sfn balloo-green.conf balloo-docker.conf
# 3. валидация и reload (без restart!)
sudo nginx -t && sudo systemctl reload nginx
# 4. проверка
curl -sI https://balloo.su | head -1
```

Проверка без даунтайма (запускать ДО переключения, в отдельном окне):

```bash
for i in $(seq 1 60); do
  curl -s -o /dev/null -w '%{http_code} %{time_total}\n' https://balloo.su
  sleep 1
done
```

Успех = ни одного не-2xx/3xx в выводе.

**Подтверждение человека обязательно:** переключение выполняется только после
явного «переключай» от владельца. Автоматика по таймеру запрещена.

---

## 5. Откат

Откат = два действия: вернуть предыдущий тег образа и вернуть symlink nginx.

```bash
cd /data/balloo/repo/docker/prod
COMPOSE="docker compose -f docker-compose.local.yml --env-file .env.production"
docker tag balloo/server:rollback-<ГГГГММДД> balloo/server:local
$COMPOSE up -d --no-deps --force-recreate server
cd /etc/nginx/sites-enabled && ln -sfn balloo-blue.conf balloo-docker.conf
sudo nginx -t && sudo systemctl reload nginx
curl -sI https://balloo.su | head -1
```

**Время отката** (замерить и записать после первой практики — тикет
`1796992107`): `___` секунд.

При откате **не трогаем**: сеть, тома, `postgres`, `minio`, `.env`, хостовый
nginx-`server_name`-блоки.

### Восстановление БД (только если схема/данные повреждены)

```bash
docker exec -i balloo-postgres psql -U balloo balloo \
  < /data/balloo/backups/LATEST.sql
```

Выполняется **только по явному решению владельца**: это откатывает данные, а не
код.

---

## 6. Падение healthcheck

| Симптом | Действие |
|---|---|
| `/health/ready` → `503` на green | трафик не переключать; `docker logs --tail 100 balloo-server-beta`; смотреть, какой чек `ok:false` (`database`/`redis`/`minio`) |
| `503` только `database` | проверить `DATABASE_URL` в `.env.beta`, доступность `balloo-postgres`, миграции |
| `503` только `redis` | `REDIS_PASSWORD`/`REDIS_URL`; `docker exec balloo-redis redis-cli ping` |
| `503` только `minio` | ключи MinIO, existence bucket'а |
| `/health` → `200`, но `/health/ready` → `503` | процесс жив, зависимости нет — трафик не переключать |
| контейнер в `restart` loop | `docker logs --previous`; откат по разделу 5 |

Правило: **опциональный сервис не имеет права валить процесс** (урок
`VAPID_PUBLIC_KEY`, `AGENTS.md` §1) — если падает не критичный контур, чинить
отдельным тикетом, деплой не блокировать.

---

## 7. Падение после переключения

1. Немедленно: `ln -sfn balloo-blue.conf balloo-docker.conf` + `nginx -t` +
   reload (раздел 5, первый абзац). Откат — за секунды, пересборка не нужна.
2. Снять доказательства **до** любых правок:
   `docker logs --tail 200 balloo-server`, `docker inspect -f '{{.RestartCount}}'`,
   `curl -sI` на каждый поддомен.
3. Разбор в чате: одна гипотеза на шаг, команды — по одной.
4. Второй набор (`blue`) держим поднятым до разбора, гасим через
   `compose stop` (не `down`/`rm`).

---

## 8. Миграции: expand / migrate / contract

1. **Проверка наличия:** `git diff --stat <a>..<b> -- packages/shared/prisma`.
   Пусто → миграций нет, шаг пропускается (не «на всякий случай»).
2. **Expand** — добавить колонку/таблицу так, чтобы старая версия кода работала
   (nullable или с дефолтом). Ничего не удаляем.
3. **Migrate** — выкатить код, который пишет и в старое, и в новое.
4. **Contract** — удалить старое **в следующем цикле**, после того как старый
   код больше не используется.
5. Миграции применяются entrypoint'ом контейнера `server`
   (`RUN_MIGRATIONS=1` по умолчанию); вручную `prisma migrate deploy` не
   запускается.
6. Перед деплоем с миграциями — бэкап (раздел 2E) обязателен.

---

## 9. Чек-лист приёмки после деплоя

| # | Проверка | Ожидаемо |
|---|---|---|
| 1 | `HEAD` на сервере | = хэш из этапа D |
| 2 | `docker inspect` | `running restarts=0` |
| 3 | `/health/ready` | `200` |
| 4 | `https://balloo.su` | `200`, вход работает |
| 5 | запросы из браузера | идут на `https://api.balloo.su/api/...` |
| 6 | консоль браузера | без новых ошибок |
| 7 | визуально старый код | DevTools → Application → Service Workers → Unregister + жёсткая перезагрузка |
| 8 | остальные `balloo-*` | тот же аптайм, что до деплоя |

Деплой считается успешным только при **выводе сервера + приёмке владельца**.
Без обоих — статус «не подтверждено» (`AGENTS.md` §5).

---

## 10. Связанные документы и тикеты

- `AGENTS.md` — «🚀 Команда «Деплой»» (§1–§7), «🚫 Запрет на выдумки».
- `KODA.md` §6 — параметры прода.
- Мета-тикет и атомы: `tickets/active/1796969400-deploy-system-blue-green.md`
  (карта), `1796992100`…`1796992111`.
- Рабочие команды батчей: `tickets/Done/from_MVP0.5/2026-12-11/1796970515-…` §6.
- `docs/10-operations-manual.md`, `docs/11-release-process.md`,
  `docs/00-master-build-guide.md`.