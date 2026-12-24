# Тикет 1798105300 — PWA: платформа в действиях, проверка прав, предложение установки

**Создан:** 24.12.2026
**Статус:** `[ ]`
**Источник:** задача владельца (24.12.2026) + решения `РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §35.

## Цель

1. PWA определяет платформу и пишет её в действия пользователя; факт фиксации
   платформы упомянут в пользовательском соглашении и политике неразглашения.
2. При каждом запуске проверяет все права; если какого-то не хватает —
   запрашивает (по жесту пользователя).
3. При каждом запуске с мобильного устройства проверяет, установлено ли PWA;
   если нет — предлагает установить (один раз).

## Решения владельца (§35)

| № | Вопрос | Решение |
|---|---|---|
| 1 | Какие права проверять | уведомления, микрофон, камера, геолокация, буфер обмена; список расширяемый |
| 2 | `denied` | модалка с инструкцией «Разрешить в настройках сайта» |
| 3 | Когда запрашивать | при запуске: проверка → модалка со списком и кнопкой «Разрешить» |
| 4 | Предложение установки | один раз («Установить» / «Не сейчас» → localStorage); плюс правило: при запуске функции, требующей права, запрашивать это право |
| 5 | iOS/Safari | инструкция «Поделиться → На экран Домой» |
| 6 | Действия с платформой | создание чата, приглашение, вход, отправка сообщения + регистрация, загрузка файлов, звонки, реакции |
| 7 | Формат платформы | `web-chrome-android`, `pwa-ios-safari`, `desktop-electron`; MVP2 — вывод, MVP3 — платное отключение/подмена |
| 8 | Хранение | таблица `UserActionLog` (`userId`, `action`, `platform`, `createdAt`) |
| 9 | Соглашение/политика | черновик пункта готовит ассистент, владелец утверждает |
| 10 | Порядок | `1798055800` → `1798055900` → этот тикет |

## Правило (зафиксировано)

> **При запуске функции, требующей конкретного права (микрофон, камера,
> геолокация, буфер обмена, уведомления), запрашивать это право** — если оно
> ещё не предоставлено. Это дополняет проверку прав при запуске приложения.

> **Расширение списка прав:** список прав — единая константа
> (`WEB_PERMISSIONS` в `packages/web/src/services/permissions.ts`). При
> потребности добавить право — обновить константу и раздел «Права» в
> `docs/05-frontend-spec.md`.

## Проект

### Данные (только аддитивная миграция)

- `UserActionLog`: id, userId (FK users cascade, nullable для анонимных?),
  action (VarChar 64), platform (VarChar 64), createdAt BigInt.
  `@@index([userId, createdAt])`, `@@index([action])`, `@@map("user_action_logs")`.

### Сервер

- `POST /api/v1/actions/log` (или сервисный хелпер в существующих эндпоинтах):
  `{ action, platform }` — пишет строку для текущего пользователя.
- Платформа дополнительно прокидывается в: создание чата, приглашение,
  вход, отправка сообщения, регистрация, загрузка файла, звонок, реакция.

### Клиент (`packages/web`)

- `src/services/platform.ts` — `detectPlatform()` → `web-chrome-android` /
  `pwa-ios-safari` / `desktop-electron` (userAgentData + fallback UA +
  `display-mode: standalone`).
- `src/services/actionLogger.ts` — отправка `{ action, platform }` на сервер.
- `src/services/permissions.ts` — константа `WEB_PERMISSIONS` (notifications,
  microphone, camera, geolocation, clipboard), `checkPermissions()`,
  `requestPermission(name)` (по жесту), `isDenied(name)`.
- `src/components/AppStartupGate.tsx` — при запуске: проверка прав → модалка;
  `denied` → инструкция; мобильное устройство + не установлено → один раз
  предложение установки (Android — `beforeinstallprompt`, iOS — инструкция).
- В функциях, требующих право, — вызов `requestPermission` перед действием.

### Документация

- `docs/05-frontend-spec.md` — раздел «PWA: платформа, права, установка» +
  правило расширения списка прав.
- `RulesScreen.tsx`, `PrivacyScreen.tsx`, `PRIVACY.md` — черновик пункта о
  фиксации платформы/устройства (на утверждение владельцу).

### MVP2/MVP3 (зафиксировано, не реализуем сейчас)

- MVP2: вывод платформы в UI/админке.
- MVP3: отключение или искусственная подмена отображаемой платформы за
  баллы / платный тариф.

## Подзадачи

- [x] 1. Модель `UserActionLog` + аддитивная миграция.
- [x] 2. Сервер: логирование действий с платформой + тесты.
- [x] 3. Клиент: `platform.ts`, `actionLogger.ts`, интеграция в 8 действий.
- [x] 4. Клиент: `permissions.ts` + модалка при запуске + правило запроса при функции.
- [x] 5. Клиент: предложение установки PWA на мобильном (один раз, iOS-инструкция).
- [x] 6. Документация + черновик пункта в соглашении/политике.
- [x] 7. Тесты клиента (platform, permissions, install prompt).

## Ход выполнения (24.12.2026)

### Сервер

- `packages/shared/prisma/schema.prisma` — модель `UserActionLog`
  (`userId`, `action`, `platform`, `createdAt`, индексы) + relation `User`;
  миграция `20261224160000_user_action_logs` (применена `prisma migrate deploy`).
- `packages/server/src/services/actionLogService.ts` — `USER_ACTIONS`
  (8 действий) + `logUserAction` (валидация, пустая платформа → `unknown`).
- `packages/server/src/controllers/actionLogController.ts`,
  `routes/actions.ts` — `POST /api/v1/actions/log` (authRequired);
  `routes/index.ts` — монтирование `/api/v1/actions`.
- Тест `action-log.test.ts` (3): запись с платформой, 401 без авторизации,
  400 на неизвестное действие, `unknown` при пустой платформе.

### Клиент (`packages/web`)

- `src/services/platform.ts` — `detectPlatform()` (`kind-browser-os`,
  `desktop-electron`), `isStandalonePwa()`, `isMobileDevice()`.
- `src/services/actionLogger.ts` — `logUserAction(action)` (best-effort,
  `keepalive`); интеграция в `api.ts`: `createChat`/`createGroup`
  (`chat_created`), `createInviteLink`/`createInviteLinkV2` (`invite_created`),
  `login`, `register`, `sendMessage` (`message_sent`), `uploadFile`
  (`file_upload`), `startCall` (`call_started`), `reactToMessage`
  (`reaction_added`).
- `src/services/permissions.ts` — `WEB_PERMISSIONS` (5 прав, расширяемый
  список), `queryPermission`, `requestPermission` (по жесту),
  `ensurePermission` (правило «функция → право»), `checkAllPermissions`.
- `src/components/PwaStartupGate.tsx` — при запуске: модалка прав для
  `prompt`/`denied` (для `denied` — инструкция «настройками сайта»,
  закрытие на сессию вкладки); на мобильном без standalone — один раз
  предложение установки (Android `beforeinstallprompt`, iOS — инструкция
  «Поделиться → На экран Домой»), отказ в `localStorage`.
- `src/App.tsx` — `<PwaStartupGate />`.
- `callEngine.ts`, `VoiceMessageModal.tsx` — `ensurePermission('microphone'
  /'camera')` перед `getUserMedia` (правило §35 п.4).

### Документация

- `docs/05-frontend-spec.md` — раздел «📱 PWA: платформа, права при запуске,
  установка на мобильном» + правило расширения списка прав.
- `RulesScreen.tsx` — п.7.2 (фиксация платформы в действиях);
  `PrivacyScreen.tsx` — п.3.2 и цель обработки (аналитика безопасности по
  платформе). Черновик на утверждение владельцу.

### Проверки

- `tsc --noEmit` (server, web) — exit 0.
- `jest action-log.test.ts` — 3 passed; полный server jest —
  **86 suites / 1111 tests passed**.
- web vitest — **100 files / 780 tests passed** (новые: platform 4,
  permissions 4, PwaStartupGate 5; поправлен `api.upload.test.ts` под
  логирование).
- `vite build` (web) — exit 0.
- `scripts/server_routes.txt` — перегенерирован (423 маршрута).

### Утверждение владельцем (24.12.2026)

- Формулировки п.7.2 (`RulesScreen`) и п.3.2/4 (`PrivacyScreen`) о фиксации
  платформы — **утверждены владельцем 24.12.2026** (В1-A, В2-A).

## Критерии готовности

- `tsc --noEmit` exit 0; тесты 0 failed; миграция применена.
- Действия пишут платформу; при запуске проверяются права; на мобильном
  один раз предлагается установка.
