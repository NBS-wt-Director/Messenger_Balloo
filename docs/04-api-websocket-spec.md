# AI-Agent: API & WebSocket Specification

> Этот документ — спецификация для генерации API Routes (Next.js) и WebSocket-событий (Native Node.js WebSocket).

## Версионирование
- Версия в URL: `/api/v1/...`
- Обратная совместимость на соседние версии и через одну.
- **Единое API для всех узлов** — все узлы экосистемы (balloo.su, admin.balloo.su, command.balloo.su, features.balloo.su, history.balloo.su, download.balloo.su, docs.balloo.su, blog.balloo.su) используют одно и то же API. Различия только в правах доступа (RBAC) и контексте узла.

> **Факт на 2026-10-11 (тикет 1791375458):** реальные маршруты сервера смонтированы
> **без** сегмента `/v1` — `packages/server/src/routes/index.ts` монтирует всё как
> `/api/...` (`/api/auth`, `/api/support`, `/api/tasks`, …). Префикс `/api/v1` в
> заголовках разделов этого документа — историческая спека, не факт кода; полный
> список фактических маршрутов: `node scripts/list-server-routes.cjs` (**208** на
> HEAD `7284403`). Ревизия каждого раздела спеки против 208 маршрутов — отдельная
> задача, здесь добавлен только раздел Support.

### Origin API (Вариант C, тикет №0 мультитикета поддоменов, 2026-09-20)

- **Единая точка API — `https://api.balloo.su`** (REST + WS + OAuth-колбэки). Маршруты
  сервера смонтированы с префиксом `/api/...` (`routes/index.ts`), поэтому клиент меняет
  только origin: `VITE_API_URL=https://api.balloo.su`, а `/api/...` дописывает сам.
  Итоговые URL: `https://api.balloo.su/api/auth/...` (префикс `/api/` осознанно оставлен).
- **WS**: клиент строит `API_BASE.replace('http','ws') + '/ws/'` ⇒ `wss://api.balloo.su/ws/`.
- **Контракт env (сервер):**
  - `VITE_API_URL` — origin API для запекания в бандль фронтенда (build-time).
  - `APP_URL` — публичный origin **фронтенда** (один URL, не список): возврат после OAuth,
    ссылки писем (verify/reset), возврат платежей. Отделён от `CORS_ORIGIN`.
  - `CORS_ORIGIN` — **разрешительный список** origin'ов через запятую (все поддомены),
    только для `cors`-middleware (`credentials:true`) и CSP `connectSrc`. Без `*` с credentials.
- **OAuth redirect_uri** (env `*_REDIRECT_URI`) и Callback URL в панелях Яндекс/VK/Mail.ru —
  на api-домене: `https://api.balloo.su/api/auth/oauth/yandex-callback`,
  `…/vk/callback`, `…/mailru/callback`. После смены домена панели перенастраиваются
  один раз (действие владельца).
- **Совместимость:** на переходный период сохранён compat-прокси `/api/` и `/ws/` на
  `balloo.su` (старые кэшированные бандли, desktop/mobile до перевода env). Удаление —
  отдельным батчем после приёмки.

## Документация
- Swagger/OpenAPI 3.0 — автогенерация из аннотаций Next.js API Routes.
- Отдельный сервис `docApi` доступен по адресу `balloo.su/api/docs`.

---

## REST API (Next.js API Routes)

### Auth (`/api/v1/auth`)

| Method | Path | Описание |
|--------|------|----------|
| POST | `/auth/register` | Регистрация по email + собственная капча |
| POST | `/auth/verify-email` | Подтверждение email по 6-значному коду |
| POST | `/auth/resend-code` | Повторная отправка кода (не чаще 1 раза в 60 сек) |
| GET | `/auth/captcha` | Получение изображения капчи (серверная генерация) |
| POST | `/auth/captcha/verify` | Проверка кода капчи |
| POST | `/auth/avatar/auto` | Генерация автоаватара (из имени, случайный градиент) |
| POST | `/auth/avatar/upload` | Загрузка своей аватарки (PNG/JPEG/SVG) |
| POST | `/auth/login` | Вход по email |
| GET | `/auth/oauth/:provider` | Начало OAuth (P21, 2026-09-18): 302 на authorize URL провайдера (yandex, vk, mailru — настроены по env `*_CLIENT_ID/SECRET/REDIRECT_URI`); провайдер не настроен (rambler, max) → 302 на `/#/login?oauth_error=not_configured&provider=<name>` |
| GET | `/auth/oauth/yandex-callback` | Callback Яндекс: обмен code → профиль → httpOnly cookie → 302 на `/#/chat` |
| GET | `/auth/oauth/vk/callback` | Callback VK (oauth.vk.com, scope=email): обмен code → user_id+email → cookie → 302 на `/#/chat` |
| GET | `/auth/oauth/mailru/callback` | Callback Mail.ru (connect.mail.ru): обмен code → userinfo → cookie → 302 на `/#/chat` |
| POST | `/auth/oauth/:provider` | OAuth вход: фронтенд сам получил данные провайдера и шлёт providerId/email/username на бэкенд (мобильные клиенты) |
| POST | `/auth/logout` | Выход |
| POST | `/auth/refresh` | Обновление JWT (refresh token) |
| GET | `/auth/session` | Текущая сессия + список устройств |
| DELETE | `/auth/session/:deviceId` | Удалить сессию устройства |
| POST | `/auth/yandex-disk/link` | Привязка Yandex Disk (OAuth) |
| DELETE | `/auth/yandex-disk/unlink` | Отвязка Yandex Disk |
| POST | `/auth/password-reset/request` | Запрос сброса пароля (email → token) |
| POST | `/auth/password-reset/confirm` | Подтверждение сброса (token + new password) |
| POST | `/auth/email-verify/send` | Повторная отправка письма подтверждения email |
| GET | `/auth/email-verify/:token` | Подтверждение email по токену из письма |
| POST | `/auth/2fa/send-code` | Отправить код входа (13 цифр) — push на доверенное устройство или email |
| POST | `/auth/2fa/verify` | Подтвердить вход кодом (13 цифр из push/email), TOTP или backup-кодом |

