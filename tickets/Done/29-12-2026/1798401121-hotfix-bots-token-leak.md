# Hotfix: утечка токенов ботов в `GET /api/bots` (вопрос 34 → ответ «а»)

**Создан:** 28.12.2026 00:51 +05 (unix 1798401121)
**Статус:** `[x]` — код, тесты и коммит готовы (`283fc26`)
**Приоритет:** P0 — секреты отдаются всем авторизованным в проде
**Решение владельца:** 34 → (а) hotfix отдельным тикетом.

## Суть

`packages/server/src/services/botService.ts` возвращает поле `token` в списках
ботов (`getBots`, `getBot`) — любой авторизованный пользователь видит токены
чужих ботов. Токен нужен только владельцу и только при создании.

## Шаги

- [x] 1. `botService.getBots` — убрать `token` из select и из `BotResponse` списков.
- [x] 2. `botService.getBot` — токен отдавать только владельцу (или убрать из ответа; владельцу — отдельным полем при запросе своих).
- [x] 3. `createBot` — оставить токен в ответе владельцу (единственное место выдачи).
- [x] 4. `bot.test.ts` — перевернуть тест «список содержит токен созданного бота» (строки 69–86) на «список НЕ содержит токенов»: `expect(bot.token).toBeUndefined()`; проверить, что в ответе `POST /api/bots` токен есть.
- [x] 5. Проверка: `pnpm --filter @balloo/server exec jest bot.test.ts --runInBand` → 0 failed; `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- [x] 6. Коммит: `fix(bots): не отдавать токены ботов в публичных списках (утечка, вопрос 34)`.
  ✅ 29.12.2026: коммит `283fc26` в истории (grep `git log --oneline | grep "токены ботов"`); тест перевёрнут — `bot.test.ts:130 expect(bot.token).toBeUndefined()`.

## Стоп-условия

Не менять модель `Bot` и миграции не нужны — правится только выдача.

## Результат

- `botService.ts`: `BotResponse` без `token`, `CreatedBotResponse` — токен только в
  ответе на создание; `getBots`/`getBot` — без токена в select.
- `BotsScreen.tsx` (web): токен показывается только что созданного бота
  (из ответа POST), в списке — маска без токена и без кнопки копирования.
- `bot.test.ts`: кейс перевёрнут — «НЕ содержит токенов ботов».
- Проверки: `jest bot.test.ts --runInBand` → **9 passed, 0 failed**;
  `@balloo/server tsc --noEmit` → exit 0; `@balloo/web tsc --noEmit` → exit 0.
