// chatStatsService.ts — статистика чатов и контекст жалобы (тик. 1797603515).
//
// Ответы владельца (`tickets/active/with_lord/ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §8):
//   17.1 «а» — окно контекста: 15 сообщений до жалобы и 15 после (до 31 включительно);
//   17.2 «г» — контекст = сообщения вокруг жалобы + профиль заявителя и нарушителя
//              + история жалоб на нарушителя;
//   17.3 «б» — доступ только admin с модулем `chats.moderate` (проверяется middleware
//              `requireAdminPermission` в routes/admin.ts);
//   17.4 «а» — метрики без текста сообщений: сообщения/сутки, активные чаты, жалобы,
//              реакции;
//   17.5 «а» — каждый просмотр контекста пишется в `audit_logs` (кто/когда/какая жалоба).
//
// Текст сообщений наружу отдаёт ТОЛЬКО эндпоинт контекста жалобы: без жалобы
// переписка админке недоступна (статистика — только агрегаты).
import { PrismaClient } from '@prisma/client';
import { nowTimestamp } from '@balloo/shared';

const prisma = new PrismaClient();

/** Ошибка сервиса статистики/контекста жалобы (статус + код для клиента). */
export class ChatStatsError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'ChatStatsError';
  }
}

/** Период выборки метрик (тот же набор, что у звонков и реакций). */
export type ChatStatsPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

const PERIOD_SECONDS: Record<ChatStatsPeriod, number> = {
  day: 24 * 60 * 60,
  week: 7 * 24 * 60 * 60,
  month: 30 * 24 * 60 * 60,
  year: 365 * 24 * 60 * 60,
  all: 0,
};

export const CHAT_STATS_PERIODS: ChatStatsPeriod[] = ['day', 'week', 'month', 'year', 'all'];

/**
 * Размер половины окна контекста (ответ 17.1 «а»): 15 до + 15 после = до 31
 * сообщения, включая само сообщение жалобы.
 */
export const CONTEXT_WINDOW_SIZE = 15;

/** Глубина разбора жалоб на нарушителя в контексте (свежие сверху). */
const TARGET_REPORTS_LIMIT = 20;

/**
 * Максимум дней в разбивке «сообщения/сутки». Для периода `all` границы «сверху»
 * нет, поэтому разбивка ограничена последним месяцем (иначе выборка шла бы по
 * всей истории таблицы messages).
 */
const PER_DAY_MAX_DAYS = 30;

const DAY_SECONDS = 24 * 60 * 60;

const resolvePeriod = (period?: string): ChatStatsPeriod =>
  period && CHAT_STATS_PERIODS.includes(period as ChatStatsPeriod)
    ? (period as ChatStatsPeriod)
    : 'all';

/**unix-секунды начала дня (UTC) по unix-секундам. */
const dayStart = (sec: number): number => Math.floor(sec / DAY_SECONDS) * DAY_SECONDS;

export interface ChatStatsDto {
  period: ChatStatsPeriod;
  /** Границы выборки в unix-секундах (`from = null` — всё время). */
  range: { from: number | null; to: number };
  messages: {
    total: number;
    /** Среднее сообщений в сутки по выборке (округлено до 0.1). */
    perDayAvg: number;
    /** Разбивка по суткам: только метаданные, текста сообщений нет. */
    perDay: { date: string; count: number }[];
  };
  chats: {
    /** Чаты, в которых были сообщения за период. */
    active: number;
    total: number;
  };
  reports: {
    total: number;
    open: number;
    reviewing: number;
    resolved: number;
    dismissed: number;
  };
  reactions: {
    total: number;
    /** Топ эмодзи за период (эмодзи — не текст сообщения). */
    top: { emoji: string; count: number }[];
  };
}

/**
 * GET /api/admin/chats/stats — агрегаты по чатам БЕЗ текста сообщений (17.4).
 *
 * Возвращает только числа: сообщения/сутки, активные чаты, жалобы, реакции.
 */
