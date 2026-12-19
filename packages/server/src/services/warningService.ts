// warningService.ts — предупреждения пользователя (тик. 1797603514).
//
// Решение владельца 16.12.2026 (ответ 23) + уточнения §8 от 19.12.2026:
//   23.1 «а» — модель `UserWarning` расширяемая: тип/основание/срок жизни;
//   23.2 «б» — выдаёт глобальный админ (узел «Админ») и админ чата в рамках
//              своего чата (`chatId` заполнен);
//   23.3 «а» — предупреждения копятся за всё время; §10 вопрос 1 «б» —
//              НЕ сбрасываются после бан-апела (сброса в коде нет);
//   23.4 «б» — 7 предупреждений = «дорога к бану»: админ может забанить,
//              АВТОМАТИЧЕСКОГО БАНА НЕТ (статус пользователя не трогаем);
//   23.5 «в» — срок на усмотрение админа (`expiresAt`, NULL = бессрочно);
//   23.6 «б» — уведомление пользователю: колокольчик + push;
//   23.8 «в» — глобальный админ в чужой чат не пишет, но может отправить
//              уведомление от лица поддержки администратору чата.
import { PrismaClient } from '@prisma/client';
import { nowTimestamp } from '@balloo/shared';
import { notifyUser } from './notificationService';
import { sendVapidPushToUsers } from './pushService';

const prisma = new PrismaClient();

/** Порог «дороги к бану» (ответ 23.4). */
export const WARNING_BAN_THRESHOLD = 7;

/** Категории предупреждения — расширяемый справочник (ответ 23.1 «а»). */
export const WARNING_TYPES = ['spam', 'abuse', 'flood', 'content', 'other'] as const;
export type WarningType = (typeof WARNING_TYPES)[number];

/** Кто выдал: глобальный админ или админ чата в рамках своего чата. */
export type WarningBasis = 'global_admin' | 'chat_admin';

export class WarningError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'WarningError';
  }
}

export interface WarningStats {
  userId: string;
  /** Сколько предупреждений за всё время (ответ 23.3 — без сброса). */
  total: number;
  threshold: number;
  /** true при total >= 7: «дорога к бану» открыта, бан решает админ. */
  banRoadOpen: boolean;
  /** Сколько ещё предупреждений до «дороги» (0 — дорога открыта). */
  remaining: number;
  lastWarningAt: number | null;
}

export interface WarningRow {
  id: string;
  userId: string;
  adminId: string;
  adminName: string | null;
  reason: string;
  type: string;
  basis: string;
  chatId: string | null;
  chatName: string | null;
  expiresAt: number | null;
  createdAt: number;
}

const toNumber = (value: bigint | null): number | null =>
  value === null ? null : Number(value);

const displayName = (user: { username: string | null; displayName: string | null } | null): string | null =>
  user ? user.displayName || user.username || null : null;

/** Счётчик предупреждений пользователя (за всё время). */
export const getWarningStats = async (userId: string): Promise<WarningStats> => {
  const [total, last] = await Promise.all([
    prisma.userWarning.count({ where: { userId } }),
    prisma.userWarning.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
  ]);

  return {
    userId,
    total,
    threshold: WARNING_BAN_THRESHOLD,
    banRoadOpen: total >= WARNING_BAN_THRESHOLD,
    remaining: Math.max(WARNING_BAN_THRESHOLD - total, 0),
    lastWarningAt: toNumber(last?.createdAt ?? null),
  };
};

/** История предупреждений пользователя (новые первыми). */
export const listUserWarnings = async (userId: string, limit = 50): Promise<WarningRow[]> => {
  const rows = await prisma.userWarning.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
    include: {
      admin: { select: { username: true, displayName: true } },
      chat: { select: { id: true, name: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    adminId: r.adminId,
    adminName: displayName(r.admin),
    reason: r.reason,
    type: r.type,
    basis: r.basis,
    chatId: r.chatId,
    chatName: r.chat?.name ?? null,
    expiresAt: toNumber(r.expiresAt),
    createdAt: Number(r.createdAt),
  }));
};

export interface IssueWarningInput {
  /** Кому выдано. */
  userId: string;
  /** Кто выдал (админ узла «Админ» или админ чата). */
  adminId: string;
  reason: string;
  type?: string;
  /** Глобальное (NULL) или в рамках чата. */
  chatId?: string | null;
  /** Unix seconds; NULL/undefined — бессрочное. */
  expiresAt?: number | null;
}

/**
 * Выдать предупреждение: запись + счётчик + уведомление пользователю.
 *
 * Автоматического бана нет ни при каком счёте (ответ 23.4 «б»): при 7-м
 * предупреждении пользователь получает лишь уведомление о том, что дорога к
 * бану открыта, а решение о бане принимает админ вручную.
 */
