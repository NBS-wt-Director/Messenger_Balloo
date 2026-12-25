# Тикет 1798197418 — Владелец группы, меню администратора, новые экраны, права на мобильном

**Создан:** 25.12.2026 (unix 1798197418)
**Источник:** владелец (чат 25.12.2026) — разбор после деплоя `a6409fc`.
**Статус:** `[x]` — код готов и проверен; перенесён в `Done/` 25.12.2026 по
правилу автопилота `1797841200` (остался только шаг владельца: скрипт
`assign-group-owners.cjs` на проде, деплой, браузерная приёмка).
Остаток владельца — в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`, раздел
«Задачи владельцу — 25.12.2026 (тик. 1798197418 …)».

## Запрос владельца (дословно по смыслу)

1. Проверить, назначается ли при создании группы владелец (owner = администратор
   группы с полными правами). Если нет — исправить: создатель ВСЕГДА owner, пока
   САМ не передаст роль другому. В любом случае — назначить owner всем
   существующим группам (аккаунт `o8eryuhtin`). Проверить и исправить, почему у
   групп не показывается меню администратора.
2. Проверить новые экраны: не дублируется ли шапка+подвал, присутствуют ли,
   загружаются ли.
3. Проверить запрос прав на камеру/микрофон на мобильном (при попытке —
   «камера занята другим устройством»).

## Что проверено (факты из кода)

### 1. Владелец при создании группы

- **Назначается:** `packages/server/src/services/chatService.ts:252` — при
  создании `group`/`channel` создателю пишется `UserChat.role = 'owner'`.
  Через этот же сервис идут `POST /api/chats` и `POST /api/v1/groups`
  (`routes/groups.ts:131`). Service API (`serviceController.createChat`) тоже
  ставит owner (явный `ownerId` или первый участник).
- **Дыры в защите owner:**
  - `chatController.updateMemberRole` (стр. 587) проверяет только
    `memberUserId === req.user.id && role !== 'owner'`; admin с правом
    `roles.manage` (входит в дефолтный набор `DEFAULT_CHAT_PERMISSIONS.admin`)
    может понизить owner'а.
  - `chatController.removeAdmin` (стр. 655): owner превращается в `admin` —
    любой admin с `roles.manage` может снять владельца.
  - `chatController.updateAdminRole` (стр. 712): admin с `roles.manage` может
    сменить роль owner'а на `admin`/`moderator`.
  - Передачи владения нет: если owner назначает другому `owner`, получается
    два owner'а, прежний не снимается.

### 2. Меню администратора у групп

- Вход в настройки группы/канала (`/group/:chatId/settings`,
  `/channel/:chatId/settings`) есть **только сразу после создания**
  (`CreateGroupScreen.tsx:269`). Из меню чата `⋮` (`ChatHeader.tsx:136-177`) и
  правой панели (`ChatInfoPanel.tsx`) перехода нет → у существующих групп
  меню администратора недоступно.
- Отдельное «подменю администратора» из отложенного тикета `1796296946` §3.3
  в MVP1 не реализовано; минимальный фикс — пункт «⚙️ Настройки группы/канала»
  в меню чата для owner/admin.

### 3. Новые экраны — шапка/подвал

- `VoiceChannelsScreen` (`/group/:chatId/voice`) — дочерний маршрут
  `MainLayout` (у него уже `AppTopbar` + `Sidebar` + `AppFooter`) И сам
  обёрнут в `PageChrome` (ещё раз `AppTopbar` + `Sidebar` + `AppFooter`) →
  **двойная шапка, двойной сайдбар, двойной подвал**.
- `GroupCallScreen` (`/group-call`) и `ActiveCallScreen` (`/active-call`) —
  вне `MainLayout`, `PageChrome` уместен, дубля нет.
- `GroupSettingsScreen` — внутри `MainLayout`, без `PageChrome`, дубля нет.

### 4. Права на камеру/микрофон на мобильном

- `packages/web/src/services/permissions.ts:95-99`: `NotReadableError` /
  `TrackStartError` (устройство занято) классифицируются как `'denied'` →
  в модалке прав показывается «Запрещено в браузере» + инструкция про
  настройки сайта, хотя право не запрещено — устройство занято другим
  приложением.
- `packages/web/src/services/callEngine.ts:88-101`: перед `getUserMedia`
  вызываются `ensurePermission('microphone')` и `ensurePermission('camera')`,
  которые открывают устройство и тут же закрывают трек, а следом
  `getUserMedia({audio, video})` открывает камеру ещё раз. На Android
  повторное открытие камеры, не успевшей освободиться, даёт
  `NotReadableError` («Камера занята другим устройством»).
- `PwaStartupGate` при запуске предлагает «Разрешить» для камеры/микрофона
  (решение §35 п.1/3) — на мобильном это открывает камеру на старте; при
  занятой камере — та же ошибка.

## План работ

- [x] Сервер: защита owner — только owner меняет роль owner'а/передаёт
      владение; admin с `roles.manage` не может понизить/снять owner;
      передача владения (owner → другой `owner` снимает прежнего до `admin`).
- [x] Скрипт `scripts/assign-group-owners.cjs` — назначить owner всем
      существующим группам (`o8eryuhtin`), идемпотентно, `--dry-run`;
      на проде запускает владелец.
- [x] Клиент: пункт «⚙️ Настройки группы» / «⚙️ Настройки канала» в меню чата
      для owner/admin → `/group/:chatId/settings` / `/channel/:chatId/settings`.
- [x] Клиент: убрать двойной chrome на `/group/:chatId/voice` (убрать
      `PageChrome`, экран уже внутри `MainLayout`).
- [x] Клиент: права на мобильном — отдельное состояние `busy` для занятого
      устройства (не `denied`), понятный текст; убрать двойное открытие
      камеры/микрофона (`ensurePermission` перед `getUserMedia`) в
      `callEngine` и `VoiceMessageModal`; `DeviceCheckModal` освобождает
      прошлый поток перед повторной проверкой; `PairScanScreen` — понятный
      текст про занятое устройство.
- [x] Проверки: тесты server/web, `tsc --noEmit`, `vite build`.

## Результат

### Сервер (`packages/server/src/controllers/chatController.ts`)

- `updateMemberRole` (PUT `/api/chats/:id/members/:userId/role`):
  - owner'а не может понизить/сменить никто, кроме owner'а; admin с
    `roles.manage` при попытке назначить owner или тронуть owner'а → 403;
  - owner не может снять owner с себя → 400 («передайте владение»);
  - передача владения: назначенному owner'у прежние owner'ы понижаются до
    `admin` (в чате всегда один owner), их права синхронизируются.
- `removeAdmin` (DELETE `/api/chats/:id/admins/:adminId`): owner больше не
  понижается до admin молча — 400 «нельзя снять владельца, передайте
  владение».
- `updateAdminRole` (PUT `/api/chats/:id/admins/:adminId/role`): те же
  проверки owner'а + синхронизация прав (`syncChatAdminRole`) + понижение
  прежних owner'ов при передаче владения.

### Скрипт `scripts/assign-group-owners.cjs`

- Находит пользователя (`--user=`, по умолчанию `o8eryuhtin`), для каждой
  группы делает его owner'ом (если не участник — создаёт `UserChat`).
- Прежних owner'ов по умолчанию НЕ трогает (создатель остаётся owner до тех
  пор, пока сам не передаст владение); флаг `--demote-others` — понижает до
  `admin`.
- `--dry-run` — только отчёт; `--channels` — вместе с каналами.
- Проверено на локальной тестовой БД: dry-run → применение (19773 группы,
  19773 изменено) → повторный dry-run (0 изменено) — идемпотентен.

### Клиент

- `ChatHeader`: пункт «⚙️ Настройки группы» / «⚙️ Настройки канала» в меню
  чата (только если передан `onSettings`, т.е. пользователь — owner/admin);
  `ChatViewScreen` берёт роль из `GET /api/chats/:id/reactions` (`myRole`) с
  подстраховкой на `role` из store.
- `VoiceChannelsScreen`: убран `PageChrome` — маршрут и так дочерний для
  `MainLayout` (шапка/панель/подвал уже есть); дубль шапки/подвала устранён.
- `permissions.ts`: новое состояние `busy` (`NotReadableError`/
  `TrackStartError`/`OverconstrainedError`) — «занято другим устройством»,
  не «запрещено»; `permissionFailureMessage()` — человекочитаемая причина.
- `PwaStartupGate`: `busy` попадает в модалку с кнопкой «Повторить» и
  объяснением, а не инструкцией про настройки сайта.
- `callEngine.getLocalStream`: убран `ensurePermission` перед `getUserMedia`
  (двойное открытие устройства → `NotReadableError` на Android); ошибки
  `getUserMedia` показываются по-русски по `err.name`
  (`callMediaErrorMessage`).
- `VoiceMessageModal`: убран `ensurePermission('microphone')` перед
  `getUserMedia` (та же причина).
- `DeviceCheckModal`: перед повторной проверкой освобождается прошлый поток
  микрофона/камеры (иначе «занято» из-за собственного прежнего захвата).
- `PairScanScreen`: `NotReadableError`/`TrackStartError` → «Камера занята
  другим приложением или устройством. Закройте его и повторите».
- `docs/05-frontend-spec.md`: раздел «Права при запуске» обновлён (состояние
  `busy`, правило «не вызывать `ensurePermission` перед `getUserMedia`»).

### Проверки (команды запущены, вывод приложен в сессии)

- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0;
- `pnpm --filter @balloo/server build` (tsc) → exit 0;
- `pnpm --filter @balloo/server test -- --runInBand src/__tests__/chats.test.ts`
  → PASS, 41 passed (включая 4 новых теста owner-защиты);
- `pnpm --filter @balloo/server test -- --runInBand` (chat-rights-unified,
  chat-restrictions, chat-settings-writer) → 3 PASS, 20 passed;
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0;
- `pnpm --filter @balloo/web test` → 101 файл, 789 passed;
- `pnpm --filter @balloo/web build` (tsc && vite build) → exit 0,
  `index-YdbOc09y.js`;
- точечные: `ChatHeader.menu` (8), `permissions` (6), `PwaStartupGate` (5),
  `voice-channels` + `PairScanScreen` (10) → все PASS.

### Что осталось владельцу

- Запуск `scripts/assign-group-owners.cjs` на проде (SSH нет у ассистента):
  сначала `--dry-run`, затем применение. Команды — в `СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`.
- Деплой (сначала API — защита owner; затем web — меню/права/дубль chrome)
  и браузерная приёмка по разделу «Что осталось владельцу».

### Границы изменения

- Права на мобильном проверялись кодом и тестами (не живым Android-устройством):
  состояние `busy` и тексты покрыты юнит-тестами; на устройстве подтвердит
  владелец при приёмке.
