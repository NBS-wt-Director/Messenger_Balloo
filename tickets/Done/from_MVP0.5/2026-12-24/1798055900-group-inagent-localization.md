# Тикет 1798055900 — «Инагент»: локализация группы (MVP1)

**Создан:** 24.12.2026 (выделен из подзадачи 12 тикета `1798026591`)
**Статус:** `[ ]`
**Источник:** решение владельца 23.12.2026 (`РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §31, п.9):
«…«Инагент» — всё реализуем… (MVP1)». API-строка в `docs/04-api-websocket-spec.md`:
`POST /groups/:id/localization-requests` — заявка на локализацию («Инагент»).

## Цель

Отметка стран, где группа зарегистрирована как «иноагент» (по образцу
законодательства о персональных данных/иноагентах), + заявка на локализацию
контента.

## Макет-источник

`mockups/balloo-su/group-settings.html` Tab 4 «СМИ» → блок «🌍 Локализация —
Инагент» (чекбоксы стран: 🇷🇺 Россия, 🇺🇦 Украина, 🇱🇹 Литва, 🇵🇱 Польша,
🇱🇻 Латвия, 🇪🇪 Эстония); `mockups/data_schema.json` — заявка на локализацию.

## Проект

### Данные (только аддитивная миграция)

- `ChatLocalization`: id, chatId (FK chats cascade), country (`ru|ua|lt|pl|lv|ee`),
  isForeignAgent (Boolean), createdAt, updatedAt. `@@unique([chatId, country])`,
  `@@map("chat_localizations")`.
- `LocalizationRequest`: id, chatId, country, contact, message, status
  (`pending|accepted|rejected`), createdAt. `@@map("localization_requests")`.

### Эндпоинты (канон `/api/v1/groups/*`)

- `GET /:id/localizations` — отметки стран (owner/admin/moderator);
- `PUT /:id/localizations` — тело `{ countries: [{ country, isForeignAgent }] }`
  — upsert отметок;
- `POST /:id/localization-requests` — заявка на локализацию (публичная или для
  авторизованных — уточнить при реализации; по docs/04 — POST, MVP1).

### WS

- `group:localization_updated` (новое событие).

### UI

- `GroupSettingsScreen` вкладка «СМИ» → блок «Локализация — Инагент»: чекбоксы
  стран (как в макете), сохранение через PUT.

## Подзадачи

- [x] 1. Модели `ChatLocalization` + `LocalizationRequest` + миграция.
- [x] 2. Сервис + эндпоинты + routes.txt.
- [x] 3. WS-событие `group:localization_updated`.
- [x] 4. UI: блок «Локализация — Инагент» во вкладке «СМИ».
- [x] 5. Тесты: PUT отметок (upsert, уникальность), права, заявка.

## Ход выполнения (24.12.2026)

- `packages/shared/prisma/schema.prisma` — модели `ChatLocalization`
  (`@@unique([chatId, country])`) и `LocalizationRequest` + relations в `Chat`;
  миграция `20261224150000_chat_localization` (применена `prisma migrate deploy`).
- `packages/server/src/services/localizationService.ts` — `listLocalizations`
  (любой участник), `upsertLocalizations` (owner/admin/moderator, upsert по
  `chatId+country`), `createLocalizationRequest` (публичная, без авторизации).
  Уточнение из тикета: заявка на локализацию — **публичная**, как PR-заявки.
- `packages/server/src/controllers/localizationController.ts`,
  `routes/groups.ts` (GET/PUT `/:id/localizations`), `routes/publicGroups.ts`
  (`POST /api/groups/:id/localization-requests`, лимитеры 5/час и 20/сутки;
  общие `publicFormHourlyLimiter`/`publicFormDailyLimiter` в `rateLimit.ts`).
- `packages/server/src/ws/types.ts` — `WsGroupLocalizationUpdated`
  (`group:localization_updated`), добавлен в `WsOutgoingMessage`.
- `packages/web/src/services/api.ts` — `listLocalizations`, `updateLocalizations`.
- `GroupSettingsScreen.tsx` — вкладка «СМИ»: блок «🌍 Локализация — Инагент»
  (6 чекбоксов стран, сохранение PUT, загрузка при открытии вкладки).
- `scripts/server_routes.txt` — перегенерирован (`list-server-routes.cjs`).
- Тест сервера `group-localization.test.ts` (3); клиентский тест в
  `group-settings.test.tsx` (6 total, добавлен сценарий вкладки «СМИ»).

### Проверки

- `tsc --noEmit` (server, web) — exit 0.
- `jest group-localization.test.ts` — 3 passed.
- Полный прогон server jest — **85 suites / 1108 tests passed**.
- Полный прогон web vitest — **97 files / 767 tests passed**.
- `vite build` (web) — exit 0 (`✓ built in 9.01s`).

## Критерии готовности

- `tsc --noEmit` exit 0; тесты 0 failed; миграция применена.
- UI: отметка страны сохраняется и видна при повторном открытии.
