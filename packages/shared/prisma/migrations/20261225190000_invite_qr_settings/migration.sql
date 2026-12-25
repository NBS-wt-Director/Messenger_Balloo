-- Тик. 1798208484 (25.12.2026): настройки QR-оформления приглашения.
-- Только аддитивно: nullable JSON-колонка в invite_links.

ALTER TABLE "invite_links" ADD COLUMN "qrSettings" JSONB;
