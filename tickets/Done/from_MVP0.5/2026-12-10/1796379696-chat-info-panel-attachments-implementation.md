# Тикет 1796379696 — Чаты (реализация 1796296946): правая панель, кликабельное название, скрепка=вложения чата

**Статус:** закрыт — задеплоен `bc76079` (04.12.2026, тик. `1796394006`), принят
вместе с MVP0.5 08.12.2026. Перенесён в `tickets/Done/from_MVP0.5/2026-12-10/`
(10.12.2026) — в `active/` висел ошибочно.

**Создан:** 04.12.2026 15:21 (unix 1796379696)
**Источник:** владелец — «приступи к `1796296946`» после приёмки деплоя `ff9d21a`.
**Родительский тикет:** `1796296946` (требование + ответы Q1–Q6, реализация не начиналась).
**Связано:** `1796027870` A (окно подробностей вложения), `1795677071` (не-файловые вложения),
`1795369071` (ссылки-приглашения), `1792160011` (InviteLink.groupIds).

---

## 0. Разведка: что есть в коде (факты, а не предположения)

### Модель данных

| Сущность | Файл:строка | Существенное |
| --- | --- | --- |
| `ChatType` | `schema.prisma:40` | `direct \| group \| channel` — трёх типов групп нет, это `groupType` |
| `Chat.groupType` | `:368` | `String?` — `ordinary \| public \| media \| corporate` (**не enum**) |
| `UserChat.role` | `:398` | `String @default("member")` — `owner, admin, moderator, member` = **ровно 4 подрольи Q2** |
| `MessageAttachment` | `:471` | `type String`, `data Json?`, `url`, поля Attachment; **связь только к сообщению**, к чату — через `message.chatId` |
| `MessageType` | `:85` | `text image file voice video poll system quiz list_active list_passive personali` — **типа «приглашение» нет** |
| `InviteLink` | `:554` | есть `groupIds Json?` (массив групп, тик. 1792160011), `ttlType permanent`, `InviteAcceptance` (`:584`) |
| `ChatSettings` | `:416` | `allowMessages/allowMedia/allowPolls/allowStories/requiredApprove` |
| `PinnedMessage`, `ChatBan`, `Draft`, `Call` | — | существуют |
| `User.avatarUrl` | `:132` | `String? VarChar(500)`; **флага источника аватара нет**, фотоальбома нет |

### Права (сервер)

- `chatService.ts:30` `getUserRoleInChat(userId, chatId)` — роль из `user_chats`.
- `:38` `canManageMembers(role)` = `['owner','admin','moderator']`; `:42` `canDeleteChat(role)` = `owner`.
- `addMember` (`:568`) — полная проверка: участник ли, может ли управлять, существует ли, **дубликат**, **бан** (`chatBans`). Готов к переиспользованию.
- `getChats` (`:204`) отдаёт клиенту `role: m.role`, `memberIds`, `memberCount`, `inviteCode`, `settings`, `lastMessage` — **фильтр «где я админ» возможен на клиенте без нового эндпоинта**.
- `getChatInfo` (`:391`) отдаёт `members: { user: { id, username, avatarUrl } }` — **без `displayName`, без роли, без пагинации**.
- `getChatAttachments` (`messageService.ts:939`) — `ATTACHMENT_TAB_TYPES` (`:929`): `media=[image,video]`, `audio=[voice]`, `files=[file]`, **`links=[]`, `polls=[]`** (комментарий: «ссылки в content, опросы — тип сообщения»). `take: 200`, `orderBy createdAt desc`, `assertChatMember` (IDOR-защита есть).

### Клиент (web)