**Код входа (тик. 1795101593, 20.11.2026):** `POST /auth/2fa/send-code` принимает
`{ email }` и отправляет **13-значный** код: если у пользователя есть browser-push
подписка — push'ом на доверенное устройство, иначе письмом на email. Код хранится
в Redis (`login-code:<userId>`, TTL 300 сек) в виде `sha256(userId:code)`, не более
5 попыток, одноразовый. `POST /auth/2fa/verify` принимает `{ email, code }` и
проверяет 13-значный код **первым**; TOTP и backup-коды остаются фолбэком.
Неизвестный email → `200` без отправки (анти-enumeration). Без Redis → `503`.

### Devices (`/api/v1/devices`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/devices` | Список устройств с активными сессиями |
| GET | `/devices/:id` | Детали устройства + сессии |
| PATCH | `/devices/:id` | Переименовать устройство |
| DELETE | `/devices/:id` | Удалить устройство (завершить все сессии) |
| DELETE | `/sessions/:id` | Остановить конкретную сессию |
| DELETE | `/sessions` | Завершить все другие сессии (кроме текущей) |
| GET | `/sessions/:id` | Детали сессии (token, IP, WS, push) |
| POST | `/devices/pair-token` | Генерация QR-токена привязки (TTL 60 сек) |
| POST | `/devices/pair/confirm` | Подтверждение привязки (оба устройства) |
| GET | `/devices/pair/:token/status` | Статус привязки (pending/confirmed/expired) |

**Реализация pair-token (2026-09-20):** токен — 48 hex-символов (`crypto.randomBytes(24)`), хранится в Redis (`pair:<token>`, TTL 60 сек; после подтверждения TTL продлевается до 120 сек — окно выдачи). `POST /pair/confirm` требует авторизации (подтверждает устройство, где пользователь уже вошёл) и создаёт запись `Device`. Токены авторизации **не отдаются в body**: при `confirmed` сервер ставит httpOnly auth-cookie прямо в ответе `GET /pair/:token/status` и удаляет код — он одноразовый. Без Redis эндпоинты отвечают `503`. WS-события `device:pair:*` — v2 (REST-опрос статуса покрывает поток).

### Accounts (`/api/v1/accounts`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/accounts` | Список подключённых аккаунтов на устройстве |
| POST | `/accounts/switch` | Переключение активного аккаунта |
| POST | `/accounts/add` | Добавление аккаунта (login flow, новый JWT) |
| DELETE | `/accounts/:id` | Отключение аккаунта (сессия удаляется, данные остаются) |
| PATCH | `/accounts/:id/notifications` | Вкл/выкл уведомлений для аккаунта |
| GET | `/accounts/:id/stats` | Статистика аккаунта (чаты, контакты, непрочитанные) |

### Users (`/api/v1/users`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/users/me` | Текущий профиль |
| PATCH | `/users/me` | Обновить профиль (имя, био, статус, аватар, язык, тема) |
| DELETE | `/users/me` | Удаление аккаунта (анонимизация через 90 дней) |
| GET | `/users/:id` | Публичный профиль по ссылке |
| GET | `/users/contacts` | Список контактов |
| POST | `/users/contacts/:id` | Добавить в контакты |
| DELETE | `/users/contacts/:id` | Удалить из контактов |
| GET | `/users/contact-groups` | Группы контактов владельца (memberCount, превью) — предв., тик. 1794853525 |
| POST | `/users/contact-groups` | Создать группу {name, emoji, description, memberIds[]} — предв. |
| PATCH | `/users/contact-groups/:id` | Изменить группу/состав — предв. |
| DELETE | `/users/contact-groups/:id` | Удалить группу (контакты остаются) — предв. |
| GET | `/users/contact-groups/:id/members` | Полный состав группы — предв. |
| GET | `/users/blocked` | Список заблокированных |
| POST | `/users/block/:id` | Заблокировать |
| DELETE | `/users/block/:id` | Разблокировать |
| GET | `/users/devices` | Список устройств |
| DELETE | `/users/devices/:id` | Удалить сессию устройства |

### Chats (`/api/v1/chats`)

> **Канон групповых операций — `/api/v1/groups/*`** (решение владельца 23.12.2026, тик. 1798026591).
> `/api/chats/*` остаётся для чатов/личных переписок и настроек чата (mute, archive, draft и т.п.).

| Method | Path | Описание |
|--------|------|----------|
| GET | `/chats` | Список чатов (пагинация, infinite scroll) |
| POST | `/chats/direct` | Создать чат 1:1 |
| POST | `/chats/:id/messages` | Отправить сообщение |
| GET | `/chats/:id/messages` | История сообщений (пагинация по 100) |
| PATCH | `/chats/:id/messages/:msgId` | Редактировать (до 5 мин, непрочитанное <1ч) |
| DELETE | `/chats/:id/messages/:msgId` | Удалить (на выбор пользователя: для всех или для меня) |
| POST | `/chats/:id/messages/:msgId/reply` | Ответить на сообщение |
| POST | `/chats/:id/forward` | Переслать (пачкой/поодному) |
| POST | `/chats/:id/messages/:msgId/reactions` | Поставить реакцию |
| DELETE | `/chats/:id/messages/:msgId/reactions/:emoji` | Убрать реакцию |
| GET | `/chats/:id/messages/:msgId/history` | История изменений (полный дифф) |
| POST | `/chats/:id/pin/:msgId` | Закрепить сообщение |
| DELETE | `/chats/:id/pin/:msgId` | Открепить |
| GET | `/chats/:id/pinned` | Список закреплённых |
| PATCH | `/chats/:id/mute` | Mute чата (8ч/1д/1н/вечно) |
| PATCH | `/chats/:id/archive` | Архивировать чат |
| GET | `/chats/:id/search` | Поиск по чату (только текст — v2: фото, файлы, ссылки) |
| POST | `/chats/:id/draft` | Сохранить черновик |
| GET | `/chats/:id/draft` | Получить черновик |
| GET | `/chats/:id/export` | Экспорт чата: `?format=json\|csv\|html\|pdf` (PDF — puppeteer; по умолчанию всем членам группы, `exportAccess='mods'` — только owner/admin/moderator) |
| POST | `/chats/:id/report` | Пожаловаться на сообщение |

