# «Мои устройства»: реальный список и отзыв на сервере (вопрос 3а)

**Создан:** 29.12.2026 01:45 +05 (unix 1798490803)
**Статус:** `[x]` — выполнен 29.12.2026 (шаги 1–8, коммит `215f197`; браузерная
проверка перенесена в тикет `1798500600`, пункт H2)
**Экран:** `1_01_21` (принят в MVP1).
**Решение владельца:** 3а — реализовать реальный список устройств/сессий и отзыв;
**в админку список не выносить** (только пользовательский экран).

## Факты

- Сервер — заглушка: `packages/server/src/services/deviceService.ts:22,37,42`.
- Mobile обходит заглушку и показывает свои данные:
  `packages/mobile-android/src/screens/MyDevicesScreen.tsx:10`.

## Шаги

- [x] 1. Данные: определить источник сессий (JWT-сессии/refresh-токены; при
  необходимости — аддитивная модель `UserSession`/`Device` в
  `packages/shared/prisma/schema.prisma` + миграция). Только аддитивно.
  — Новая модель НЕ потребовалась: в схеме уже есть `Device` и `Session`
  (`sessions.sessionToken` = familyId выдачи); строки `Session` пишет
  `authService.generateTokens`. Миграции нет — `git diff` по
  `packages/shared/prisma` пуст.
- [x] 2. Сервис: `deviceService` — реальный список (устройство, платформа, IP,
  последняя активность, текущая сессия) + `revoke(sessionId)` с инвалидацией
  токенов.
- [x] 3. Роуты: `GET /api/devices`, `DELETE /api/devices/:id` (или
  `/sessions/:id`) — по существующей конвенции `routes/`.
  — Использованы СУЩЕСТВУЮЩИЕ маршруты `GET /api/devices` +
  `DELETE /api/devices/:deviceId` (`routes/auth.ts:116-119`); дублей не
  заведено. DELETE принимает id сессии, familyId или id устройства.
- [x] 4. Клиент web: экран «Мои устройства» → реальный список + кнопка «Выйти»
  (убрать захардкоженные данные).
- [x] 5. Клиент mobile-android: убрать обход заглушки, перевести на те же
  эндпоинты.
- [x] 6. **Не добавлять** список устройств в `web-admin` (прямое указание
  владельца). — `packages/web-admin` не тронут (проверено `git status`).
- [x] 7. Проверка: `tsc --noEmit` (server, web, mobile), jest server → 0 failed,
  тест на отзыв (отозванная сессия → 401).
- [x] 8. Коммит: `feat(server): реальный список устройств и отзыв сессий (вопрос 3а)`.

## Архитектура (как работает отзыв)

- Access-токен — stateless JWT, поэтому инвалидация — серверная метка в Redis
  по `familyId` выдачи (`sessionRevocation.revokeSessionFamily`);
  `middleware/auth` сверяет `familyId` access- и refresh-токенов с меткой на
  каждом запросе → отозванная сессия получает `401 token_revoked`.
- `familyId` добавлен в access-payload (у старых токенов поля нет — они
  отзываются только общим отзывом по пользователю, метка `revoked-at:`).
- Плюс флаг `revoked` у refresh-токенов этой family в БД — переживает потерю
  метки в Redis.
- Redis недоступен → fail-open (запрос проходит): полный отказ Redis не должен
  ронять весь API; ограничение зафиксировано в шапке `sessionRevocation.ts`.

## Результат

Выполнено 29.12.2026 (основной объём — субагент, доводка и проверки — главный
агент):

**Сервер:**
- `services/deviceService.ts` — заглушка заменена: реальный список из
  `devices` + активные `sessions` (TTL не истёк, не отозвана); сессия без
  devices-строки (напр. после регистрации) отдаётся отдельной записью, чтобы
  у нового пользователя список не был пустым; `isCurrent` по `familyId` из
  токена; `revoke` — по id сессии / familyId / id устройства (гасит все
  сессии устройства).
- `services/sessionRevocation.ts` — добавлен `revokeSessionFamily` /
  `isFamilyRevoked` (ключ `revoked-family:<familyId>`, TTL = TTL refresh-токена).
- `middleware/auth.ts` — проверка family-метки в `authRequired` и `authRefresh`;
  `familyId` пробрасывается в `req.user`.
- `controllers/deviceController.ts`, `controllers/authController.ts` — выдача
  токенов несёт `familyId`; ответы устройств — реальные DTO
  (`{ devices, currentDeviceId }`).
- Тест `__tests__/device-sessions.test.ts` (новый): отзыв сессии → тот же
  access-токен получает `401 token_revoked`; refresh этой family → 401;
  «завершить все остальные» не отзывает текущую; без авторизации → 401.
- `__tests__/desktop.test.ts` — синхронизирован с новым ответом API.

**Клиенты:**
- web `screens/my-devices/MyDevicesScreen.tsx` — реальный `api.getDevices()`
  (типизированные `DeviceListItem`/`DeviceSessionDto`), отзыв кнопкой;
  `services/api.ts` — `getDevices` типизирован, добавлен `revokeDeviceSession`.
- mobile `MyDevicesScreen.tsx` — обход заглушки убран, те же эндпоинты;
  `services/api.ts` — `getMyDevices`/`getAuthDevices` типизированы,
  `revokeDeviceSession` добавлен, `revokeAuthDevice` переведён на
  `/api/devices/:id`.
- `web-admin` не тронут (запрет владельца соблюдён).

**Проверки (29.12.2026):**
- `tsc --noEmit`: server → OK, web → OK, mobile-android → OK (все exit 0).
- `pnpm --filter @balloo/server test` (jest --runInBand) →
  **92 suites / 1163 tests passed, 0 failed**, включая новый
  `device-sessions.test.ts` (5.488s) и точечный повтор `desktop.test.ts`
  (20/20 после единичного flaky-сбоя первого прогона).
- Миграций не требуется: `git diff --stat -- packages/shared/prisma` пуст.

**Осталось (вне репозитория):** браузерная приёмка экрана «Мои устройства»
после деплоя (владелец).
