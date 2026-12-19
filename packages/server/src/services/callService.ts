// callService.ts — Сервис для истории и инициации звонков (тик. 1792160007)
//
// Тик. 1797603501: модель статусов звонка + таймер 90 с на ответ.
// Статусы: ringing → ongoing → ended | missed | declined | cancelled | failed.
// Звонок создаётся в статусе `ringing`; если за 90 секунд никто не ответил —
// `missed` (обем сторонам уходит WS-событие `call.missed`). Инициатор может
// отменить звонок до ответа — `cancelled` (`call.cancelled` второй стороне).

import { PrismaClient } from '@prisma/client';
import { ensureMutualContacts } from './userService';
import { notifyIncomingCall } from './notificationService';
import { roomManager } from '../ws/room-manager';
import { serializeWsMessage, WsOutgoingMessage } from '../ws/types';

const prisma = new PrismaClient();

/** Статусы звонка (тик. 1797603501 п.2, ответ 39). */
export type CallStatus =
  | 'ringing'
  | 'ongoing'
  | 'ended'
  | 'missed'
  | 'declined'
  | 'cancelled'
  | 'failed';

/** Таймер ожидания ответа: 90 секунд (ответ 39). */
export const RING_TIMEOUT_MS = 90_000;

/**
 * Тик. 1797603504: watchdog зависшего `ongoing`. Клиент шлёт `call.heartbeat`
 * каждые 20 с (callEngine); если активности не было `ONGOING_TIMEOUT_MS` —
 * звонок принудительно закрывается со статусом `failed` (обе стороны получают
 * `call.failed`).
 */
export const ONGOING_TIMEOUT_MS = 90_000;

/** callId → последняя активность (ms). Только для звонков в статусе ongoing. */
const ongoingWatch = new Map<string, number>();
let watchdogInterval: NodeJS.Timeout | null = null;

/** callId → таймер автоматического `missed`. Живёт в памяти процесса. */
const ringTimers = new Map<string, NodeJS.Timeout>();

export interface CallRecord {
  id: string;
  contactName: string;
  contactAvatar?: string | null;
  /** Направление: incoming | outgoing | missed. */
  type: 'incoming' | 'outgoing' | 'missed';
  /** Медиа-тип звонка: audio | video. */
  callType: 'audio' | 'video';
  /** Статус звонка в БД ( ringing | ongoing | ended | missed | ... ). */
  status: CallStatus;
  timestamp: number;
  duration: number;
}

const clearRingTimer = (callId: string): void => {
  const timer = ringTimers.get(callId);
  if (timer) {
    clearTimeout(timer);
    ringTimers.delete(callId);
  }
};

// ============================================================
// Watchdog зависшего ongoing (тик. 1797603504 п.3)
// ============================================================

/** Отметить активность по звонку (heartbeat/сигнализация). */
export const noteCallActivity = (callId: string): void => {
  if (ongoingWatch.has(callId)) {
    ongoingWatch.set(callId, Date.now());
  }
};

/** Начать наблюдение за ongoing-звонком (после answerCall). */
export const startOngoingWatch = (callId: string): void => {
  ongoingWatch.set(callId, Date.now());
  if (!watchdogInterval) {
    watchdogInterval = setInterval(() => {
      checkOngoingWatchdogs().catch((err) =>
        console.warn('[calls] watchdog failed:', err)
      );
    }, 30_000);
    // Не удерживать процесс (jest/graceful shutdown).
    watchdogInterval.unref?.();
  }
};

/** Снять наблюдение (звонок завершён/провален). */
export const stopOngoingWatch = (callId: string): void => {
  ongoingWatch.delete(callId);
};

/**
 * Закрыть зависшие ongoing-звонки: нет активности `ONGOING_TIMEOUT_MS` →
 * статус `failed`, обеим сторонам `call.failed` (тик. 1797603504 п.3–4).
 * `now` — для юнит-тестов.
 */
export const checkOngoingWatchdogs = async (now = Date.now()): Promise<void> => {
  for (const [callId, lastSeen] of ongoingWatch) {
    if (now - lastSeen > ONGOING_TIMEOUT_MS) {
      ongoingWatch.delete(callId);
      await failCall(callId, 'Звонок закрыт: соединение потеряно');
    }
  }
};

/** Отправить WS-событие конкретному пользователю (best effort). */
const sendCallEvent = (userId: string, payload: WsOutgoingMessage): void => {
  try {
    roomManager.sendToUser(userId, serializeWsMessage(payload));
  } catch (err) {
    console.warn('[calls] sendCallEvent failed:', err);
  }
};

