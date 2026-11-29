-- Тикет 1795894524: ответы на не-файловые вложения (активный список,
-- опрос, квиз, персонали). Аддитивная миграция: новая таблица, данные
-- существующих таблиц не меняются.
CREATE TABLE "attachment_responses" (
    "id" VARCHAR(25) NOT NULL,
    "attachmentId" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    "selected" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "attachment_responses_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "attachment_responses_attachmentId_userId_key"
    ON "attachment_responses"("attachmentId", "userId");
CREATE INDEX "attachment_responses_attachmentId_idx"
    ON "attachment_responses"("attachmentId");
CREATE INDEX "attachment_responses_userId_idx"
    ON "attachment_responses"("userId");

ALTER TABLE "attachment_responses"
  ADD CONSTRAINT "attachment_responses_attachmentId_fkey"
  FOREIGN KEY ("attachmentId") REFERENCES "message_attachments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "attachment_responses"
  ADD CONSTRAINT "attachment_responses_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
