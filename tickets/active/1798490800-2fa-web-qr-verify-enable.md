# 2FA в web: настоящий QR + `verify-enable` (P0, вопрос 1а)

**Создан:** 29.12.2026 01:45 +05 (unix 1798490800)
**Статус:** `[~]` — код готов и проверен (шаги 1–4, коммит `3c63252`); шаг 5 (браузерная
приёмка) перенесён в тикет `1798500600` (пункт H1) 29.12.2026.
**Источник:** вопросник `1798467247` (Ф3, Ф4), ответ владельца — **1а**.
**Экран:** `1_01_30` (принят в MVP1). Сейчас включение 2FA на web физически не
завершается — блокер, а не косметика.

## Факты

- Сервер отдаёт `qrCodeUrl` — `packages/server/src/services/authService.ts:1449`,
  `controllers/authController.ts:723`.
- Клиент читает `data.qrCode` — `packages/web/src/services/api.ts:284`;
  при отсутствии поля рисуется canvas-заглушка
  (`screens/auth/TwoFactorScreen.tsx:84-115,123`).
- В setup-режиме вызывается `/2fa/verify` (`TwoFactorScreen.tsx:145`), а не
  `/2fa/verify-enable` (`packages/server/src/routes/auth.ts:106`); этот
  эндпоинт web не вызывает вовсе (mobile вызывает —
  `mobile-android/src/services/api.ts:215`).

## Шаги

- [x] 1. `services/api.ts`: тип ответа `/2fa/setup` → `qrCodeUrl` (плюс
  `secret`, `backupCodes`); проверить всех потребителей.
- [x] 2. `TwoFactorScreen.tsx`: убрать `generateQRPlaceholder` (строки 84–115),
  рендерить настоящий QR из `qrCodeUrl` (как `screens/download/components/QRCode.tsx`
  или через `qrcode`, который уже в зависимостях web).
- [x] 3. Setup-режим: вызывать `/2fa/verify-enable` (`routes/auth.ts:106`) —
  добавить метод в `services/api.ts` по образцу mobile
  (`mobile-android/src/services/api.ts:215`); verify-код для входа оставить на
  `/2fa/verify`.
- [x] 4. Проверка: `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0;
  web vitest → 0 failed; `vite build` → exit 0; тест на setup-сценарий
  (verify-enable вызывается, QR не заглушка).
- [!] 5. Продукт: браузерная проверка включения 2FA на web (вход с кодом после
  включения) — требует владельца (деплой + браузер); выполнится после деплоя.

## Связано (не здесь)

- Сканирование QR **камерой** на узких экранах — тикет `1798490804`
  (уточнение владельца к вопросу 1).
- Устаревшие макеты 2FA (mobile/desktop) — тикет `1798490801` (вопрос 14а).

## Результат

Выполнено 29.12.2026 (шаги 1–4):

- `packages/web/src/services/api.ts`: тип `enable2FA` → `{ qrCodeUrl, secret,
  backupCodes }` (факт сервера: `authService.ts:1447-1451` отдаёт
  `qrCodeUrl` = `otpauth://totp/…`); добавлен метод `verify2FAEnable(code)` →
  `POST /api/auth/2fa/verify-enable` (по образцу mobile
  `mobile-android/src/services/api.ts:214-218`). Потребитель `enable2FA` один —
  `TwoFactorScreen.tsx` (grep `enable2FA|verify2FA` по `packages/web/src`).
- `packages/web/src/screens/auth/TwoFactorScreen.tsx`: удалён
  `generateQRPlaceholder` (canvas-заглушка); QR кодируется на клиенте из
  `qrCodeUrl` через `qrcode` (`QRCodeLib.toString`, SVG — тот же паттерн, что в
  `screens/auth/AddDeviceScreen.tsx:51-71`); setup-подтверждение теперь зовёт
  `api.verify2FAEnable` (ранее звал `/2fa/verify` — входной эндпоинт, включение
  не завершалось); после успеха `updateUser({ isTwoFAEnabled: true })`; из
  размеченного блока убран `borderRadius: '8px'` (правило скруглений, чистка по
  касанию).
- Тест `packages/web/src/__tests__/screens/TwoFactorScreen.test.tsx`: +3 теста
  setup-сценария (QR — svg из otpauth, не png-заглушка; секрет для ручного
  ввода; `verify2FAEnable('123456')` вызывается, `verify2FA` в setup НЕ
  вызывается, backup-коды на шаге 4).

Проверки (29.12.2026):

- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0 (`TSC_OK`).
- `vitest run src/__tests__/screens/TwoFactorScreen.test.tsx` → 9 passed (9).
- `pnpm --filter @balloo/web test` → **112 files / 874 tests passed, 0 failed**.
- `pnpm --filter @balloo/web build` (tsc + vite) → `✓ built in 15.53s`, exit 0.

Осталось (вне репозитория): шаг 5 — браузерная приёмка включения 2FA и входа с
кодом после включения (после деплоя, владелец). Замечание на будущее: кнопка
«Перегенерировать коды» на шаге 4 (`handleRegenerateCodes`) по-прежнему
генерирует коды на клиенте — серверного эндпоинта регенерации backup-кодов нет;
в объём тикета не входило, вынесено в наблюдение.
