# Тикет 1797603512 — Админка: 7 модулей прав `admin_permissions`

**Создан:** 18.12.2026 19:20 (unix 1797603512)
**Статус:** реализация готова (ожидает приёмки владельца и деплоя)
**Источник запроса:** ответ 22 «а» — список модулей согласован — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

В `admin_permissions` добавлены 7 модулей; выдаёт только `superadmin`.

## Подзадачи

- [x] 1. Модули: `chats.read`, `chats.moderate`, `stories.moderate`, `calls.read`, `payments.read`, `invites.read`, `devices.read`.
      Доказательство: `packages/shared/src/constants/permissions.ts` — все 7 кодов в `ADMIN_MODULES` + подписи в `ADMIN_MODULE_LABELS`; `pnpm --filter @balloo/shared exec tsc --noEmit` → exit 0.
- [x] 2. Миграция (аддитивная) в `packages/shared/prisma/migrations` + сид модулей.
      Доказательство: `migrations/20261219000000_admin_permission_modules/migration.sql` — новая таблица-каталог `admin_permission_modules` + сид всех 15 модулей (`INSERT 0 15` в транзакции с ROLLBACK, БД не изменена); модель `AdminPermissionModule` в `schema.prisma`; сид-функция в `seed.ts`/`seed.js` (идемпотентный upsert по `code`); `prisma generate` → клиент содержит модель (24 совпадения `adminPermissionModule`).
- [~] 3. Сервер: middleware проверки модуля на админских эндпоинтах (403 без модуля).
      Готово: generic-middleware `requireAdminPermission(code)` (`middleware/permissions.ts`) проверяет ЛЮБОЙ код из 7 новых — superadmin обходит проверку (`hasAdminPermission`), admin — только с выданным кодом, иначе 403 `permission_required`; юнит-тест `__tests__/permissions-middleware.test.ts` — 7/7 passed (superadmin — 200; admin без модуля — 403).
      Не выполнено (вне объёма тикета): отдельных админских эндпоинтов под новые модули в репозитории ЕЩЁ НЕТ — разделы «Чаты/Истории/Звонки/Платежи/Приглашения/Устройства» создаются тикетами `1797603516` и `1797603520`, они навесят `requireAdminPermission('<код>')` в стиле `routes/admin.ts` (реакции). Добавлена заметка в шапку `middleware/permissions.ts`.
- [x] 4. UI `web-admin`: экран «Права админов» — чекбоксы 7 модулей у superadmin; у admin — «вам доступен …» + заглушка.
      Доказательство: `AdminPermissionsScreen.tsx` рендерит чекбоксы по списку `modules` из `GET /api/admin/permissions` — сервер теперь отдаёт все 15 кодов (каталог БД → фолбэк `ADMIN_MODULES`), 7 новых появляются автоматически с подписями из `ADMIN_MODULE_LABELS`; ветка admin («Вам доступен» + заглушка «Выдача прав — только суперадминистратору») уже была. `tsc --noEmit` → exit 0, `pnpm --filter @balloo/web-admin build` → exit 0. Браузерная приёмка — владельцу.

## Критерии готовности

- Миграция аддитивная: `git diff --stat <a>..<b> -- packages/shared/prisma` показывает только новые файлы.
- Тесты server: superadmin выдаёт модуль — 200; admin без модуля — 403. jest 0 failed.
- `pnpm --filter @balloo/web-admin build` — exit 0.

## Проблемы и решения

1. **Эндпоинтов под новые модули в репозитории нет.** Разделы «Чаты/Истории/
   Звонки/Платежи/Приглашения/Устройства» — предмет тикетов `1797603516` и
   `1797603520` (они ссылаются на модули этого тикета). Решение: middleware
   `requireAdminPermission(code)` generic и уже проверяет новые коды; в шапку
   `middleware/permissions.ts` добавлена заметка, что разделы навесят его в
   стиле `routes/admin.ts` (реакции). Подзадача 3 помечена `[~]`.
