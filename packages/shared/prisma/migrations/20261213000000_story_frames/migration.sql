-- Тикет DBG___-stories-koncepciya-kadry — концепция историй 13.12.2026
-- (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29): история = 1–5 кадров; кадр = квадратная основа
-- (фото/видео) + опциональные вложения (музыка, текст, контакт, ссылка,
-- ссылка на групповой чат).
-- Аддитивная миграция: одна новая таблица, существующие не меняются.

CREATE TABLE "story_frames" (
    "id" VARCHAR(25) NOT NULL,
    "storyId" VARCHAR(25) NOT NULL,
    "order" INTEGER NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "mediaUrl" VARCHAR(500) NOT NULL,
    "thumbnail" VARCHAR(500),
    "musicUrl" VARCHAR(500),
    "text" TEXT,
    "textColor" VARCHAR(20),
    "bgColor" VARCHAR(20),
    "contactUserId" VARCHAR(25),
    "linkUrl" VARCHAR(500),
    "groupChatId" VARCHAR(50),
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "story_frames_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "story_frames_storyId_order_key" ON "story_frames"("storyId", "order");
CREATE INDEX "story_frames_storyId_idx" ON "story_frames"("storyId");

ALTER TABLE "story_frames" ADD CONSTRAINT "story_frames_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "stories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "story_frames" ADD CONSTRAINT "story_frames_contactUserId_fkey" FOREIGN KEY ("contactUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;