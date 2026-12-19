# Тикет 1797603513 — Админка: единая схема прав чата (админ чата — всё в своём чате)

**Создан:** 18.12.2026 19:20 (unix 1797603513)
**Статус:** `[x]` серверная часть + UI-кнопки модерации выполнены 20.12.2026 (автопилот `1797663801`); ждёт браузерной приёмки владельца → перенос по правилу мета-тикета
**Источник запроса:** ответы 23 и 26 «а» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель

Схема «админ чата управляет своим чатом» (как реакции) распространена на модерацию: админ чата может всё в рамках своего чата; глобальный админ — только вне чата (предупреждения — тикет `1797603514`).

## Подзадачи

- [x] 1. Инвентаризация действий админа чата: удаление сообщения, мут участника, закрепление, набор реакций, выдача ролей admin/moderator, блокировка чата/группы/канала (`ChatBan`) — список с флагами «есть/нет». **Список подтверждён владельцем 19.12.2026 (ответ 23.7 «а» — весь).**
  Инвентаризация 20.12.2026 (код → модуль `chat_admin_permissions`):
  | Действие | Модуль | Было | Стало |
  |---|---|---|---|
  | Удаление сообщения (`messageService.deleteMessage`) | `messages.moderate` | роль owner/admin/moderator | единый guard |
  | Закрепление (`messageService.pinMessage`) | `messages.moderate` | роль owner/admin/moderator | единый guard |
  | Набор реакций (`routes/chats.ts` reactions.*) | `reactions.manage` | guard уже был (1797324754) | без изменений |
  | Выдача ролей admin/moderator (`updateMemberRole`/`removeAdmin`/`updateAdminRole`) | `roles.manage` | роль owner/admin | единый guard |
  | Добавление/удаление участника (`addMember`/`removeMember`) | `members.manage` | роль owner/admin/moderator | единый guard |
  | Invite-ссылки (`createInviteLink`) | `members.manage` | роль owner/admin/moderator | единый guard |
  | Настройки чата (`updateChat`/`updateChatSettings`) | `settings.manage` | роль owner/admin | единый guard |
  | Удаление чата (`deleteChat`) | — | только owner | без изменений (destructive, вне списка 23.7) |
  | **Мут участника** | — | **НЕТ эндпоинта** | не реализовано (кандидат в тикет) |
  | **Блокировка чата/группы/канала (`ChatBan`)** | — | **модель есть, эндпоинта выдачи НЕТ** | не реализовано (кандидат в тикет) |
- [x] 2. Сервер: единый guard по `chat_admin_permissions` для всех действий в чате.
  Все действия из таблицы (кроме `deleteChat` — owner-only) проходят через
  `hasChatPermission(chatId, userId, code)` (`services/reactionService.ts`):
  owner — всегда; роль admin/moderator — дефолтный набор роли (`DEFAULT_CHAT_PERMISSIONS`);
  явная запись `chat_admin_permissions` — точный набор ( granular-решение owner
  важнее дефолта роли). Файлы: `services/chatService.ts`, `controllers/chatController.ts`,
  `services/messageService.ts`.
- [x] 3. Глобальный админ НЕ имеет прав внутри чужого чата (кроме случаев по жалобе — тикет `1797603515`). **Подтверждено 19.12.2026 (ответ 23.8 «в»): глобальный админ только читает по жалобе, без записи; плюс — кнопка «отправить уведомление от лица поддержки администратору чата» (тикет `1797603514`).**
  `hasChatPermission` требует участника `UserChat` — глобальный админ (`admin_permissions`)
  без участия в чате получает 403 на все действия (тест «глобальный админ в чужом
  чате без основания → 403»). Чтение по жалобе — отдельный контур `chats.moderate`
  (тик. `1797603515`, коммит `64fcc3a`/`d251f41`).
- [x] 4. UI: кнопки модерации в чате видны только админам этого чата.
  Реализовано 20.12.2026 (web): `ChatViewScreen` при открытии чата запрашивает
  права участника (`GET /api/chats/:id/reactions` → `myPermissions`) и ставит
  `canModerate = myPermissions.includes('messages.moderate')`; `MessageBubble`
  при `canModerate` на ЧУЖИХ сообщениях показывает 📌 «Закрепить»
  (`POST /api/messages/:id/pin`, новый клиент `api.pinMessage`) и 🗑 «Удалить»
  (существующий `handleDelete`). После пина в сторе гасятся предыдущие `pinned`
  (серверная семантика: новый пин снимает старый). Обычные участники кнопок не
  видят (право не выдаётся ролью `member`).
  **Отдельно (кандидат в тикет, вне п.4):** мут участника и выдача `ChatBan` —
  серверных эндпоинтов нет (см. «Проблемы и решения»).

## Критерии готовности

- Тесты server: действие админа чата в своём чате — 200; в чужом чате — 403; глобальный админ в чужом чате без основания — 403. jest 0 failed.
- `pnpm --filter @balloo/server exec tsc --noEmit` — exit 0.

## Проблемы и решения

- Мут участника и выдача `ChatBan` на сервере отсутствуют (модель `ChatBan` есть,
  эндпоинтов нет) — в инвентаризации зафиксировано «НЕТ»; реализация — кандидат
  в отдельный тикет (в очередь автопилота не бралась: в подзадачах тикета её нет).
- `deleteChat` оставлен owner-only: удаление чата — деструктивное действие, в
  списке 23.7 его нет.

## Результат

**Серверная часть выполнена 20.12.2026 (автопилот `1797663801`).**

Доказательства:

```text
$ pnpm --filter @balloo/server exec tsc --noEmit   → exit 0
$ pnpm --filter @balloo/server exec jest --runInBand src/__tests__/chat-rights-unified.test.ts
  → 7 passed (админ своего чата 200; granular-запись без модуля 403; модератор
    messages.moderate: удаление/закрепление 200, addMember 403; рядовой участник 403;
    глобальный админ в чужом чате 403; owner-регресс 200; roles.manage 200/403)
$ pnpm --filter @balloo/server exec jest --runInBand chats chat-settings-writer messages \
    chat-invite-contacts message-forward permissions-middleware direct-chat channels
  → 8 suites, 112 passed (регрессий нет)
$ ... invites-link-flow chat-export admin-warnings → 3 suites, 24 passed
```

**UI-часть (п.4) выполнена 20.12.2026 (автопилот `1797663801`):**

Файлы: `packages/web/src/screens/chat/ChatViewScreen.tsx` (canModerate из
`myPermissions`, `handlePin`), `packages/web/src/components/chat/MessageBubble.tsx`
(📌/🗑 на чужих сообщениях при `canModerate`), `MessageListVirtual.tsx` (проброс
пропсов), `services/api.ts` (`pinMessage`), `store/chatStore.ts` (`pinned?`).

```text
$ pnpm --filter @balloo/web exec tsc --noEmit   → exit 0 (TSC_OK)
$ pnpm --filter @balloo/web test                → 91 files, 724 passed (724)
$ pnpm --filter @balloo/web exec vite build     → ✓ built in 10.47s
```

Остаток владельцу: браузерная приёмка (админ чата видит 📌/🗑 на чужих
сообщениях; рядовой участник — не видит). Мут и ChatBan-выдача — кандидат в
отдельный тикет (серверных эндпоинтов нет).
