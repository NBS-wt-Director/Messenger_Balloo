-- Тик. 1797603512 (19.12.2026): каталог модулей прав узла «Админ» +
-- 7 новых модулей (chats.read, chats.moderate, stories.moderate, calls.read,
-- payments.read, invites.read, devices.read) — решение владельца 16.12.2026,
-- ответ 22 «а» (ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md §1). Выдаёт только superadmin.
-- Только аддитивные операции: новая таблица-каталог + сид всех модулей.
--
-- Источник прав для рантайма — константа ADMIN_MODULES (packages/shared/src/
-- constants/permissions.ts); каталог ниже — постоянное хранилище списка
-- модулей (прецедент: 20261014000000_info_seed_tables). GET /api/admin/permissions
-- отдаёт модули из каталога, при его пустоте/отсутствии — фолбэк на константу.

-- 1. Каталог модулей узла «Админ»
CREATE TABLE "admin_permission_modules" (
    "code" VARCHAR(50) NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "admin_permission_modules_pkey" PRIMARY KEY ("code")
);

CREATE INDEX "admin_permission_modules_position_idx" ON "admin_permission_modules"("position");

-- 2. Сид: все 15 модулей узла «Админ» (8 прежних из ADMIN_MODULES + 7 новых).
--    Подписи совпадают с ADMIN_MODULE_LABELS. Идемпотентно: ON CONFLICT DO NOTHING.
INSERT INTO "admin_permission_modules" ("code", "label", "position", "createdAt") VALUES
    ('reactions.manage', 'Реакции (набор и статистика)', 0, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('users.manage', 'Пользователи', 1, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('chats.manage', 'Чаты', 2, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('content.manage', 'Контент (блог, фичи, объявления)', 3, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('support.manage', 'Поддержка', 4, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('reports.manage', 'Жалобы', 5, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('audit.view', 'Просмотр журнала действий', 6, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('settings.manage', 'Настройки системы', 7, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    -- Новые модули (тик. 1797603512):
    ('chats.read', 'Чаты и сообщения (просмотр)', 8, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('chats.moderate', 'Модерация чатов', 9, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('stories.moderate', 'Модерация историй', 10, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('calls.read', 'Звонки (просмотр)', 11, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('payments.read', 'Платежи и баллы (просмотр)', 12, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('invites.read', 'Приглашения (просмотр)', 13, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT),
    ('devices.read', 'Устройства (просмотр)', 14, FLOOR(EXTRACT(EPOCH FROM NOW()))::BIGINT)
ON CONFLICT ("code") DO NOTHING;