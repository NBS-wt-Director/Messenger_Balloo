-- Тик. 1798026591 (23.12.2026): решения владельца по группам.
--   5 — закрытые группы: инвайты + заявки на вступление (ChatJoinRequest);
--   14 — факт ознакомления с правилами группы (ChatRulesAcceptance).
-- Только аддитивные операции: новые таблицы + индексы + FK.

CREATE TABLE "chat_join_requests" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    -- pending | approved | rejected
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "comment" TEXT,
    "reviewedBy" VARCHAR(25),
    "reviewedAt" BIGINT,
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_join_requests_pkey" PRIMARY KEY ("id")
);

-- Одна заявка на пару «чат + пользователь»: повторная подача обновляет строку.
CREATE UNIQUE INDEX "chat_join_requests_chatId_userId_key" ON "chat_join_requests"("chatId", "userId");
CREATE INDEX "chat_join_requests_chatId_status_idx" ON "chat_join_requests"("chatId", "status");
CREATE INDEX "chat_join_requests_userId_idx" ON "chat_join_requests"("userId");

ALTER TABLE "chat_join_requests" ADD CONSTRAINT "chat_join_requests_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_join_requests" ADD CONSTRAINT "chat_join_requests_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "chat_rules_acceptances" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    -- sha256 текста правил на момент подтверждения (правила могли измениться).
    "rulesHash" VARCHAR(64),
    "acceptedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_rules_acceptances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_rules_acceptances_chatId_userId_key" ON "chat_rules_acceptances"("chatId", "userId");
CREATE INDEX "chat_rules_acceptances_chatId_idx" ON "chat_rules_acceptances"("chatId");

ALTER TABLE "chat_rules_acceptances" ADD CONSTRAINT "chat_rules_acceptances_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_rules_acceptances" ADD CONSTRAINT "chat_rules_acceptances_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