/** Получить историю звонков (GET /api/calls) — только у участников (тик. 1797603507). */
export const getCallHistory = async (
  userId: string,
  filter?: 'all' | 'incoming' | 'outgoing' | 'missed',
  page = 1,
  limit = 50
) => {
  const skip = (page - 1) * limit;

  // Фильтрация строго по participant: посторонний пользователь не видит чужие
  // звонки (ответ 43 «а», тик. 1797603507).
  const where: any = { participants: { some: { userId } } };
  if (filter === 'missed') {
    where.status = 'missed';
  }

  const [calls, total] = await Promise.all([
    prisma.call.findMany({
      where,
      include: {
        participants: {
          include: { user: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.call.count({ where }),
  ]);

  const items: CallRecord[] = calls.map((c) => {
    const other = c.participants.find((p) => p.userId !== userId);
    const otherUser = other?.user;
    let type: 'incoming' | 'outgoing' | 'missed' = 'outgoing';
    if (c.status === 'missed') type = 'missed';
    else if (otherUser && c.participants.some((p) => p.userId === userId && p.joinedAt === c.startedAt)) {
      type = 'incoming';
    }

    return {
      id: c.id,
      contactName: otherUser?.displayName || otherUser?.username || 'Неизвестный',
      contactAvatar: otherUser?.avatarUrl,
      type,
      callType: c.type === 'video' ? 'video' : 'audio',
      status: c.status as CallStatus,
      timestamp: Number(c.startedAt ?? c.createdAt),
      duration: c.endedAt && c.startedAt ? Number(c.endedAt) - Number(c.startedAt) : 0,
    };
  });

  return {
    calls: items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  };
};

/**
 * Инициация звонка (POST /api/calls).
 *
 * Тик. 1797603501: звонок создаётся в статусе `ringing` (не `ongoing`),
 * вызываемый получает WS-кадр `call.incoming`, а через 90 секунд без ответа
 * звонок автоматически переходит в `missed` (ответ 39).
 *
 * Вызываемый не онлайн (нет WS-соединения) → ошибка `CALLEE_OFFLINE`
 * (ответ 39: показывать звонящему конкретный статус «не онлайн»).
 */
export const createCall = async (
  callerId: string,
  calleeId: string,
  type: 'audio' | 'video' = 'audio'
) => {
  if (callerId === calleeId) {
    throw new Error('Нельзя позвонить самому себе');
  }

  const callee = await prisma.user.findUnique({ where: { id: calleeId } });
  if (!callee) {
    throw new Error('Пользователь не найден');
  }

  // Тик. 1797603501 п.5 (ответ 39): вызываемый не онлайн → «не онлайн».
  // Presence живёт в памяти WS-сервера (roomManager), не в БД.
  if (!roomManager.isUserOnline(calleeId)) {
    const err = new Error('Абонент не в сети') as Error & { code?: string };
    err.code = 'CALLEE_OFFLINE';
    throw err;
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  // Прямой чат между caller и callee (создаётся при необходимости).
  // `every` не годится: для чата с 0 участников он истинен vacuously.
  const found = await prisma.chat.findFirst({
    where: {
      type: 'direct',
      AND: [
        { members: { some: { userId: callerId } } },
        { members: { some: { userId: calleeId } } },
      ],
    },
    include: { members: { select: { userId: true } } },
  });
  const existing = found && found.members.length === 2 ? found : null;

  const chat =
    existing ??
    (await prisma.chat.create({
      data: {
        type: 'direct',
        createdAt: now,
        updatedAt: now,
        members: {
          create: [
            { userId: callerId, role: 'member', joinedAt: now },
            { userId: calleeId, role: 'member', joinedAt: now },
          ],
        },
      },
    }));

  // Автосоздание контактов (тик. 1795270823): позвонившие становятся
  // контактами друг друга.
  await ensureMutualContacts(callerId, calleeId);

  const caller = await prisma.user.findUnique({
    where: { id: callerId },
    select: { username: true, displayName: true },
  });

  const call = await prisma.call.create({
    data: {
      chatId: chat.id,
      type,
      status: 'ringing',
      isGroup: false,
      startedAt: now,
      createdAt: now,
      participants: {
        create: [
          { userId: callerId, joinedAt: now },
          { userId: calleeId, joinedAt: now },
        ],
      },
    },
  });

  // Тик. 1797603501 п.3: WS-сигнализация входящего звонка. Кадр `call.incoming`
  // получает вызываемый — по нему открывается экран входящего звонка (тик. 1797603503).
  sendCallEvent(calleeId, {
    type: 'call.incoming',
    callId: call.id,
    callerId,
    callerName: caller?.displayName || caller?.username || callerId,
    callType: type,
    timestamp: Date.now(),
  });

  // Тик. 1796817226 B1: входящий звонок в колокольчик и морзе-тикер подвала.
  // Ошибка не отменяет звонок.
  await notifyIncomingCall(callerId, calleeId, type).catch((err) =>
    console.warn('[calls] notifyIncomingCall failed:', err)
  );

  // Тик. 1797603501 п.2 (ответ 39): 90 секунд на ответ, затем `missed`.
  const timer = setTimeout(() => {
    ringTimers.delete(call.id);
    markMissed(call.id).catch((err) =>
      console.warn('[calls] ring timeout failed:', err)
    );
  }, RING_TIMEOUT_MS);
  ringTimers.set(call.id, timer);

  return { id: call.id, chatId: call.chatId, status: call.status, startedAt: Number(call.startedAt) };
};

/**
 * Звонок без ответа 90 секунд → `missed` (тик. 1797603501 п.5, ответ 39).
 * Обеим сторонам уходит `call.missed`, чтобы UI закрыл экран звонка.
 */
const markMissed = async (callId: string): Promise<void> => {
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });
  if (!call) return;
  // Если пока ответили/отменили/завершили — таймер уже неактуален.
  if (call.status !== 'ringing') return;

  const now = BigInt(Math.floor(Date.now() / 1000));
  await prisma.call.update({
    where: { id: callId },
    data: { status: 'missed', endedAt: now },
  });

  for (const p of call.participants) {
    sendCallEvent(p.userId, {
      type: 'call.missed',
      callId,
      timestamp: Date.now(),
    });
  }
};

/**
 * Ответ на звонок (WS `call.answer`): `ringing` → `ongoing`, таймер снимается.
 * Возвращает true, если статус изменён (иначе звонок уже не в ringing).
 */
export const answerCall = async (callId: string, userId: string): Promise<boolean> => {
  clearRingTimer(callId);
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { where: { userId } } },
  });
  if (!call || call.participants.length === 0) return false;
  if (call.status !== 'ringing') return call.status === 'ongoing';

  await prisma.call.update({
    where: { id: callId },
    data: { status: 'ongoing' },
  });
  // Тик. 1797603504: ongoing под наблюдением (heartbeat/зависание).
  startOngoingWatch(callId);
  return true;
};

/**
 * Отклонение звонка (WS `call.decline`): `ringing` → `declined`.
 */
export const declineCall = async (callId: string, userId: string): Promise<boolean> => {
  clearRingTimer(callId);
  stopOngoingWatch(callId);
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { where: { userId } } },
  });
  if (!call || call.participants.length === 0) return false;
  if (call.status !== 'ringing') return false;

  await prisma.call.update({
    where: { id: callId },
    data: { status: 'declined', endedAt: BigInt(Math.floor(Date.now() / 1000)) },
  });
  return true;
};

