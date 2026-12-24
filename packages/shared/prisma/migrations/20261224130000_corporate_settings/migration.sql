-- Тик. 1798055700 (24.12.2026): корпоративные настройки группы.
-- Источник: решение владельца 23.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31, п.9):
-- «корпоративные настройки (офисы/витрина/чаты/реклама) — всё реализуем
-- в настройках и в использовании; создаём API и таблицы (MVP1)».
-- Макет-источник: mockups/balloo-su/group-settings.html, Tab 5 «Корпоративные».
-- Только аддитивные операции: четыре новые таблицы + индексы + FK.

CREATE TABLE "corporate_offices" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "address" VARCHAR(255) NOT NULL,
    -- Расписание: "09:00-18:00" / "выходной".
    "scheduleWeekdays" VARCHAR(40),
    "scheduleWeekend" VARCHAR(40),
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "corporate_offices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "corporate_offices_chatId_position_idx" ON "corporate_offices"("chatId", "position");

ALTER TABLE "corporate_offices" ADD CONSTRAINT "corporate_offices_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "corporate_showcase_items" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "description" TEXT,
    -- product | service
    "type" VARCHAR(20) NOT NULL DEFAULT 'product',
    "fileUrl" VARCHAR(500),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "corporate_showcase_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "corporate_showcase_items_chatId_position_idx" ON "corporate_showcase_items"("chatId", "position");

ALTER TABLE "corporate_showcase_items" ADD CONSTRAINT "corporate_showcase_items_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "corporate_chat_admins" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "targetChatId" VARCHAR(25) NOT NULL,
    -- client | employee
    "kind" VARCHAR(20) NOT NULL DEFAULT 'client',
    "adminUserId" VARCHAR(25) NOT NULL,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "corporate_chat_admins_pkey" PRIMARY KEY ("id")
);

-- Один админ в целевом чате — одна запись.
CREATE UNIQUE INDEX "corporate_chat_admins_chatId_targetChatId_adminUserId_key"
    ON "corporate_chat_admins"("chatId", "targetChatId", "adminUserId");
CREATE INDEX "corporate_chat_admins_chatId_kind_idx" ON "corporate_chat_admins"("chatId", "kind");

ALTER TABLE "corporate_chat_admins" ADD CONSTRAINT "corporate_chat_admins_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "corporate_chat_admins" ADD CONSTRAINT "corporate_chat_admins_targetChatId_fkey"
    FOREIGN KEY ("targetChatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "corporate_chat_admins" ADD CONSTRAINT "corporate_chat_admins_adminUserId_fkey"
    FOREIGN KEY ("adminUserId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "advertising_orders" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "advertiserContact" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    -- pending | accepted | rejected
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "advertising_orders_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "advertising_orders_chatId_status_idx" ON "advertising_orders"("chatId", "status");

ALTER TABLE "advertising_orders" ADD CONSTRAINT "advertising_orders_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;