-- Тикет 1796805236 — канал «Сообщить о баге».
-- Аддитивная миграция: одна новая таблица, существующие не меняются.
--
-- Персональных данных в таблице нет: summary/expected/steps — текст пользователя,
-- clientMeta/techInfo — техснимок после санитайзера, ipHash — только для
-- антиспама. userId — внутренний канал ответа, в письма и бота не уходит.

CREATE TABLE "bug_reports" (
    "id" VARCHAR(25) NOT NULL,
    "publicId" VARCHAR(20) NOT NULL,
    "kind" VARCHAR(20) NOT NULL DEFAULT 'bug',
    "severity" VARCHAR(20) NOT NULL DEFAULT 'major',
    "summary" TEXT NOT NULL,
    "expected" TEXT,
    "steps" TEXT,
    "route" VARCHAR(255) NOT NULL DEFAULT '/',
    "appVersion" VARCHAR(64),
    "clientMeta" JSONB,
    "techInfo" JSONB,
    "fingerprint" VARCHAR(64) NOT NULL DEFAULT '',
    "isAuthenticated" BOOLEAN NOT NULL DEFAULT false,
    "userId" VARCHAR(25),
    "status" VARCHAR(20) NOT NULL DEFAULT 'new',
    "emailStatus" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "botStatus" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "ipHash" VARCHAR(64),
    "createdAt" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "bug_reports_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bug_reports_publicId_key" ON "bug_reports"("publicId");
CREATE INDEX "bug_reports_createdAt_idx" ON "bug_reports"("createdAt");
CREATE INDEX "bug_reports_status_idx" ON "bug_reports"("status");
CREATE INDEX "bug_reports_fingerprint_idx" ON "bug_reports"("fingerprint");