export const getChatStats = async (periodInput?: string): Promise<ChatStatsDto> => {
  const period = resolvePeriod(periodInput);
  const to = nowTimestamp();
  const periodLen = PERIOD_SECONDS[period];
  const from = periodLen > 0 ? to - periodLen : null;

  const messageWhere = from === null ? {} : { createdAt: { gte: BigInt(from) } };
  const reportWhere = from === null ? {} : { createdAt: { gte: BigInt(from) } };
  const reactionWhere = from === null ? {} : { createdAt: { gte: BigInt(from) } };

  // Разбивка по суткам ограничена последним месяцем (см. PER_DAY_MAX_DAYS).
  const perDayFrom = from === null ? to - PER_DAY_MAX_DAYS * DAY_SECONDS : from;

  const [
    messagesTotal,
    activeChatRows,
    chatsTotal,
    reportRows,
    reactionsTotal,
    reactionTop,
    perDayRows,
  ] = await Promise.all([
    prisma.message.count({ where: messageWhere }),
    prisma.message.groupBy({ by: ['chatId'], where: messageWhere, _count: { _all: true } }),
    prisma.chat.count(),
    prisma.report.groupBy({ by: ['status'], where: reportWhere, _count: { _all: true } }),
    prisma.messageReaction.count({ where: reactionWhere }),
    prisma.messageReaction.groupBy({
      by: ['emoji'],
      where: reactionWhere,
      _count: { _all: true },
      orderBy: { _count: { emoji: 'desc' } },
      take: 5,
    }),
    prisma.message.findMany({
      where: { createdAt: { gte: BigInt(perDayFrom), lte: BigInt(to) } },
      select: { createdAt: true },
    }),
  ]);

  const buckets = new Map<number, number>();
  for (const row of perDayRows) {
    const key = dayStart(Number(row.createdAt));
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
  }
  const perDay: { date: string; count: number }[] = [];
  for (let day = dayStart(perDayFrom); day <= dayStart(to); day += DAY_SECONDS) {
    perDay.push({
      date: new Date(day * 1000).toISOString().slice(0, 10),
      count: buckets.get(day) ?? 0,
    });
  }

  const statusCounts: Record<string, number> = {};
  for (const row of reportRows) {
    statusCounts[row.status] = row._count._all;
  }
  const reportsTotal = reportRows.reduce((sum, row) => sum + row._count._all, 0);

  const daysInPeriod =
    from === null ? Math.max(1, PER_DAY_MAX_DAYS) : Math.max(1, Math.round((to - from) / DAY_SECONDS));

  return {
    period,
    range: { from, to },
    messages: {
      total: messagesTotal,
      perDayAvg: Math.round((messagesTotal / daysInPeriod) * 10) / 10,
      perDay,
    },
    chats: {
      active: activeChatRows.length,
      total: chatsTotal,
    },
    reports: {
      total: reportsTotal,
      open: statusCounts.open ?? 0,
      reviewing: statusCounts.reviewing ?? 0,
      resolved: statusCounts.resolved ?? 0,
      dismissed: statusCounts.dismissed ?? 0,
    },
    reactions: {
      total: reactionsTotal,
      top: reactionTop.map((row) => ({ emoji: row.emoji, count: row._count._all })),
    },
  };
};

// ============================================================
// Контекст жалобы (17.1–17.3, 17.5)
// ============================================================

export interface ReportContextUserDto {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  status: string;
  createdAt: number | null;
}

export interface ReportContextMessageDto {
  id: string;
  chatId: string;
  senderId: string;
  senderName: string | null;
  type: string;
  /** true — сообщение, на которое подана жалоба (центр окна). */
  isReported: boolean;
  deleted: boolean;
  createdAt: number;
  /** Текст доступен только внутри окна жалобы; в списках его нет. */
  content: string | null;
}

export interface ReportContextTargetReportDto {
  id: string;
  reason: string;
  status: string;
  reporterName: string | null;
  createdAt: number;
}

export interface ReportContextDto {
  report: {
    id: string;
    targetType: string;
    targetId: string;
    reason: string;
    content: string | null;
    status: string;
    action: string | null;
    createdAt: number;
  };
  chat: { id: string; name: string | null; type: string } | null;
  /** Сообщение-якорь: на него подана жалоба (null — жалоба не на сообщение). */
  anchorMessageId: string | null;
  /** true — окно сообщений собрано (жалоба привязана к чату). */
  windowAvailable: boolean;
  /** Почему окна нет (жалоба не на сообщение/чат, чат удалён и т.п.). */
  windowReason: string | null;
  window: {
    /** Половина окна (ответ 17.1): 15 до и 15 после. */
    size: number;
    /** Сколько сообщений попало до жалобы (включая якорь). */
    before: number;
    /** Сколько сообщений попало после жалобы. */
    after: number;
  };
  /** До 31 сообщения: 15 до жалобы + 15 после (ответ 17.1), порядок — по времени. */
  messages: ReportContextMessageDto[];
  reporter: ReportContextUserDto | null;
  /** Нарушитель: автор сообщения жалобы либо цель жалобы типа `user`. */
  target: ReportContextUserDto | null;
  /** История жалоб на нарушителя (17.2 «г»). */
  targetReports: ReportContextTargetReportDto[];
  targetReportsTotal: number;
}

/** Профиль пользователя для карточки заявителя/нарушителя. */
const loadUserProfile = async (userId: string | null): Promise<ReportContextUserDto | null> => {
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarUrl: true,
      status: true,
      createdAt: true,
    },
  });
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl,
    status: user.status,
    createdAt: Number(user.createdAt),
  };
};

