# Тикет 1798281147 — Звонки 1-на-1: «дозвон идёт, соединения нет» + проверка групповых звонков

**Создан:** 26.12.2026 (unix 1798281147)
**Статус:** реализация, локальные проверки и деплой завершены; браузерная приёмка звонков перенесена в сводный тикет `1798230219`
**Закрыт 27.12.2026 → `tickets/Done/2026-12-27/`:** остаток — браузерная приёмка H4 (1:1) → тикет `1798230219`.
**Источник:** владелец 26.12.2026 (перед деплоем):
> «надо ещё починить звонки. почини их. дозвон идёт. соединение — нет.
> проверь ещё групповые звонки».

## Найденные факты (замеры)

1. **Первопричина «дозвон идёт, соединения нет» — offer выбрасывается до
   «Ответить».** `callEngine.startOutgoingCall` (`306-312`) сразу после
   `setLocalDescription(offer)` шлёт `call.signal` с SDP-offer. У вызываемого
   в этот момент `currentCallId === null` (он ещё не нажал «Ответить»),
   поэтому `handleCallSignal` (`387`: `if (!currentCallId || callId !== currentCallId) return`)
   молча отбрасывает и offer, и ICE-кандидаты. `acceptIncomingCall` (`332-376`)
   шлёт `call.answer`, создаёт PC, но offer уже потерян → `setRemoteDescription`
   не происходит → answer не создаётся → через 20 с `startConnectTimeout` →
   «Не удалось соединиться».
2. **Вторая гонка — offer во время `acceptIncomingCall`.** Между
   `currentCallId = incoming.callId` (`342`) и `pc = createPeerConnection()`
   (`360`) есть `await getLocalStream`. Если offer/кандидат приходит в этот
   промежуток, `handleCallSignal` (`397`) создаёт «пустой» PC (`if (!pc) pc = createPeerConnection()`)
   без локальных дорожек и отвечает recvonly-answer, а `acceptIncomingCall`
   затем перезаписывает `pc` новым соединением без remote description.
3. **Групповые звонки — транспорт был отдельным остатком, затем реализован.**
   На момент первоначальной диагностики `GroupCallScreen` не запрашивал медиа и
   SFU не существовал. Реализация mediasoup теперь находится в связанном тикете
   `1798282000`; проверка полного набора звонков включает и медиа-слой. Продовое
   соединение до деплоя и проверки двух клиентов не подтверждено.

## Подзадачи

- [x] 1. `callEngine.handleCallSignal`: сигналы для входящего звонка, который
       ещё не принят (`incoming.callId === callId`), буферизовать (SDP + ICE),
       а не отбрасывать; при `pc === null` (accept в процессе) — тоже буфер,
       без создания «пустого» PC.
- [x] 2. `callEngine.acceptIncomingCall`: сохранить ранние сигналы поверх
       `resetEngine()`, после создания PC + `addLocalTracks` применить
       отложенный offer (→ `setRemoteDescription` → `createAnswer` →
       `call.signal`) и flush ICE-кандидатов.
- [x] 3. `resetEngine`: очищать буфер отложенных сигналов.
- [x] 4. Тест `packages/web/src/__tests__/services/call-engine.test.ts`:
       offer до «Ответить» не теряется (после accept уходит answer);
       ICE до accept доходят до `addIceCandidate`; сигналы чужого callId
       игнорируются; offer во время accept не создаёт «пустой» PC.
- [x] 5. Проверки: `web tsc --noEmit`, `vitest` (call-тесты + полный прогон
       затронутых), `vite build` web; `jest` звонков на сервере (не менялся).
- [x] 6. Групповые звонки — проверка: сигнальная часть зелёная; найден и
       починен дефект таймера (`startedAt` сервера в секундах vs `Date.now()`
       в миллисекундах) + тест `group-call-service.test.ts`.

## Критерии готовности

- [x] Сценарий «звонящий → вызываемый нажимает Ответить» соединяет PC
      (answer уходит, remote description применяется);
- [x] проверки из п.5 зелёные;
- [ ] после деплоя — браузерная приёмка владельцем (1-на-1: слышно друг друга).

## Результат

**1. Звонки 1-на-1 — offer до «Ответить» больше не теряется
(`packages/web/src/services/callEngine.ts`).**
- Добавлен буфер отложенных сигналов звонящего: `pendingRemoteSdp` +
  `pendingSignalCallId` (ICE-кандидаты — в существующий `pendingCandidates`).
- `handleCallSignal`: если `currentCallId === null` и пришёл сигнал для
  `incoming.callId` (вызываемый ещё не нажал «Ответить») — копим SDP/ICE;
  если `pc === null` (accept поднимает медиа) — тоже копим, «пустой» PC без
  локальных дорожек не создаём.
- `acceptIncomingCall`: снимок ранних сигналов перед `resetEngine()`
  (восстанавливается сразу после), после `createPeerConnection()` +
  `addLocalTracks()` вызывается `applyPendingSignals()` — `setRemoteDescription`
  → `createAnswer` → `call.signal`, затем flush ICE-кандидатов.
- `resetEngine` очищает буфер.
- Тест `call-engine.test.ts` (5 тестов): на старом коде 2 из 5 падали
  (`remoteDescription === null`, «пустой» PC) — проверено временным возвратом
  старой строки `if (!currentCallId || callId !== currentCallId) return;`.

**2. Групповые звонки — проверка.**
- Сигнальная часть (`/api/calls/group*`, WS `call.group.*`) работает:
  `vitest` — 13 тестов группы зелёные; `jest group-calls calls --runInBand` →
  29 passed (сервер не менялся).
- **Медиа-транспорта у групповых звонков нет вовсе** — mediasoup не
  реализован (известный остаток тикета `1797603508`, отдельный батч R3.бис):
  `GroupCallScreen` не запрашивает микрофон/камеру и не создаёт
  RTCPeerConnection, поэтому «соединения/звука» там нет по проекту.
- Найден и починен дефект: `groupCallService.toState` клал `startedAt`
  сервера (unix-СЕКунды, `Call.startedAt` BigInt) в стор как миллисекунды →
  таймер на экране группового звонка показывал ~«499522:xx:xx». Теперь
  `view.startedAt * 1000`; тест `group-call-service.test.ts` (3 теста).

**Проверки (26.12.2026):**
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0;
- `vitest run src/__tests__/services/call-engine.test.ts` → 5 passed;
- `vitest run src/__tests__/store/call-signaling.test.ts ... active-call ... incoming-call-overlay` → 27 passed;
- `vitest run` (весь web) → **106 файлов / 817 tests passed**;
- `vitest run group-call-service / group-call / incoming-group-call-overlay / group-call-start-modal` → 12+13 passed;
- `vite build` web → exit 0 (`index-BFkkPTtv.js`);
- `jest group-calls calls --runInBand` (server) → 29 passed.

**Проверка 27.12.2026:** web tsc → 0; полный Vitest → 109 files / 836 passed; web build → 0; полный server Jest → 88 suites / 1130 passed (включая групповые звонки и SFU); server build → 0.

**Остаток:** общий commit/push/deploy — тикет `1798317653`; затем браузерная приёмка владельца для 1-на-1 и группового аудио/видео. Проверка реальной сети и портов в этом локальном прогоне не выполнялась.
