# 2FA в web: настоящий QR + `verify-enable` (P0, вопрос 1а)

**Создан:** 29.12.2026 01:45 +05 (unix 1798490800)
**Статус:** `[ ]`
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

- [ ] 1. `services/api.ts`: тип ответа `/2fa/setup` → `qrCodeUrl` (плюс
  `secret`, `backupCodes`); проверить всех потребителей.
- [ ] 2. `TwoFactorScreen.tsx`: убрать `generateQRPlaceholder` (строки 84–115),
  рендерить настоящий QR из `qrCodeUrl` (как `screens/download/components/QRCode.tsx`
  или через `qrcode`, который уже в зависимостях web).
- [ ] 3. Setup-режим: вызывать `/2fa/verify-enable` (`routes/auth.ts:106`) —
  добавить метод в `services/api.ts` по образцу mobile
  (`mobile-android/src/services/api.ts:215`); verify-код для входа оставить на
  `/2fa/verify`.
- [ ] 4. Проверка: `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0;
  web vitest → 0 failed; `vite build` → exit 0; тест на setup-сценарий
  (verify-enable вызывается, QR не заглушка).
- [ ] 5. Продукт: браузерная проверка включения 2FA на web (вход с кодом после
  включения) — вывод/скриншот в «Результат».

## Связано (не здесь)

- Сканирование QR **камерой** на узких экранах — тикет `1798490804`
  (уточнение владельца к вопросу 1).
- Устаревшие макеты 2FA (mobile/desktop) — тикет `1798490801` (вопрос 14а).

## Результат

- (заполнить по ходу: что изменено, выводы проверок)