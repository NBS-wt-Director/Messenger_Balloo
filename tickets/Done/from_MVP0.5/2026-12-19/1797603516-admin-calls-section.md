# Тикет 1797603516 — Админка: раздел «Звонки» — факты + метрики

**Создан:** 18.12.2026 19:20 (unix 1797603516)
**Статус:** реализовано, ожидает деплоя и браузерной приёмки владельца
**Источник запроса:** ответ 24 «б» — факты + метрики качества/неудач — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

Раздел «Звонки» в `admin.balloo.su`: факты (кто, когда, длительность, пропущен) + метрики качества/неудач. Записи звонков нет (MVP2, ответ 40).

## Подзадачи

- [x] 1. Сервер: `GET /api/admin/calls` — список звонков (фильтры: период, статус, участник) + агрегаты (успех/неудача, средняя длительность).
- [x] 2. Право: модуль `calls.read` (тикет `1797603512`) — `requireAdminPermission('calls.read')` в `routes/admin.ts`.
- [x] 3. UI: экран «Звонки» в web-admin (таблица + сводка метрик).
- [x] 4. Тесты server: `src/__tests__/admin-calls.test.ts` (403 без модуля, 200 у superadmin, фильтры, агрегаты).

## Критерии готовности

- Тесты server: список и агрегаты на реальных данных; без модуля — 403.
- `pnpm --filter @balloo/web-admin build` — exit 0.
- Ручная проверка: раздел показывает звонки из `1797603501`.

## Проблемы и решения

- Агрегаты считаются по всей выборке (не по странице таблицы): `listAdminCalls`
  тянет `select: { status, startedAt, endedAt }` отдельным запросом. Prisma не умеет
  `avg(endedAt - startedAt)` (BigInt-выражение), поэтому среднее считается в JS
  чистой функцией `computeCallStats` — её же покрывают юнит-тесты.
- `successRate` считается по завершённым попыткам (ответившие / все завершённые),
  `ringing` не учитывается: звонок ещё идёт и портить метрику не должен.
- Классы `admin-page/admin-table/admin-stats-bar` из старых экранов в CSS не
  определены — новый экран сделан в стиле `ReactionsScreen`/`AdminBugReportsScreen`
  (`card`, `table`, `chip`, `btn` + inline-стили).

## Результат

**Сервер** (`GET /api/admin/calls`, право `calls.read`):

- `packages/server/src/services/callService.ts` — `listAdminCalls()` (фильтры
  `period` = day|week|month|year|all, `status`, `type`, `participantId`, `page`/`limit`),
  `computeCallStats()`, `callDurationSec()`, типы `AdminCallDto`/`CallStats`;
  агрегаты фильтруются той же выборкой, что и таблица.
- `packages/server/src/controllers/callController.ts` — `adminListCallsCtrl`.
- `packages/server/src/routes/admin.ts` — маршрут
  `router.get('/calls', authRequired, adminOnly, requireAdminPermission('calls.read'), …)`
  (прецедент — реакции, `reactions.manage`).

Ответ: `{ calls, stats, pagination, filters }`; `stats` = total, byStatus (все 7 статусов),
answered/missed/declined/cancelled/failed/ringing, successRate %, avgDurationSec,
totalDurationSec.

**UI** (`admin.balloo.su`, пункт «📞 Звонки» в блоке «Система», маршрут `/calls`):

- `packages/web-admin/src/screens/CallsScreen.tsx` — сводка метрик (всего, успешных %,
  пропущено, отклонено/отменено/сбой, средняя длительность) + таблица (участники, чат,
  тип, статус, когда, длительность) + фильтры (период, статус, тип, ID участника)
  и пагинация.
- `packages/web-admin/src/api.ts` — `adminApi.listCalls()` + типы `AdminCall`/`CallStats`/
  `AdminCallsResponse`.
- `packages/web-admin/src/App.tsx` — lazy-маршрут `calls` (именованный экспорт, как
  требует роутер).
- `packages/web-admin/src/screens/AdminLayout.tsx` — пункт меню и breadcrumb.

**Тест** `packages/server/src/__tests__/admin-calls.test.ts` (тестовая БД `balloo`,
как в `admin.test.ts`/`calls.test.ts`): 401 без авторизации; 403 обычному пользователю;
403 `permission_required`/`calls.read` админу без модуля; 200 админу с `calls.read`;
200 superadmin со списком и метриками (2 завершённых 60 с + 120 с и 1 пропущенный →
`successRate 66.7`, `avgDurationSec 90`); фильтры по статусу и периоду; два юнит-теста
`computeCallStats`.

**Проверки (вывод):**

```text
pnpm --filter @balloo/server exec tsc --noEmit        → server tsc exit=0
pnpm --filter @balloo/web-admin exec tsc --noEmit     → web-admin tsc exit=0
pnpm --filter @balloo/server exec jest admin-calls --runInBand
  PASS src/__tests__/admin-calls.test.ts (7.127 s) — Tests: 9 passed, 9 total
pnpm --filter @balloo/server exec jest calls admin --runInBand
  PASS calls / admin / admin-controller-depth / admin-calls — Tests: 71 passed, 71 total
pnpm --filter @balloo/web-admin build                 → ✓ built in 3.50s
  dist/assets/CallsScreen-CIOzG26V.js  6.78 kB
pnpm --filter @balloo/web-admin exec vitest run       → Test Files 5 passed, Tests 40 passed
```

**Осталось владельцу:**

1. Деплой батчами: сначала API (`server`), затем web-узел `web-nodes` (правка в
   `packages/web-admin`) — две стадии сборки, `BUILD_TAG` в обеих командах.
2. Выдать себе/админам модуль `calls.read` («Права админов»), иначе раздел вернёт 403.
3. Браузерная приёмка `admin.balloo.su/#/calls`: видны звонки из `1797603501`,
   метрики сходятся с таблицей, фильтры работают.
