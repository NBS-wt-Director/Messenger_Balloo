-- Ticket 1798401132 "Bots stage 1" (owner decisions 28.12.2026, questions 30-32):
-- additive columns for the Bot model:
--   * "webhookUrl" — webhook delivery of updates to the bot (decision 30 (A));
--     previously the url was stuffed into the "commands" JSON blob;
--   * "groupId"   — 1:1 bot-to-group binding (decision 31 (A)), one bot per group;
--   * "botUserId" — the bot's User account (support/bug-bot pattern) used as the
--     message sender inside the bound group.
-- Additive only (KODA.md rule): ADD COLUMN, nothing dropped or renamed.
-- The unique indexes enforce the 1:1 binding at the DB level (NULLs are allowed
-- and unlimited in Postgres unique indexes, so pre-existing bots without a group
-- are unaffected).

ALTER TABLE "bots" ADD COLUMN "webhookUrl" VARCHAR(500);
ALTER TABLE "bots" ADD COLUMN "groupId" VARCHAR(25);
ALTER TABLE "bots" ADD COLUMN "botUserId" VARCHAR(25);

CREATE UNIQUE INDEX IF NOT EXISTS "bots_groupId_key" ON "bots"("groupId");
CREATE UNIQUE INDEX IF NOT EXISTS "bots_botUserId_key" ON "bots"("botUserId");