/**
 * Отмена звонка инициатором до ответа (POST /api/calls/:id/cancel,
 * тик. 1797603501 п.5, ответ 39): `ringing` → `cancelled`, второй стороне
 * уходит `call.cancelled` («звонящий отменил звонок»).
 */
export const cancelCall = async (userId: string, callId: string) => {
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });

  if (!call) {
    throw new Error('Звонок не найден');
  }

  const participants = call.participants.map((p) => p.userId);
  if (!participants.includes(userId)) {
    throw new Error('Доступ запрещён: вы не участник звонка');
  }
  if (call.status !== 'ringing') {
    throw new Error('Звонок уже нельзя отменить');
  }

  clearRingTimer(callId);
  stopOngoingWatch(callId);
  const now = BigInt(Math.floor(Date.now() / 1000));
  await prisma.call.update({
    where: { id: callId },
    data: { status: 'cancelled', endedAt: now },
  });

  for (const otherId of participants) {
    if (otherId !== userId) {
      sendCallEvent(otherId, {
        type: 'call.cancelled',
        callId,
        cancelledBy: userId,
        timestamp: Date.now(),
      });
    }
  }

  return { id: callId, status: 'cancelled', endedAt: Number(now) };
};

// Завершение звонка (POST /api/calls/:id/end и WS `call.end`)
export const endCall = async (userId: string, callId: string) => {
  clearRingTimer(callId);
  stopOngoingWatch(callId);

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { where: { userId } } },
  });

  if (!call) {
    throw new Error('Звонок не найден');
  }

  if (call.participants.length === 0) {
    throw new Error('Доступ запрещён: вы не участник звонка');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  await prisma.$transaction([
    prisma.call.update({
      where: { id: callId },
      data: { status: 'ended', endedAt: now },
    }),
    prisma.callParticipant.updateMany({
      where: { callId, userId },
      data: { leftAt: now },
    }),
  ]);

  return { id: callId, status: 'ended', endedAt: Number(now) };
};