export const issueWarning = async (input: IssueWarningInput) => {
  const reason = (input.reason ?? '').trim();
  if (!reason) {
    throw new WarningError('Причина предупреждения обязательна', 400, 'REASON_REQUIRED');
  }
  if (input.userId === input.adminId) {
    throw new WarningError('Нельзя выдать предупреждение самому себе', 400, 'SELF_WARNING');
  }

  const target = await prisma.user.findUnique({
    where: { id: input.userId },
    select: { id: true },
  });
  if (!target) {
    throw new WarningError('Пользователь не найден', 404, 'USER_NOT_FOUND');
  }

  let chatId: string | null = input.chatId ?? null;
  if (chatId) {
    const member = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId: input.userId, chatId } },
      select: { id: true },
    });
    if (!member) {
      // Админ чата не может выдать предупреждение «в чужом» пользователе.
      throw new WarningError('Пользователь не состоит в этом чате', 400, 'NOT_CHAT_MEMBER');
    }
  }

  const type = WARNING_TYPES.includes(input.type as WarningType)
    ? (input.type as WarningType)
    : 'other';
  const basis: WarningBasis = chatId ? 'chat_admin' : 'global_admin';

  const warning = await prisma.userWarning.create({
    data: {
      userId: input.userId,
      adminId: input.adminId,
      reason,
      type,
      basis,
      chatId,
      expiresAt: input.expiresAt ? BigInt(input.expiresAt) : null,
      createdAt: BigInt(nowTimestamp()),
    },
  });

  const stats = await getWarningStats(input.userId);

  // Журнал действий админки (не критично для выдачи — не роняем операцию).
  await prisma.auditLog
    .create({
      data: {
        adminId: input.adminId,
        action: 'WARN_USER',
        target: input.userId,
        details: JSON.stringify({ reason, type, basis, chatId, warningCount: stats.total }),
        createdAt: BigInt(nowTimestamp()),
      },
    })
    .catch((err) => console.warn('[warnings] auditLog failed:', err));

  // Уведомление пользователю: колокольчик + push (ответ 23.6 «б»).
  await notifyWarningRecipient(input.userId, stats, reason, chatId).catch((err) =>
    console.warn('[warnings] notify user failed:', err)
  );

  return { warning: { ...warning, createdAt: Number(warning.createdAt) }, stats };
};

/** Текст уведомления пользователю о выданном предупреждении. */
const warningBody = (stats: WarningStats, reason: string): string => {
  const base = `Вам выдано предупреждение ${stats.total} из ${stats.threshold}. Причина: ${reason}`;
  return stats.banRoadOpen
    ? `${base}. Дорога к бану открыта: следующие нарушения приведут к блокировке аккаунта.`
    : `${base}. До блокировки осталось ${stats.remaining} предупреждений.`;
};

const notifyWarningRecipient = async (
  userId: string,
  stats: WarningStats,
  reason: string,
  chatId: string | null
): Promise<void> => {
  const body = warningBody(stats, reason);

  await notifyUser({
    userId,
    kind: 'moderation',
    source: 'Модерация Balloo',
    body,
    payload: {
      warningCount: stats.total,
      threshold: stats.threshold,
      banRoadOpen: stats.banRoadOpen,
      chatId,
    },
  });

  await sendVapidPushToUsers([userId], {
    title: 'Предупреждение модерации Balloo',
    body,
    tag: `warning:${userId}`,
    url: '/#/profile',
    data: { type: 'warning', warningCount: stats.total, banRoadOpen: stats.banRoadOpen, chatId },
  });
};

/** Администраторы чата (owner/admin/moderator) — получатели уведомления ТП. */
const listChatAdminIds = async (chatId: string): Promise<string[]> => {
  const members = await prisma.userChat.findMany({
    where: { chatId, role: { in: ['owner', 'admin', 'moderator'] } },
    select: { userId: true },
  });
  return members.map((m) => m.userId);
};

/**
 * Уведомление от лица поддержки администраторам чата (ответ 23.8 «в»):
 * глобальный админ в чужой чат не пишет, но может передать предупреждение
 * админам чата. Возвращает список получателей.
 */
export const notifyChatAdminsFromSupport = async (
  chatId: string,
  text: string,
  senderId?: string
) => {
  const message = (text ?? '').trim();
  if (!message) {
    throw new WarningError('Текст уведомления обязателен', 400, 'TEXT_REQUIRED');
  }

  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
    select: { id: true, name: true },
  });
  if (!chat) {
    throw new WarningError('Чат не найден', 404, 'CHAT_NOT_FOUND');
  }

  const adminIds = (await listChatAdminIds(chatId)).filter((id) => id !== senderId);
  const chatName = chat.name || 'чат';

  for (const adminId of adminIds) {
    await notifyUser({
      userId: adminId,
      kind: 'moderation',
      source: 'Поддержка Balloo',
      body: `Уведомление поддержки по «${chatName}»: ${message}`,
      payload: { chatId, fromSupport: true },
    }).catch((err) => console.warn('[warnings] notify chat admin failed:', err));
  }

  if (adminIds.length > 0) {
    await sendVapidPushToUsers(adminIds, {
      title: 'Поддержка Balloo',
      body: `Уведомление по «${chatName}»: ${message}`,
      tag: `support:${chatId}`,
      url: `/#/chat/${chatId}`,
      data: { type: 'support_notice', chatId },
    }).catch((err) => console.warn('[warnings] push chat admins failed:', err));
  }

  if (senderId) {
    await prisma.auditLog
      .create({
        data: {
          adminId: senderId,
          action: 'SUPPORT_NOTICE_TO_CHAT_ADMINS',
          target: chatId,
          details: JSON.stringify({ text: message, recipients: adminIds.length }),
          createdAt: BigInt(nowTimestamp()),
        },
      })
      .catch(() => undefined);
  }

  return { chatId, recipients: adminIds.length };
};