/**
 * Якорь окна: чат и сообщение, вокруг которых показываем переписку.
 *
 * `message` — жалоба на сообщение; `chat` — жалоба на чат (якорь = время жалобы).
 */
const resolveAnchor = async (
  report: { targetType: string; targetId: string; createdAt: bigint }
): Promise<{ chatId: string | null; anchorMessageId: string | null; anchorAt: number }> => {
  if (report.targetType === 'message') {
    const message = await prisma.message.findUnique({
      where: { id: report.targetId },
      select: { id: true, chatId: true, createdAt: true },
    });
    if (message) {
      return {
        chatId: message.chatId,
        anchorMessageId: message.id,
        anchorAt: Number(message.createdAt),
      };
    }
    return { chatId: null, anchorMessageId: null, anchorAt: Number(report.createdAt) };
  }

  if (report.targetType === 'chat') {
    const chat = await prisma.chat.findUnique({
      where: { id: report.targetId },
      select: { id: true },
    });
    if (chat) {
      return { chatId: chat.id, anchorMessageId: null, anchorAt: Number(report.createdAt) };
    }
  }

  return { chatId: null, anchorMessageId: null, anchorAt: Number(report.createdAt) };
};

/** Поля сообщения, нужные для окна контекста. */
const WINDOW_MESSAGE_SELECT = {
  id: true,
  chatId: true,
  senderId: true,
  type: true,
  content: true,
  deleted: true,
  createdAt: true,
  sender: { select: { username: true, displayName: true } },
} as const;

type WindowMessageRow = {
  id: string;
  chatId: string;
  senderId: string;
  type: string;
  content: string | null;
  deleted: boolean;
  createdAt: bigint;
  sender: { username: string | null; displayName: string | null };
};

/**
 * Окно ±15 сообщений вокруг якоря (ответ 17.1 «а»): 15 сообщений до жалобы,
 * сама жалоба и 15 после — итого до 31. Текст сообщений отдаётся только здесь
 * (в списках и статистике текста нет).
 *
 * Границы — по `createdAt` (строгий `<` / `>`): сообщения с тем же таймстемпом,
 * что якорь, в «до» не попадают; порядок в чате и так задаётся `createdAt`.
 */
const loadContextWindow = async (
  chatId: string,
  anchorAt: number,
  anchorMessageId: string | null
): Promise<ReportContextMessageDto[]> => {
  const [beforeRows, anchorRows, afterRows] = await Promise.all([
    prisma.message.findMany({
      where: { chatId, createdAt: { lt: BigInt(anchorAt) } },
      orderBy: { createdAt: 'desc' },
      take: CONTEXT_WINDOW_SIZE,
      select: WINDOW_MESSAGE_SELECT,
    }),
    anchorMessageId
      ? prisma.message.findMany({
          where: { id: anchorMessageId, chatId },
          select: WINDOW_MESSAGE_SELECT,
        })
      : Promise.resolve([] as WindowMessageRow[]),
    prisma.message.findMany({
      where: { chatId, createdAt: { gt: BigInt(anchorAt) } },
      orderBy: { createdAt: 'asc' },
      take: CONTEXT_WINDOW_SIZE,
      select: WINDOW_MESSAGE_SELECT,
    }),
  ]);

  const mapRow = (row: WindowMessageRow): ReportContextMessageDto => ({
    id: row.id,
    chatId: row.chatId,
    senderId: row.senderId,
    senderName: row.sender.displayName || row.sender.username,
    type: row.type,
    isReported: anchorMessageId !== null && row.id === anchorMessageId,
    deleted: row.deleted,
    createdAt: Number(row.createdAt),
    content: row.deleted ? null : row.content,
  });

  // beforeRows сортированы «свежие первыми» — разворачиваем в хронологическом порядке.
  return [...(beforeRows as WindowMessageRow[]).reverse(), ...anchorRows, ...afterRows].map(mapRow);
};

/**
 * История жалоб на пользователя (17.2 «г»).
 *
 * `Report.targetId` полиморфный (FK на users убран, тик. 1792124252), поэтому
 * жалоба на нарушителя может ссылаться и на него самого (`targetType = user`),
 * и на его сообщение (`targetType = message`). Связь «жалоба → автор сообщения»
 * даёт только join, поэтому запрос сырой (Postgres — единственная БД проекта).
 */
const loadTargetReports = async (
  userId: string | null,
  limit: number
): Promise<ReportContextTargetReportDto[]> => {
  if (!userId) return [];
  const rows = await prisma.$queryRaw<
    Array<{ id: string; reason: string; status: string; reporterName: string | null; createdAt: bigint }>
  >`
    SELECT r."id" AS "id",
           r."reason" AS "reason",
           r."status" AS "status",
           COALESCE(u."displayName", u."username") AS "reporterName",
           r."createdAt" AS "createdAt"
      FROM reports r
      LEFT JOIN messages m ON m."id" = r."targetId"
      LEFT JOIN users u ON u."id" = r."reporterId"
     WHERE (r."targetType" = 'user' AND r."targetId" = ${userId})
        OR (r."targetType" = 'message' AND m."senderId" = ${userId})
     ORDER BY r."createdAt" DESC
     LIMIT ${limit}
  `;
  return rows.map((row) => ({
    id: row.id,
    reason: row.reason,
    status: row.status,
    reporterName: row.reporterName,
    createdAt: Number(row.createdAt),
  }));
};

