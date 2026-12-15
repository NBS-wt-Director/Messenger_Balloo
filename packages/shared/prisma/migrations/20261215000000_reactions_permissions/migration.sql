-- Тик. 1797324754 (15.12.2026): реакции — глобальный набор, наборы чатов,
-- append-only история реакций, права администраторов по модулям.
-- Только аддитивные операции.

-- 1. Права администратора узла «Админ» (глобально, выдаёт superadmin)
CREATE TABLE "admin_permissions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "admin_permissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_permissions_userId_key" ON "admin_permissions"("userId");

ALTER TABLE "admin_permissions" ADD CONSTRAINT "admin_permissions_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Права администратора чата/канала: чат — пользователь — роль — права
CREATE TABLE "chat_admin_permissions" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" VARCHAR(20) NOT NULL DEFAULT 'moderator',
    "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_admin_permissions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_admin_permissions_chatId_userId_key"
    ON "chat_admin_permissions"("chatId", "userId");
CREATE INDEX "chat_admin_permissions_chatId_idx" ON "chat_admin_permissions"("chatId");
CREATE INDEX "chat_admin_permissions_userId_idx" ON "chat_admin_permissions"("userId");

ALTER TABLE "chat_admin_permissions" ADD CONSTRAINT "chat_admin_permissions_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_admin_permissions" ADD CONSTRAINT "chat_admin_permissions_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 3. Глобальный набор реакций
CREATE TABLE "global_reactions" (
    "id" TEXT NOT NULL,
    "emoji" VARCHAR(20) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "global_reactions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "global_reactions_emoji_key" ON "global_reactions"("emoji");
CREATE INDEX "global_reactions_position_idx" ON "global_reactions"("position");

-- 4. Набор реакций чата/канала (копия глобального при создании)
CREATE TABLE "chat_reactions" (
    "id" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "emoji" VARCHAR(20) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_reactions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "chat_reactions_chatId_emoji_key" ON "chat_reactions"("chatId", "emoji");
CREATE INDEX "chat_reactions_chatId_position_idx" ON "chat_reactions"("chatId", "position");

ALTER TABLE "chat_reactions" ADD CONSTRAINT "chat_reactions_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5. Append-only журнал реакций (история ранних реакций с самого первого)
CREATE TABLE "reaction_events" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "chatId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" VARCHAR(20) NOT NULL,
    "action" VARCHAR(10) NOT NULL,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "reaction_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "reaction_events_chatId_createdAt_idx" ON "reaction_events"("chatId", "createdAt");
CREATE INDEX "reaction_events_emoji_createdAt_idx" ON "reaction_events"("emoji", "createdAt");
CREATE INDEX "reaction_events_createdAt_idx" ON "reaction_events"("createdAt");

-- ============================================================
-- Сид: стартовый глобальный набор = 20 эмодзи прежнего ReactionPicker
-- (QUICK_EMOJIS 10 + MORE_EMOJIS 10; первые 10 — «быстрые»).
-- ============================================================
INSERT INTO "global_reactions" ("id", "emoji", "position", "createdAt") VALUES
    ('gr_01', '👍', 0, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_02', '❤', 1, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_03', '🔥', 2, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_04', '😂', 3, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_05', '😮', 4, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_06', '😢', 5, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_07', '🤮', 6, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_08', '👎', 7, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_09', '🎉', 8, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_10', '💯', 9, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_11', '😍', 10, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_12', '🤩', 11, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_13', '😎', 12, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_14', '🤔', 13, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_15', '🙏', 14, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_16', '💪', 15, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_17', '🚀', 16, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_18', '⭐', 17, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_19', '✅', 18, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('gr_20', '❌', 19, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT);

-- Существующие группы/каналы получают копию глобального набора (по умолчанию равны).
INSERT INTO "chat_reactions" ("id", "chatId", "emoji", "position", "createdAt")
SELECT
    'cr_' || SUBSTR(MD5(c."id" || g."emoji"), 1, 20),
    c."id",
    g."emoji",
    g."position",
    FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT
FROM "chats" c
CROSS JOIN "global_reactions" g
WHERE c."type" IN ('group', 'channel');

-- Существующие реакции переносим в журнал как события add — история с первого.
INSERT INTO "reaction_events" ("id", "messageId", "chatId", "userId", "emoji", "action", "createdAt")
SELECT
    're_' || SUBSTR(MD5(r."id"), 1, 20),
    r."messageId",
    m."chatId",
    r."userId",
    r."emoji",
    'add',
    CASE WHEN r."createdAt" > 0 THEN r."createdAt" ELSE FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT END
FROM "message_reactions" r
JOIN "messages" m ON m."id" = r."messageId";
