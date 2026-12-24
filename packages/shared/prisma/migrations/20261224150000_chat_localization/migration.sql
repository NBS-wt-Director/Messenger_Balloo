-- Тик. 1798055900 (24.12.2026): «Инагент» — локализация группы.
-- Источник: решение владельца 23.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31, п.9):
-- «…«Инагент» — всё реализуем… (MVP1)».
-- Макет-источник: mockups/balloo-su/group-settings.html, Tab 4 «СМИ» →
-- «🌍 Локализация — Инагент» (чекбоксы стран).
-- Только аддитивные операции: две новые таблицы + индексы + FK.

CREATE TABLE "chat_localizations" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    -- ru | ua | lt | pl | lv | ee
    "country" VARCHAR(8) NOT NULL,
    "isForeignAgent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_localizations_pkey" PRIMARY KEY ("id")
);

-- Одна отметка на страну в группе.
CREATE UNIQUE INDEX "chat_localizations_chatId_country_key" ON "chat_localizations"("chatId", "country");

ALTER TABLE "chat_localizations" ADD CONSTRAINT "chat_localizations_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "localization_requests" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    -- ru | ua | lt | pl | lv | ee
    "country" VARCHAR(8) NOT NULL,
    "contact" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    -- pending | accepted | rejected
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "localization_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "localization_requests_chatId_status_idx" ON "localization_requests"("chatId", "status");

ALTER TABLE "localization_requests" ADD CONSTRAINT "localization_requests_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