2. **Модули хранятся в двух местах:** константа `ADMIN_MODULES` (источник прав
   для рантайма/выдачи) и каталог `admin_permission_modules` (сид миграции,
   постоянное хранилище списка, прецедент `info_seed_tables`). Решение:
   `GET /api/admin/permissions` отдаёт коды из каталога, при пустом каталоге/
   отсутствующей таблице — фолбэк на константу (локальная тестовая БД без новой
   миграции работает корректно).
3. **Полный прогон серверных тестов** (~337 с, 72 сюиты) прерывался на уровне
   терминала; решён записью вывода в файл — итог: 72 passed / 985 passed / 0 failed.

## Результат

**Сделано (19.12.2026):**

- `packages/shared/src/constants/permissions.ts` — 7 новых кодов в
  `ADMIN_MODULES` (итого 15) + подписи в `ADMIN_MODULE_LABELS`.
- `packages/shared/prisma/migrations/20261219000000_admin_permission_modules/migration.sql` —
  аддитивная: `CREATE TABLE admin_permission_modules` + `CREATE INDEX` + сид
  всех 15 модулей (`ON CONFLICT DO NOTHING`). Проверена в транзакции с
  ROLLBACK: `CREATE TABLE / CREATE INDEX / INSERT 0 15 / ROLLBACK`, exit 0;
  таблица в БД не осталась (миграции не применялись — по правилам).
- `packages/shared/prisma/schema.prisma` — модель `AdminPermissionModule`
  (+ комментарий к `AdminPermission`); `prisma generate` выполнен.
- `packages/shared/prisma/seed.ts` + `seed.js` — `seedAdminPermissionModules()`
  (идемпотентный upsert по `code`, вызов в `main()`); `node --check seed.js` OK.
- `packages/server/src/controllers/reactionController.ts` — `listModuleCodes()`:
  список модулей для UI из каталога БД с фолбэком на `ADMIN_MODULES`.
- `packages/server/src/middleware/permissions.ts` — заметка в шапке (новые
  модули проходят через `requireAdminPermission`; superadmin обходит проверку).
- `packages/server/src/__tests__/permissions-middleware.test.ts` — НОВЫЙ
  юнит-тест (мок `@prisma/client`, без БД/HTTP): 401 без пользователя;
  superadmin — 200 по всем 7 модулям без DB-lookup; admin с модулем — 200;
  admin без модуля (нет строки / пустой список / чужие коды) — 403
  `permission_required`; обычный user — 403.
- `packages/web-admin/src/screens/AdminPermissionsScreen.tsx` — комментарий
  (чекбоксы рендерятся из ответа API, 7 новых появляются автоматически).

**Проверки (последовательно):**

- `pnpm --filter @balloo/shared exec tsc --noEmit` → exit 0; `build` → exit 0.
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/web-admin exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/server exec jest permissions-middleware` →
  7 passed / 7 total.
- `pnpm --filter @balloo/server test` (весь набор, jest --runInBand) →
  **Test Suites: 72 passed, 72 total; Tests: 985 passed, 985 total; 0 failed**,
  exit 0 (~337 с).
- `pnpm --filter @balloo/web-admin build` → exit 0 (критерий готовности).

**Осталось владельцу:**

1. Приёмка в браузере: `admin.balloo.su` → «Права администраторов» — у
   superadmin чекбоксы всех 15 модулей (7 новых с подписями), у admin —
   «Вам доступен …» + заглушка; выдача нового модуля admin и проверка 403/200
   на эндпоинте раздела (после появления эндпоинтов в `1797603516`/`1797603520`).
2. Прод-команды (батч деплоя): миграция применится автоматически при старте
   `server`-контейнера (`prisma migrate deploy`, `RUN_MIGRATIONS=1`); при
   необходимости — `pnpm db:seed` (сид идемпотентен). Web-деплой — по схеме
   `web-assets` → `web` (KODA.md §6).
3. Закоммитить изменения (git-операции ассистентом не выполнялись).
