-- Тик. 1798026591 (23.12.2026), решение владельца 32.2: PDF-экспорт чата.
--
-- По умолчанию PDF-экспорт доступен всем членам группы (all); настройкой
-- группы можно ограничить его модераторами (mods — owner/admin/moderator).
--
-- Только аддитивные операции: один столбец в chat_settings с дефолтом.

ALTER TABLE "chat_settings" ADD COLUMN "exportAccess" VARCHAR(20) NOT NULL DEFAULT 'all';
