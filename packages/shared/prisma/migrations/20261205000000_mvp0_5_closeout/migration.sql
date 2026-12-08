-- Тикет 1796458062 (MVP0.5). Аддитивная миграция: только новые колонки и одна
-- новая таблица, существующие данные не меняются.
--
-- 1. messages: пересылка (B) — источник пересланного сообщения.
--    Внешних ключей нет намеренно: пересланное сообщение переживает удаление
--    исходного (как PinnedMessage), а id-строки уже являются нормой для таких
--    ссылок в схеме.
-- 2. users: статус и дата рождения профиля (D) — оба необязательные (решение Q9).
-- 3. notification_prefs: настройки уведомлений пользователя (C) — 33 поля экрана
--    «Уведомления» раньше уходили в пустоту (PUT /api/users/me/notifications
--    принимал только {enabled}).

-- 1. Пересылка
ALTER TABLE "messages"
  ADD COLUMN "forwardedFromUserId" VARCHAR(25),
  ADD COLUMN "forwardedFromChatId" VARCHAR(25),
  ADD COLUMN "forwardedAt" BIGINT;

CREATE INDEX "messages_forwardedFromUserId_idx" ON "messages"("forwardedFromUserId");

-- 2. Профиль
ALTER TABLE "users"
  ADD COLUMN "statusText" VARCHAR(70),
  ADD COLUMN "birthDate" VARCHAR(10);

-- 3. Настройки уведомлений
CREATE TABLE "notification_prefs" (
    "id" VARCHAR(25) NOT NULL,
    "userId" VARCHAR(25) NOT NULL,
    "prefs" JSONB NOT NULL DEFAULT '{}',
    "createdAt" BIGINT NOT NULL DEFAULT 0,
    "updatedAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "notification_prefs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_prefs_userId_key" ON "notification_prefs"("userId");

ALTER TABLE "notification_prefs"
  ADD CONSTRAINT "notification_prefs_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. MessageType: контакт-вложение (E). Message.type — Postgres enum, поэтому
--    значение добавляется ALTER TYPE (тот же приём, что в миграции
--    20261128172000_message_type_nonfile). IF NOT EXISTS — идемпотентно.
ALTER TYPE "MessageType" ADD VALUE IF NOT EXISTS 'contact';
