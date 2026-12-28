Тип: ДЕБАГ

# Тикет 1798236500 — «Настройки группы»: экран падает с «Cannot read properties of undefined (reading 'id')»

**Создан:** 26.12.2026 (unix 1798236500)
**Статус:** `[~]` код готов и проверен; остаток — деплой (web) и повторная
проверка C1 приёмки.
**Закрыт 27.12.2026 → `tickets/Done/2026-12-27/`:** фикс `1d758a1` задеплоен 27.12 (`218d021`); остаток — повторная проверка C1 → тикет `1798230219`.
**Источник:** браузерная приёмка деплоя `7b0f4d6` (владелец, скриншот 26.12.2026):
`balloo.su/#/group/:chatId/settings` под `o8eryuhtin` — пустой экран с красным
текстом «Cannot read properties of undefined (reading 'id')». Пункт C1 чек-листа
`1798230219`.

## Найденные факты (замеры)

- Клиент `packages/web/src/screens/groups/GroupSettingsScreen.tsx:214-219`:
  `load()` мапит участников как `(info.members ?? []).map((m) => ({ id: m.user.id, user: m.user, ... }))`
  — ожидает вложенный объект `m.user`.
- Сервер `packages/server/src/services/chatService.ts:686-702` (`getChatInfo`,
  `GET /api/chats/:id`) отдаёт участников **плоско**: `{ id, username,
  displayName, avatarUrl, role, joinedAt, accountStatus, online, muted, mutedUntil }`
  — вложенного `user` нет. `m.user` → `undefined` → исключение в `load()` →
  `loadError` → красный текст и пустой экран (рендер `GroupSettingsScreen.tsx:795-801`).
- Почему всплыло сейчас: до тикета `1798197418` экран настроек группы открывался
  только сразу после создания; новый пункт меню «⚙️ Настройки группы» (`ChatHeader`)
  открыл его для существующих групп — дефект маппинга проявился.
- Тесты `group-settings.test.tsx` мокали `api.getChatInfo` вложенной формой —
  реальную форму сервера не покрывали (слепой тест).

## Подзадачи

- [x] 1. `GroupSettingsScreen.tsx:214-226`: маппинг участников под плоскую форму
      сервера (`const u = m.user ?? m; id: u.id, user: u, ...`). Остальные
      обращения (`m.user.username` и т.п.) идут по уже замапленному списку.
- [x] 2. Тест `group-settings.test.tsx`: «рендерит участников в ПЛОСКОЙ форме
      сервера (тик. 1798236500)» — `getChatInfo` в реальной форме
      (`chatService.ts:686-702`) → экран без `loadError`, участники видны.
- [x] 3. Проверки (26.12.2026): `tsc --noEmit` web exit 0;
      `vitest group-settings + screens.smoke` → **2 файла / 16 tests passed**;
      `vite build` web exit 0 (`index-B784Trnc.js`).

## Критерии готовности

- [x] `pnpm --filter @balloo/web exec tsc --noEmit` exit 0;
- [x] `group-settings` + `screens.smoke` тесты зелёные (16 passed);
- [x] `vite build` exit 0;
- [ ] после деплоя: C1 приёмки — экран открывается под owner'ом.

## Результат

- Причина: клиент ожидал вложенного `m.user`, сервер (`GET /api/chats/:id`)
  отдаёт плоских участников. До `1798197418` экран открывался только после
  создания группы (тогда данные приходили из другого места), новый пункт меню
  открыл его на реальных данных — дефект проявился.
- Фикс: 1 правка в `GroupSettingsScreen.tsx` + 1 тест в плоской форме.
- Остаток: деплой web (батч F2 без server) и повторная проверка C1.
