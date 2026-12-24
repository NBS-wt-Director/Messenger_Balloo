# Тикет 1798055700 — Корпоративные настройки группы (MVP1)

**Создан:** 24.12.2026 (выделен из подзадачи 12 тикета `1798026591`)
**Статус:** `[ ]`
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

- [ ] 1. Модели + миграция (аддитивная) + `pnpm db:migrate`.
- [ ] 2. Сервис + эндпоинты offices/showcase/chat-admins/advertising + routes.txt.
- [ ] 3. WS-события.
- [ ] 4. UI: вкладка «Корпоративные» — офисы (CRUD), витрина (CRUD), чаты
      (назначение админов), реклама (заказ).
- [ ] 5. Тесты: CRUD офисов/витрины, права, уникальность chat-admin.

## Критерии готовности

- `tsc --noEmit` exit 0; тесты 0 failed; миграция применена.
- UI: офис добавлен → виден в списке; витрина → товары видны.
