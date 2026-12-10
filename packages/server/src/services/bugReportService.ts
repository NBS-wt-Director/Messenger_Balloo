// bugReportService.ts — Приём и доставка отчётов «Сообщить о баге»
// (тик. 1796805236).
//
// Три канала, независимых друг от друга:
//   1. БД (всегда, до попыток доставки) — запись BugReport.
//   2. Почта владельцу — sendBugReportEmail().
//   3. Бот — сообщение в чате bugbot ↔ владелец (или внешний webhook).
// Статус каждого канала пишется в запись, сбой одного не отменяет другие.
//
// Деперсонализация: sanitizeText/sanitizeDeep из @balloo/shared применяются
// ПОВТОРНО здесь — клиентскому фильтру не доверяем.

import { createHash, randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { sanitizeText, sanitizeDeep } from '@balloo/shared';
import { env } from '../config/env';
import { sendBugReportEmail } from './emailService';

const prisma = new PrismaClient();

export const BUG_KINDS = ['bug', 'ux', 'idea'] as const;
export const BUG_SEVERITIES = ['blocker', 'major', 'minor'] as const;
export type BugKind = (typeof BUG_KINDS)[number];
export type BugSeverity = (typeof BUG_SEVERITIES)[number];

const SUMMARY_MIN = 10;
const SUMMARY_MAX = 4000;
const OPTIONAL_MAX = 2000;

/** Соль fingerprint/ipHash: своя или (если не задана) JWT-секрет. */
const salt = () => env.BUG_REPORT_SALT || env.JWT_ACCESS_SECRET;

const sha256 = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

/**
 * Публичный номер отчёта: BR-XXXXXX (алфавит без похожих символов, чтобы
 * номер диктовался голосом без ошибок).
 */
const PUBLIC_ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const generatePublicId = (): string => {
  const bytes = randomBytes(6);
  let out = '';
  for (const b of bytes) out += PUBLIC_ID_ALPHABET[b % PUBLIC_ID_ALPHABET.length];
  return `BR-${out}`;
};

export interface BugReportInput {
  kind?: unknown;
  severity?: unknown;
  summary?: unknown;
  expected?: unknown;
  steps?: unknown;
  route?: unknown;
  appVersion?: unknown;
  includeTech?: unknown;
  clientMeta?: unknown;
  techInfo?: unknown;
  /** Honeypot: заполненное поле = бот, доставка не производится. */
  website?: unknown;
}

export interface CreateBugReportContext {
  userId: string | null;
  ip: string | null;
  userAgent: string | null;
}

export interface CreateBugReportResult {
  publicId: string;
  id: string;
  /** false — отчёт сохранён, но НЕ доставлен ( honeypot ). */
  delivered: boolean;
}

const asString = (value: unknown, max: number): string =>
  typeof value === 'string' ? sanitizeText(value).slice(0, max) : '';

/** Валидация + нормализация. Возвращает ошибку или готовый к записи набор. */
export function validateBugReport(input: BugReportInput): {
  error?: string;
  value?: {
    kind: BugKind;
    severity: BugSeverity;
    summary: string;
    expected: string | null;
    steps: string | null;
    route: string;
    appVersion: string | null;
    clientMeta: Record<string, unknown> | null;
    techInfo: Record<string, unknown> | null;
  };
} {
  const summary = asString(input.summary, SUMMARY_MAX).trim();
  if (summary.length < SUMMARY_MIN) {
    return { error: `Опишите проблему минимум в ${SUMMARY_MIN} символах` };
  }

  const kind = BUG_KINDS.includes(input.kind as BugKind)
    ? (input.kind as BugKind)
    : 'bug';
  const severity = BUG_SEVERITIES.includes(input.severity as BugSeverity)
    ? (input.severity as BugSeverity)
    : 'major';

  // includeTech по умолчанию true: пользователь может его ВЫКЛЮЧИТЬ, но не
  // обязан разбираться — снимок нужен нам.
  const withTech = input.includeTech !== false;

  const meta =
    withTech && input.clientMeta && typeof input.clientMeta === 'object'
      ? (sanitizeDeep(input.clientMeta as Record<string, unknown>) as Record<string, unknown>)
      : null;
  const tech =
    withTech && input.techInfo && typeof input.techInfo === 'object'
      ? (sanitizeDeep(input.techInfo as Record<string, unknown>) as Record<string, unknown>)
      : null;

  return {
    value: {
      kind,
      severity,
      summary,
      expected: asString(input.expected, OPTIONAL_MAX).trim() || null,
      steps: asString(input.steps, OPTIONAL_MAX).trim() || null,
      route: asString(input.route, 255).slice(0, 255) || '/',
      appVersion: typeof input.appVersion === 'string' ? input.appVersion.slice(0, 64) : null,
      clientMeta: meta,
      techInfo: tech,
    },
  };
}

/**
 * Группировка дублей. Соль серверная: по fingerprint видно «тот же баг»,
 * автора восстановить нельзя.
 */
export const buildFingerprint = (parts: {
  userAgent: string | null;
  viewport: string | null;
  route: string;
  kind: string;
}): string =>
  sha256(
    `${salt()}|${parts.userAgent ?? ''}|${parts.viewport ?? ''}|${parts.route}|${parts.kind}`
  ).slice(0, 64);

/**
 * Создать отчёт и запустить доставку.
 *
 * Ответ не ждём доставки: письмо и бот — network-bound, они обновляют статусы
 * постфактум (иначе пользователь смотрел бы на спиннер вместо «спасибо»).
 */
export async function createBugReport(
  input: BugReportInput,
  ctx: CreateBugReportContext
): Promise<CreateBugReportResult> {
  const parsed = validateBugReport(input);
  if (!parsed.value) {
    throw Object.assign(new Error(parsed.error ?? 'Неверные данные отчёта'), {
      code: 'INVALID_REPORT',
    });
  }
  const v = parsed.value;

  const viewport =
    v.clientMeta && typeof v.clientMeta.viewport === 'string'
      ? (v.clientMeta.viewport as string)
      : null;

  // Honeypot: заполненное скрытое поле — автоматическая отправка. Записываем
  // (чтобы видеть спам), но не доставляем и не считаем ошибкой.
  const isBot = typeof input.website === 'string' && input.website.trim() !== '';

  const now = BigInt(Math.floor(Date.now() / 1000));
  const report = await prisma.bugReport.create({
    data: {
      publicId: generatePublicId(),
      kind: v.kind,
      severity: v.severity,
      summary: v.summary,
      expected: v.expected,
      steps: v.steps,
      route: v.route,
      appVersion: v.appVersion,
      clientMeta: (v.clientMeta ?? undefined) as object | undefined,
      techInfo: (v.techInfo ?? undefined) as object | undefined,
      fingerprint: buildFingerprint({
        userAgent: ctx.userAgent,
        viewport,
        route: v.route,
        kind: v.kind,
      }),
      isAuthenticated: Boolean(ctx.userId),
      userId: ctx.userId,
      emailStatus: isBot ? 'skipped' : 'pending',
      botStatus: isBot ? 'skipped' : 'pending',
      ipHash: ctx.ip ? sha256(`${salt()}|${ctx.ip}`).slice(0, 64) : null,
      createdAt: now,
    },
    select: { id: true, publicId: true },
  });

  if (!isBot) {
    // fire-and-forget: каналы независимы, каждый пишет свой статус
    void deliverEmail(report.id);
    void deliverBot(report.id);
  }

  return { publicId: report.publicId, id: report.id, delivered: !isBot };
}

// ============================================================
// Канал 1: почта
// ============================================================

async function deliverEmail(reportId: string): Promise<void> {
  const recipients = env.BUG_REPORT_EMAILS.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (recipients.length === 0) {
    await markStatus(reportId, { emailStatus: 'skipped' });
    return;
  }

  try {
    const report = await prisma.bugReport.findUnique({ where: { id: reportId } });
    if (!report) return;
    const ok = await sendBugReportEmail(recipients, report);
    await markStatus(reportId, { emailStatus: ok ? 'sent' : 'failed' });
  } catch (err: any) {
    console.error('[BUG_REPORT] email delivery failed:', err?.message);
    await markStatus(reportId, { emailStatus: 'failed' });
  }
}

// ============================================================
// Канал 2: бот
// ============================================================

/** Учётка бота-получателя (по образцу resolveSupportBotId). */
export async function resolveBugBotId(): Promise<string | null> {
  if (!env.BUG_REPORT_BOT_USERNAME) return null;
  const bot = await prisma.user.findFirst({
    where: { username: env.BUG_REPORT_BOT_USERNAME },
    select: { id: true },
  });
  return bot?.id ?? null;
}

/** Владелец-получатель: первый superadmin (детерминированно). */
async function resolveOwnerId(): Promise<string | null> {
  const owner = await prisma.user.findFirst({
    where: { role: 'superadmin' },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return owner?.id ?? null;
}

/** Текст сообщения боту (тот же обезличенный набор, что и в письме). */
export function formatBotMessage(report: {
  publicId: string;
  kind: string;
  severity: string;
  route: string;
  appVersion: string | null;
  summary: string;
  expected: string | null;
  steps: string | null;
  clientMeta: unknown;
}): string {
  const meta = (report.clientMeta ?? {}) as Record<string, unknown>;
  const lines = [
    `🐞 Найден баг ${report.publicId}`,
    `Тип: ${report.kind} · Серьёзность: ${report.severity}`,
    `Маршрут: ${report.route}`,
    report.appVersion ? `Клиент: ${report.appVersion}` : null,
    meta.browser ? `Браузер: ${meta.browser} · ОС: ${meta.os ?? '?'}` : null,
    meta.viewport ? `Экран: ${meta.viewport} (DPR ${meta.dpr ?? '?'})` : null,
    '',
    'Что случилось:',
    report.summary,
  ];
  if (report.expected) lines.push('', 'Ожидали:', report.expected);
  if (report.steps) lines.push('', 'Шаги:', report.steps);
  return lines.filter((l): l is string => l !== null).join('\n');
}

async function deliverBot(reportId: string): Promise<void> {
  try {
    const report = await prisma.bugReport.findUnique({ where: { id: reportId } });
    if (!report) return;

    const botId = await resolveBugBotId();
    const ownerId = await resolveOwnerId();

    if (!botId || !ownerId) {
      // Бота в БД нет — пробуем внешний webhook, иначе пропускаем канал.
      if (env.BUG_REPORT_WEBHOOK_URL) {
        const ok = await deliverWebhook(report);
        await markStatus(reportId, { botStatus: ok ? 'sent' : 'failed' });
      } else {
        await markStatus(reportId, { botStatus: 'skipped' });
      }
      return;
    }

    const text = formatBotMessage(report);
    const now = BigInt(Math.floor(Date.now() / 1000));

    // Find-or-create direct-чата bot ↔ owner (тот же паттерн, что chatService).
    let chat = await prisma.chat.findFirst({
      where: {
        type: 'direct',
        AND: [
          { members: { some: { userId: botId } } },
          { members: { some: { userId: ownerId } } },
        ],
      },
      select: { id: true },
    });

    if (!chat) {
      chat = await prisma.chat.create({
        data: {
          type: 'direct',
          createdAt: now,
          updatedAt: now,
          members: {
            create: [
              { userId: botId, role: 'member', joinedAt: now, lastRead: now },
              { userId: ownerId, role: 'member', joinedAt: now, lastRead: now },
            ],
          },
        },
        select: { id: true },
      });
    }

    await prisma.message.create({
      data: {
        chatId: chat.id,
        senderId: botId,
        type: 'text',
        content: text,
        createdAt: now,
        updatedAt: now,
      },
    });

    await markStatus(reportId, { botStatus: 'sent' });
  } catch (err: any) {
    console.error('[BUG_REPORT] bot delivery failed:', err?.message);
    await markStatus(reportId, { botStatus: 'failed' });
  }
}

async function deliverWebhook(report: {
  publicId: string;
  kind: string;
  severity: string;
  route: string;
  summary: string;
  clientMeta: unknown;
  techInfo: unknown;
}): Promise<boolean> {
  try {
    const res = await fetch(env.BUG_REPORT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        publicId: report.publicId,
        kind: report.kind,
        severity: report.severity,
        route: report.route,
        summary: report.summary,
        clientMeta: report.clientMeta,
        techInfo: report.techInfo,
      }),
    });
    return res.ok;
  } catch (err: any) {
    console.error('[BUG_REPORT] webhook delivery failed:', err?.message);
    return false;
  }
}