| Что | Где | Состояние |
| --- | --- | --- |
| Шапка чата, кнопки 📎 📞 📹 ⋮ | `chat/ChatHeader.tsx:142-161` | работает |
| Название чата | `ChatHeader.tsx:122-130` | **не кликабельно** (голый текст) |
| Меню чата (6 пунктов) | `ChatHeader.tsx:92-99` | 📎/📌/🔇/📦 — работают; **📤 Экспорт в PDF** и **🚫 Заблокировать** = `console.log` в `ChatViewScreen.tsx:635-636` (заглушки) |
| Клик по ⋮ | `ChatViewScreen.tsx:631` `onMenu={() => setShowInfo(!showInfo)}` | открывает **и dropdown, и правую панель** одновременно |
| Правая панель | `chat/ChatInfoPanel.tsx` (306 стр.) | рендерится в `:745` **без `members` и без `onMemberClick`** → блок «Участники» (`:180`) не показывается никогда; 4 кнопки (`:278-301`) **без onClick** — декорация; вложений нет |
| Панель прикрепления | `chat/AttachmentPanel.tsx` | 📎 в шапке открывает её (`setAttachmentPanelOpen`) — это «прикрепить новое», НЕ «вложения чата» |
| Экран вложений чата | `screens/chat-attachments/ChatAttachmentsScreen.tsx`, роут `/chats/:chatId/attachments` (`router/index.tsx:439`) | **существует, но ссылок на него ноль** — в приложение попасть нельзя |
| Окно подробностей вложения | `chat/AttachmentDetailsModal.tsx`, `api.getAttachmentDetails` (`api.ts:438`) | готово (тик. 1796027870 A) |
| Настройки группы | `screens/groups/GroupSettingsScreen.tsx` | 8 табов (Основное/Участники/Роли/Шаблоны/СМИ/Корпоративные/Экспорт/Удалить), но **участники и название захардкожены** (`:51-70`: ivan/anna/sergey, «Моя группа», `join/abc123`); запись есть: `updateGroup`, `removeMember` |
| Профили | роуты `/profile` (`:508`), публичный профиль (`:516`) | есть |

### Макеты (KODA.md: источник правды)

- `mockups/balloo-su/chats.md:72` описывает меню чата как «закрепить, заглушить, архив, экспорт PDF, блокировка» = текущий код. **Правой панели, «Пригласить в группы», «Открыть профиль», пагинации участников в макетах нет** (проверено grep по всем `mockups/`).
- `mockups/balloo-su/chat-attachments.html` + `mockups/mobile/chat-attachments.html` — экран вложений чата есть (5 табов).

→ По KODA.md перед вёрсткой новых экранов нужен макет; расхождение фиксирую в §4, а не «делаю как в коде».

---

## 1. Функция → узел → ситуация → экран (порядок по KODA.md §5)

**Функция:** правая панель чата становится настоящим «паспортом» чата, а меню чата — точкой входа во все операции с чатом.

**Узел:** чат (`ChatViewScreen` + `ChatHeader` + `ChatInfoPanel`).

**Ситуация:** пользователь в переписке хочет понять, с кем он, кто ещё в чате, что обсуждали во вложениях — не листая историю.

**Экраны:**
1. правая панель (справа в окне чата) — инфо + участники (пагинация 20) + последние вложения;
2. клик по названию в шапке → она же (открывает/закрывает панель);
3. клик по имени p2p-собеседника в панели → `/profile` собеседника (Q1: профиль **из инфо**, а не вместо неё);
4. 📎 в меню чата → `/chats/:id/attachments` (Требование 2) вместо панели прикрепления.

---

## 2. Что сделал в этом тикете (блок 1 из 3)

- [x] S1. `getChatInfo` — расширен `members`: `displayName`, `role`, `accountStatus` + `limit/offset` пагинация; `getChats` теперь отдаёт `description`; контроллер принимает `membersLimit`/`membersOffset`.
- [x] S2. `ChatInfoPanel`: заголовок-название кликабелен; участники **реальные** с пагинацией «…» по 20; блок «Последние вложения» (5 шт, клик → `AttachmentDetailsModal`); для `direct` — ссылка на профиль собеседника; 4 декоративные кнопки подключены к реальным действиям (pin/mute/archive); «Заблокировать» убран.
- [x] S3. `ChatViewScreen`: передаёт `chat` + загружает участников; **разведён** клик по ⋮ (только dropdown) и клик по названию (правая панель).
- [x] S4. Скрепка в меню чата → переход на `/chats/:chatId/attachments`; 📎 в шапке остаётся панелью прикрепления.
- [x] S5. Сервер: `ATTACHMENT_TAB_TYPES` — `links` и `polls` наполнены; `type=all` объединяет все типы; ссылки извлекаются из `content` (`ILIKE` + regex).
- [x] S6. Тесты + проверки: `tsc --noEmit` web/server exit 0, `vitest` web 531/531 passed, `jest` server 871/871 passed, `vite build` exit 0.

