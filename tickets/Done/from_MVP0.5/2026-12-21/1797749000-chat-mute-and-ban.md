# Тикет 1797749000 — Мут участника + выдача ChatBan (сервер + UI)

**Создан:** 20.12.2026 10:43 (unix 1797749000)
**Статус:** выполнен 21.12.2026 (код + тесты зелёные; остался только шаг владельца —
деплой и браузерная приёмка, записано в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` раздел 21.12.2026)
**Источник запроса:** вопрос ассистента «мут + ChatBan» (меню участника в чате — заглушки «· позже»);
ответы владельца 20.12.2026: 1.0 «отдельная модель `ChatMute`», 1.1 права, 1.2 сроки, 1.3 бан, 1.4 уведомление — да.

## Цель

Дать админу чата реальные инструменты ограничения участника: **мут** (нельзя писать, в чате остаётся)
и **бан** (нельзя войти/писать, с отменой). Сейчас в схеме есть только `ChatBan` (без серверных
эндпоинтов — выдавать бан нечем), а `UserChat.muted` — это **локальный mute уведомлений**, не мут в чате.

## Решения владельца (20.12.2026)

| № | Вопрос | Решение |
|---|---|---|
| 1.0 | Механизм мута | **(б) отдельная модель `ChatMute`** — симметрично `ChatBan`: причина, кто выдал, срок |
| 1.1 | Кто выдаёт | owner/админы чата **и** модераторы с правом модерации участников (см. п.2 ниже — кода права) |
| 1.2 | Сроки мута | 10 мин / 1 час / 24 ч / неделя / месяц / 3 месяца / **до снятия**; дефолт — **1 час** |
| 1.3 | ChatBan | срок — **постоянный** (`expiresAt = null`), **с возможностью отмены** (разбан); показывать причину + кнопку **«Обжаловать»** |
| 1.4 | Уведомление | **да**: системное сообщение в чат «вы ограничены до …» (для бана — «вы заблокированы в этом чате» + причина) |

## Факты (проверено по коду 20.12.2026)

- `packages/shared/prisma/schema.prisma:842` — `ChatBan`: `chatId + userId + adminId + reason + expiresAt (BigInt?, null = permanent)`, `@@unique([chatId, userId])`, таблица `chat_bans`. **Серверных эндпоинтов нет.**
- `packages/shared/prisma/schema.prisma:446` — `UserChat.muted: Boolean` — локальный mute уведомлений (не трогать, семантика другая).
- Права чата (`packages/shared/src/constants/permissions.ts:29`): `reactions.manage, members.manage, roles.manage, messages.moderate, media.manage, settings.manage, bots.manage, export.manage`. **`users.moderate` в чате нет** — есть глобальный `users.manage` (узел «Админ»).

## Подзадачи

- [x] 1. **Право `members.moderate`** («Модерация участников») в `CHAT_ADMIN_MODULES` + подпись в `CHAT_ADMIN_MODULE_LABELS` + миграция/сид каталога.
  Обоснование: владелец ответил «users.moderate», но в пространстве чата такого кода нет; `members.manage` = состав участников (добавить/кик), а мут/бан — отдельное модерационное право, выдаётся owner'ом в «Права админов».
  **Уточнить у владельца**, если он имел в виду переиспользовать `members.manage` (правка = 1 строка в guard'е).
  Доказательство: `packages/shared/src/constants/permissions.ts` — `'members.moderate'` в `CHAT_ADMIN_MODULES` (строка 42) и подпись в `CHAT_ADMIN_MODULE_LABELS`; `DEFAULT_CHAT_PERMISSIONS.admin` в `reactionService.ts:482` включает `members.moderate`.
- [x] 2. **Модель `ChatMute`** + миграция (аддитивная): `id, chatId, userId, adminId, reason (Text?), mutedUntil (BigInt? — unix сек, null = до снятия), createdAt`; `@@unique([chatId, userId])`, `@@index([chatId])`, `@@index([userId])`, `@@map("chat_mutes")`; связи `chat/user/admin` (Cascade на chat/user, как у `ChatBan`).
  Доказательство: `schema.prisma` — модели `ChatMute` и `ChatBanAppeal`; `prisma/migrations/20261221000000_chat_mutes/migration.sql` — только `CREATE TABLE`/`CREATE INDEX`/`ALTER TABLE ... ADD CONSTRAINT` (аддитивно), миграция применена в тестовой БД (`prisma migrate status` → «Database schema is up to date!»).
- [x] 3. **Сервис ограничения** (`packages/server/src/services/`): `applyChatRestriction` / `liftChatRestriction` — единая точка для мута и бана; проверка прав через `hasChatPermission(chatId, userId, 'members.moderate')` либо owner/admin чата (паттерн `303eaf7`, guard `chat_admin_permissions`); запрет ограничивать owner'а и того, у кого право выше.
  Доказательство: `services/chatRestrictionService.ts` (650 строк): `assertCanRestrict` (право + SELF_RESTRICTION + CANNOT_RESTRICT_OWNER + TARGET_ROLE_HIGHER), `muteChatMember`, `unmuteChatMember`, `banChatMember`, `unbanChatMember`, `getChatRestrictionState`, `listChatRestrictions`, апелляции `submitChatBanAppeal`/`getChatBanAppealStatus`/`getMyChatBans`.
- [x] 4. **Эндпоинты**: `POST /api/chats/:chatId/members/:userId/mute` (`{duration?: '10m'|'1h'|'24h'|'7d'|'30d'|'90d'|'inf', reason?}`), `POST .../unmute`, `POST .../ban` (`{reason?}` — постоянный), `POST .../unban`, `GET .../restrictions` (список активных). Ответ — актуальное состояние участника.
  Доказательство: `routes/chats.ts:193-238` (6 маршрутов + `GET /api/chats/bans/me`, `POST|GET /api/chats/:id/ban-appeal`), `controllers/restrictionController.ts` (200 строк).
- [x] 5. **Проверка при отправке сообщения**: `messageService` отклоняет отправку забаненного (403 + код `CHAT_BANNED`) и замученного (403 + `CHAT_MUTED`, с `mutedUntil` в теле ошибки); бан также блокирует вход в чат и WS-подписку.
  Доказательство: правки `messageService.ts`, `chatService.ts`, `messageController.ts`, `chatController.ts`, `ws/handlers.ts` (git diff); тесты `chat-restrictions.test.ts`: «отправка 403 CHAT_MUTED с mutedUntil», «GET чата → 403 CHAT_BANNED с причиной, отправка 403 CHAT_BANNED».
- [x] 6. **Системное сообщение** (п.1.4): при выдаче — в чат сообщение типа `system` («вы ограничены до …» / «вы заблокированы в этом чате: <причина>»), при снятии — «ограничение снято».
  Доказательство: `postSystemMessage` в `chatRestrictionService.ts`; тест «системное сообщение в чат при муте и при снятии (ответ 1.4)» — зелёный.
- [x] 7. **UI web** (`packages/web`): в меню участника ( ChatViewScreen / список участников) вместо заглушек — «Мут» (шторка сроков из п.1.2, дефолт 1 час) и «Заблокировать» с подтверждением и полем причины; снятие — тем же меню; индикатор «🔇 до 12:34» / «⛔ заблокирован» в списке участников.
  Доказательство: `components/chat/ChatInfoPanel.tsx` (+334 строки: `CHAT_MUTE_DURATION_OPTIONS`, `muteIndicatorLabel`, меню модерации/модалки), `screens/chat/ChatViewScreen.tsx` (+87), `services/api.ts` (+57); `pnpm --filter @balloo/web build` → exit 0.
- [x] 8. **Экран «Вы заблокированы в этом чате»** с причиной и кнопкой **«Обжаловать»** (переиспользовать паттерн бан-апелляции `2965cc5`: `/api/bans/me`, `/api/bans/appeal`; для чатового бана — `chatBans`-апелляция админам чата).
  Доказательство: `components/chat/ChatBanScreen.tsx` (170 строк), подключён в `ChatViewScreen.tsx:362,920` при `CHAT_BANNED`; тест «апелляция на чатовый бан: POST /ban-appeal → 201; повторно → 409; GET возвращает статус» — зелёный.
- [~] 9. **i18n**: строки во всех 20 языках (без хардкода — `tickets/deferred/1795679146`).
  Остаток: переводы — отложенный долг `tickets/deferred/1795679146` (триггер «начало работы над MVP1»); экраны web хардкодят русский, как остальной UI (ChatHeader и др.). До наступления триггера не начинается.
- [x] 10. **Тесты** (jest, server): мут блокирует отправку и снимается по сроку; бан блокирует вход и отменяется; права — модератор без `members.moderate` получает 403; owner'а ограничить нельзя.
  Доказательство: `src/__tests__/chat-restrictions.test.ts` — 8 тестов; прогон 21.12.2026: `jest --runInBand` → **79 suites / 1070 tests passed, 0 failed** (включая 8 новых).
- [~] 11. **Приёмка владельца**: браузерная проверка (mute → отправка блокируется → снятие; бан → «Заблокированы» + «Обжаловать»).
  Остаток: шаг владельца — деплой (API → миграция `chat_mutes`/`chat_ban_appeals`, затем web) + браузерная приёмка; записано в `tickets/active/with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел «Закрыто кодом, ждёт только владельца — 21.12.2026», строка 1.

## Критерии готовности

- `pnpm --filter @balloo/server exec tsc --noEmit` и `--filter @balloo/web` — exit 0.
- `pnpm test:server` — 0 failed (новые тесты п.10 зелёные).
- `pnpm build:web` — exit 0.
- Миграция аддитивная (только `CREATE TABLE`/`ADD COLUMN`), проверено `git diff --stat <a>..<b> -- packages/shared/prisma`.
- Приёмка владельца ✅ (иначе статус «не подтверждено»).

## Проблемы и решения

- `UserChat.muted` **не переиспользовать**: это локальный mute уведомлений, иначе получим две несвязанные сущности с одним именем.
- Мут и бан разделены (п.1.0 «б»), хотя таблицы симметричны: общая логика — в одном сервисе (п.3), чтобы не дублировать guard'ы.
- Бан постоянный (п.1.3) → в UI обязателен явный путь отмены (разбан админом + «Обжаловать»), иначе участник теряет чат навсегда без объяснений.
- **21.12.2026: падение `unban` → 404 в `chat-restrictions.test.ts`.** Причина:
  `banChatMember` удаляет запись `userChat` (забаненный не состоит в чате), а
  `unbanChatMember` вызывал `assertCanRestrict → hasChatPermission`, который по
  отсутствующей записи `userChat` возвращал `false` → middleware
  `requireChatAdminPermission('members.moderate')` отдавал 403, а сервис —
  ошибку. Исправление: в `unbanChatMember` право проверяется напрямую через
  `hasChatPermission(chatId, adminId, 'members.moderate')` (owner проходит
  всегда; правила owner/самости для разбана неприменимы). После правки тест
  зелёный, полный прогон сервера — 79 suites / 1070 tests, 0 failed.

## Результат

Проверки 21.12.2026 (рабочее дерево с правками тикета):

```
$ pnpm --filter @balloo/server exec tsc --noEmit     → exit 0
$ pnpm --filter @balloo/web exec tsc --noEmit        → exit 0
$ pnpm --filter @balloo/web build                    → ✓ built in 8.94s, exit 0
$ pnpm --filter @balloo/server exec jest --runInBand
  Test Suites: 79 passed, 79 total
  Tests:       1070 passed, 1070 total
  (в т.ч. src/__tests__/chat-restrictions.test.ts — 8 passed)
$ pnpm --filter @balloo/shared exec prisma migrate status
  → Database schema is up to date! (миграция 20261221000000_chat_mutes применена)
```

Изменённые/новые файлы: `packages/shared/prisma/schema.prisma` (+53),
`packages/shared/prisma/migrations/20261221000000_chat_mutes/migration.sql`,
`packages/shared/src/constants/permissions.ts` (+7),
`packages/server/src/services/chatRestrictionService.ts` (новый, 650),
`packages/server/src/controllers/restrictionController.ts` (новый, 200),
`packages/server/src/routes/chats.ts` (+68),
`packages/server/src/services/{messageService,chatService,reactionService}.ts`,
`packages/server/src/controllers/{messageController,chatController}.ts`,
`packages/server/src/ws/handlers.ts`,
`packages/server/src/__tests__/chat-restrictions.test.ts` (новый, 276),
`packages/web/src/components/chat/ChatInfoPanel.tsx` (+334),
`packages/web/src/components/chat/ChatBanScreen.tsx` (новый, 170),
`packages/web/src/screens/chat/ChatViewScreen.tsx` (+87),
`packages/web/src/services/api.ts` (+57).

Осталось: шаг владельца (деплой + браузерная приёмка) — записан в
`tickets/active/with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел «Закрыто кодом, ждёт
только владельца — 21.12.2026», строка 1. Переводы (п.9) — отложенный долг
`deferred/1795679146` (триггер «начало работы над MVP1»).