async function markStatus(
  id: string,
  data: { emailStatus?: string; botStatus?: string }
): Promise<void> {
  try {
    await prisma.bugReport.update({ where: { id }, data });
  } catch (err: any) {
    console.error('[BUG_REPORT] status update failed:', err?.message);
  }
}

// ============================================================
// Админская часть
// ============================================================

export async function listBugReports(params: { status?: string; page?: number; limit?: number }) {
  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(100, Math.max(1, params.limit ?? 20));
  const where = params.status ? { status: params.status } : {};

  const [total, items] = await Promise.all([
    prisma.bugReport.count({ where }),
    prisma.bugReport.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      // Персональное (userId/ipHash) в список не отдаём — он нужен только для
      // разбора, а не для идентификации автора.
      select: {
        id: true,
        publicId: true,
        kind: true,
        severity: true,
        summary: true,
        route: true,
        appVersion: true,
        status: true,
        isAuthenticated: true,
        emailStatus: true,
        botStatus: true,
        createdAt: true,
      },
    }),
  ]);

  return { total, page, limit, items };
}

export async function getBugReport(id: string) {
  const report = await prisma.bugReport.findFirst({
    where: { id },
  });
  if (!report) throw Object.assign(new Error('Отчёт не найден'), { code: 'NOT_FOUND' });
  return report;
}

export async function setBugReportStatus(id: string, status: string) {
  const allowed = ['new', 'triaged', 'duplicate', 'fixed', 'wontfix'];
  if (!allowed.includes(status)) {
    throw Object.assign(new Error('Неизвестный статус'), { code: 'INVALID_STATUS' });
  }
  const report = await prisma.bugReport.findFirst({ where: { id } });
  if (!report) throw Object.assign(new Error('Отчёт не найден'), { code: 'NOT_FOUND' });
  return prisma.bugReport.update({
    where: { id: report.id },
    data: { status },
    select: { id: true, publicId: true, status: true },
  });
}
