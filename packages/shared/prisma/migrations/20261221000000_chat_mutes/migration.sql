-- Тик. 1797749000 (21.12.2026): мут участника чата — отдельная модель.
-- Решение владельца 20.12.2026:
--   1.0 «б» — отдельная модель ChatMute, симметричная ChatBan (причина, кто
--            выдал, срок); UserChat.muted НЕ переиспользуется (это локальный
--            mute уведомлений, ответ Q8);
--   1.1 — выдаёт owner/админ чата и модератор с правом «Модерация участников»
--         (новый код chat_admin_permissions `members.moderate`);
--   1.2 — сроки 10 мин / 1 час / 24 ч / неделя / месяц / 3 месяца / до снятия;
--         mutedUntil = NULL означает «до снятия»;
--   1.4 — при выдаче/снятии в чат пишется системное сообщение.
-- Только аддитивные операции: новая таблица + индексы + FK.

CREATE TABLE "chat_mutes" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    "adminId" VARCHAR(25) NOT NULL,
    "reason" TEXT,
    -- До какой поры действует мут, unix seconds; NULL = до снятия.
    "mutedUntil" BIGINT,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_mutes_pkey" PRIMARY KEY ("id")
);

-- Одна активная запись мута на пару «чат + участник» (как у chat_bans):
-- повторная выдача обновляет строку (upsert), история срока не нужна.
CREATE UNIQUE INDEX "chat_mutes_chatId_userId_key" ON "chat_mutes"("chatId", "userId");
-- Список активных мутов чата (панель модерации) и муты пользователя.
CREATE INDEX "chat_mutes_chatId_idx" ON "chat_mutes"("chatId");
CREATE INDEX "chat_mutes_userId_idx" ON "chat_mutes"("userId");

ALTER TABLE "chat_mutes" ADD CONSTRAINT "chat_mutes_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_mutes" ADD CONSTRAINT "chat_mutes_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Выдавшего мута админа не удаляем вместе с чатом: RESTRICT, как у chat_bans.
ALTER TABLE "chat_mutes" ADD CONSTRAINT "chat_mutes_adminId_fkey"
    FOREIGN KEY ("adminId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Тик. 1797749000 п.8 (решение 1.3 «Обжаловать»): апелляции на чатовый бан.
-- Паттерн BanAppeal, но в пространстве чата: decision NULL = на рассмотрении.
CREATE TABLE "chat_ban_appeals" (
    "id" VARCHAR(25) NOT NULL,
    "chatId" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    "text" TEXT NOT NULL,
    -- NULL = на рассмотрении; approved | rejected — решение админов чата.
    "decision" VARCHAR(20),
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "chat_ban_appeals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "chat_ban_appeals_chatId_userId_idx" ON "chat_ban_appeals"("chatId", "userId");
CREATE INDEX "chat_ban_appeals_userId_idx" ON "chat_ban_appeals"("userId");

ALTER TABLE "chat_ban_appeals" ADD CONSTRAINT "chat_ban_appeals_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "chat_ban_appeals" ADD CONSTRAINT "chat_ban_appeals_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;