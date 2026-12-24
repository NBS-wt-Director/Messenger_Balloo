-- Тик. 1798055407 (24.12.2026): голосовые каналы группы (MVP1).
-- Источник: решение владельца 23.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31, п.12:
-- «Групповые звонки — MVP1; голосовые чаты — нужны») + ответы В-1…В-5 (§33).
-- В MVP1 один канал «Общий» на группу; присутствие — VoicePresence.
-- Только аддитивные операции: две новые таблицы + индексы + FK.

CREATE TABLE "voice_channels" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "voice_channels_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "voice_channels_chatId_idx" ON "voice_channels"("chatId");

ALTER TABLE "voice_channels" ADD CONSTRAINT "voice_channels_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "voice_presence" (
    "id" VARCHAR(25) NOT NULL,
    "channelId" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    -- В-4: запоминаем последний выбор микрофона (первый вход — выключен).
    "micMuted" BOOLEAN NOT NULL DEFAULT true,
    -- В-5: «трибуна» — закреплённый всегда получает subscription от SFU.
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "joinedAt" BIGINT NOT NULL DEFAULT 0,
    -- null — пользователь в канале; иначе — время выхода.
    "leftAt" BIGINT,

    CONSTRAINT "voice_presence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "voice_presence_channelId_userId_key" ON "voice_presence"("channelId", "userId");
CREATE INDEX "voice_presence_channelId_leftAt_idx" ON "voice_presence"("channelId", "leftAt");

ALTER TABLE "voice_presence" ADD CONSTRAINT "voice_presence_channelId_fkey"
    FOREIGN KEY ("channelId") REFERENCES "voice_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "voice_presence" ADD CONSTRAINT "voice_presence_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
