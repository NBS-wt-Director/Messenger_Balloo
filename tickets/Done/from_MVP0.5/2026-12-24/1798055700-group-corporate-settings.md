# Тикет 1798055700 — Корпоративные настройки группы (MVP1)

**Создан:** 24.12.2026 (выделен из подзадачи 12 тикета `1798026591`)
**Статус:** `[x]` — выполнено 24.12.2026 (модели + миграция + API + WS + вкладка «Корпоративные» + тесты)
**Источник:** решение владельца 23.12.2026 (`РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §31, п.9): «корпоративные настройки (офисы/витрина/чаты/реклама) — всё реализуем в настройках и в использовании; создаём API и таблицы (MVP1)».

## Цель

Корпоративная группа: офисы (адрес + расписание), витрина товаров/услуг,
чаты клиентов/сотрудников (назначение админов), реклама, доп. чаты.

## Макет-источник

`mockups/balloo-su/group-settings.html` Tab 5 «Корпоративные» + модалки
`modal-corporate-settings`, `modal-add-office`, `modal-add-product`,
`modal-add-chat`; MD: `mockups/balloo-su/group-settings.md` (API-секции
showcase/schedule/client-chat-admins/employee-chat-admins/advertising/additional-chats).

## Проект

### Данные (только аддитивная миграция)
- `CorporateOffice`: id, chatId (FK cascade), name, address, scheduleWeekdays
  (VarChar, напр. «09:00-18:00»), scheduleWeekend, position, createdAt.
- `CorporateShowcaseItem`: id, chatId, title, description, type (`product|service`),
  fileUrl?, isActive (Boolean default true), position, createdAt.
- `CorporateChatAdmin`: id, chatId, targetChatId (FK chats cascade), kind
  (`client|employee`), adminUserId (FK users cascade), createdAt.
  `@@unique([chatId, targetChatId, adminUserId])`.
- Реклама: `AdvertisingOrder` (id, chatId, advertiserContact, message, status
  `pending|accepted|rejected`, createdAt) — заказ рекламы у платформы.

### Эндпоинты (канон `/api/v1/groups/*`)
- `GET/POST /:id/offices`, `PATCH/DELETE /:id/offices/:officeId`;
- `GET/POST /:id/showcase`, `PATCH/DELETE /:id/showcase/:itemId`;
- `GET /:id/additional-chats`, `PATCH /:id/client-chat-admins`,
  `PATCH /:id/employee-chat-admins`;
- `POST /:id/advertising` — заказ рекламы; `GET /:id/advertising` — список.

### WS
- `group:showcase_updated`, `group:schedule_updated`, `group:chat_admin_changed`
  (уже объявлены в MD макета).

### UI
- `GroupSettingsScreen` вкладка «Корпоративные»: сейчас кнопки «Открыть витрину»/
  «Добавить офис» ведут в окно-заглушку MVP3 (`showMvp3`) — заменить на реальные
  списки + модалки добавления/редактирования (по макету).

## Подзадачи

- [x] 1. Модели + миграция (аддитивная) + `pnpm db:migrate`.
  `CorporateOffice`, `CorporateShowcaseItem`, `CorporateChatAdmin`, `AdvertisingOrder`;
  миграция `20261224130000_corporate_settings` применена (таблицы проверены `\dt`).
- [x] 2. Сервис + эндпоинты offices/showcase/chat-admins/advertising + routes.txt.
  `services/corporateService.ts` + `controllers/corporateController.ts`; маршруты —
  `routes/groups.ts` (`/api/v1/groups/:id/offices|schedule|showcase|additional-chats|
  client-chat-admins|employee-chat-admins|advertising`); `scripts/server_routes.txt`
  перегенерирован (`dump-routes`).
  Права: CRUD офисов/витрины/чатов — owner/admin/moderator; реклама — owner/admin;
  списки — любой участник.
- [x] 3. WS-события: `group:schedule_updated` (офисы), `group:showcase_updated`
  (витрина), `group:chat_admin_changed` (назначение/снятие админа).
- [x] 4. UI: вкладка «Корпоративные» — офисы (CRUD + расписание), витрина (CRUD +
  «Скрыть/Показать»), чаты (назначение/снятие админов: тип чата + целевая группа +
  участник), реклама (заказ + список со статусом). Заглушки MVP3 (`showMvp3`) убраны
  с этой вкладки.
- [x] 5. Тесты: CRUD офисов/витрины, права, уникальность chat-admin, реклама,
  межгрупповая изоляция — `src/__tests__/group-corporate.test.ts` (6 тестов).

## Критерии готовности

- `tsc --noEmit` exit 0; тесты 0 failed; миграция применена.
- UI: офис добавлен → виден в списке; витрина → товары видны.

## Результат (24.12.2026)

Доказательства:

- `pnpm db:migrate` → `20261224130000_corporate_settings` применена; `\dt corporate_*`
  и `\dt advertising_orders` — 4 таблицы созданы.
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/server exec jest --runInBand src/__tests__/group-corporate.test.ts`
  → **6 passed, 0 failed**.
- Полный прогон `pnpm --filter @balloo/server exec jest --runInBand` →
  **83 suites / 1100 tests passed, 0 failed**.
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0; `vitest run` →
  **97 files / 766 tests passed**; `vite build` → exit 0.

### Расхождения с MD-макетом (зафиксированы)

- MD макета описывает `GET/POST/PATCH/DELETE /:id/schedule*`; в коде канон —
  `/:id/offices*`, а `/schedule` сделан алиасом (GET/POST/DELETE → те же обработчики).
  `PATCH /:id/schedule` (массовое обновление расписания) не реализован — правка
  отдельного офиса идёт через `PATCH /:id/offices/:officeId`.
- «Привязка к отделу» и «Корпоративные правила» из макета Tab 5 в MVP1 не сделаны:
  отдельной модели нет, правила группы уже покрываются `ChatSettings.rulesText`
  (тик. `1798026591`, ответ 14). Если нужно отдельно — отдельный тикет.
