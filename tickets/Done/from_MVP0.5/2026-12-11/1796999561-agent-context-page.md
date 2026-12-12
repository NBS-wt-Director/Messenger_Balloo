# Тикет 1796999561 — контекстная страница для агентов (api.balloo.su/agent-context)

**Создан:** 11.12.2026 (unix 1796999561)
**Статус: ЗАКРЫТ 12.12.2026.** Деплой подтверждён серверным выводом владельца
(батчи C–G одним блоком): `HEAD=3975218`, `balloo-server Up (healthy)`,
`ENV_LEN=65`, файл в контейнере 19 310 байт, **`200 text/plain` с ключом /
`401` без ключа / `401` ключ в URL**. Ключ сгенерирован (`openssl rand -hex 32`),
вписан в `.env.production` на сервере (`TOKEN_LINES=1`), в git не попал.
Блок для агентов — `владельцу.md` §12.2.
**Источник запроса:** чат владельца 11.12.2026 («Тикет-источник: контекстная страница для агентов»)

## Цель

Закрытая по ключу страница на `api.balloo.su` с «паспортом проекта» — описанием,
необходимым и достаточным для работы агентов по запросам владельца: конвенции,
система тикетов, структура монорепо, роли, стандарт доказательств.

Требования: агенту легко открыть (`curl` + заголовок), человеку вручную/случайно —
сложно, содержимое — без единого секрета.

**Решения владельца (11.12.2026, не пересматривать):**

- поддомен — **существующий** `api.balloo.su` (отдельный поддомен отложен;
  новый DNS не создавать, зоны не трогать);
- доступ — ключ **только заголовком** `Authorization: Bearer <ключ>`, не в URL;
- содержимое — документ-паспорт в репозитории (без секретов по определению),
  отдаётся как есть: без сборки HTML, без редактора, без правки через HTTP.

## Найденные факты (замеры)

| Факт | Проверка |
| --- | --- |
| Маршруты собираются в `packages/server/src/routes/index.ts`, монтирование на `/` из `packages/server/src/app.ts:166` | `read_file` обоих файлов |
| `api.balloo.su` целиком проксируется на `127.0.0.1:3100` (`location /` в блоке `api.balloo.su`) | `docker/prod/nginx/balloo-docker.conf:37-46` |
| Образец закрытого маршрута с timing-safe сравнением — `/api/service/*` (`X-Service-Key`, `SERVICE_API_KEY`, пусто → 404) | `packages/server/src/middleware/serviceAuth.ts`, `config/env.ts:97` |
| `.dockerignore` исключает `docs` и `*.md` → документ из `docs/` в образ не попадёт без правки ignore/Dockerfile | `.dockerignore:7,9` |
| У сервиса `server` **нет** `env_file`: в контейнер попадают только переменные из `environment:` compose | `docker/prod/docker-compose.local.yml:140-186`, комментарий 172-176 |
| `docker/prod/.env.production` **отслеживается git'ом** (известный хвост безопасности, `владельцу.md` §1) → реальный ключ в него не пишем | `git ls-files` + `grep env` |
| `app.set('trust proxy', 1)` — `req.ip` = реальный IP клиента за nginx | `packages/server/src/app.ts:35` |
| Глобальный лимитер 3000/15мин уже накрывает любой путь; `skip` в тестах — по `NODE_ENV=test` | `middleware/rateLimit.ts:46-57, 206-209` |

## Подзадачи

- [x] 1. Точка подключения: маршрут `GET /agent-context` в `packages/server/src/routes/` (отдаёт `docs/agent-context.md`, `text/plain; charset=utf-8`), без внешних зависимостей — `packages/server/src/routes/agentContext.ts`, монтирование `routes/index.ts:112`
- [x] 2. Авторизация: `AGENT_CONTEXT_TOKEN` в `config/env.ts:99-104` (пустой дефолт = маршрут выключен, 404), `middleware/agentContextAuth.ts` с `crypto.timingSafeEqual`, 401 без деталей; ключ только из `Authorization: Bearer`, query-ключ не принимается
- [x] 3. Анти-сканеры/анти-кэш: `Cache-Control: no-store`, `X-Robots-Tag: noindex` (ставятся до проверок, есть и на 401/404); ссылок на маршрут в публичных узлах нет (grep); лимит 30 req/min/IP — express-rate-limit в маршруте + `limit_req` в `docker/prod/nginx/balloo-docker.conf`
- [x] 4. Документ-паспорт `docs/agent-context.md` (19 310 байт): цель, MVP0.5/MVP1/v2 по seed, карта монорепо, тикеты (§4.1–4.7), правила сессии (§5), роли (§6), запреты деплоя — ссылкой на `AGENTS.md` §4 (§7)
- [x] 5. Отдача в контейнере: `.dockerignore` (`docs/*` + `!docs/agent-context.md`), `COPY docs/agent-context.md` в `docker/Dockerfile.server`; доказано сборкой контекста (19 310 байт в образе)
- [x] 6. Тесты маршрута `packages/server/src/__tests__/agent-context.test.ts`: 9 тестов — 200 / 401 без ключа / 401 неверный той же длины / 401 неверный другой длины / 401 ключ в query / 401 не-Bearer / ключ не в ответе / 404 при выключенном ключе / content-type + нет `max-age`
- [x] 7. Инструкция владельцу: `владельцу.md` §12 (генерация, куда вписать, доступ, ротация) + строка в очереди §2 п.6; проброс env в `docker/prod/docker-compose.local.yml:169-173`; шаблон `.env.production.example`
- [x] 8. Проверки: `tsc --noEmit` exit 0, `tsc` (build) exit 0, полный набор `@balloo/server` exit 0, grep паспорта по списку запретов — 0 совпадений

