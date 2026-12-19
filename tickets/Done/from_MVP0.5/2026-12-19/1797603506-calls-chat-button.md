# Тикет 1797603506 — Звонки: кнопка 📞 в шапке чата

**Создан:** 18.12.2026 19:20 (unix 1797603506)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** ответ 42 «а» — кнопку 📞 в чате чиним вместе со звонками — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель
Кнопка 📞 в шапке чата (сейчас `console.log`) запускает реальный звонок собеседнику в 1-на-1 чате.

## Подзадачи
- [x] 1. Найти `console.log`-заглушку кнопки 📞 в шапке чата (`ChatViewScreen` / `Topbar`).
  - `packages/web/src/screens/chat/ChatViewScreen.tsx`: `handleCall` был `console.log(\`${type} call\`)`; кнопки рисует `components/chat/ChatHeader.tsx` (📞/📹).
- [x] 2. Подключить инициацию звонка через API/WS из `1797603501`.
  - `handleCall` → `api.startCall(activeChat.peer.id, type)` (POST `/api/calls`, статус `ringing`) → `navigate('/active-call', { state: { callId, peerId, peerName, callType } })` — тот же путь, что у `CallStartModal` (`CallsScreen.tsx:294`).
- [x] 3. В групповом чате кнопка 📞 ведёт к групповому звонку (зависит от `1797603508`; до этого — скрыть или «Скоро», решение записать).
  - **Решение:** кнопки 📞/📹 в групповом чате и канале **disabled** с подсказкой «Групповой (видео)звонок — скоро» (проп `callDisabled` в `ChatHeader`, выставляется как `activeChat.type !== 'direct'`). Групповые звонки — тикет `1797603508` (нужен SFU + coturn, тикет `1797603502`).

## Критерии готовности
- [x] Клик 📞 в 1-на-1 чате → экран исходящего звонка; у собеседника — экран входящего (`1797603503`) — код тот же, что у `CallStartModal`.
- [x] В консоли браузера нет `console.log`-заглушки при клике (`grep -n "call\`" ChatViewScreen.tsx` — заглушки нет).
- [x] `tsc --noEmit` web exit 0; тесты 0 failed.

## Проблемы и решения
- `activeChat.peer` есть только у direct-чатов (`store/chatStore.ts:20`); для групп/каналов звонка не создаём — см. п.3.
- Покрытие: новый тест `packages/web/src/__tests__/components/ChatHeader.call.test.tsx` (2 теста: direct — `onCall('audio'|'video')`; group — кнопки disabled и `onCall` не вызывается).

## Результат
- `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web test` → Test Files: 85 passed (85); Tests: 675 passed (675)
- `pnpm --filter @balloo/web build` → `✓ built in 9.99s`, `dist/assets/index-De-FPJlQ.js`, EXIT=0

> **Закрыт 19.12.2026 (автопилот `1797663801`):** код готов и проверен; остаток —
> только браузерная приёмка (клик 📞 в 1-на-1 чате → звонок; в групповом — кнопки
> «Скоро»). Запись в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1.9); перенос в
> `tickets/Done/from_MVP0.5/2026-12-19/`.