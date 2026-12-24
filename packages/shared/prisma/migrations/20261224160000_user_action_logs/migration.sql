-- Тик. 1798105300 (24.12.2026): действия пользователя с платформой.
-- Источник: решение владельца 24.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35):
-- платформа (web-chrome-android / pwa-safari-ios / desktop-electron)
-- пишется в действия пользователя (создание чата, приглашение, вход,
-- отправка сообщения, регистрация, загрузка файлов, звонки, реакции).
-- Только аддитивные операции: одна новая таблица + индексы + FK.

CREATE TABLE "user_action_logs" (
    "id" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "platform" VARCHAR(64) NOT NULL,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "user_action_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_action_logs_userId_createdAt_idx" ON "user_action_logs"("userId", "createdAt");
CREATE INDEX "user_action_logs_action_idx" ON "user_action_logs"("action");

ALTER TABLE "user_action_logs" ADD CONSTRAINT "user_action_logs_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