/** Сколько всего жалоб на пользователя (счётчик в карточке контекста). */
const loadTargetReportsCount = async (userId: string | null): Promise<number> => {
  if (!userId) return 0;
  const rows = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) AS "count"
      FROM reports r
      LEFT JOIN messages m ON m."id" = r."targetId"
     WHERE (r."targetType" = 'user' AND r."targetId" = ${userId})
        OR (r."targetType" = 'message' AND m."senderId" = ${userId})
  `;
  return Number(rows[0]?.count ?? 0n);
};

/**
 * GET /api/admin/chats/reports/:id/context — контекст жалобы (17.1–17.3).
 *
 * Каждый просмотр фиксируется в `audit_logs` (17.5): кто, когда, какая жалоба.
 */
export const getReportContext = async (
  reportId: string,
  admin: { id: string; ip?: string | null }
): Promise<ReportContextDto> => {
  const report = await prisma.report.findUnique({ where: { id: reportId } });
  if (!report) {
    throw new ChatStatsError('Жалоба не найдена', 404, 'REPORT_NOT_FOUND');
  }

  const anchor = await resolveAnchor(report);

  let chat: ReportContextDto['chat'] = null;
  let messages: ReportContextMessageDto[] = [];
  let windowReason: string | null = null;

  if (!anchor.chatId) {
    windowReason =
      report.targetType === 'message'
        ? 'Сообщение удалено — переписка недоступна'
        : 'Жалоба не привязана к чату — контекст переписки недоступен';
  } else {
    const chatRow = await prisma.chat.findUnique({
      where: { id: anchor.chatId },
      select: { id: true, name: true, type: true },
    });
    if (!chatRow) {
      windowReason = 'Чат удалён — контекст переписки недоступен';
    } else {
      chat = { id: chatRow.id, name: chatRow.name, type: chatRow.type };
      messages = await loadContextWindow(chatRow.id, anchor.anchorAt, anchor.anchorMessageId);
    }
  }

  // Нарушитель: автор сообщения жалобы, иначе цель типа `user`.
  const targetUserId =
    report.targetType === 'message' && anchor.anchorMessageId
      ? (
          await prisma.message.findUnique({
            where: { id: anchor.anchorMessageId },
            select: { senderId: true },
          })
        )?.senderId ?? null
      : report.targetType === 'user'
        ? report.targetId
        : null;

  const [reporter, target, targetReports, targetReportsTotal] = await Promise.all([
    loadUserProfile(report.reporterId),
    loadUserProfile(targetUserId),
    loadTargetReports(targetUserId, TARGET_REPORTS_LIMIT),
    loadTargetReportsCount(targetUserId),
  ]);

  // 17.5: журнал просмотров контекста. Ошибка журнала не отдаёт контекст назад —
  // запись уже сделана до отправки ответа, но сбой БД не должен ломать просмотр.
  await prisma.auditLog
    .create({
      data: {
        adminId: admin.id,
        action: 'VIEW_REPORT_CONTEXT',
        target: report.id,
        details: JSON.stringify({
          reportId: report.id,
          targetType: report.targetType,
          targetId: report.targetId,
          chatId: chat?.id ?? null,
          anchorMessageId: anchor.anchorMessageId,
          messagesReturned: messages.length,
          windowSize: CONTEXT_WINDOW_SIZE,
        }),
        ip: admin.ip ?? null,
        createdAt: BigInt(nowTimestamp()),
      },
    })
    .catch((err) => console.warn('[chatStats] auditLog failed:', err));

  return {
    report: {
      id: report.id,
      targetType: report.targetType,
      targetId: report.targetId,
      reason: report.reason,
      content: report.content,
      status: report.status,
      action: report.action,
      createdAt: Number(report.createdAt),
    },
    chat,
    anchorMessageId: anchor.anchorMessageId,
    windowAvailable: chat !== null,
    windowReason,
    window: {
      size: CONTEXT_WINDOW_SIZE,
      // `before` — строго до жалобы, `after` — строго после; сама жалоба
      // помечена `isReported` и в эти счётчики не входит.
      before: messages.filter((m) => m.createdAt < anchor.anchorAt).length,
      after: messages.filter((m) => m.createdAt > anchor.anchorAt).length,
    },
    messages,
    reporter,
    target,
    targetReports,
    targetReportsTotal,
  };
};