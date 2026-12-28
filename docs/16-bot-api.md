# 16. Bot API — боты Balloo

**Создан:** 28.12.2026 (тикет 1798401132, шаг 5)
**Источник:** `packages/server/src/routes/bots.ts`, `routes/botApi.ts`,
`services/botService.ts`, `services/botApiService.ts`, `services/botWebhookService.ts`
**Статус:** этап 1 (MVP) — webhook-доставка обновлений, long polling не реализован.

---

## 1. Модель

Бот = **группа, привязка 1:1** (решение владельца 28.12.2026, вопрос 31 (А)).

| Поле | Значение |
|---|---|
| `groupId` | обязательен при создании; уникален в БД (`bots_groupId_key`) |
| `creatorId` | кто создал; только он может удалить бота |
| `botUserId` | служебная User-учётка, от её имени бот пишет сообщения |
| `webhookUrl` | адрес приёма обновлений (POST) |
| `token` | API-токен; отдаётся **только в ответе 201** на создание |

Создать бота может только **администратор группы** (`owner`/`admin`; `moderator` — нет).

---

## 2. Управление ботами (пользовательский API, JWT-сессия)

| Метод | Путь | Описание |
|---|---|---|
| `GET` | `/api/bots` | список ботов **без токенов** |
| `POST` | `/api/bots` | создать бота (201 — бот + `token`) |
| `DELETE` | `/api/bots/:id` | удалить бота (только `creatorId`) |

### POST /api/bots

```json
{
  "name": "NotifyBot",
  "description": "Уведомления о заявках",
  "webhookUrl": "https://example.com/bot/webhook",
  "groupId": "clx1..."
}
```

Ответ `201`:

```json
{
  "id": "clx2...",
  "name": "NotifyBot",
  "description": "Уведомления о заявках",
  "avatarUrl": null,
  "isPublic": true,
  "creatorId": "clx0...",
  "groupId": "clx1...",
  "webhookUrl": "https://example.com/bot/webhook",
  "createdAt": 1798401234,
  "updatedAt": 1798401234,
  "token": "a1b2c3d4..."
}
```

> `token` показывается один раз. В `GET /api/bots` его нет — потерянный токен
> не восстанавливается (тик. 1798401121).

### Коды ошибок `POST /api/bots`

| Код | `error` | Причина |
|---|---|---|
| 400 | `Bad Request` | нет `name` или нет `groupId` |
| 400 | `bad_request` | `groupId` — direct-чат («бот привязывается к группе») |
| 403 | `forbidden` | вызывающий не `owner`/`admin` этой группы |
| 404 | `not_found` | группа не найдена |
| 409 | `conflict` | к группе уже привязан бот (1:1) |

`DELETE /api/bots/:id`: 404 — бот не найден; 403 — удаляет не создатель.

---

## 3. Bot API (внешние вызовы от бота)

Авторизация — API-токен бота, двумя способами (достаточно одного):

```
Authorization: Bearer <bot token>
POST /api/v1/bots/sendMessage

POST /api/v1/bots/<bot token>/sendMessage   (токен в пути)
```

Неверный/отсутствующий токен → `401 { "error": "unauthorized" }`.

### POST /api/v1/bots/sendMessage

Бот пишет в **свою** привязанную группу.

```json
{
  "content": "Привет!",
  "chatId": "clx1...",     // необязательно; если указано — должно равняться groupId
  "replyToId": "clx9...",  // необязательно
  "type": "text"           // необязательно, по умолчанию "text"
}
```

Ответ `201` — созданное сообщение (реальная строка `Message`, доставка
WS-клиентам событием `message.received`).

Ошибки: 400 `bad_request` (пустой `content`, бот без группы),
403 `forbidden` (чат не совпадает с `groupId` — бот работает только в своей группе).

### GET /api/v1/bots/messages

История привязанной группы. Query: `limit` (целое 1..100), `cursor`, `before`,
`after`, `search` — как у обычной истории чата.

Ошибки: 400 `bad_request` (`limit` вне диапазона, бот без группы), 401.

---

## 4. Webhook (обновления боту)

При каждом новом сообщении группы сервер отправляет POST на `webhookUrl` бота
(`botWebhookService`). Доставка асинхронная, fire-and-forget: ошибки только
логируются, **ретраев нет**, таймаут 10 с. Бот без `webhookUrl` — уведомлений не получает.

Заголовки:

```
Content-Type: application/json
X-Balloo-Bot-Event: message.received
X-Balloo-Bot-Id: clx2...
```

Тело:

```json
{
  "event": "message.received",
  "botId": "clx2...",
  "chatId": "clx1...",
  "timestamp": "1798401234",
  "message": {
    "id": "clx3...",
    "chatId": "clx1...",
    "senderId": "clx4...",
    "type": "text",
    "content": "Привет!",
    "createdAt": "1798401234"
  }
}
```

> BigInt-поля (`timestamp`, `createdAt`) сериализуются строками.

---

## 5. Пример: админ группы создаёт бота

```bash
# 1. Пользователь (сессия) создаёт бота для своей группы
curl -X POST https://api.balloo.su/api/bots \
  -H "Content-Type: application/json" \
  -b "balloo_token=<session>" \
  -d '{"name":"NotifyBot","webhookUrl":"https://example.com/hook","groupId":"clx1..."}'
# → 201 { ..., "token": "a1b2c3d4..." }   (сохранить токен: он больше не выдаётся)

# 2. Бот отвечает в свою группу
curl -X POST https://api.balloo.su/api/v1/bots/sendMessage \
  -H "Authorization: Bearer a1b2c3d4..." \
  -H "Content-Type: application/json" \
  -d '{"content":"Привет из бота"}'

# 3. Бот читает историю группы
curl https://api.balloo.su/api/v1/bots/messages?limit=50 \
  -H "Authorization: Bearer a1b2c3d4..."
```

Клиент UI: `packages/web/src/screens/bots/BotsScreen.tsx` (`/bots`, кнопка
«Боты» в сайдбаре) — `api.createBot({ name, description?, webhookUrl?, groupId })`,
где `groupId` выбирается из `GET /api/chats` (только не-direct чаты с ролью
`owner`/`admin` и без уже привязанного бота).

---

## 6. Ограничения этапа 1

- привязка 1:1 (один бот на группу); несколько ботов на группу — позже;
- updates только через webhook, long polling (`getUpdates`) не реализован;
- нет ретраев и подписи webhook-запроса (HMAC) — в планах следующего этапа;
- команды (`/start`, `/help`) и inline-режим не реализованы.