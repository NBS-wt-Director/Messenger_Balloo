# Тикет 1797324754 — Реакции: глобальный набор + наборы чатов + права администраторов

**Создан:** 15.12.2026 (unix 1797324754), по приёмке 15.12.2026 (тик. `1797314243`).
**Статус:** код готов (этапы 1–6), задеплоен и подтверждён на проде (см. «Результат»);
остаток — браузерная приёмка владельца (этап H)
**Приоритет:** реакции — первыми (решение владельца 15.12.2026), затем админка-реальные-данные.

## Постановка (дословные ответы владельца 15.12.2026)

Баг: «захордкоженные эмодзи в реакциях — критическая ошибка. Я должен иметь
возможность добавлять реакции, удалять неиспользуемые, видеть какие пользуются.
По всему Balloo, из админки. Админы чатов должны уметь изменять реакции в своих чатах».

Решения владельца (номера — по списку вопросов от 15.12.2026):

| № | Решение |
| --- | --- |
| 1 | Права — **таблица со списком кодов модулей**, отдельно для узла «Админ» и отдельно для каждого чата/канала: `чат — пользователь — роль — права` |
| 2 | Доступ к глобальному набору: `superadmin` и те из `admin`, кому он выдал права |
| 3 | Статистика — **по реакции**: эмодзи + количество + прирост; периоды день/неделя/месяц/год/всё время; без графиков |
| 4 | Удалять можно **только те, которые ни разу не поставили**; усложнение — потом |
| 5 | Быстрые 10 + «ещё» — все остальные; добавление — администраторы глобально или администраторы группы (в своём чате) |
| 6 | Реакции на истории — **разделяем** (отдельный набор, не в этом тикете) |
| 7 | Правило «один пользователь — одна реакция» оставляем; при изменении **сохраняем историю ранних реакций** с самого первого |
| 8 | Набор для всех одинаков; групповые чаты/каналы могут менять у себя |
| 9 | Права в чате: `owner` и тот, кому он выдаст права |
| 10 | Набор чата **заменяет** глобальный; по умолчанию равен ему |
| 11 | UI в чате — **секция** настроек группы/канала |
| 12 | Статистика админа чата — только по его группе/каналу |
| 13 | Стоящую (уже поставленную) реакцию убрать нельзя — правило меняем в MVP1 |
| 14 | В админке — список чатов с переопределённым набором; сбрасывать — нет |
| 16 | Экраны админки без клиентской части — заглушка «позже» + заглушка API (отдельный тикет) |
| 18 | Сначала реакции, потом админка-реальные-данные |
| 19 | Изменения наборов — в журнал действий (`audit_logs`) |
| 20 | Стартовый глобальный набор = текущие 20 эмодзи из `ReactionPicker.tsx` |
| охват | Клиенты все, но код трогаем только в объёме MVP0.5 (web + desktop через `@balloo/web`); Android — позже |

## Схема данных (миграция `20261215000000_reactions_permissions`)

1. `admin_permissions` — права узла «Админ»: `userId` (unique), `permissions String[]`,
   `createdAt/updatedAt`. Выдаёт `superadmin`.
2. `chat_admin_permissions` — права чата/канала: `chatId`, `userId`, `role`,
   `permissions String[]`, unique `(chatId, userId)`. Выдаёт `owner` чата.
3. `global_reactions` — глобальный набор: `emoji` (unique), `position`, timestamps.
4. `chat_reactions` — набор чата/канала: `chatId`, `emoji`, `position`,
   unique `(chatId, emoji)`. Копия глобального при создании группы/канала.
5. `reaction_events` — append-only журнал реакций (история с самого первого):
   `messageId`, `chatId`, `userId`, `emoji`, `action` (`add|replace|remove`), `createdAt`.
   Источник статистики; показ в UI — MVP2.

## Шаги

### Этап 1. Схема и миграция
- [x] `packages/shared/prisma/schema.prisma`: модели выше + relations в `User`, `Chat`
- [x] миграция `20261215000000_reactions_permissions`
- [x] сид глобального набора: 20 эмодзи из `ReactionPicker.tsx` (порядок QUICK→MORE)
- [x] `pnpm db:generate`, `pnpm db:migrate`, `pnpm --filter @balloo/shared exec tsc --noEmit`

### Этап 2. Сервер: глобальный набор и права
- [x] `packages/server/src/services/reactionService.ts`: набор, статистика (периоды),
      удаление только неиспользованных, запись `reaction_events`
- [x] middleware `requireAdminPermission(code)` (superadmin — всегда все права)
- [x] контроллер + маршруты `/api/admin/reactions*`: список, добавить, удалить,
      статистика, список чатов с переопределённым набором
- [x] маршруты прав: `GET /api/admin/permissions`, `PUT /api/admin/permissions/:userId` (superadmin)
- [x] запись изменений наборов в `audit_logs`
- [x] `addReaction`/`removeReaction` пишут `reaction_events` (add/replace/remove)

