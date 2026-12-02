-- Тикет 1796027870 C7: отложенные сообщения.
-- Аддитивная миграция: новая таблица scheduled_messages, данные существующих
-- таблиц не меняются.
CREATE TABLE "scheduled_messages" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "authorId" VARCHAR(25) NOT NULL,
    "content" TEXT NOT NULL,
    "type" VARCHAR(20) NOT NULL,
    "attachments" JSONB,
    "replyToId" VARCHAR(25),
    "sendAt" BIGINT NOT NULL DEFAULT 0,
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "sentMessageId" VARCHAR(25),
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "scheduled_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "scheduled_messages_chatId_status_idx"
    ON "scheduled_messages"("chatId", "status");
CREATE INDEX "scheduled_messages_status_sendAt_idx"
    ON "scheduled_messages"("status", "sendAt");
CREATE INDEX "scheduled_messages_authorId_idx"
    ON "scheduled_messages"("authorId");

ALTER TABLE "scheduled_messages"
  ADD CONSTRAINT "scheduled_messages_chatId_fkey"
  FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "scheduled_messages"
  ADD CONSTRAINT "scheduled_messages_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