## Критерии готовности

- Маршрут отвечает только с ключом в заголовке; без ключа — 401.
- Ключ не в git, не в дефолтах кода, не в URL, не в логах ответа.
- Паспорт содержит конвенции и ноль секретов (проверка grep'ом — в «Результате»).
- Тесты маршрута зелёные; `tsc --noEmit` exit 0; полный тест `@balloo/server` зелёный.
- Инструкция владельцу дописана.

## Проблемы и решения (если возникли)

- **Деплой.** Внедрение — обычная разработка и локальная проверка. Вывод на прод —
  только в рамках ближайшего разрешённого деплой-батча: в этой сессии команды
  «Деплой» нет → тикет закрывается с пометкой «ожидает деплоя» и остаётся в
  `active/` до батча. `AGENT_CONTEXT_TOKEN` на проде выставляет владелец до/в
  момент батча.

## Результат

**Статус: закрыт, задеплоен и подтверждён на проде 12.12.2026 (`HEAD=3975218`).**

### 0. Проверки этапа A (11.12.2026, перед пушем)

```text
$ pnpm test      # все пакеты монорепо, последовательно
TEST_EXIT=0      # server 956, web 629 (79 файлов), shared — зелёные

$ pnpm build     # tsc-проверка типов всех пакетов
BUILD_EXIT=0
```

### 1. Типы и сборка

```text
$ pnpm --filter @balloo/server exec tsc --noEmit
TSC_EXIT=0

$ pnpm --filter @balloo/server build        # tsc с declaration emit
BUILD_EXIT=0
$ node -e "...paths.agentContextDoc..."
exists= true bytes= 19310
```

Первый `build` падал `TS2742` (выведенный тип `router` не именуется при declaration
emit) — исправлено `Router() as import('express').Router`, как в `routes/index.ts:40`.

### 2. Тесты маршрута (9/9) и полный набор сервера

```text
$ pnpm --filter @balloo/server exec jest src/__tests__/agent-context.test.ts --runInBand
  ✓ 200 с верным ключом в заголовке, документ отдаётся как text/plain
  ✓ анти-кэш и анти-индексация: no-store без max-age, X-Robots-Tag: noindex
  ✓ 401 без ключа, ответ без деталей
  ✓ 401 с неверным ключом той же длины (timing-safe сравнение)
  ✓ 401 с неверным ключом другой длины (сравнение длин до timingSafeEqual)
  ✓ 401 при ключе в query-параметре (ключ в URL не принимается)
  ✓ 401, если Authorization не Bearer (ключ вне заголовка Bearer)
  ✓ ключ не попадает в тело ответа и в заголовки
  ✓ 404 при выключенном маршруте: ключ пуст или короче 32 символов
Tests: 9 passed, 9 total
```

Покрытие нового middleware (`--coverage --collectCoverageFrom='src/middleware/agentContextAuth.ts'`):

```text
 agentContextAuth.ts |     100 |      100 |     100 |     100 |
```

Полный набор `@balloo/server`:

```text
$ pnpm --filter @balloo/server test
TEST_EXIT=0
Test Suites: 69 passed, 69 total
Tests:       956 passed, 956 total
Time:        303.86 s
```

`scripts/server_routes.txt` обновлён самим `dump-routes.test.ts` (+`GET /agent-context`) —
ожидаемый артефакт набора, не ручная правка.

### 3. Ключ не в git и не в URL

```text
$ grep -rn "AGENT_CONTEXT_TOKEN" .env.production docker/prod/.env.production
(пусто; ENV_FILES_CLEAN=1)
```

- В коде только `z.string().optional().default('')` — пусто = маршрут выключен (404).
- В `.env.production.example` — пустой плейсхолдер с комментарием.
- В `docker/prod/.env.production` (отслеживается git'ом, известный хвост из
  `владельцу.md` §1) переменную **не добавляли** — значение вписывает владелец на
  сервере.
- Ключ читается только из `Authorization: Bearer`; `?key=`/`?token=` → 401 (тесты).
- В ответе и заголовках ключа нет (тест «ключ не попадает в тело ответа и в заголовки»).

### 4. Паспорт: ноль секретов (grep по списку запретов)

```text
$ cd docs && grep -nE "188\.73|balloo123|postgresql://|redis://|/data/|o8eryuhtin|chiv2607|lev224838|POSTGRES_PASSWORD|POSTGRES_USER|MINIO_|JWT_[A-Z_]*SECRET|VAPID_[A-Z_]*KEY|SERVICE_API_KEY=|AGENT_CONTEXT_TOKEN=[^ ]|:3100|:8090|:8091|:8092|127\.0\.0\.1|aedgar|cfr_balloo|password|пароль|secret|секрет|token=|Bearer [A-Za-z0-9]{8,}" agent-context.md
GREP_EXIT=1 (совпадений нет)
```

Содержимое: цель и MVP0.5/MVP1/v2 по seed, стек и команды, карта монорепо, система
тикетов (active/Done/deferred/with_lord, правило решений владельца, тип DBG,
шаблон, жизненный цикл, стандарт «Результат», коммиты), правила сессии, роли
(владелец/исполнитель/сабагенты), деплой — ссылкой на `AGENTS.md` «Команда
«Деплой»» §4, «что читать первым», порядок обновления страницы.

### 5. Отдача из образа (docs/ → контейнер)

`.dockerignore`: `docs` → `docs/*` + `!docs/agent-context.md`; `Dockerfile.server`
(prod-стадия): `COPY docs/agent-context.md docs/agent-context.md`. Проверка
реального контекста сборки:

```text
$ docker build -f /tmp/ctxcheck.Dockerfile -t balloo-ctxcheck .   # FROM busybox; COPY docs/agent-context.md
$ docker run --rm balloo-ctxcheck wc -c /check/agent-context.md
19310 /check/agent-context.md
```

Путь из `dist/config/paths.js` = `<корень>/docs/agent-context.md`; в контейнере
`__dirname` = `/app/packages/server/dist/config` → `/app/docs/agent-context.md`,
куда и кладёт файл `COPY`.

### 6. Нет индексируемых ссылок на маршрут

```text
$ grep -rn "agent-context" packages/ docker/ scripts/ --include=*.ts --include=*.tsx --include=*.html --include=*.conf --include=*.yml
… только server-код, тесты, compose и nginx; в web/web-admin/ui/HTML-страницах — 0 совпадений
```

### 7. Rate limit

- Приложение: `agentContextLimiter` — 30 запросов/мин на клиента (`getClientId`:
  IP за `trust proxy=1`), `skip` в `NODE_ENV=test`.
- nginx (в репозитории, применяется владельцем): `limit_req_zone … rate=30r/m`
  в контексте `http{}` + `location = /agent-context` c `limit_req burst=10 nodelay`,
  `limit_req_status 429`. Точное совпадение пути — остальные маршруты API не
  затрагиваются. На хосте **не применено** (SSH у исполнителя нет): шаг в
  `владельцу.md` §12.4; `nginx -t` на сервере — за владельцем.

### 8. Деплой на прод (12.12.2026, подтверждено серверным выводом)

Один блок C–G выполнен владельцем на сервере:

```text
HEAD=3975218; docs/agent-context.md 19310 байт
balloo/server:rollback-20261211 = ea18f25931da (тег отката)
TOKEN_LINES=1 (AGENT_CONTEXT_TOKEN в .env.production, бэкап сделан)
build server: OK (COPY docs/agent-context.md в образе, stage-1 12/18)
balloo-server Up 25 seconds (healthy)
/app/docs/agent-context.md = 19310 байт; ENV_LEN=65
С_КЛЮЧОМ=200 text/plain; charset=utf-8
БЕЗ_КЛЮЧА=401
КЛЮЧ_В_URL=401
тело: «# Balloo — паспорт проекта для агентов»
```

nginx-блок на хосте (опционально, §12.4) — не переносился; лимит 30/мин
действует на уровне приложения.

Файл перенесён в `tickets/Done/from_MVP0.5/2026-12-11/`.