### Этап 3. Сервер: наборы чатов
- [x] копирование глобального набора при создании группы/канала (`chatService.createChat`)
- [x] middleware `requireChatAdminPermission(chatId, code)` (owner — всегда все)
- [x] маршруты `/api/chats/:id/reactions*`: набор (для пикера), добавить, удалить,
      статистика по чату
- [x] выдача прав в чате: назначение роли admin/moderator создаёт `chat_admin_permissions`

### Этап 4. Web (MVP0.5)
- [x] `api.ts`: методы наборов
- [x] `ReactionPicker` — набор из API чата (fallback — глобальный), быстрые 10 + «ещё»
- [x] секция «Реакции» в `GroupSettingsScreen` и `ChannelSettingsScreen`
      (набор, добавление/удаление, статистика по чату, кто может управлять)

### Этап 5. web-admin
- [x] раздел «Реакции»: набор (добавить/удалить неиспользуемые), статистика по периодам,
      список чатов с переопределённым набором
- [x] раздел «Права администраторов»: выдача модулей `admin` (superadmin)
- [x] маршруты + пункт меню + breadcrumb

### Этап 6. Проверка
- [x] `pnpm --filter @balloo/server exec tsc --noEmit`, `pnpm --filter @balloo/web exec tsc --noEmit`,
      `pnpm --filter @balloo/web-admin exec tsc --noEmit`
- [x] `pnpm test:server`, `pnpm test:web`, `pnpm test:shared` — последовательно
- [x] `pnpm build:web`, `pnpm build:server`, сборка web-admin
- [x] коммит на каждый завершённый этап

## Проверка

- [x] `pnpm --filter @balloo/server exec tsc --noEmit` — exit 0
- [x] `pnpm --filter @balloo/web exec tsc --noEmit` — exit 0
- [x] `pnpm --filter @balloo/web-admin exec tsc --noEmit` — exit 0
- [x] `pnpm test:server` — 0 failed (70 сьютів, 968 тестов)
- [x] `pnpm test:web` — 0 failed (83 файла, 665 тестов)
- [x] `pnpm test:shared` — 0 failed (5 файлов, 98 тестов)
- [x] `pnpm build:web` — exit 0 (✓ built in 8.53s)
- [x] `pnpm build:server` — exit 0; web-admin `vite build` — exit 0 (✓ 2.51s)
- [x] Коммит на каждый завершённый этап: `925186a` (этап 1), `61c7f30` (этапы 2–3),
      `2bd6c69` (этап 4), `0a796d4` (этап 5)

## Ход работы

### 2026-12-15

**Этап 1 (коммит `925186a`):** схема + миграция `20261215000000_reactions_permissions`
(5 моделей, сид 20 эмодзи QUICK→MORE, перенос существующих реакций в
`reaction_events`, копия набора существующим группам/каналам).

**Этапы 2–3 (коммит `61c7f30`):** сервер.
- `reactionService.ts` — наборы (глобальный/чата), статистика с периодами
  (день/неделя/месяц/год/всё время, количество + прирост), удаление только
  неиспользованных, append-only `reaction_events`, права `AdminPermission`/
  `ChatAdminPermission`, `syncChatAdminRole` при смене роли участника;
- middleware `requireAdminPermission` / `requireChatAdminPermission`;
- маршруты: `/api/admin/reactions*` (список/добавить/удалить/статистика/чаты),
  `/api/admin/permissions` + `PUT /:userId` (только superadmin),
  `/api/chats/:id/reactions*` (набор/добавить/удалить/статистика/админы/права);
- `audit_logs` на изменения наборов и прав; `addReaction`/`removeReaction`
  пишут события `add|replace|remove`; `createChat` копирует глобальный набор;
- `shared`: `ADMIN_MODULES`/`CHAT_ADMIN_MODULES` + подписи (`constants/permissions.ts`).
- Проверка: shared/server tsc exit 0; `pnpm test:server` — 70 сьютів, 968 passed.

**Этап 4 (коммит `2bd6c69`):** web (MVP0.5).
- `api.ts`: методы набора чата (список/добавить/удалить/статистика/админы/права);
- `ReactionPicker`: набор из `GET /api/chats/:id/reactions` (быстрые 10 +
  «ещё»), fallback — прежний захардкоженный набор; `ChatViewScreen` прокидывает
  `chatId`;
- `ChatReactionsSection` — секция «Реакции» (набор, добавление/удаление
  неиспользованных, статистика по чату с периодами, кто может управлять,
  чекбоксы прав для owner); вкладка «Реакции» в `GroupSettingsScreen` и
  `ChannelSettingsScreen`;
- тесты: `ReactionPicker.test.tsx` (3), `ChatReactionsSection.test.tsx` (4).
- Проверка: web tsc exit 0; `pnpm test:web` — 83 файла, 665 passed;
  `pnpm build:web` — ✓ 8.53s.

**Этап 5 (коммит `0a796d4`):** web-admin.
- `ReactionsScreen` (`/reactions`): глобальный набор (добавить/удалить
  неиспользуемые, 409 → сообщение сервера), статистика по периодам, чаты с
  переопределённым набором (только список, без сброса — решение п.14);
