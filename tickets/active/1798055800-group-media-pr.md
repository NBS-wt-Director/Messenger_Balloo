# Тикет 1798055800 — PR-заявки СМИ (MVP1)

**Создан:** 24.12.2026 (выделен из подзадачи 12 тикета `1798026591`)
**Статус:** `[ ]`
**Источник:** решение владельца 23.12.2026 (`РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §31, п.9): «PR-заявки СМИ — всё реализуем… (MVP1)».

## Цель

Входящие PR-заявки от СМИ/журналистов в группу типа «СМИ»: список заявок
(ожидает/принята/отклонена), ответ («Ответить» — письмо/сообщение) и отклонение.

## Макет-источник

`mockups/balloo-su/group-settings.html` Tab 4 «СМИ» → блок «📨 PR-заявки
(входящие)» (карточки: тема, от кого, дата, статус, кнопки «Ответить»/«Отклонить»);
MD: `mockups/balloo-su/group-settings.md`.

## Проект

### Данные (только аддитивная миграция)

- `MediaPrRequest`: id, groupId (FK chats cascade), fromName, fromContact
  (email/телефон), subject, message, status (`pending|accepted|rejected`),
  respondedById?, respondedAt?, createdAt. `@@index([groupId, status])`,
  `@@map("media_pr_requests")`.
- Отправка заявки: публичный эндпоинт `POST /api/groups/:id/pr-request` (без
  авторизации — СМИ не авторизованы; rate-limit как на других публичных формах).

### Эндпоинты (канон `/api/v1/groups/*`)

- `GET /:id/pr-requests` — список (owner/admin/moderator группы);
- `POST /:id/pr-requests/:reqId/accept` — принять (статус + уведомление автору);
- `POST /:id/pr-requests/:reqId/reject` — отклонить.

### WS

- `group:pr_request_received` (новое событие, добавить в `ws/types.ts`).

### UI

- `GroupSettingsScreen` вкладка «СМИ» → блок PR-заявок: список с кнопками
  «Ответить» (открывает модалку с текстом ответа → notification/email) и
  «Отклонить».

## Подзадачи

- [ ] 1. Модель `MediaPrRequest` + миграция + публичный `POST /:id/pr-request`.
- [ ] 2. Сервис + эндпоинты списка/принятия/отклонения + routes.txt.
- [ ] 3. WS-событие `group:pr_request_received`.
- [ ] 4. UI: блок PR-заявок во вкладке «СМИ».
- [ ] 5. Тесты: публичная отправка (201), права на список/ответ, статусы.

## Критерии готовности

- `tsc --noEmit` exit 0; тесты 0 failed; миграция применена.
- UI: заявка из публичной формы видна админу группы, accept/reject меняет статус.
