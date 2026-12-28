# Тикет 1798282000 — Групповые звонки: медиастек mediasoup (SFU)

**Создан:** 26.12.2026 (unix 1798282000)
**Статус:** реализация, локальные проверки, настройка RTC и деплой завершены; браузерная приёмка перенесена в сводный тикет `1798230219`
**Закрыт 27.12.2026 → `tickets/Done/2026-12-27/`:** код задеплоен 27.12 (`218d021`); остаток по инфраструктуре/деплою (`MEDIASOUP_*` в `.env.production`, порты ufw/роутера) → тикет `1798387109` (раздел B); браузерная приёмка H5 → тикет `1798230219`.
**Источник:** владелец 26.12.2026: «реализуй корректную работу групповых звонков».
**Связанные тикеты:** `1797603508` (сигнализация групповых звонков, остаток —
медиа-транспорт), `1797603502` (coturn, поднят владельцем 24.12.2026).

## Цель

Групповой звонок реально передаёт звук и видео между участниками (до 30) через
SFU **mediasoup + coturn** (решение 19.12.2026, автопилот `1797663801`) вместо
текущего «сигнализация без медиа»: `GroupCallScreen` показывает участников
списком аватаров и не запрашивает микрофон/камеру вовсе.

## Найденные факты (замеры)

1. Медиа-транспорта нет: `groupCallService.ts` (сервер) и
   `groupCallService.ts` (web) — только REST/WS-сигнализация;
   `GroupCallScreen.tsx` не создаёт RTCPeerConnection и не запрашивает медиа.
2. Зависимостей нет: в `packages/server/package.json` и
   `packages/web/package.json` ни `mediasoup`, ни `mediasoup-client`.
3. Окружение: `mediasoup@3.40.0` ставится, prebuilt `mediasoup-worker`
   (linux-x64-kernel6) скачивается с GitHub Releases и запускается
   (`createWorker` + `createRouter` + `rtpCapabilities` — проверено).
4. Сервер — один процесс Express + WS (`ws/index.ts`), сигнализация звонков
   идёт через `roomManager.sendToUser`; модель `Call.isGroup`/`CallParticipant`
   уже в схеме (`schema.prisma:2315`).

## План

- **Сервер:** пул mediasoup-workers, роутер на звонок, WebRTC-транспорты
  (send/recv) на участника, producers/consumers; REST-эндпоинты медиа-сигнализации
  под `/api/calls/group/:id/*` (права — активный участник звонка); WS-события
  `call.group.producer.new` / `call.group.producer.closed`; очистка при
  leave/end/disconnect.
- **Web:** `groupCallEngine` на `mediasoup-client` (Device, send/recv
  transports, produce/consume, ontrack → store); `GroupCallScreen` — видео-
  плитки участников, `<audio>` для голосовых потоков, кнопки микрофон/камера/
  демонстрация экрана.
- **Деплой:** Dockerfile.server/compose — порты RTC + `MEDIASOUP_*` env;
  команды владельцу (проброс портов на роутере, `.env.production`).

## Подзадачи

- [x] 1. Сервер: `services/groupCallMediaService.ts` (workers/router/transports/
       producers/consumers, права участника, WS-уведомления, очистка).
- [x] 2. Сервер: REST-эндпоинты + контроллер (`groupCallMediaController.ts`),
       маршруты в `routes/calls.ts`.
- [x] 3. Сервер: очистка медиа при `leave`/`end` и при отключении WS
       (`ws/index.ts`), типы WS-событий в `ws/types.ts`.
- [x] 4. Web: `groupCallEngine.ts` (mediasoup-client) + поля медиа в
       `groupCallStore.ts` + методы в `api.ts` + события в `callSignaling.ts`.
- [x] 5. Web: `GroupCallScreen` — видео/аудио участников, управление
       микрофоном/камерой/демонстрацией экрана.
- [x] 6. Тесты: сервер (`group-call-media.test.ts`: права, transport/produce/
       consume через реальный worker, очистка), web (engine, экран).
- [x] 7. Проверки: `tsc --noEmit` (server, web), `jest group-call-media`,
       `vitest` web, `vite build` web, `vite build` server (tsc).
