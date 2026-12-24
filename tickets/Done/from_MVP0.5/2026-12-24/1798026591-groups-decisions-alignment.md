# Тикет 1798026591 — Группы: решения владельца (23.12.2026) и приведение документации/кода к требованиям

**Создан:** 23.12.2026 16:49 (unix 1798026591)
**Статус:** `[x]` — закрыт 24.12.2026: все подзадачи выполнены (п.12 разбит на 4 тикета и закрыт, п.14 закрыт тикетом `1798055407`); остаток — шаги владельца (деплой, приёмка)
**Источник:** ответы владельца на 15 вопросов (23.12.2026, `РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §31).

## Цель

Зафиксировать ответы владельца по противоречиям документов групп, сверить с кодом
и привести к принятым требованиям **и документацию, и код** (ответ 15 — «в»).

## Решения владельца (дословно по нумерации вопросов)

| № | Вопрос | Решение владельца |
|---|---|---|
| 1 | Типы групп: 4 или 5 (+ «Тема») | **4 типа в MVP1** (обычная, публичная, СМИ, корпоративная); «Тема» — **MVP2** |
| 2 | Лимиты участников | **Лимиты отключаем.** При > 10 000 участников — предупреждать, что по закону требуется передавать данные; в MVP2 передаём сами, просим верификацию через Госуслуги |
| 3 | Роли и права | **6 ролей** (Создатель, Админ, Модератор, Автор, Участник, Читатель). «Назначение» — нужно. **Бан мгновенный, но выписать можно только после 7-го предупреждения** |
| 4 | Удаление группы | **Только создатель**; при 0 пользователей — **автоматически**. Если пользователей больше, чем создатель — удалить нельзя |
| 5 | Закрытые группы | **Инвайты + заявки на вступление сходу (MVP1)** |
| 6 | Ссылка-приглашение | **3 типа срока** (бессрочный / срочный 1–90 дней / единоразовый) — верно. Настраивается **во всех местах** (при создании, в «Приглашениях», в настройках группы). **Только slug-ссылки** |
| 7 | Экспорт/импорт | Принимаю предложенный вариант по умолчанию: JSON/CSV, экспорт чата и участников, импорт участников; PDF — только админ/модератор; импорт настроек — нет (v2) |
| 8 | Экран создания | **Да**: выпадающий список типов (как в HTML/mobile/desktop), «selectable list» из MD убрать; обложка и авто-генерация аватара — на всех платформах |
| 9 | Шаблоны, корпоративные настройки (офисы/витрина/чаты/реклама), PR-заявки СМИ, «Инагент» | **Всё реализуем в настройках и в использовании; создаём под них API и таблицы** (MVP1) |
| 10 | API и WS | **`/api/v1/groups/*`**; **все события `group:*` нужны** |
| 11 | Удаление сообщений в группе | **Да**: автор сообщения + любые админы группы |
| 12 | Групповые звонки и голосовые чаты | **Групповые звонки — MVP1**; **голосовые чаты — нужны** |
| 13 | Публичные группы | Поиск публичных групп и список в публичном профиле — **MVP1**; вкладка «Группы» в контактах = обычные (private) группы, не СМИ/каналы — верно |
| 14 | Правила группы | Максимум **5000 символов**; **факт ознакомления хранить** (кто и когда подтвердил) |
| 15 | Что исправляем | **И документацию, и код** |

## Аудит кода на момент создания тикета (23.12.2026)

| Пункт | Факт в коде | Расхождение с решением |
|---|---|---|
| Типы групп | `Chat.groupType`: `ordinary \| public \| media \| corporate`; `topic` нет | Соответствует №1 (topic — MVP2) |
| Лимиты | `Chat.memberLimit Int?` есть, нигде не проверяется | №2: лимит отключён — ок; **нет предупреждения при > 10 000** |
| Роли | `UserChat.role`: `owner, admin, moderator, writer, member` (`chatController.ts:493`, `serviceController.ts:28`) | №3: **нет `author`/`reader`**; `writer` — наследие; 6 ролей не поддержаны |
| Права | `DEFAULT_CHAT_PERMISSIONS` (`reactionService.ts:470`): только `admin`/`moderator`; коды `messages.moderate`, `members.manage`, `members.moderate`, `roles.manage`, `settings.manage`, … | Матрица 6 колонок не отражена как роль-дефолты для `author`/`reader` |
| Бан | `banChatMember` (`chatRestrictionService.ts:349`) банит без проверки предупреждений | №3: **нет требования 7 предупреждений** (в `warningService.ts` порог `WARNING_BAN_THRESHOLD = 7` есть) |
| Удаление группы | `deleteChat` (`chatService.ts:690`): только `owner`, без проверки числа участников | №4: **нет запрета при > 1 участнике**; **нет авто-удаления при 0 участников** |
| Заявки на вступление | `joinByInvite` при `requiredApprove` возвращает `needsApproval`, но **ничего не сохраняет**; модели заявок нет | №5: **нужна модель + эндпоинты** |
| Ссылки-приглашения | `InviteLink.ttlType` (`permanent\|timed\|onetime`) есть в схеме, но `createInviteLink` его не принимает/не пишет; код — 6 символов (`generateInviteCode`) | №6: **ttlType не используется**, **slug-ссылки не поддержаны** |
| Экспорт | `exportChat` есть (`chats.ts:142`) | №7: проверить форматы/права/импорт |
| Правила | `ChatSettings.rulesText` без ограничения длины; факт ознакомления не хранится | №14: **нужен лимит 5000 и модель подтверждения** |
| API групп | `/api/chats/*`; `/api/v1/groups/*` нет | №10: **нужен `/api/v1/groups/*`** |
| WS события | `group:*` нет в `ws/types.ts` | №10: **нужны 8 событий `group:*`** |
| Удаление сообщений | `deleteMessage` (`messageService.ts:806`): автор или `messages.moderate` | №11: соответствует |
| Групповые звонки | Тикет `1797603508` — сигнализация и UI готовы, медиа-транспорт ждёт coturn | №12: в работе; голосовые чаты — отдельная задача |
| Публичные группы / контакты | — | №13: проверить поиск и вкладку «Группы» (B-2) |
| Шаблоны/корпоративные/PR/Инагент | Моделей нет (есть только `GroupMediaRequest`) | №9: **нужны модели, API, UI** |

## Подзадачи

- [x] 1. Зафиксировать решения в `tickets/active/with_lord/РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` (§31 от 23.12.2026).
- [x] 2. Аудит кода (таблица выше).
- [x] 3. Сервер: роли `author`/`reader` (6 ролей), права/дефолты, `writer` → `author` (legacy).
  - `chatController.updateMemberRole` / `serviceController.CHAT_MEMBER_ROLES`: допустимы `owner, admin, moderator, author, writer, member, reader`;
  - `reactionService.DEFAULT_CHAT_PERMISSIONS`: добавлены `author: []`, `reader: []`, `member: []`;
  - `messageService.sendMessage`: `reader` не может писать (403), `author` пишет при любом `whoCanWrite` (наследник `writer`).
- [x] 4. Сервер: бан в чате — только после 7 предупреждений (`getWarningStats`), код ошибки `WARNING_THRESHOLD`.
- [x] 5. Сервер: удаление группы — только создатель и только при 1 участнике; авто-удаление при 0 участников (`deleteChatIfEmpty` в `removeMember`/`leaveChat`).
- [x] 6. Сервер: предупреждение при > 10 000 участников (`getGroupMemberWarning`, `GROUP_MEMBER_WARNING_THRESHOLD`); лимит в коде не применяется.
- [x] 7. Сервер: правила группы — лимит 5000 (`RULES_MAX_LENGTH`) + модель `ChatRulesAcceptance` + `POST /:id/rules/accept`, `GET /:id/rules/acceptances`.
- [x] 8. Сервер: заявки на вступление — модель `ChatJoinRequest`, `POST /:id/join-request`, `GET /:id/join-requests`, `POST /:id/join-requests/:requestId/approve|reject`; `joinByInvite` при `requiredApprove` сохраняет заявку.
- [x] 9. Сервер: ссылки-приглашения — 3 типа срока (`ttlType` = `permanent|timed|onetime`, `durationDays` 1–90), slug-ссылки (3–20 символов, глобально уникальны, `url = https://balloo.su/join/<slug>`).
- [x] 10. Сервер: `/api/v1/groups/*` (`routes/groups.ts`, смонтирован в `routes/index.ts`) + WS-события `group:*` в `ws/types.ts` и рассылка из `chatService` (`group:created`, `group:updated`, `group:member_joined`, `group:member_role_changed`; события шаблонов/витрины/расписания/админов чатов — под подзадачу 12).
- [x] 11. Сервер: экспорт/импорт — `GET /:id/export?format=json|csv|html|pdf`, `GET /:id/export/members?format=json|csv`, `POST /:id/import/members` (JSON/CSV, роль по умолчанию `member`). PDF — через **puppeteer** (решение 32.2, 23.12.2026): по умолчанию доступен всем членам группы, настройкой `exportAccess='mods'` ограничивается owner/admin/moderator (модель `ChatSettings.exportAccess`, миграция `20261223130000_group_export_pdf`).
- [x] 12. Сервер: шаблоны сообщений, корпоративные настройки (офисы/витрина/чаты), PR-заявки СМИ, «Инагент» — модели + API. **Разбито на 4 отдельных тикета (24.12.2026), все закрыты 24.12.2026 (`tickets/Done/from_MVP0.5/2026-12-24/`):** `1798055600-group-templates.md`, `1798055700-group-corporate-settings.md`, `1798055800-group-media-pr.md`, `1798055900-group-inagent-localization.md`.
- [x] 13. Сервер: поиск публичных групп — `GET /api/v1/groups/public?q=` (в `/api/search` публичные группы уже участвуют); публичные группы в публичном профиле — `publicGroups` в `getPublicProfile`. Вкладка «Группы» в контактах (B-2) — **сделана 24.12.2026**: `MyGroupsPanel` фильтрует `groupType !== 'media'`, сервер `GET /api/chats` отдаёт `groupType`.
- [x] 14. Голосовые чаты (MVP1) — выполнено тикетом `1798055407-voice-channels-mvp1.md`
      (закрыт 24.12.2026, `tickets/Done/from_MVP0.5/2026-12-24/`): модели
      `VoiceChannel`/`VoicePresence`, 11 маршрутов `/api/v1/groups/:id/voice-channels*`,
      WS `voice.*`, экран `/group/:chatId/voice`, макеты, тесты. Медиа-транспорт
      mediasoup — после шага владельца R3 (coturn).
- [x] 15. Документация: `docs/01`, `02`, `03`, `04`, `14`, MD-макеты, `api_schema.md`, `data_schema.json` — приведены к решениям (см. «Проблемы и решения»).
- [x] 16. Проверки: `tsc --noEmit` (server) exit 0; `jest --runInBand` — **81 suite / 1087 tests passed, 0 failed**; миграция `20261223120000_group_decisions` применена в тестовой БД.

## Проблемы и решения

- Миграции — только аддитивные, новая миграция `20261223120000_group_decisions`
  (`chat_join_requests`, `chat_rules_acceptances`) применена в тестовой БД.
- Голосовые чаты (№12) — отдельная фича; в этом тикете только фиксация требования и вынос в отдельный тикет.
- Документация приведена к решениям 23.12.2026 (подзадача 15): `docs/01`, `02`, `03`, `04`, `14`, `mockups/api_schema.md`, `mockups/data_schema.json`, MD-макеты групп/создания/настроек/приглашений/контактов/публичного профиля/пустого чата/редактора опросов/создания канала, `mockups/components/*`, `mockups/TICKETS_MOBILE_DESKTOP_REWRITE.md`.
- **Открытый вопрос (№6 vs HTML-макеты) — РЕШЁН (23.12.2026, решение 32.1):** поле «срок действия ссылки» добавляется на экран создания группы в HTML-макетах mobile/desktop (`mockups/mobile/group-create.html`, `mockups/desktop/group-create.html` + MD-описания). Раньше в макетах было только поле «Перейти в Приглашения» — добавлено поле срока (бессрочный / срочный 1–90 дней / единоразовый) в блок приглашения при создании.
- **Пункт #139 чек-листа** (`docs/02`: «Кто может добавить меня в группы?») и MD-макеты `notification-settings.md`, `privacy-settings.md` — отдельных решений §31 по ним нет, правки не вносились (противоречий с решениями не выявлено).
- **Слабое место, исправлено в коде:** вход по ссылке-приглашению ищет `InviteLink` по коду глобально (`findFirst({ where: { code } })`), а уникальность кода была только в пределах чата (`@@unique([chatId, code])`). На slug-кодах это давало коллизию между чатами с похожими названиями (тесты `notification-triggers`, `chat-invite-contacts` падали). Код slug теперь проверяется глобально; для явного занятого slug — 400.
- **Flaky-тест `admin-warnings`** («7-е предупреждение…») читал уведомление через `orderBy createdAt desc`, а `createdAt` — секунды: 7 подряд выданных предупреждений попадают в одну секунду и порядок строк не определён. Тест переписан на поиск среди всех уведомлений.
- **Flaky-тест `chat-restrictions`**: в полном прогоне jest падал на «Cannot log after tests are done» (WS-сокет закрывается после teardown) — все 1087 тестов при этом зелёные; повторный прогон 81/81 suite passed.
- **Flaky-тест `chat-restrictions` («системное сообщение при муте и снятии»)**: системные сообщения мута и снятия попадают в одну секунду, `orderBy createdAt desc` порядок не определяет — `afterUnmute[0]` мог вернуть сообщение мута. Тест переписан на поиск среди всех системных сообщений.

## Результат

**23.12.2026 — серверная часть решений 3–11, 13–15 выполнена; документация приведена к решениям; уточнения 32.1 (срок ссылки при создании) и 32.2 (PDF-экспорт на puppeteer) выполнены.**

Доказательства:

- `pnpm db:migrate` → `20261223120000_group_decisions` применена (PostgreSQL `balloo`).
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/server exec jest --runInBand` → **Test Suites: 81 passed, 81 total; Tests: 1087 passed, 1087 total**.
- Новый тест `packages/server/src/__tests__/group-decisions.test.ts` (7 тестов): удаление (4), роли reader/author (3), заявки (5), правила 5000 + ознакомление (14), ссылки 3 типа + slug (6), `/api/v1/groups/*` (10), порог 10 000 (2).
- Обновлён `packages/server/src/__tests__/chat-restrictions.test.ts`: бан до 7 предупреждений → 400 `WARNING_THRESHOLD`, после 7 — 201.

Остаток (требует решений/отдельных шагов):

- подзадача 12: разбита на 4 тикета (`1798055600`, `1798055700`, `1798055800`, `1798055900`) — выполнение по отдельности;
- подзадача 13: вкладка «Группы» в контактах (B-2) — **сделана 24.12.2026** (см. раздел «Фронт под новые API»);
- подзадача 14: голосовые чаты — тикет `1798055407-voice-channels-mvp1.md` (создан 24.12.2026; проект + вопросы владельцу В-1…В-5).

## Уточнения 23.12.2026 (решения 32.1 и 32.2)

**32.1 — срок ссылки при создании группы (HTML-макеты):** поле «Срок действия
ссылки» добавлено в `mockups/mobile/group-create.html`,
`mockups/desktop/group-create.html`, `mockups/balloo-su/group-create.html`
(веб-макет — для симметрии с MD-описанием) и MD-описания
(`mobile/group-create.md`, `desktop/group-create.md`,
`components/group-create/group-create.md`) — 3 типа (бессрочный /
срочный 1–90 дней / единоразовый), в блок приглашения при создании группы.

**32.2 — PDF-экспорт на puppeteer:**

- зависимость `puppeteer@26.3.0` в `@balloo/server`; build-скрипт отключён
  (`pnpm-workspace.yaml`: `puppeteer: false`); на проде Chromium ставится
  системным пакетом (`docker/Dockerfile.server`: `apt-get install chromium`,
  `ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium`);
- `GET /api/chats/:id/export?format=pdf` и `/api/v1/groups/:id/export?format=pdf`:
  рендер HTML-экспорта через puppeteer (`services/pdfExportService.ts`,
  `headless: 'shell'`, ленивый переиспользуемый браузер);
- права: `ChatSettings.exportAccess` (`all` по умолчанию / `mods` — только
  owner/admin/moderator), настройка через `PATCH /:id/settings`
  (`{ settings: { exportAccess: 'mods' } }`); миграция
  `20261223130000_group_export_pdf` (аддитивная, применена).

Доказательства (23.12.2026):

- `pnpm db:generate && pnpm db:migrate` → `20261223130000_group_export_pdf` применена.
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/server exec jest --runInBand src/__tests__/group-decisions.test.ts` → **9 passed, 0 failed** (тест 32.2: PDF по умолчанию участнику, `exportAccess=mods` → 403 участнику / 200 owner; тест 32.1: срок ссылки при создании + `groupType` в GET /api/chats).
- Полный прогон `pnpm --filter @balloo/server exec jest --runInBand` → **81 suite / 1089 tests passed, 0 failed** (после flaky-fix «системного сообщения» в `chat-restrictions`).
- Реальный рендер PDF (без мока, chrome-headless-shell 160): `PDF_OK bytes=32802 header=%PDF-1.4`.

## Фронт под новые API (24.12.2026, продолжение тикета)

- `packages/web/src/services/api.ts`: `createInviteLinkV2` (ttlType/durationDays/slug),
  `createJoinRequest`/`listJoinRequests`/`approveJoinRequest`/`rejectJoinRequest`,
  `acceptRules`/`listRulesAcceptances`, `exportChatUrl`/`exportChatMembersUrl`/
  `importChatMembers`, `getPublicGroups`.
- `GroupSettingsScreen`: 6 ролей в select (author/reader + writer legacy);
  3 типа срока ссылки при создании; настройки «Кто может PDF-экспорт»
  (exportAccess); блок «Правила» (5000 + счётчик + «Кто ознакомился»);
  блок «Заявки на вступление» (approve/reject); реальная вкладка
  «Экспорт/импорт» (json/csv/html/pdf + импорт участников, blob-скачивание).
- `CreateGroupScreen`: 4 типа групп (topic убран в MVP2) выпадающим списком;
  срок ссылки при создании (permanent/timed 1–90/onetime) → `settings.inviteLinkExpiry`.
- `MyGroupsPanel`/`ContactsScreen`: вкладка «Группы» = обычные группы, не СМИ
  (фильтр `groupType !== 'media'`, сервер отдаёт `groupType` в GET /api/chats).
- `JoinInviteScreen`: при `needsApproval` — сообщение «Заявка отправлена,
  ожидает одобрения» вместо перехода в чат.
- Сервер: `POST /api/chats` принимает `settings.inviteLinkExpiry/inviteLinkDurationDays`
  и возвращает `inviteLink`; `getChats` отдаёт `groupType`.

Доказательства (24.12.2026):

- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0; `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/web exec vitest run` → **96 files / 759 tests passed, 0 failed** (тесты group-settings обновлены под createInviteLinkV2).
- `pnpm --filter @balloo/server exec jest --runInBand` → **81 suite / 1089 tests passed, 0 failed**.
- `pnpm --filter @balloo/web exec vite build` → exit 0.

## Решения владельца 24.12.2026 (коммит, деплой, приоритет — `РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §33)

| № | Вопрос | Решение |
|---|---|---|
| 1 | Резка коммитов по этому тикету | **3 коммита:** `feat(server)` (сервер + shared/prisma + docker + pnpm), `feat(web)` (клиент), `docs(tickets)` (доки, макеты, тикеты) |
| 2 | Деплой сейчас | **Нет — после завершения текущих работ**, одним батчем C→G |
| 8 | Приоритет дальше | **B → C → A:** прод-блоки (coturn/TURN `1797603502`, DNS `1797603543`, шаги владельца) → подзадача 12 (старт с `1798055600` шаблоны сообщений) → голосовые каналы `1798055407` |

Голосовые каналы: вопросы В-1…В-5 решены владельцем (лимит 300 и не больше числа членов
группы; один канал «Общий»; owner/admin создают, модерация — owner/admin/moderator;
микрофон запоминается per-user; «трибуна» — да) — см. `1798055407-voice-channels-mvp1.md`.

## Закрытие (24.12.2026)

Все подзадачи выполнены: п.12 закрыт четырьмя тикетами (`1798055600`,
`1798055700`, `1798055800`, `1798055900`), п.14 — тикетом `1798055407`
(голосовые каналы, сигнализация и UI; медиа-транспорт — после R3).
Остаток — только шаги владельца: деплой накопленного одним батчем (решение
§33 п.2) и браузерная приёмка. Тикет перенесён в
`tickets/Done/from_MVP0.5/2026-12-24/`.