**Не входит (блок 2):** Требование 3.2 «Пригласить в группы» (нужен новый `MessageType` + вложение-приглашение + миграция), Требование 3.3 подменю администратора по подрольи, Требование 3.4 «Поиск сообщений».
**Не входит (блок 3):** Требование 5 (OAuth-аватар при каждом входе) — правка `oauthLogin` + `getMailruUser`, сервер, отдельный тикет; фотоальбом — MVP4.

---

## 3. Критерии готовности блока 1

- [x] Клик по названию чата открывает правую панель; повторный клик/крестик закрывают.
- [x] В панели видны реальные участники (не ivan/anna/sergey) с ролью и статусом; >20 → кнопка «…» догружает по 20.
- [x] В p2p из панели открывается профиль собеседника.
- [x] В панели видны последние вложения, клик открывает окно подробностей (ссылки открывают URL напрямую).
- [x] 📎 в меню чата ведёт на экран вложений чата; там показываются и файлы, и опросы/квизы/списки, и ссылки.
- [x] Desktop-раскладка чата не поехала; тесты зелёные; `vite build` exit 0.

---

## 4. Расхождение с макетами (синхронизировано)

`mockups/balloo-su/chats.md:72` — обновлены: пункт меню «Вложения чата» → «Прикреплённые вложения», добавлена правая панель (инфо/участники/вложения), клик по названию.

`mockups/balloo-su/chats.html` — обновлены: 📎 в шапке → `openAttachmentsPanel()` (не `chat-attachments.html`), название кликабельно (`toggleInfoPanel()`), в меню «Прикреплённые вложения» → `chat-attachments.html`, добавлена разметка правой панели.

`mockups/balloo-su/chat-attachments.md` — добавлен таб «📋 Все», уточнён источник открытия (только меню чата), заполнены секции «Ссылки» (парсинг из content) и «Опросы» (question/title из payload).

---

## 5. Риски

1. `getChatInfo` используется `chatStore` — расширение `members` может задеть `ChatList`/`addChat`; проверю типы.
2. Пагинация участников без миграции = `limit/offset` в существующем запросе; если участников тысячи — один запрос на догрузку, это приемлемо (Q: «догружает следующие 20»).
3. Ссылки как отдельный тип вложений — их нет в `message_attachments`; выборка по `content` сообщения может быть дорогой. Если серверный `ILIKE` по content просядет — сделаю таб «Ссылки» через отдельный lightweight-запрос и зафиксирую в тикете.

---

## 6. Найдено и исправлено (не по плану, но критично)

| Дефект | Файл | Что исправлено |
|---|---|---|
| Описание группы не показывалось в правой панели | `chatService.ts:getChats` | Добавлен `description: chat.description ?? null` в ответ |
| `PUT /api/chats/:id` не обновлял description | `chatService.ts:updateChat` | `updateData.description` + `description` в return |
| P2P в панели показывало «Чат» вместо имени собеседника | `ChatInfoPanel.tsx` | `displayName = chat.name \|\| chat.peer?.displayName \|\| chat.peer?.username \|\| 'Чат'` |
| Подпись опроса/квиза в превью вложений = пустая | `ChatInfoPanel.tsx` + `ChatViewScreen.tsx` | Пропущен `data` в `ChatInfoAttachment` и `infoAttachments` map |
| Кнопка «🚫 Заблокировать» оставалась декоративной | `ChatInfoPanel.tsx` | Убрана до отдельного тикета (нужен эндпоинт блокировки + бан) |

---

## 7. Результаты проверок (S6)

| Уровень | Команда | Результат |
|---|---|---|
| 1. Синтаксис | `tsc --noEmit` server | exit 0 |
| 1. Синтаксис | `tsc --noEmit` web | exit 0 |
| 2. Логика | `pnpm test:server` | 871 passed (58 suites), 0 failed |
| 2. Логика | `pnpm test:web` | 531 passed (64 suites), 0 failed |
| 3. Сборка | `pnpm build:web` | exit 0, 8.17s |