- [x] 8. Деплой: Dockerfile.server/compose/env + команды владельцу (порты RTC).

## Критерии готовности

- [ ] Два клиента в групповом звонке слышат друг друга и видят видео
      (браузерная приёмка владельцем после деплоя);
- [x] участник вне звонка не может получить медиа (403) — тест сервера;
- [x] выход/завершение звонка освобождает транспорты и закрывает producers —
      тест сервера + тест движка;
- [x] проверки из п.7 зелёные.

## Результат

**1. Сервер — SFU mediasoup (`packages/server/src/services/groupCallMediaService.ts`).**
- Пул воркеров (`MEDIASOUP_NUM_WORKERS`, по умолчанию min(CPU,4)), роутер на
  звонок (кодеки opus + VP8/VP9/H264 4d0032/42e01f), WebRTC-транспорты
  `send`/`recv` на участника с `announcedAddress = MEDIASOUP_ANNOUNCED_IP`
  (coturn 1797603502) и диапазоном `MEDIASOUP_MIN_PORT..MAX_PORT`.
- Права: любое медиа-действие — только активному участнику звонка
  (`Call.isGroup`, `status = ongoing`, `CallParticipant.leftAt IS NULL`);
  чужой транспорт/producer/consumer → 403 `TRANSPORT_FORBIDDEN`/`PRODUCER_FORBIDDEN`.
- WS-уведомления `call.group.producer.new` / `call.group.producer.closed`
  (`ws/types.ts`, рассылка через `roomManager.sendToUser` активным участникам).
- Очистка: `leaveGroupCall` → `closeUserMedia`, `endGroupCall` → `closeCallMedia`,
  обрыв WS (`ws/index.ts` close/error) → `handleGroupCallUserDisconnect`
  (участник снимается с активных звонков как leave, единственный → звонок
  завершается).
- 7 REST-маршрутов `/api/calls/group/:id/*` (media, transports, connect,
  produce, consume, consumers/:id/resume, producers/:id/close) под `authRequired`.
- Ошибки — через `GroupCallMediaError` (code/status), медиастек выключен
  (`MEDIASOUP_ENABLED=0`) → 503 `MEDIASOUP_UNAVAILABLE`, сигнализация живёт.

**2. Web — движок и экран.**
- `packages/web/src/services/groupCallEngine.ts`: `Device.load(rtpCapabilities)`
  роутера, send/recv транспорты (колбэки `connect`/`produce` → REST), публикация
  микрофона/камеры, подписка на producers (свой поток не потребляем),
  `resume` consumer после attach, mute/камера/демонстрация экрана
  (`getDisplayMedia`, producer камеры закрывается, после стопа — возвращается),
  `handleProducerNew`/`handleProducerClosed` по WS, полный выход
  (`leaveGroupCallMedia`: close producers → stop треков → close транспортов).
  Все функции возвращают `{ok, error}`, текст ошибки — как в 1-на-1
  (`NotAllowedError` → «Нет доступа к микрофону/камере…»).
- `groupCallStore`: `mediaReady`, `mediaError`, `localStream`,
  `remoteStreams`/`remoteProducers` (ключ — producerId); `reset()` чистит медиа.
- `api.ts`: 7 методов медиастека; `callSignaling.ts`: обработка
  `call.group.producer.new`/`closed` и teardown медиа на `call.group.ended`.
- `GroupCallScreen`: видео-плитки участников (`<video srcObject>`; для себя —
  локальный поток, зеркально), чип статуса медиа (⏳/🟢/⚠️), текст ошибки
  медиа, кнопки 🎤 микрофон / 📹 камера / 🖥 демонстрация экрана + прежние
  «Покинуть звонок»/«Завершить звонок»/мьют участника.

**3. Инфраструктура.**
- `packages/server/package.json`: `mediasoup@^3.40.0`; `packages/web`:
  `mediasoup-client@^3.29.2`; `pnpm-workspace.yaml`: `allowBuilds.mediasoup: true`
  (postinstall скачивает prebuilt `mediasoup-worker`).
- `packages/server/src/config/env.ts`: `MEDIASOUP_ENABLED/ANNOUNCED_IP/LISTEN_IP/
  MIN_PORT/MAX_PORT/NUM_WORKERS`.
