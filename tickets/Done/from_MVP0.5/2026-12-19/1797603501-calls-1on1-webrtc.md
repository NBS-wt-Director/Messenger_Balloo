# Тикет 1797603501 — Звонки 1-на-1: WebRTC + сигнализация + статусы

**Создан:** 18.12.2026 19:20 (unix 1797603501)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** владелец, ответы 44 («сначала звонки») и 35 «б» (1-на-1 + TURN + групповые), 39 (правила статусов) — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель
Рабочий звонок 1-на-1 в `balloo.su`: инициация, соединение (аудио/видео), завершение, корректные статусы.

## Подзадачи
- [x] 1. Аудит текущего кода звонков: `POST /api/calls`, история, `end`, WS-сигнализация, заглушка экрана активного звонка — список файлов в этот тикет.
  - Сервер: `packages/server/src/routes/calls.ts`, `controllers/callController.ts`, `services/callService.ts`, `ws/handlers.ts` (call.start/answer/decline/end — только relay, без SDP/ICE), `ws/types.ts`, модель `Call` (`packages/shared/prisma/schema.prisma:2031` — `status` VarChar(20), миграция не нужна).
  - Web: `screens/calls/CallsScreen.tsx`, `CallStartModal.tsx`, `screens/active-call/ActiveCallScreen.tsx` (была заглушка группового звонка), `services/api.ts` (startCall/endCall).
  - Установлено: `createCall` создавал звонок сразу `ongoing`; таймера 90 с не было; SDP/ICE не ретранслировались; клиентского WebRTC не было; история звонков на web парсила не тот формат API (сервер отдаёт `{calls, pagination}`).
- [x] 2. Сервер: модель статусов звонка (`ringing / ongoing / ended / missed / declined / cancelled / failed`), таймер 90 с на ответ.
  - `callService.ts`: `CallStatus`, `RING_TIMEOUT_MS = 90_000`, `createCall` → `status: 'ringing'` + `setTimeout` → `markMissed`; `answerCall`, `declineCall`, `cancelCall`, `failCall`, `__clearAllRingTimers`.
  - Вызываемый не онлайн → `CALLEE_OFFLINE` (409) — ответ 39.
  - `callController.ts`: `cancelCallCtrl`; `routes/calls.ts`: `POST /api/calls/:id/cancel`.
- [x] 3. WS-сигнализация: relay offer/answer/ICE между участниками.
  - `ws/types.ts`: входящий `call.signal` {callId, data:{sdp?, candidate?}}, исходящие `call.signal` (+`from`), `call.missed`, `call.cancelled`, `call.failed`.
  - `ws/handlers.ts`: `handleCallSignal` (проверка участника + relay остальным); `call.answer`/`call.decline`/`call.end` теперь persist-ят статус (`answerCall`/`declineCall`/`endCall`); `createCall` шлёт `call.incoming` вызываемому.
- [x] 4. Клиент (web): `RTCPeerConnection`, аудио/видео треки, экран активного звонка вместо заглушки.
  - `services/callEngine.ts`: `startOutgoingCall`, `acceptIncomingCall`, `handleCallSignal` (offer/answer/ICE + буфер кандидатов), `hangupCall`, `resetEngine`; ICE-серверы: STUN + TURN из `VITE_TURN_*` (код тикета 1797603502).
  - `services/callSignaling.ts`: `handleCallWsEvent` — раскладка `call.*` по `store/callStore.ts`.
  - `components/providers/PresenceProvider.tsx`: тот же единый WS приложения отдаёт `call.*` в `callSignaling` (второй сокет затирал бы presence — roomManager хранит одно соединение на пользователя).
  - `screens/active-call/ActiveCallScreen.tsx` переписан: статусы, таймер разговора, remote/local `<video>`, mute/camera/завершение, авто-возврат в `/calls`.
  - `screens/calls/CallStartModal.tsx` + `CallsScreen.tsx`: передают `callId/peerId/peerName/callType` в state навигации.
- [x] 5. Статусы по ответу 39: нет ответа 90 с → `missed`; вызываемый не онлайн → «не онлайн»; инициатор отменил до ответа → «отменён» + показать конкретный статус звонящему.
  - `callStatusText` в `store/callStore.ts`; `call.incoming/answered/declined/ended/cancelled/missed/failed` → `callSignaling.ts`.
- [x] 6. ICE-сервер: TURN — см. тикет `1797603502` (разблокирован 19.12.2026, ответ 74: coturn; env-переменные `VITE_TURN_URL/USERNAME/CREDENTIAL` поддержаны в `callEngine.ts`).

## Критерии готовности
- [x] `pnpm --filter @balloo/server exec tsc --noEmit` — exit 0.
- [x] `pnpm --filter @balloo/web exec tsc --noEmit` — exit 0.
- [x] `pnpm --filter @balloo/server test` — 71 набор, 976 тестов, 0 failed (в т.ч. новый `src/__tests__/calls.test.ts` — 8 тестов: CALLEE_OFFLINE, ringing, cancel/повторный 409, чужой 403, missed по таймеру, IDOR истории, ended).
- [x] `pnpm --filter @balloo/web test` — 84 файла, 673 теста, 0 failed (в т.ч. `src/__tests__/store/call-signaling.test.ts` — 8 тестов).
- [x] `pnpm --filter @balloo/web build` — exit 0, `dist/assets/index-vbFsOHcL.js`.
- [~] Ручной сценарий в браузере (А звонит Б → входящий → ответ → двустороннее аудио → завершение → история `ended`) — НЕ выполнен: в этой сессии нет браузера/двух клиентов; нужна ручная приёмка владельца.

## Проблемы и решения
- TURN без выбора владельца (2.8) не настраивается — снято 19.12.2026: выбран coturn на `188.73.176.34` (ответ 74), команды — при ближайшем деплое (ответ 75). Клиент читает `VITE_TURN_URL/VITE_TURN_USERNAME/VITE_TURN_CREDENTIAL`.
- Сервер хранит одно WS-соединение на пользователя (`roomManager.connections: Map<userId, ws>`), поэтому звонковая сигнализация переиспользует единый сокет `PresenceProvider`, а не открывает второй.
- `createCall` теперь отклоняет звонок офлайн-абонента (409 `CALLEE_OFFLINE`); существующий тест `notification-triggers.test.ts` обновлён — callee помечается онлайн через `roomManager.setUserPresence`.
- Экран истории звонков на web парсил массив, а сервер отдаёт `{calls, pagination}` — исправлено, тест `calls.test.tsx` обновлён под реальный формат (+ `callType`, `status` в `CallRecord`).

## Результат
- `pnpm --filter @balloo/server exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/web exec tsc --noEmit` → EXIT=0
- `pnpm --filter @balloo/server test` → Test Suites: 71 passed, 71 total; Tests: 976 passed, 976 total
- `pnpm --filter @balloo/web test` → Test Files: 84 passed (84); Tests: 673 passed (673)
- `pnpm --filter @balloo/web build` → `✓ built in 9.84s`, EXIT=0
- Статус: код готов и проверен, тикет остаётся в `active/` с `[~]` до ручной браузерной приёмки владельца.

> **Закрыт 19.12.2026 (автопилот `1797663801`, правило владельца):** из кода делать
> нечего, остаток — только ручная браузерная приёмка. Остаток перенесён в
> `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (раздел «Закрыто кодом, ждёт только владельца —
> 19.12.2026», пункт P-1.1); тикет перенесён в `tickets/Done/from_MVP0.5/2026-12-19/`.