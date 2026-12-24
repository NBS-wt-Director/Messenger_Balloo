-- Тик. 1798055600 (24.12.2026): шаблоны сообщений группы.
-- Источник: решение владельца 23.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31, п.9):
-- «Шаблоны… — всё реализуем в настройках и в использовании; создаём API и таблицы».
-- Макет-источник: mockups/balloo-su/group-settings.html (Tab 3 «Шаблоны сообщений»).
-- Только аддитивные операции: новая таблица + индексы + FK.

CREATE TABLE "chat_templates" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    -- greeting | rules | info | custom
    "category" VARCHAR(20) NOT NULL DEFAULT 'custom',
    "content" TEXT NOT NULL,
    -- Счётчик использований (при отправке сообщения по шаблону).
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdBy" VARCHAR(25),
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "chat_templates_chatId_idx" ON "chat_templates"("chatId");
CREATE INDEX "chat_templates_chatId_category_idx" ON "chat_templates"("chatId", "category");

ALTER TABLE "chat_templates" ADD CONSTRAINT "chat_templates_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;