- `docker/Dockerfile.server`: после `pnpm install --prod` проверка наличия
  бинаря `mediasoup-worker` (иначе явный exit 1 — без него звонок молча 503).
- `docker/prod/docker-compose.local.yml`: публикация диапазона RTC
  (`40000-40099` udp+tcp) и `MEDIASOUP_*` в environment сервиса `server`;
  `.env.production.example`: блок «Медиастек групповых звонков».
- `packages/server/jest.config.ts`: трансформация ESM-зависимости mediasoup
  (`h264-profile-level-id`) — без неё jest падал на `import` в node_modules
  (pnpm-путь `node_modules/.pnpm/<pkg>@<ver>/node_modules/<pkg>` учтён).

**Проверки (26.12.2026):**
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0;
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0;
- `jest group-call-media --runInBand` → **5 passed** (реальный mediasoup-worker:
  rtpCapabilities, send/recv транспорты, produce → WS `producer.new` →
  consume/resume, чужой транспорт 403, close producer → WS `producer.closed`,
  consume закрытого 404, leave/end освобождают медиастек);
- `jest group-calls calls --runInBand` → 3 suites / **29 passed**;
- `vitest run src/__tests__/services/group-call-engine.test.ts` → **8 passed**;
- `vitest run src/__tests__/screens/group-call.test.tsx` → **8 passed**
  (было 4: +видео-плитки, +кнопки медиа, +ошибка медиа, +join/leave);
- `vitest run` (весь web) → **107 файлов / 829 tests passed, 0 failed**;
- `vite build` web → exit 0 (`index-B-b7AM3x.js`);
- `docker compose -f docker/prod/docker-compose.local.yml --env-file
  .env.production.example config` → OK, диапазон RTC развёрнут в 40000–40099
  (udp+tcp).

## Проверка 27.12.2026

Полный server Jest → 88 suites / 1130 passed; server build → exit 0; web tsc → exit 0; полный web Vitest → 109 files / 836 passed; web и web-download builds → exit 0; Compose config → exit 0. Read-only review не выявил подтверждённых release-blocking дефектов. Рабочий prod `MEDIASOUP_*`, проброс/доступность RTC и browser media ещё не проверены.

## Остаток (шаги владельца)

1. **`.env.production` на сервере** (`/data/balloo/repo/docker/prod/`):
   ```bash
   MEDIASOUP_ENABLED=1
   MEDIASOUP_ANNOUNCED_IP=188.73.176.34
   MEDIASOUP_LISTEN_IP=0.0.0.0
   MEDIASOUP_MIN_PORT=40000
   MEDIASOUP_MAX_PORT=40099
   MEDIASOUP_NUM_WORKERS=2
   ```
2. **Порты RTC на хосте** (ufw; coturn-порты 3478 и 49152-49999 уже открыты):
   ```bash
   sudo ufw allow 40000:40099/udp
   sudo ufw allow 40000:40099/tcp
   ```
3. **Проброс на роутере**: `40000-40099/udp` и `40000-40099/tcp` →
   `192.168.1.85` (сервер за NAT; то же требование, что у coturn — R3).
4. **Деплой** (порядок: API → web; web — двухшаговая сборка, `KODA.md` §6):
   ```bash
   cd /data/balloo/repo && git checkout -B main origin/main
   export BUILD_TAG=$(git rev-parse --short HEAD)
   cd docker/prod
   docker compose -f docker-compose.local.yml --env-file .env.production build server
   docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate server
   # web (mediasoup-client в бандле):
   docker compose -f docker-compose.local.yml --env-file .env.production --profile build build web-assets
   docker compose -f docker-compose.local.yml --env-file .env.production build web
   docker compose -f docker-compose.local.yml --env-file .env.production up -d --no-deps --force-recreate web
   ```
   Маркеры: в логе `server` нет `mediasoup-worker не найден`; в бандле web есть
   `mediasoup-client` (хэш `assets/index-*.js` изменился).
5. **Браузерная приёмка**: два аккаунта в групповом звонке (web ↔ web, затем
   мобильная сеть) — слышно друг друга, видео видно, «камера»/«демонстрация
   экрана» работают, выход освобождает медиа.
