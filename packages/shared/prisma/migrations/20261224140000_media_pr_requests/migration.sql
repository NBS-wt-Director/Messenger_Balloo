-- Тик. 1798055800 (24.12.2026): входящие PR-заявки СМИ.
-- Источник: решение владельца 23.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31, п.9):
-- «PR-заявки СМИ — всё реализуем… (MVP1)».
-- Макет-источник: mockups/balloo-su/group-settings.html, Tab 4 «СМИ» →
-- «📨 PR-заявки (входящие)».
-- Только аддитивные операции: одна новая таблица + индексы + FK.

CREATE TABLE "media_pr_requests" (
    "id" VARCHAR(25) NOT NULL,
    "groupId" VARCHAR(25) NOT NULL,
    "fromName" VARCHAR(120) NOT NULL,
    -- Контакт для ответа: email или телефон.
    "fromContact" VARCHAR(255) NOT NULL,
    "subject" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    -- pending | accepted | rejected
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "responseText" TEXT,
    "respondedById" VARCHAR(25),
    "respondedAt" BIGINT,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "media_pr_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "media_pr_requests_groupId_status_idx" ON "media_pr_requests"("groupId", "status");

ALTER TABLE "media_pr_requests" ADD CONSTRAINT "media_pr_requests_groupId_fkey"
    FOREIGN KEY ("groupId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