### Attachments (`/api/v1/attachments`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/attachments?chatId={chatId}&type={type}&page={page}&q={query}` | Список вложений чата с пагинацией и поиском |
| POST | `/attachments/upload` | Загрузка файла (до 50 МБ — вложения сообщений; медиа в историях — до 100 МБ) |
| GET | `/attachments/:id` | Скачать файл |
| GET | `/attachments/:id/preview` | Превью (для PDF, DOCX, фото) |
| POST | `/attachments/yandex-disk` | Загрузка файла на Yandex Disk пользователя |

### Groups (`/api/v1/groups`)

> Канон группового API (решение владельца 23.12.2026, тик. 1798026591).

| Method | Path | Описание |
|--------|------|----------|
| GET | `/groups` | Список групп пользователя |
| GET | `/groups/public` | Поиск/список публичных групп (MVP1; решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups` | Создать группу (MVP1: ordinary/public/media/corporate; «topic» — v2) |
| POST | `/groups/media` | Создать СМИ-группу (обязательно: `certNumber`, `certIssuedAt`, `certIssuer`, `certMediaName`, `certFounder`, `certInn?`, `certOgrn?` + файл свидетельства в `documents[]`; решение 1.1.18) |
| GET | `/groups/:id` | Информация о группе |
| PATCH | `/groups/:id` | Редактировать группу |
| DELETE | `/groups/:id` | Удалить группу — **только создатель**; при 0 участников — автоудаление; если участников > 1 — запрещено (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/join` | Вступить в группу (для закрытой — создаёт заявку) |
| POST | `/groups/:id/leave` | Покинуть группу |
| GET | `/groups/:id/join-requests` | Заявки на вступление (админ/модератор) — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/join-requests` | Подать заявку на вступление в закрытую группу — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/join-requests/:reqId/approve` | Одобрить заявку — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/join-requests/:reqId/reject` | Отклонить заявку — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| GET | `/groups/:id/members` | Список участников |
| POST | `/groups/:id/invite` | Пригласить по ссылке (только slug: `https://balloo.su/join/<slug>`; 3 типа срока: permanent / timed 1–90 дней / once) (решение владельца 23.12.2026, тик. 1798026591) |
| GET | `/groups/:id/invites` | Список ссылок-приглашений группы (решение владельца 23.12.2026, тик. 1798026591) |
| DELETE | `/groups/:id/invites/:inviteId` | Отозвать ссылку-приглашение (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/roles/:userId` | Назначить роль (6 ролей: owner/admin/moderator/author/member/reader) (решение владельца 23.12.2026, тик. 1798026591) |
| DELETE | `/groups/:id/messages/:msgId` | Удалить сообщение (автор сообщения + любые админы группы) |
| PATCH | `/groups/:id/messages/:msgId/hide` | Скрыть сообщение (админ) |
| POST | `/groups/:id/members/:userId/ban` | Бан участника — только после 7-го предупреждения (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/polls` | Создать опрос/квиз/список/персонали |
| GET | `/groups/:id/rules` | Правила группы (максимум 5000 символов) (решение владельца 23.12.2026, тик. 1798026591) |
| PUT | `/groups/:id/rules` | Обновить правила (максимум 5000 символов) (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/rules/accept` | Подтвердить ознакомление с правилами (сохраняется `ChatRulesAcceptance`: кто и когда) (решение владельца 23.12.2026, тик. 1798026591) |
| GET | `/groups/:id/rules/acceptances` | Кто и когда подтвердил ознакомление (админ/модератор) (решение владельца 23.12.2026, тик. 1798026591) |
| GET | `/groups/:id/export` | Экспорт чата/участников в JSON/CSV/HTML/PDF (PDF — puppeteer; по умолчанию всем членам группы, `exportAccess='mods'` — только админ/модератор) (решение владельца 23.12.2026, тик. 1798026591, уточнение 32.2) |
| POST | `/groups/:id/import/members` | Импорт участников (JSON/CSV, с ролью по умолчанию) (решение владельца 23.12.2026, тик. 1798026591) |
| GET/POST/PUT/DELETE | `/groups/:id/templates` | Шаблоны сообщений группы — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| GET/POST/PUT/DELETE | `/groups/:id/offices` | Корпоративные офисы — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| GET/POST/PUT/DELETE | `/groups/:id/showcase` | Витрина товаров — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| GET/POST/PUT/DELETE | `/groups/:id/corporate-chats` | Чаты клиентов/сотрудников и реклама — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/pr-requests` | PR-заявка СМИ — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/groups/:id/localization-requests` | Заявка на локализацию («Инагент») — MVP1 (решение владельца 23.12.2026, тик. 1798026591) |

### Polls (`/api/v1/polls`)

| Method | Path | Описание |
|--------|------|----------|
| POST | `/polls` | Создать опрос (chatId в теле; нормализует объектные варианты `{id,text}`) — В-115 |
| GET | `/polls/:id` | Получить опрос (формат как у результатов) — В-115 |
| POST | `/polls/:id/vote` | Проголосовать (`optionIndex` или массив `optionIndices`) |
| GET | `/polls/:id/results` | Результаты |
| POST | `/polls/:id/forward` | Переслать опрос в другой чат |

> Создание опроса работает и через `POST /chats/:chatId/polls` (chatId в пути) —
> оба маршрута смонтированы. Клиент PollScreen использует `POST /polls` (chatId в теле).

### Calls (`/api/v1/calls`)

| Method | Path | Описание |
|--------|------|----------|
| POST | `/calls/start` | Начать звонок (audio/video, 1:1/group до 30) |
| POST | `/calls/:id/join` | Присоединиться |
| POST | `/calls/:id/leave` | Покинуть |
| POST | `/calls/:id/mute` | Mute/Unmute |
| POST | `/calls/:id/video` | Camera On/Off |
| POST | `/calls/:id/screen-share` | Демонстрация экрана (только один одновременно) |
| POST | `/calls/:id/transfer` | Перенаправить звонок |
| POST | `/calls/:id/admin/:userId` | Назначить админа звонка |
| GET | `/calls/history` | История звонков (отдельная вкладка) |

### Invites (`/api/v1/invites`)

| Method | Path | Описание |
|--------|------|----------|
| POST | `/invites` | Создать приглашение (email, groupIds[], durationType: "permanent"\|"timed"\|"once", durationDays?: int) |
| GET | `/invites/mine` | "Мои приглашения" (список) |
| DELETE | `/invites/:id` | Отменить приглашение |
| POST | `/invites/:token/accept` | Принять приглашение |

### Stories (`/api/v1/stories`)

| Method | Path | Описание |
|--------|------|----------|
| POST | `/stories` | Создать сторис (через Yandex Disk) |
| GET | `/stories` | Лента сторис |
| GET | `/stories/:id/views` | Кто посмотрел (список + количество) |
| POST | `/stories/:id/view` | Отметить просмотр (upsert по storyId+viewerId, повтор не дублируется) — В-116 |
| DELETE | `/stories/:id` | Удалить свой сторис досрочно (🔑 JWT) |
| POST | `/stories/:id/reply` | Ответ на сторис → пересылка в чат (`replyToChatId`) (🔑 JWT) |

### Support (`/api/v1/support`)

| Method | Path | Описание |
|--------|------|----------|
| POST | `/support/chat` | Отправить сообщение в поддержку |
| GET | `/support/chat` | Получить переписку с поддержкой |

### Onboarding (`/api/v1/onboarding`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/onboarding/steps?lang=ru` | Активные шаги онбординга на языке пользователя (публичный, кэшируется в Redis) |
| PATCH | `/users/me/onboarding` | Отметка о прохождении онбординга |

### Text Content (`/api/v1/texts`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/texts/pages/:slug?lang=ru` | Контент информационной страницы (rules, privacy, about-company, about-balloo) — публичный |

> **Правила и политика неразглашения:** контент загружается из Markdown-файлов в корне монорепо (`RULES.md`, `PRIVACY.md`). Сервер читает файлы и отдаёт отрендеренный контент. Единый источник для всех платформ (web, mobile, desktop).

---

## WebSocket Events (Native Node.js WebSocket)

### Подключение
```
ws://balloo.su/ws?token=<JWT>
```

### Client → Server

| Event | Payload | Описание |
|-------|---------|----------|
| `message:send` | `{chatId, text, attachments[], replyToId?}` | Отправка сообщения |
| `message:edit` | `{chatId, messageId, newText}` | Редактирование |
| `message:delete` | `{chatId, messageId}` | Удаление |
| `message:read` | `{chatId, messageIds[]}` | Отметить прочитанным |
| `message:typing` | `{chatId, isTyping}` | Индикатор набора |
| `reaction:add` | `{chatId, messageId, emoji}` | Реакция |
| `reaction:remove` | `{chatId, messageId, emoji}` | Убрать реакцию |
| `call:offer` | `{callId, targetUserId, sdp}` | WebRTC offer |
| `call:answer` | `{callId, sdp}` | WebRTC answer |
| `call:ice` | `{callId, candidate}` | ICE candidate |
| `call:mute` | `{callId, isMuted}` | Mute микрофона |
| `call:video` | `{callId, isVideoOn}` | Camera toggle |
| `call:screen` | `{callId, isSharing}` | Screen share toggle |
| `presence:update` | `{status}` | Онлайн/офлайн/занят/днд |
| `poll:vote` | `{pollId, optionIds[]}` | Голосование |
| `device:pair:request` | `{token}` | Запрос привязки устройства (QR-сканирование) |
| `device:pair:confirm` | `{token, deviceId}` | Подтверждение привязки на обоих устройствах |
| `account:switch` | `{accountId}` | Переключение активного аккаунта (сервер переключает WS-контекст) |

### Server → Client

| Event | Payload | Описание |
|-------|---------|----------|
| `message:new` | `{chatId, message}` | Новое сообщение |
| `message:edited` | `{chatId, messageId, newText, editedAt}` | Редактирование |
| `message:deleted` | `{chatId, messageId}` | Удаление |
| `message:read` | `{chatId, messageIds[], userId}` | Прочитано |
| `message:typing` | `{chatId, userId, isTyping}` | Печатает |
| `reaction:updated` | `{chatId, messageId, reactions[]}` | Реакция обновлена |
| `call:incoming` | `{callId, from, type}` | Входящий звонок |
| `call:offer` | `{callId, sdp}` | WebRTC offer |
| `call:answer` | `{callId, sdp}` | WebRTC answer |
| `call:ice` | `{callId, candidate}` | ICE candidate |
| `call:ended` | `{callId, reason}` | Звонок завершён |
| `call:participant:joined` | `{callId, userId}` | Участник присоединился |
| `call:participant:left` | `{callId, userId}` | Участник вышел |
| `presence:update` | `{userId, status, lastSeen}` | Статус пользователя |
| `notification` | `{type, title, body, data}` | Push-уведомление |
| `poll:updated` | `{pollId, results}` | Результаты опроса |
| `device:paired` | `{deviceId, deviceName, deviceType}` | Новое устройство привязано |
| `device:session:ended` | `{deviceId, sessionId}` | Сессия устройства завершена |
| `device:renamed` | `{deviceId, newName}` | Устройство переименовано |
| `report:created` | `{reportId, messageId, reason}` | Создана новая жалоба (админам) |
| `report:status_changed` | `{reportId, status}` | Изменение статуса жалобы |
| `ban:status` | `{banId, isBanned, reason, type, expiresAt?}` | Статус бана пользователя (снят/подтверждён) |
| `ban:appeal:started` | `{banId, deadline}` | Отсчёт обжалования инициализирован → открыть оверлей |
| `ban:appeal:confirmation` | `{banId, confirmations, total}` | Получено подтверждение от администратора (0/4 → 1/4 ...) |
| `ban:appeal:resolved` | `{banId, decision: "approved"\|"rejected"}` | Решение принято → закрыть оверлей |
| `ban:appeal:expired` | `{banId}` | Срок обжалования истёк |
| `attachment:updated` | `{chatId, attachment}` | Обновление вложения (новый файл, удаление) |
| `account:added` | `{accountId, accountName}` | Новый аккаунт подключён к устройству |
| `account:removed` | `{accountId}` | Аккаунт отключён от устройства |
| `account:notification` | `{accountId, accountName, type, title, body, data}` | Уведомление с меткой аккаунта (для всех аккаунтов одновременно) |
| `story.created` | `{storyId, userId, type, expiresAt}` | Новый сторис от контакта/подписки |
| `status.update` | `{nodeId, status, latencyMs}` | Изменение статуса узла сервиса (real-time дашборд) |
| `2fa.required` | `{userId, methods: ["email"]}` | Требуется 2FA-код (email) для завершения действия |
| `group:created` | `{chatId, group}` | Группа создана (решение владельца 23.12.2026, тик. 1798026591) |
| `group:updated` | `{chatId, changes}` | Группа обновлена (решение владельца 23.12.2026, тик. 1798026591) |
| `group:member_joined` | `{chatId, userId}` | Участник вступил в группу (решение владельца 23.12.2026, тик. 1798026591) |
| `group:member_role_changed` | `{chatId, userId, role}` | Роль участника изменена (решение владельца 23.12.2026, тик. 1798026591) |
| `group:template_created` | `{chatId, template}` | Шаблон сообщения создан (решение владельца 23.12.2026, тик. 1798026591) |
| `group:showcase_updated` | `{chatId, item}` | Витрина товаров обновлена (решение владельца 23.12.2026, тик. 1798026591) |
| `group:schedule_updated` | `{chatId, schedule}` | Расписание группы обновлено (решение владельца 23.12.2026, тик. 1798026591) |
| `group:chat_admin_changed` | `{chatId, userId, isAdmin}` | Админ корпоративного чата изменён (решение владельца 23.12.2026, тик. 1798026591) |

### Фактическая реализация (замер 21.10.2026, тикет 1792516969; дополнено 05.11.2026 — тикет 1793791062)

Реальные имена событий в коде (`packages/server/src/ws/`) используют **точку**
как разделитель (`message.send`, не `message:send`). Сервер обрабатывает
14 client→server событий:

| Event (client→server) | Payload | Описание |
|-------|---------|----------|
| `chat.join` | `{chatId}` | Подписка на комнату чата → `chat.joined`. Не участник → `error NOT_IN_CHAT` |
| `chat.leave` | `{chatId}` | Отписка от комнаты |
| `message.send` | `{chatId, content, messageType?, replyToId?, attachmentUrl?...}` | Отправка сообщения (тот же путь, что REST) |
| `message.read` | `{chatId, messageId, readAt}` | Отметить прочитанным |
| `typing.start` | `{chatId}` | Начал набирать (автостоп 5 с) |
| `typing.stop` | `{chatId}` | Перестал набирать |
| `presence.update` | `{status: online|offline|away}` | Смена статуса |
| `story.view` | `{storyId, viewedAt}` | Просмотр сторис |
| `reaction.add` | `{messageId, emoji}` | Добавить реакцию |
| `reaction.remove` | `{messageId, emoji}` | Убрать реакцию |
| `call.start` | `{callId, calleeId, callType: audio|video}` | Сигнал входящего звонка callee |
| `call.answer` | `{callId}` | Ответ на звонок → всем участникам |
| `call.decline` | `{callId}` | Отклонить звонок → всем участникам |
| `call.end` | `{callId}` | Завершить звонок → всем участникам |

Исходящие события звонков (server→client): `call.incoming`
(`{callId, callerId, callerName, callType, timestamp}`), `call.answered`
(`{callId, answeredBy, answeredByName, timestamp}`), `call.declined`
(`{callId, declinedBy, timestamp}`), `call.ended`
(`{callId, endedBy, duration, timestamp}`).

**Доставка нового сообщения (замер 05.11.2026, тик. 1793791062).** Событие
`message.received` уходит **только** подписанным на комнату `chatId`, кроме
сокетов отправителя, и содержит сообщение в той же форме, что REST
(`POST/GET /api/chats/:chatId/messages`):

| Event (server→client) | Payload |
|-------|---------|
| `message.received` | `{chatId, message: {id, chatId, senderId, type, content, replyTo, sender, attachments, status, createdAt, updatedAt, ...}, messageId, senderId, senderName, content, messageType, replyToId?, timestamp}` |
| `chat.joined` | `{chatId, members}` |
| `message.sent` | `{messageId, chatId, senderId, content, messageType, timestamp}` — подтверждение отправителю |
| `typing.indicator` | `{chatId, userId, userName, isTyping}` — «печатает» для получателей комнаты (кроме самого печатающего) |

**Индикатор набора текста (тик. 1793873744).** Клиент шлёт входящие `typing.start`
(один раз на сессию набора) и `typing.stop` (по таймауту простоя и сразу после
отправки); сервер рассылает **исходящее `typing.indicator`** с флагом `isTyping`
всем в комнате, кроме сокета печатающего. Если клиент оборвался и не прислал
`typing.stop`, сервер сам гасит индикатор через 5 секунд (автостоп с рассылкой —
прежде `roomManager.setTyping` менял состояние молча, и у получателя «печатает»
оставался навсегда). Клиент web слушает именно `typing.indicator`, а не входящие
`typing.start`/`typing.stop` (те сервер не отправляет).

Плоские поля (`messageId`, `content`, …) оставлены для обратной совместимости
со старыми клиентами; новые клиенты читают `message` (в нём есть `sender` с
`username`/`displayName` — плоский `senderName` имени не даёт).

Рассылку делает `services/messageService.ts`, поэтому событие приходит и при
REST-отправке (web/desktop), и при WS-отправке (`message.send`): оба пути
проходят один и тот же сервис — unread, `lastMessage` чата и вложения
формируются одинаково.

**Сериализация.** `serializeWsMessage` использует реплейсер `bigint → string`
(как REST-сериализатор в `app.ts`). Без него `timestamp: message.createdAt`
(`BigInt` в схеме Prisma) бросал `TypeError` внутри `JSON.stringify`, обработка
сообщения падала и клиент получал `error INTERNAL_ERROR`.

Проверка исполнением — `packages/server/src/__tests__/ws-realtime.test.ts`
(два реальных WS-клиента + REST) и
`packages/web/src/__tests__/screens/chat-realtime.test.tsx` (клиент слушает
именно `message.received`).

**Не реализовано (останется в v2):** WebRTC signaling (`call:offer`,
`call:ice`), mute/video/screen toggle, `poll:vote`, `device:pair:*`,
`account:switch`, `ban:appeal:*` — описаны выше как план контракта.

---

## Features (`/api/v1/features`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/features` | Список фич (категории, голосование, статусы) |
| GET | `/features/:id` | Детали фичи (описание, голоса, комментарии) |
| POST | `/features` | Предложить новую фичу |
| POST | `/features/:id/vote` | Проголосовать за фичу (гостевой голос — анонимно) |
| POST | `/features/:id/comments` | Добавить комментарий (`{content}` или `{text, parentId?}`, 4000 макс) — В-117 |
| GET | `/features/:id/comments` | Список комментариев (пагинация page/limit ≤ 100) — В-117 |

---

## Reports (`/api/v1/reports`)

| Method | Path | Описание |
|--------|------|----------|
| POST | `/reports` | Создать жалобу на сообщение (reason, comment, messageId, chatId) |
| GET | `/reports/:id` | Статус жалобы (для автора) |

---

## Bans & Appeals (`/api/v1/bans`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/bans/me` | Информация о текущем бане пользователя (причина, дата, тип, срок) — JWT |
| POST | `/bans/appeal` | Подача обжалования (body: `{ text: string }`, max 2000 символов) — JWT, только если есть активный бан и срок обжалования не истёк |
| GET | `/bans/appeal/status` | Статус текущего обжалования (confirmations 0/4, decision: pending/approved/rejected) — JWT |
| GET | `/bans/appeal/history` | История обжалований пользователя — JWT |

> Срок обжалования — 72 часа с момента бана. Решение требует подтверждения 4 администраторов. При отклонении повторное обжалование доступно через 30 дней.

---

## Donate (`/api/v1/donate`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/donate/goal` | Текущая цель сбора и прогресс |
| GET | `/donate/top-donors` | Топ доноров месяца |
| GET | `/donate/tiers` | Доступные уровни поддержки |
| POST | `/donate/create-payment` | Создание разового платежа (сумма, метод, source) |
| POST | `/donate/subscribe` | Создание ежемесячной подписки |
| GET | `/donate/history` | История пожертвований текущего пользователя |
| DELETE | `/donate/subscribe/:id` | Отмена подписки |

> Source-параметр в create-payment/subscribe: `balloo`, `download`, `history`, `features`, `mobile`, `desktop` — для статистики по платформам.

---

## Vacancies (`/api/v1/vacancies`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/vacancies` | Список публичных вакансий (фильтр по отделу) |
| GET | `/vacancies/:id` | Детали вакансии |
| GET | `/vacancies/stats` | Статистика (вакансий, отделов, сотрудников) |
| POST | `/applications` | Подача заявки (vacancy_id + данные кандидата) |
| GET | `/applications/me` | Мои заявки (для авторизованных) |

---

## Departments (`/api/v1/departments`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/departments` | Все отделы (публичные) |
| GET | `/departments/:id` | Информация об отделе |
| GET | `/departments/:id/members` | Участники отдела |
| GET | `/departments/me` | Мой отдел (для сотрудников) |
| GET | `/departments/:id/tasks` | Задачи отдела |
| GET | `/departments/:id/sprint` | Прогресс спринта |
| PUT | `/departments/:id/employees/:userId/permissions` | Изменение прав (только руководитель) |
| PUT | `/departments/:id` | Настройки отдела (только руководитель) |

---

## Meetings (`/api/v1/meetings`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/meetings` | Список встреч (upcoming/past) |
| GET | `/meetings/:id` | Детали встречи |
| POST | `/meetings` | Создание встречи |
| GET | `/meetings/:id/recording` | Запись встречи |
| GET | `/meetings/:id/protocol` | Протокол встречи |

---

## Tasks / TODO (`/api/v1/tasks`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/tasks?scope=personal` | Личные задачи |
| GET | `/tasks?scope=department` | Задачи отдела |
| POST | `/tasks` | Создание задачи |
| PATCH | `/tasks/:id` | Обновление статуса |
| GET | `/sprints/current` | Текущий спринт |

---

## Versions (`/api/v1/versions`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/versions` | Список версий (фильтр: released/planned) |
| GET | `/versions/:version` | Детали версии |
| GET | `/versions/:version/neighbors` | Соседние версии (prev/next) |

---

## Admin — управление узлами (`/api/v1/admin`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/admin/employees` | Список сотрудников |
| POST | `/admin/employees/assign` | Назначение в отдел |
| PUT | `/admin/employees/:id/permissions` | Изменение прав |
| GET/POST/PUT/DELETE | `/admin/departments` | CRUD отделов |
| GET/POST/PUT/DELETE | `/admin/vacancies` | CRUD вакансий |
| GET | `/admin/applications` | Заявки кандидатов |
| PUT | `/admin/applications/:id/stage` | Изменение этапа |
| GET/POST/PUT/DELETE | `/admin/versions` | CRUD версий |
| GET | `/admin/features?status=pending` | Фичи на модерации |
| PUT | `/admin/features/:id/approve` | Одобрить фичу |
| PUT | `/admin/features/:id/reject` | Отклонить фичу |
| GET | `/admin/donations` | Список пожертвований |
| GET | `/admin/donations/stats` | Статистика донатов |
| PUT | `/admin/donations/goal` | Обновление цели |
| GET | `/admin/texts/onboarding` | Список шагов онбординга (все, включая неактивные) |
| POST | `/admin/texts/onboarding` | Создание шага |
| PATCH | `/admin/texts/onboarding/:id` | Обновление шага (заголовок, текст, порядок, активен) |
| DELETE | `/admin/texts/onboarding/:id` | Удаление шага |
| PATCH | `/admin/texts/onboarding/reorder` | Изменение порядка (массив ID) |
| POST | `/admin/texts/onboarding/:id/illustration` | Загрузка иллюстрации (multipart, PNG/SVG до 2 МБ) |
| DELETE | `/admin/texts/onboarding/:id/illustration` | Удаление иллюстрации |
| GET | `/admin/texts/onboarding/:id/translations` | Переводы шага |
| PUT | `/admin/texts/onboarding/:id/translations` | Обновление переводов |
| GET | `/admin/texts/pages/:slug` | Контент информационной страницы |
| PUT | `/admin/texts/pages/:slug` | Обновление контента страницы |

> Все admin-эндпоинты требуют прав администратора. RBAC проверяется на сервере.

---

## Blog — публичная часть (`/api/v1/blog`)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/blog/posts` | Лента статей (`?page`, `?channel`, `?category`, `?tag`, `?type=corporate\|personal`) |
| GET | `/blog/posts/:slug` | Статья по слагу (SSR) |
| GET | `/blog/channels` | Список каналов (`?type=corporate\|personal`) |
| GET | `/blog/channels/:slug` | Канал + статьи (SSR) |
| GET | `/blog/categories` | Список категорий |
| GET | `/blog/categories/:slug` | Категория + статьи (SSR) |
| GET | `/blog/tags` | Список тегов |
| GET | `/blog/search?q=&channel=` | Поиск per-channel |
| POST | `/blog/posts/:id/reactions` | Поставить реакцию (эмодзи, 🔑 JWT) |
| DELETE | `/blog/posts/:id/reactions` | Снять реакцию (🔑 JWT) |
| GET | `/blog/posts/:id/comments` | Дерево комментариев |
| POST | `/blog/posts/:id/comments` | Добавить комментарий (🔑 JWT) |
| POST | `/blog/comments/:id/reply` | Ответ на комментарий (🔑 JWT) |
| DELETE | `/blog/comments/:id` | Удалить свой комментарий (🔑 JWT) |
| GET | `/blog/posts/:id/related` | Соседние/похожие статьи |
| POST | `/blog/channels/:id/subscribe` | Подписаться на канал (🔑 JWT) |
| DELETE | `/blog/channels/:id/subscribe` | Отписаться от канала (🔑 JWT) |
| GET | `/blog/me/subscriptions` | Лента «Мои подписки» (🔑 JWT) |

## Blog — авторство (`/api/v1/blog` — 🔑 JWT сотрудника)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/blog/my-posts` | Статьи сотрудника (все каналы, где автор) |
| POST | `/blog/posts` | Создать черновик (`channelId`) |
| PUT | `/blog/posts/:id` | Обновить черновик (`draft` / `changes_requested`) |
| POST | `/blog/posts/:id/submit` | Отправить на ревью |
| DELETE | `/blog/posts/:id` | Удалить черновик (только `draft`) |
| POST | `/blog/posts/:id/media` | Загрузить медиа |
| GET | `/blog/my-channel` | Данные личного канала + статьи |
| PUT | `/blog/my-channel` | Обновить настройки канала (название, описание, цвет, слаг, видимость) |
| POST | `/blog/my-channel/avatar` | Загрузить аватар канала |
| POST | `/blog/my-channel/banner` | Загрузить баннер канала |
| GET | `/blog/my-channel/comments` | Комментарии для модерации |
| DELETE | `/blog/my-channel/comments/:id` | Скрыть комментарий (владелец канала) |
| GET | `/blog/my-channel/stats` | Статистика личного канала |

## Blog — админ-управление (`/api/v1/admin/blog` — 🔑 JWT админа, 2FA email-код)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/admin/blog/queue` | Очередь статей (`?status=`) |
| GET | `/admin/blog/posts/:id` | Полные данные статьи для ревью |
| POST | `/admin/blog/posts/:id/approve` | Одобрить → `published` |
| POST | `/admin/blog/posts/:id/reject` | Отклонить (с комментарием) |
| POST | `/admin/blog/posts/:id/request-changes` | Запросить правки (с комментарием) |
| GET | `/admin/blog/channels` | Список всех каналов |
| POST | `/admin/blog/channels` | Создать корпоративный канал |
| POST | `/admin/blog/channels/personal` | Выдать личный канал сотруднику |
| PUT | `/admin/blog/channels/:id` | Обновить канал (описание, видимость) |
| POST | `/admin/blog/channels/:id/authors` | Назначить автора |
| DELETE | `/admin/blog/channels/:id/authors/:userId` | Снять автора |
| POST | `/admin/blog/channels/:id/moderators` | Назначить модератора |
| DELETE | `/admin/blog/channels/:id/moderators/:userId` | Снять модератора |
| POST | `/admin/blog/channels/:id/migrate` | Миграция постов (`targetChannelId` или `action: archive`) |
| POST | `/admin/blog/channels/:id/transfer` | Передать личный канал (`newOwnerId`) |
| POST | `/admin/blog/categories` | Создать категорию |
| PUT | `/admin/blog/categories/:id` | Обновить категорию |
| DELETE | `/admin/blog/categories/:id` | Удалить категорию |
| POST | `/admin/blog/tags` | Создать тег |
| DELETE | `/admin/blog/tags/:id` | Удалить тег |
| GET | `/admin/blog/stats` | Общая статистика (`?period=`) |
| DELETE | `/admin/blog/comments/:id` | Скрыть/удалить комментарий (модерация админом) |

### Admin — Bots (`/api/v1/admin/bots` — 🔑 JWT админа, 2FA email-код)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/admin/bots` | Список ботов (`?owner`, `?verified`) |
| GET | `/admin/bots/:id` | Детали бота + токены |
| POST | `/admin/bots/:id/verify` | Выдать/подтвердить верификацию |
| DELETE | `/admin/bots/:id/verify` | Снять верификацию |
| DELETE | `/admin/bots/:id/tokens/:tokenId` | Отозвать токен бота (админ не удаляет самого бота) |

### Admin — Groups (`/api/v1/admin/groups` — 🔑 JWT админа, 2FA email-код)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/admin/groups` | Список групп (`?type`, `?verified`, `?q`) |
| GET | `/admin/groups/:id` | Детали группы + участники/роли |
| PUT | `/admin/groups/:id/limits` | Не используется: лимиты участников отключены (решение владельца 23.12.2026, тик. 1798026591) |
| POST | `/admin/groups/:id/verify` | Верифицировать группу |
| DELETE | `/admin/groups/:id/verify` | Снять верификацию |
| GET | `/admin/groups/media-requests` | Очередь заявок на СМИ-статус (`?status=pending`) |
| PUT | `/admin/groups/media-requests/:id` | Одобрить/отклонить заявку (`status`, `reviewComment`) |

> `DELETE /admin/groups/:id` не используется: админ-панель группу напрямую не удаляет, удаление — только создателем (решение владельца 23.12.2026, тик. 1798026591).

### Admin — Announcements (`/api/v1/admin/announcements` — 🔑 JWT админа, 2FA email-код)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/admin/announcements` | Список объявлений (`?active`) |
| POST | `/admin/announcements` | Создать объявление (`createdByAdminId` = текущий админ) |
| PUT | `/admin/announcements/:id` | Обновить объявление |
| DELETE | `/admin/announcements/:id` | Удалить объявление |
| POST | `/admin/announcements/:id/dismiss` | Скрыть для пользователя (если `isDismissible`) |

### Admin — Audit log (`/api/v1/admin/audit` — 🔑 JWT админа, 2FA email-код)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/admin/audit` | Журнал действий (`?adminId`, `?action`, `?from`, `?to`) |

### Admin — Service status (`/api/v1/admin/status` — 🔑 JWT админа, 2FA email-код)

| Method | Path | Описание |
|--------|------|----------|
| GET | `/admin/status` | Текущий статус всех узлов (last snapshot per node) |
| GET | `/admin/status/history` | Time-series снимки (`?node`, `?from`, `?to`) |
| POST | `/admin/status/incidents` | Создать инцидент (`severity`, `affectedNodes`, `startsAt`) |
| PUT | `/admin/status/incidents/:id` | Обновить инцидент (`status`, `endsAt`) |

---

## Specifity (`/api/v1/specifity`)

> Dev-tool: статичные метаданные монорепо. Собственной БД не имеет — читает из `index_ecrans.json`. Все эндпоинты публичны (🌐 Public).

| Method | Path | Описание |
|--------|------|----------|
| GET | `/specifity/overview` | Сводка монорепо (счётчики узлов/экранов/таблиц/компонентов, текущая фаза) |
| GET | `/specifity/nodes` | Список узлов экосистемы (ID, иконка, название, кол-во экранов, статус) |
| GET | `/specifity/screens` | Список всех экранов для селектора (ID, название, путь к макету, описание, связанные объекты) |
| GET | `/specifity/screens/:id` | Полная спецификация экрана (описание, связанные API, таблицы БД, компоненты, технологии) |
| GET | `/specifity/endpoints` | Каталог REST-эндпоинтов и WebSocket events по доменам |
| GET | `/specifity/data` | Каталог сущностей БД (таблицы, Prisma-модели, тип Seed/Runtime) |
| GET | `/specifity/components` | Каталог UI-компонентов (глобальные + частные по узлам) |

Узел `specifity.balloo.su` — 7 экранов: Главная (`1_10_02`), Правила (`1_10_03`), Экраны (`1_10_04`), Эндпоинты (`1_10_05`), Данные (`1_10_06`), Компоненты (`1_10_07`) + split-view спецификация экрана (`1_10_01`). В продакшене (Next.js) метаданные генерируются SSG из `index_ecrans.json`.

---

## Support — чат с техподдержкой (`/api/support`)

> Реализация: `packages/server/src/routes/support.ts`, `controllers/supportController.ts`,
> `services/supportService.ts` (тикет 1790572800-01). Раздел приёмки в админке — решение В-114.

| Method | Path | Доступ | Описание |
|--------|------|--------|----------|
| GET | `/api/support/chat` | 🔑 JWT | История чата поддержки; создаёт тикет при первом обращении |
| POST | `/api/support/chat` | 🔑 JWT | Отправить сообщение (`{ text }`, макс. 5000; 400 `EMPTY_MESSAGE`/`MESSAGE_TOO_LONG`) |
| GET | `/api/support/status` | 🔑 JWT | Статус обращения |
| GET | `/api/admin/support/tickets` | 🔑 JWT + admin | Список тикетов (`status`, `page`, `limit`) |
| GET | `/api/admin/support/tickets/:id` | 🔑 JWT + admin | Тикет с перепиской (404 `TICKET_NOT_FOUND`) |
| POST | `/api/admin/support/tickets/:id/reply` | 🔑 JWT + admin | Ответ администратора |

---

## Login redirect

При попытке входа в command.balloo.su без прав сотрудника — редирект на `/vacancies` (страница вакансий).

---
