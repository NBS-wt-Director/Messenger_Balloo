# Тикет 1798055407 — Голосовые чаты (голосовые каналы), MVP1

**Создан:** 24.12.2026 00:50 (unix 1798055407)
**Статус:** `[x]` — код и сигнализация выполнены 24.12.2026; медиа-транспорт (п.6) — после шага владельца R3 (coturn)
**Источник:** решение владельца 23.12.2026 (`РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §31, п.12): «Групповые звонки — MVP1; **голосовые чаты — нужны**».
**Связанный тикет:** `1797603508-calls-group-30.md` (групповые звонки; медиастек mediasoup+coturn, сигнализация готова, транспорт ждёт владельца).

## Цель

Голосовой канал (voice channel) — постоянная «голосовая комната» внутри группы
по образцу Discord: участник заходит/выходит в любой момент без инициатора.
Отличие от группового звонка (`1797603508`): звонок — событие (начал → говорили
→ закончили, до 30 участников), голосовой канал — место (живёт всегда, в нём
можно сидеть фоном, заходить на минуту).

## Проект (порядок: функция → узел → ситуация → экраны → эндпоинты → данные)

### Функция

- В группе появляется раздел «Голосовые каналы» (список каналов; в MVP1 — один
  канал на группу `Общий`, расширяемо).
- Участник нажимает на канал → подключается к аудио (микрофон); видит список
  говорящих в канале; может отключиться в любой момент.
- Владелец/админ/модератор канала: выключить микрофон участнику, «поднять на
  трибуну» (pin — все слышат его громче/без шума), выгнать из канала.

### Узел (сервер)

- Модели: `VoiceChannel` (id, chatId, name, isPinned… ) и состояние
  `VoicePresence` (channelId, userId, micMuted, pinned, joinedAt).
- Сигнализация — переиспользовать паттерн `groupCallService`/`routes/calls.ts`
  и WS-события `voice:*` (новые: `voice.channel.presence`, `voice.mic_state`,
  `voice.pinned`, `voice.kicked`).
- Медиа-транспорт — **тот же mediasoup + coturn**, что и для групповых звонков:
  отдельный «room» на канал; переиспользовать `docker`-инфраструктуру и
  команды владельцу из `1797603502`. До coturn — только сигнализация (локально).

### Пользовательская ситуация

1. Я в группе «Команда». В шапке/списке чата вижу блок «🔊 Голосовые каналы».
2. Захожу в «Общий» — слышу, что говорят двое; моё имя в списке, микрофон
   включён по умолчанию (или выключен — настройка).
3. Выключаю микрофон — вижу только список. Включаю — снова слышу.
4. Отключаюсь — канал остаётся, я выхожу.

### Экраны (макеты — источник правды, создать MD+HTML)

- `mockups/mobile/voice-channel.md` / `mockups/desktop/voice-channel.md` —
  список каналов + активный канал (список участников с индикатором речи,
  кнопки: микрофон, отключиться, управление для модераторов).
- Блок «Голосовые каналы» в `mockups/balloo-su/group-settings.md` (создание/
  переименование/удаление каналов, права).

### Эндпоинты (канон `/api/v1/groups/*`)

- `GET /api/v1/groups/:id/voice-channels` — список каналов + присутствие;
- `POST /api/v1/groups/:id/voice-channels` — создать (owner/admin/moderator);
- `PATCH /api/v1/groups/:id/voice-channels/:chId`, `DELETE …` —rename/удалить;
- `POST /api/v1/groups/:id/voice-channels/:chId/join` / `leave`;
- `POST …/:chId/mic` — вкл/выкл микрофон;
- `POST …/:chId/pin/:userId`, `DELETE …/:chId/pin/:userId` — трибуна;
- `POST …/:chId/kick/:userId`, `POST …/:chId/mute/:userId` — модерация.

### Данные

- `VoiceChannel`: id, chatId (FK cascade), name, position, createdAt.
- `VoicePresence`: channelId+userId (unique), micMuted, joinedAt, transport-статус.
- Только аддитивная миграция.

## Вопросы владельцу — РЕШЕНЫ (24.12.2026, `РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` §33)

| № | Вопрос | Решение владельца |
|---|---|---|
| В-1 | Лимит участников канала | **300, но не больше числа членов группы**, в которой канал (предел = `min(300, размер группы)`) |
| В-2 | Сколько каналов на группу в MVP1 | **Один «Общий»**; создание дополнительных — v2 (модель `position` уже расширяема) |
| В-3 | Кто создаёт каналы / модерация | **owner/admin** создают и удаляют; модерация (mute/pin/kick) — **owner/admin/moderator** |
| В-4 | Микрофон при входе | **Запоминать последний выбор пользователя** (per-user, в `VoicePresence.micMuted`); при первом входе — выключен |
| В-5 | «Трибуна» (pin) в MVP1 | **Да, простая:** закреплённый всегда получает subscription от SFU, остальные — по activity-детекции |

Следствия для проекта выше:

- Лимит (В-1) проверяется на сервере при `join`: `presenceCount < min(300, chat.memberCount)`;
  ошибка `VOICE_CHANNEL_FULL`. Тест — п.7 подзадач.
- В-2: эндпоинт `POST …/voice-channels` в MVP1 возвращает 403/501 (создание — v2);
  канал «Общий» создаётся вместе с группой (или лениво при первом входе).
- В-4: при `join` сервер отдаёт сохранённое `micMuted` пользователя; клиент применяет его
  и не просит микрофон до явного нажатия.

## Зависимости

- coturn/mediasoup на проде (шаг владельца, `1797603502` P-2 п.1) — без него
  возможна только сигнализация (тесты локально).
- Переиспользовать: `groupCallService.ts` (паттерн), `GroupCallScreen` (UI-паттерн),
  `docker/` медиастек.

## Подзадачи

- [x] 1. Решения владельца В-1…В-5 зафиксированы в `РЕШЕНИЯ_ВЛАДЕЛЬЦА.md` (§33, 24.12.2026).
- [x] 2. Макеты: `mockups/mobile/voice-channel.{md,html}`,
      `mockups/desktop/voice-channel.{md,html}` + блок «🔊 Голосовые каналы»
      в `mockups/balloo-su/group-settings.{md,html}` (список каналов,
      переименование/удаление для owner/admin, права).
      Доказательство: `ls -l mockups/mobile/voice-channel.*
      mockups/desktop/voice-channel.*` → 4 файла (html 17 275 / 16 460 байт,
      md 9 507 / 9 782 байт); `grep -c "Голосовые каналы"
      mockups/balloo-su/group-settings.md` → 3, `.html` → 2 (вкладка
      «🔊 Голосовые», `group-tab-6`, 9 вкладок ↔ 9 панелей).
- [x] 3. Сервер: модели `VoiceChannel` (chatId, name, position, isDefault) и
      `VoicePresence` (channelId+userId unique, micMuted, pinned, joinedAt,
      leftAt) + аддитивная миграция
      `packages/shared/prisma/migrations/20261224170000_voice_channels`.
      Доказательство: `prisma migrate deploy` → `Applying migration
      20261224170000_voice_channels … All migrations have been successfully
      applied`; `prisma generate` exit 0.
- [x] 4. Сервер: `services/voiceChannelService.ts` + `controllers/voiceChannelController.ts`
      + маршруты в `routes/groups.ts`:
      `GET /:id/voice-channels`, `POST` (501 в MVP1 — В-2),
      `PATCH|DELETE /:id/voice-channels/:chId` (owner/admin — В-3),
      `POST …/:chId/join|leave`, `POST …/:chId/mic`,
      `POST|DELETE …/:chId/pin/:userId`, `POST …/:chId/mute/:userId`,
      `POST …/:chId/kick/:userId` (owner/admin/moderator — В-3).
      Лимит (В-1): `presence < min(VOICE_CHANNEL_MAX=300, memberCount)` →
      `VOICE_CHANNEL_FULL`. Микрофон (В-4): сохранённый `micMuted` пользователя,
      первый вход — выключен. WS: `voice.channel.presence`, `voice.mic_state`,
      `voice.pinned`, `voice.kicked` (`ws/types.ts` + union).
      Доказательство: `tsc --noEmit` (server) exit 0; `jest dump-routes` →
      в `scripts/server_routes.txt` 11 маршрутов `voice-channels*`.
- [x] 5. Клиент (`packages/web`): `api.ts` (11 методов),
      `store/voiceChannelStore.ts`, `services/voiceChannelService.ts`,
      диспетчер `voice.*` в `PresenceProvider`, экран
      `screens/voice/VoiceChannelsScreen.tsx` (маршрут `/group/:chatId/voice`)
      + пункт «🔊 Голосовые каналы» в меню шапки чата (`ChatHeader` /
      `ChatViewScreen`) и вкладка «Голосовые» в `GroupSettingsScreen`
      (переименование/удаление — owner/admin, создание — v2).
      Доказательство: `tsc --noEmit` (web) exit 0; `vite build` exit 0;
      чанк `dist/assets/chunks/VoiceChannelsScreen-CW5usFcx.js` содержит
      «Голосовые каналы».
- [!] 6. Медиастек: привязка room'а канала к mediasoup — **блокировано** шагом
      владельца R3 (coturn, `1797603502`); до него — только сигнализация
      (эндпоинты, WS, экран). Остаток зафиксирован в R3 (`СДЕЛАТЬ_ВЛАДЕЛЬЦУ.md`).
- [x] 7. Тесты: `packages/server/src/__tests__/voice-channels.test.ts` (3) —
      presence/микрофон (В-4), права модерации и 501 создания (В-2/В-3/В-5),
      лимит 300 → 409 `VOICE_CHANNEL_FULL` (В-1).
      `packages/web/src/__tests__/screens/voice-channels.test.tsx` (4) — список,
      вход/выход, микрофон, кнопки модерации.
      Доказательство: server `jest --runInBand` → **87 suites / 1114 tests,
      0 failed**; web `vitest run` → **101 files / 784 tests, 0 failed**.

## Ход выполнения (24.12.2026)

- Модели и миграция `20261224170000_voice_channels`; применена в тестовой БД.
- Сервис: канал «Общий» создаётся лениво (`ensureDefaultChannel`); лимит
  `min(300, memberCount)`; `micMuted` и `pinned` живут в `VoicePresence`
  (строка не удаляется при выходе — В-4); «трибуна» одна на канал (В-5).
- Контроллер + 11 маршрутов в `routes/groups.ts`; WS-типы `voice.*` добавлены
  в `ws/types.ts` и в `WsOutgoingMessage`; рассылка — `emitGroupEvent(chatId)`.
- Клиент: экран `/group/:chatId/voice`, вход из меню чата (только group/channel),
  вкладка «Голосовые» в настройках группы, WS-обновление списка по `voice.*`.
- Проверки: server tsc 0, web tsc 0, web build 0; jest 87/1114, vitest 101/784.

## Проблемы и решения

- Медиа-транспорт (mediasoup) без coturn не поднять — п.6 оставлен `[!]`,
  остаток передан в R3; всё остальное (сигнализация + UI) работает автономно.
- Создание дополнительных каналов (В-2) — `POST …/voice-channels` возвращает
  `501 VOICE_CHANNELS_V2`; канал «Общий» создаётся лениво при первом `GET`.

## Критерии готовности

- Тест: два пользователя «в Kanale» видят друг друга в presence (сигнализация).
- Тест: модератор мьютит участника → micMuted=true, участник не может unmute.
- `tsc --noEmit` exit 0; тесты 0 failed; макеты созданы.

## Результат

**Выполнено 24.12.2026, кроме медиа-транспорта (п.6 — после R3/coturn).**

Вывод проверок:
- `pnpm --filter @balloo/server exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/web exec tsc --noEmit` → exit 0.
- `pnpm --filter @balloo/server exec jest --runInBand` →
  `Test Suites: 87 passed, 87 total` / `Tests: 1114 passed, 1114 total`
  (в т.ч. `voice-channels.test.ts` — 3 passed).
- `pnpm --filter @balloo/web exec vitest run` →
  `Test Files 101 passed (101)` / `Tests 784 passed (784)`
  (в т.ч. `screens/voice-channels.test.tsx` — 4 passed).
- `pnpm --filter @balloo/web build` → exit 0, чанк
  `dist/assets/chunks/VoiceChannelsScreen-CW5usFcx.js`.
- `prisma migrate deploy` → `Applying migration 20261224170000_voice_channels`,
  `All migrations have been successfully applied`.
- `jest dump-routes` → `scripts/server_routes.txt`: 11 маршрутов
  `/api/v1/groups/:id/voice-channels*`.
- Макеты: 4 файла `voice-channel.{md,html}` (mobile/desktop) + блок
  «Голосовые каналы» в `mockups/balloo-su/group-settings.{md,html}`.

Остаток: медиа-транспорт mediasoup (п.6) — после поднятия coturn владельцем
(R3, тик. `1797603502`).