/**
 * Принудительное закрытие зависшего звонка (тик. 1797603504 п.3–4):
 * `ongoing` → `failed`, обеим сторонам уходит `call.ended` с флагом failed.
 * Вызывается серверным таймером неактивности и клиентом после 3 неудачных
 * попыток переподключения.
 */
export const failCall = async (callId: string, reason: string): Promise<void> => {
  clearRingTimer(callId);
  stopOngoingWatch(callId);

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });
  if (!call) return;
  if (call.status !== 'ongoing' && call.status !== 'ringing') return;

  const now = BigInt(Math.floor(Date.now() / 1000));
  await prisma.call.update({
    where: { id: callId },
    data: { status: 'failed', endedAt: now },
  });

  for (const p of call.participants) {
    sendCallEvent(p.userId, {
      type: 'call.failed',
      callId,
      reason,
      timestamp: Date.now(),
    });
  }
};

// ============================================================
// Админский раздел «Звонки» (тик. 1797603516)
//
// Факты (кто, когда, длительность, пропущен) + метрики качества/неудач.
// Записи звонков нет (MVP2, ответ 40) — только данные о состояниях.
// ============================================================

/** Период выборки админского раздела (тот же набор, что у статистики реакций). */
export type AdminCallPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

const ADMIN_PERIOD_SECONDS: Record<AdminCallPeriod, number> = {
  day: 24 * 60 * 60,
  week: 7 * 24 * 60 * 60,
  month: 30 * 24 * 60 * 60,
  year: 365 * 24 * 60 * 60,
  all: 0,
};

/** Все статусы звонка (callService.CallStatus) — допустимые значения фильтра. */
export const ADMIN_CALL_STATUSES: CallStatus[] = [
  'ringing',
  'ongoing',
  'ended',
  'missed',
  'declined',
  'cancelled',
  'failed',
];

export interface AdminCallFilters {
  /** day | week | month | year | all (по умолчанию all). */
  period?: string;
  /** ringing | ongoing | ended | missed | declined | cancelled | failed. */
  status?: string;
  /** audio | video. */
  type?: string;
  /** id участника: звонки, где он участвовал. */
  participantId?: string;
  page?: number;
  limit?: number;
}

/** Строка для агрегатов: статус и таймстемпы звонка (сек). */
export interface CallStatRow {
  status: string;
  startedAt: bigint | null;
  endedAt: bigint | null;
}

export interface CallStats {
  total: number;
  /** Количество звонков в каждом статусе (все 7 статусов, нули включены). */
  byStatus: Record<CallStatus, number>;
  /** Ответившие: ongoing | ended. */
  answered: number;
  missed: number;
  declined: number;
  cancelled: number;
  failed: number;
  ringing: number;
  /** Успех, %: ответившие от всех завершённых (ringing не учитывается). */
  successRate: number;
  /** Средняя длительность завершённого звонка, сек. */
  avgDurationSec: number;
  /** Суммарная длительность завершённых звонков, сек. */
  totalDurationSec: number;
}

/** Длительность звонка в секундах (0, если не завершён или нет таймстемпов). */
export const callDurationSec = (row: CallStatRow): number =>
  row.startedAt && row.endedAt ? Number(row.endedAt) - Number(row.startedAt) : 0;

/**
 * Агрегаты по звонкам выборки (тик. 1797603516): успех/неудача и длительность.
 * Чистая функция — те же цифры считает контроллер и юнит-тест.
 */