- `AdminPermissionsScreen` (`/admin-permissions`): superadmin — чекбоксы
  модулей `ADMIN_MODULE_LABELS`; обычный admin — «вам доступен» + заглушка;
- маршруты (lazy), пункты меню «Реакции» 😊 / «Права админов» 🔑, breadcrumb;
  `scripts/server_routes.txt` обновлён (новые эндпоинты).
- Проверка: web-admin tsc exit 0; vitest — 4 файла, 36 passed; `vite build` — ✓ 2.51s.

**Этап 6 (проверка, 15.12.2026):**
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0
- `pnpm --filter @balloo/web-admin exec tsc --noEmit` → exit 0
- `pnpm test:server` → 70 сьютів / 968 passed (последовательно)
- `pnpm test:web` → 83 файла / 665 passed
- `pnpm test:shared` → 5 файлов / 98 passed
- `pnpm build:web` → ✓ built in 8.53s; `pnpm build:server` → exit 0;
  web-admin `vite build` → ✓ built in 2.51s
- `pnpm db:migrate` → «34 migrations found … No pending migrations to apply»

**Осталось:** деплой (батчи, команды владельца: сначала API, затем web) и
браузерная приёмка (уровень «продукт»): пикер в чате, секция «Реакции» в
настройках группы/канала, разделы админки.

**Деплой 15.12.2026 — батч `1797335421` (код `0179e9d`):** батчи C–G выполнены
владельцем; подтверждено выводом сервера (`restart=0` у server/web/web-admin,
миграция `20261215000000_reactions_permissions` в образе, маркеры
`reactions/admins` в web-бандле `index-Bkf-hbq7.js` и `AdminPermissionsScreen`
в web-admin) + read-only curl с локальной машины (`admin_reactions=401`,
`chat_reactions=401`, `admin_permissions=401`, `web=200`, `admin=200`).
Осталось: браузерная приёмка (этап H тикета `1797335421`).

> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов, задеплоен и подтверждён
> выводом сервера 15.12.2026; остаток — только браузерная приёмка (этап H, чек-лист
> `ручная_приёмка.md` раздел 9). Перенесён в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1.7).
> Тикет перенесён в `tickets/Done/from_MVP0.5/2026-12-19/`.

## Результат

> Раздел заполнен 21.12.2026 по тикету `1797841160` (находка аудита `1797797170` п.4:
> «раздел пустой — нарушение правила "проверено = вывод приложен"»). Заполнено
> задним числом: доказательства деплоя взяты из `владельцу.md` §1 (батч `1797335421`)
> и перепроверены read-only `curl` с локальной машины 21.12.2026 13:55.

### Доказательства деплоя 15.12.2026 (батч `1797335421`, код `0179e9d`)

Источник: `владельцу.md` §1, таблица «Деплой объединённым батчем» + добор G
(там же — полные выводы сервера).

| Что | Вывод сервера (15.12.2026) |
|---|---|
| Сборки | 5 образов (server, web-assets, web-nodes, web, web-admin), `BUILD_TAG=0179e9d`, guard `STALE_ASSETS` пройден |
| Контейнеры | server/web/web-admin пересозданы, `restart=0` |
| Миграция | `20261215000000_reactions_permissions` в образе server; в `_prisma_migrations` строка `20261215000000_reactions_permissions` (13:06:15 UTC) |
| Бандль | `index-kqGWLJ5i.js` → `index-Bkf-hbq7.js` (маркер `reactions/admins` найден) |
| web-admin | `AdminPermissionsScreen-BfAd8xVl.js` (маркер `reactions.manage` найден) |
| Данные | `global_reactions = 20` (сид) |
| Бэкап до деплоя | `pre-rollback-20261215-235851.sql.gz` — 123 174 байт |
| Read-only curl (тогда) | `web=200`, `admin=200`, `admin_reactions=401`, `chat_reactions=401`, `admin_permissions=401` |

### Перепроверка 21.12.2026 (read-only `curl`, локальная машина)

| Проба | Вывод |
|---|---|
| `https://balloo.su/assets/chunks/ChatReactionsSection-CkIDVNZy.js` | **200**; в чанке `Реакции` ×2, `reactions` ×2 |
| `https://admin.balloo.su/assets/ReactionsScreen-CvXjv0IK.js` | в манифесте бандля `index-CE0_8uDv.js` (46 чанков) |
| `https://admin.balloo.su/assets/AdminPermissionsScreen-Bd8VifAs.js` | в том же манифесте |
| `https://api.balloo.su/api/admin/reactions` | **401** (маршрут жив, требует сессию) |
| `https://api.balloo.su/api/admin/permissions` | **401** |

### Вывод

Код этапов 1–6 задеплоен и подтверждён на проде (web-чанк `ChatReactionsSection`,
два админских чанка, два маршрута API). **Остаток — только браузерная приёмка
(этап H):** пикер реакций в чате, вкладка «Реакции» в настройках группы/канала,
разделы `admin.balloo.su` («Реакции», «Права админов»). Чек-лист — `ручная_приёмка.md`
раздел 9. Сводка остатков по всем тикетам с `[~]`/`[!]` — `владельцу.md`, раздел 13.