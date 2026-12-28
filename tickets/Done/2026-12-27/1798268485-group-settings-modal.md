# Тикет 1798268485 — Настройки группы/канала: модалка в чате вместо отдельного экрана

**Создан:** 26.12.2026 (unix 1798268485)
**Статус:** в работе
**Закрыт 27.12.2026 → `tickets/Done/2026-12-27/`:** код (`aff5fb4`) задеплоен 27.12 (`218d021`); остаток — браузерная приёмка H1–H2 → тикет `1798230219`.
**Источник:** владелец 26.12.2026 (приёмка `7b0f4d6`): «давай не отдельным
экраном а всплывающем окном в экране чате. со вкладками». Плюс баг: «при
создании чата, после создания происходит — чат создаётся, выскакивает эта
ошибка и приходится вручную открывать чат — вместо открытия нового выдаёт то
же самое».

## Найденные факты (замеры)

1. **Баг после создания группы:** `CreateGroupScreen.tsx:269` после
   `api.createGroup` делает `navigate('/group/${created.id}/settings')` — уезжает
   на экран настроек (который падал с `m.user` — починен в `1d758a1`), а не
   открывает сам чат. Пользователь видит не новый чат, а настройки/ошибку.
2. **Тот же баг-маппинг в канале:** `ChannelSettingsScreen.tsx:98` —
   `m.user.id` при плоской форме сервера (`chatService.ts:686`). Канал создаётся
   через `CreateChannelScreen.tsx:202` → `navigate('/chat')` (тут ок), но экран
   настроек канала падает так же.
3. **Текущая архитектура настроек:** отдельный экран `GroupSettingsScreen`
   (2396 строк) + `ChannelSettingsScreen` (724 строки), маршруты
   `/group/:chatId/settings` и `/channel/:chatId/settings` (`router/index.tsx:606,623`),
   вход из меню чата `ChatHeader` (`onSettings` → `navigate`,
   `ChatViewScreen.tsx:1038-1047`).
4. **Паттерн модалки в проекте:** `InviteQrModal` — portal в `document.body`
   (`createPortal`, `InviteQrModal.tsx:538`), оверлей `.iq-overlay`
   (`invite-qr.css`), Escape-закрытие, `data-testid`. Внутренние модалки
   (`ContactPickerModal`, z-index 1000) рендерятся inline — при portal-родителе
   с z-index 1200 они уйдут под оверлей → нужно поднять z-index вложенным.
5. **Создание группы:** `POST /api/chats` (`chatController.ts:153`) отдаёт
   `{ ...data, inviteLink }`; `data` из `chatService.createChat` — id/type/name/
   avatarUrl/inviteCode/createdAt/updatedAt/memberCount.

## Подзадачи

- [x] 1. `GroupSettingsScreen`: props `chatId?`/`onClose?` (fallback на
      `useParams`); рендер через portal с оверлеем + заголовок «Настройки
      группы» + крестик; классы `.gs-*` вместо `page-layout`/`settings-*`
      (sidebar → горизонтальная лента вкладок `.gs-tabs`); CSS в
      `styles/group-settings.css`.
- [x] 2. `ChannelSettingsScreen`: props + portal + фикс `m.user.id` → плоская
      форма (`m.user ?? m`); заголовок «Настройки канала».
- [x] 3. `ChatViewScreen`: `onSettings` → `setSettingsModalOpen(true)` (вместо
      navigate); рендер модалок настроек по типу чата.
- [x] 4. `CreateGroupScreen`: после создания — `navigate('/chat/${created.id}')`
      (открыть новый чат), без перехода в настройки.
- [x] 5. `ContactPickerModal`: z-index 1000 → 1300 (поверх настроек-модалки
      z-index 1200).
- [x] 6. Тесты: селекторы `.settings-nav__item` → `.gs-tab` (4 места);
      смоук-тесты экранов зелёные.
- [x] 7. Проверки (26.12.2026): web `tsc --noEmit` exit 0;
      `vitest src/__tests__/screens/` → **36 файлов / 220 tests passed**;
      `vite build` web exit 0 (`index-COIDjAZZ.js`).

## Критерии готовности

- [x] `pnpm --filter @balloo/web exec tsc --noEmit` exit 0;
- [x] тесты screens (36 файлов / 220 tests) зелёные;
- [x] `vite build` exit 0;
- [ ] после деплоя: меню чата `⋮` → «⚙️ Настройки группы» открывает модалку с
      вкладками поверх чата; создание группы → открывается новый чат (без ошибки).

## Результат

- Настройки группы/канала — модалка (портал в `document.body`, оверлей
  `.gs-overlay` z-index 1200, Escape/клик по фону/крестик закрывают) с
  горизонтальной лентой вкладок; экран-маршрут `/group|channel/:chatId/settings`
  сохранён для совместимости (рендерится экранно, без `onClose`).
- Баг создания группы: `CreateGroupScreen` больше не уводит на экран настроек —
  `navigate('/chat/${created.id}')`, открывается новый чат.
- Канал: тот же дефект `m.user.id` починен (`m.user ?? m`).
- `ContactPickerModal` поднят до z-index 1300 (открывается из настроек).
- Остаток: деплой web и браузерная проверка (C1 + создание группы).