export const computeCallStats = (rows: CallStatRow[]): CallStats => {
  const byStatus = {
    ringing: 0,
    ongoing: 0,
    ended: 0,
    missed: 0,
    declined: 0,
    cancelled: 0,
    failed: 0,
  } as Record<CallStatus, number>;

  let totalDurationSec = 0;
  let completed = 0;

  for (const row of rows) {
    const status = row.status as CallStatus;
    if (status in byStatus) byStatus[status] += 1;
    // Длительность считаем только по завершённым звонкам: у ongoing/missed
    // endedAt либо отсутствует, либо не отражает разговор.
    if (status === 'ended') {
      const duration = callDurationSec(row);
      totalDurationSec += duration;
      completed += 1;
    }
  }

  const answered = byStatus.ongoing + byStatus.ended;
  // Успех = ответившие от всех завершённых попыток (без `ringing` — он ещё идёт).
  const finished = answered + byStatus.missed + byStatus.declined + byStatus.cancelled + byStatus.failed;
  const successRate = finished > 0 ? Math.round((answered / finished) * 1000) / 10 : 0;

  return {
    total: rows.length,
    byStatus,
    answered,
    missed: byStatus.missed,
    declined: byStatus.declined,
    cancelled: byStatus.cancelled,
    failed: byStatus.failed,
    ringing: byStatus.ringing,
    successRate,
    avgDurationSec: completed > 0 ? Math.round(totalDurationSec / completed) : 0,
    totalDurationSec,
  };
};

/** Участник звонка в админском списке. */
export interface AdminCallParticipant {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

/** Звонок в админском списке. */
export interface AdminCallDto {
  id: string;
  chatId: string;
  chatName: string | null;
  /** Медиа-тип: audio | video. */
  type: string;
  status: CallStatus;
  isGroup: boolean;
  /** Сек (unix) — когда звонок начат/создан. */
  startedAt: number | null;
  endedAt: number | null;
  durationSec: number;
  participants: AdminCallParticipant[];
}

/**
 * GET /api/admin/calls — список звонков + агрегаты (тик. 1797603516).
 *
 * Фильтры применяются и к списку, и к агрегатам: метрики описывают ту же
 * выборку, что показывает таблица.
 */
export const listAdminCalls = async (filters: AdminCallFilters = {}) => {
  const period: AdminCallPeriod =
    filters.period && ADMIN_PERIOD_SECONDS[filters.period as AdminCallPeriod] !== undefined
      ? (filters.period as AdminCallPeriod)
      : 'all';
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const limit = Math.min(Math.max(1, Math.floor(filters.limit ?? 50)), 100);
  const skip = (page - 1) * limit;

  const where: Record<string, unknown> = {};
  const periodLen = ADMIN_PERIOD_SECONDS[period];
  if (periodLen > 0) {
    where.createdAt = { gte: BigInt(Math.floor(Date.now() / 1000) - periodLen) };
  }
  if (filters.status && ADMIN_CALL_STATUSES.includes(filters.status as CallStatus)) {
    where.status = filters.status;
  }
  if (filters.type === 'audio' || filters.type === 'video') {
    where.type = filters.type;
  }
  if (filters.participantId) {
    where.participants = { some: { userId: filters.participantId } };
  }

  const [calls, total, statRows] = await Promise.all([
    prisma.call.findMany({
      where,
      include: {
        chat: { select: { id: true, name: true } },
        participants: {
          include: {
            user: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.call.count({ where }),
    // Агрегаты по всей выборке (не по странице): статус + таймстемпы.
    prisma.call.findMany({ where, select: { status: true, startedAt: true, endedAt: true } }),
  ]);

  const items: AdminCallDto[] = calls.map((c) => ({
    id: c.id,
    chatId: c.chatId,
    chatName: c.chat?.name ?? null,
    type: c.type,
    status: c.status as CallStatus,
    isGroup: c.isGroup,
    startedAt: c.startedAt === null ? null : Number(c.startedAt),
    endedAt: c.endedAt === null ? null : Number(c.endedAt),
    durationSec: callDurationSec({ status: c.status, startedAt: c.startedAt, endedAt: c.endedAt }),
    participants: c.participants.map((p) => ({
      userId: p.user.id,
      username: p.user.username,
      displayName: p.user.displayName,
      avatarUrl: p.user.avatarUrl,
    })),
  }));

  return {
    calls: items,
    stats: computeCallStats(statRows),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
    filters: { period, status: filters.status ?? null, type: filters.type ?? null },
  };
};

/** Снять все таймеры ringing и watch (для тестов и graceful shutdown). */
export const __clearAllRingTimers = (): void => {
  for (const timer of ringTimers.values()) clearTimeout(timer);
  ringTimers.clear();
  ongoingWatch.clear();
};

/** Экспорт обработчика `missed` для юнит-тестов (без ожидания 90 с). */
export const __markMissedCall = markMissed;