-- Ticket 1798401124, stage 1 "hide instead of delete" (owner decisions 28.12.2026,
-- questions 23-25): additive soft-delete columns for messages.
-- Additive only (KODA.md rule): ADD COLUMN, nothing dropped or renamed.
-- The original body is kept in "originalBody"; media attachments are untouched
-- (message_attachments rows stay in place).

ALTER TABLE "messages" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "messages" ADD COLUMN "deletedById" VARCHAR(25);
ALTER TABLE "messages" ADD COLUMN "originalBody" TEXT;
