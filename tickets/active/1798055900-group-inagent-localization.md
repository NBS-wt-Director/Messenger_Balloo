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

- [ ] 1. Модели `ChatLocalization` + `LocalizationRequest` + миграция.
- [ ] 2. Сервис + эндпоинты + routes.txt.
- [ ] 3. WS-событие `group:localization_updated`.
- [ ] 4. UI: блок «Локализация — Инагент» во вкладке «СМИ».
- [ ] 5. Тесты: PUT отметок (upsert, уникальность), права, заявка.

## Критерии готовности

- `tsc --noEmit` exit 0; тесты 0 failed; миграция применена.
- UI: отметка страны сохраняется и видна при повторном открытии.
