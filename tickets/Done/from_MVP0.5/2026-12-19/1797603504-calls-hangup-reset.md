# Тикет 1797603504 — Звонки: зависание — 3 попытки и полный сброс

**Создан:** 18.12.2026 19:20 (unix 1797603504)
**Статус:** в работе (ожидает реализации)
**Источник запроса:** ответ 39: «при зависании — три попытки и полный сброс» — `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §1 от 16.12.2026.

## Цель
Если звонок «завис» (ICE не достроился / нет медиа), клиент делает 3 попытки переподключения, затем полный сброс: сервер закрывает звонок, обе стороны получают статус, UI возвращается в нормальное состояние.

## Подзадачи
- [x] 1. Клиент: детект зависания (нет connection state `connected` за N секунд), 3 retry с backoff, счётчик попыток в UI/логе.
  - `packages/web/src/services/callEngine.ts`: `CONNECT_TIMEOUT_MS = 20_000` (таймер первичного соединения), `onconnectionstatechange` → `disconnected/failed` → retry с backoff 2с/4с/8с (`MAX_RETRY_ATTEMPTS = 3`, `restartIce()`), счётчик в `console.warn`; heartbeat `call.heartbeat` каждые 20 с.
- [x] 2. После 3-й неудачи — клиентский сброс: закрыть `RTCPeerConnection`, отправить `end/fail` на сервер.
  - `retryAttempts >= 3` → статус `failed` + WS `call.fail {callId, reason}` + `resetEngine()` (pc.close, треки stopped).
- [x] 3. Сервер: таймер неактивности `ongoing` → принудительное закрытие звонка, статус обеим сторонам.
  - `callService.ts`: `ONGOING_TIMEOUT_MS = 90_000`, `ongoingWatch` (Map callId → lastSeen), `startOngoingWatch` (после `answerCall`), `noteCallActivity` (heartbeat + `call.signal`), `checkOngoingWatchdogs` (интервал 30 с, unref) → `failCall(callId, 'Звонок закрыт: соединение потеряно')` → обе стороны получают `call.failed`.
  - WS: `call.heartbeat` и `call.fail` (`ws/types.ts`, `ws/handlers.ts` — `handleCallHeartbeat`, `handleCallFail` с проверкой участника).
- [x] 4. После сброса: история звонка получает корректный статус (`failed`), экран звонка закрывается.
  - `failCall` пишет `status: 'failed'` + `endedAt`; `ActiveCallScreen`: `failed` — терминальный статус, авто-возврат в `/calls` через 3 с.

## Критерии готовности
- [x] Тест сервера: зависший `ongoing` закрывается таймером (jest, 0 failed) — `src/__tests__/calls.test.ts`: «зависший ongoing закрывается таймером» + «heartbeat продлевает жизнь» — 10/10 зелёные.
- [~] Ручная проверка (блокировка ICE → 3 попытки → полный сброс → статус в истории) — нет браузера/двух клиентов в сессии; приёмка владельца.
- [x] `tsc --noEmit` server/web exit 0.

## Проблемы и решения
- Сервер не видит медиапоток, «неактивность»ongoing определяется heartbeat-ами клиента (20 с) и ретрансляцией signaling; watchdog 90 с без единой активности.
- `restartIce()` бросает исключение на закрытом соединении — обёрнут в try/catch.

## Результат
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0
- `pnpm --filter @balloo/server exec jest --runInBand src/__tests__/calls.test.ts` → 10 passed, 0 failed
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0; call-тесты web 15/15
- Статус: код готов, `[~]` до ручной браузерной проверки.

> **Закрыт 19.12.2026 (автопилот `1797663801`):** остаток — только браузерная
> проверка; перенесён в `with_lord/СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md` (P-1.3). Тикет перенесён в
> `tickets/Done/from_MVP0.5/2026-12-19/`.