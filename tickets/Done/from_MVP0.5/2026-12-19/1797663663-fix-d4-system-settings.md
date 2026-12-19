# Тикет 1797663663 — D-4: «Настройки системы» — реальные данные вместо моков

**Создан:** 19.12.2026 12:20 (unix 1797663663)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** ответ 57 (D-4 «а» — подключить к реальным данным) — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §9 от 19.12.2026.

## Цель

Экран «Настройки системы» (`admin.balloo.su`) показывает реальные данные: версия приложения, БД, Prisma, окружение — вместо захардкоженного `1.0.0` / `5.0`.

## Подзадачи

- [x] 1. Сервер: `GET /api/admin/system` — `controllers/adminController.ts: getSystemInfo` (версия из `packages/server/package.json`, версия `@prisma/client`, `database: 'postgresql'`, `NODE_ENV`, версия Node, аптайм/дата старта). Маршрут: `routes/admin.ts:131` (`authRequired, adminOnly`). Список маршрутов `scripts/server_routes.txt` дополнен.
- [x] 2. `SystemSettingsScreen`: `adminApi.getSystemInfo()` (`web-admin/src/api.ts`, тип `SystemInfo`) вместо хардкода `1.0.0` / `Prisma 5.0`; при ошибке — сообщение + кнопка «Повторить» (тот же паттерн, что в тикете `1797603511`).
- [x] 3. Значения берутся из пакетов на сервере (`packages/server/package.json`, `@prisma/client/package.json`) — расхождение невозможно по построению; фактические цифры видны на экране после деплоя.

## Критерии готовности

- [x] `pnpm --filter @balloo/web-admin build` — exit 0; `pnpm --filter @balloo/server exec tsc --noEmit` — exit 0.
- [~] Ручная проверка (версия ≠ `1.0.0`, Prisma ≠ `5.0`) — приёмка владельца после деплоя.

## Проблемы и решения

—

## Результат
- `pnpm --filter @balloo/server exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web-admin exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web-admin test` → 5 файлов / 40 тестов passed
- `pnpm --filter @balloo/web-admin build` → `✓ built in 3.27s`, `dist/assets/index-BDFJyi4f.js`
- `node scripts/list-server-routes.cjs | grep admin/system` → `GET /api/admin/system`

> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен; остаток —
> только ручная приёмка в браузере. Задача в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1);
> перенос в `tickets/Done/from_MVP0.5/2026-12-19/`.
