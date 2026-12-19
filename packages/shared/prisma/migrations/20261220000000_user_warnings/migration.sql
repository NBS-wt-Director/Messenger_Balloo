-- Тик. 1797603514 (20.12.2026): предупреждения пользователя — «дорога к бану».
-- Решение владельца 16.12.2026 (ответ 23) + уточнения §8 от 19.12.2026:
--   23.1 «а» — модель UserWarning, расширяемая (тип/основание/срок жизни);
--   23.2 «б» — выдаёт глобальный админ и админ чата в рамках своего чата;
--   23.3 «а» — копятся за всё время; §10 вопрос 1 «б» — НЕ сбрасываются
--              после бан-апела (сброса в коде нет);
--   23.4 «б» — 7 предупреждений = «дорога открыта», автобана нет;
--   23.5 «в» — срок на усмотрение админа (expiresAt, NULL = бессрочно).
-- Только аддитивные операции: новая таблица + индексы + FK.

CREATE TABLE "user_warnings" (
    "id" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    "adminId" VARCHAR(25) NOT NULL,
    "reason" TEXT NOT NULL,
    -- Категория предупреждения (расширяется без миграции): spam | abuse |
    -- flood | content | other.
    "type" VARCHAR(30) NOT NULL DEFAULT 'other',
    -- Кто выдал: global_admin (узел «Админ») | chat_admin (в рамках своего чата).
    "basis" VARCHAR(20) NOT NULL DEFAULT 'global_admin',
    -- Чат, в рамках которого выдано (NULL — глобальное предупреждение).
    "chatId" VARCHAR(25),
    -- Срок жизни предупреждения, unix seconds; NULL = бессрочное.
    "expiresAt" BIGINT,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "user_warnings_pkey" PRIMARY KEY ("id")
);

-- Счётчик «дороги к бану»: выборка по пользователю за всё время.
CREATE INDEX "user_warnings_userId_createdAt_idx" ON "user_warnings"("userId", "createdAt");
CREATE INDEX "user_warnings_chatId_idx" ON "user_warnings"("chatId");

ALTER TABLE "user_warnings" ADD CONSTRAINT "user_warnings_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_warnings" ADD CONSTRAINT "user_warnings_adminId_fkey"
    FOREIGN KEY ("adminId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Удаление чата не стирает историю предупреждений пользователя: обнуляем чат.
ALTER TABLE "user_warnings" ADD CONSTRAINT "user_warnings_chatId_fkey"
    FOREIGN KEY ("chatId") REFERENCES "chats"("id") ON DELETE SET NULL ON UPDATE CASCADE;