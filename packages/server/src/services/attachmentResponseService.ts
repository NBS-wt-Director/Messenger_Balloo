// Ответы на не-файловые вложения (тикет 1795894524).
//
// Активный список, опрос, квиз и персонали — интерактивны: каждый участник
// чата хранит свой набор отмеченных пунктов (AttachmentResponse.selected).
// `list_passive` остаётся статичным списком.
//
// Клик приходит одним индексом; режим выбирается по типу вложения:
//   • list_active, personali(multiple), poll(multiple) — переключение пункта;
//   • poll/quiz/personali без multiple — выбор одного (замена набора).
//
// Ответ агрегируется в { counts, mine, total }: counts — сколько раз отмечен
// каждый индекс (проценты считает клиент), mine — выбор текущего пользователя.

import { PrismaClient } from '@prisma/client';
import type {
  AttachmentBreakdownItem,
  AttachmentDetailsResponse,
  AttachmentParticipantDetail,
} from '@balloo/shared';
import { roomManager } from '../ws/room-manager';
import { serializeWsMessage } from '../ws/types';

const prisma = new PrismaClient();

/** Типы, у которых есть интерактив. list_passive сюда намеренно не входит. */
export const INTERACTIVE_ATTACHMENT_TYPES = ['poll', 'quiz', 'list_active', 'personali'];

/** Максимум имён в tooltip breakdown (тик. 1796027870 A, макет: «max 5 имён»). */
const BREAKDOWN_TOOLTIP_LIMIT = 5;

export interface AttachmentResponses {
  counts: number[];
  mine: number[];
  total: number;
  /** true — вложение поддерживает ответы (иначе клиент рисует статичный список). */
  interactive: boolean;
}

export const emptyResponses = (interactive: boolean): AttachmentResponses => ({
  counts: [],
  mine: [],
  total: 0,
  interactive,
});

/** Сколько пунктов у вложения (options у poll/quiz, items у списков). */
function itemCount(type: string, data: unknown): number {
  const d = (data ?? {}) as { options?: unknown; items?: unknown };
  const list = type === 'poll' || type === 'quiz' ? d.options : d.items;
  return Array.isArray(list) ? list.length : 0;
}

function isMultiple(type: string, data: unknown): boolean {
  if (type === 'list_active') return true;
  const d = (data ?? {}) as { multiple?: unknown };
  return d.multiple === true;
}

/** Агрегат по строкам AttachmentResponse одного вложения. */
function aggregate(
  rows: Array<{ userId: string; selected: number[] }>,
  size: number,
  viewerId?: string
): { counts: number[]; mine: number[]; total: number } {
  const counts = new Array(size).fill(0);
  let mine: number[] = [];
  for (const row of rows) {
    for (const idx of row.selected) {
      if (idx >= 0 && idx < size) counts[idx] += 1;
    }
    if (viewerId && row.userId === viewerId) mine = row.selected;
  }
  return { counts, mine, total: rows.length };
}

/**
 * Ответы на набор вложений — одним запросом (история сообщений).
 * Возвращает Map attachmentId → AttachmentResponses.
 */
export const getResponsesForAttachments = async (
  attachments: Array<{ id: string; type: string; data: unknown }>,
  viewerId?: string
): Promise<Map<string, AttachmentResponses>> => {
  const result = new Map<string, AttachmentResponses>();
  const interactive = attachments.filter((a) => INTERACTIVE_ATTACHMENT_TYPES.includes(a.type));
  for (const att of attachments) {
    result.set(att.id, emptyResponses(INTERACTIVE_ATTACHMENT_TYPES.includes(att.type)));
  }
  if (interactive.length === 0) return result;

  const rows = await prisma.attachmentResponse.findMany({
    where: { attachmentId: { in: interactive.map((a) => a.id) } },
    select: { attachmentId: true, userId: true, selected: true },
  });

  const byAttachment = new Map<string, Array<{ userId: string; selected: number[] }>>();
  for (const row of rows) {
    const list = byAttachment.get(row.attachmentId) ?? [];
    list.push({ userId: row.userId, selected: row.selected });
    byAttachment.set(row.attachmentId, list);
  }

  for (const att of interactive) {
    const size = itemCount(att.type, att.data);
    const agg = aggregate(byAttachment.get(att.id) ?? [], size, viewerId);
    result.set(att.id, { ...agg, interactive: true });
  }

  return result;
};

/**
 * Ответ на пункт вложения. Возвращает актуальный агрегат и адрес для рассылки.
 * Проверки: вложение существует, тип интерактивный, пользователь — участник
 * чата, индекс в пределах пунктов.
 */
export const respondToAttachment = async (
  attachmentId: string,
  userId: string,
  itemIndex: number
): Promise<{
  attachmentId: string;
  messageId: string;
  chatId: string;
  counts: number[];
  mine: number[];
  total: number;
  interactive: boolean;
}> => {
  const attachment = await prisma.messageAttachment.findUnique({
    where: { id: attachmentId },
    include: { message: { select: { id: true, chatId: true } } },
  });
  if (!attachment) {
    throw new Error('Вложение не найдено');
  }
  if (!INTERACTIVE_ATTACHMENT_TYPES.includes(attachment.type)) {
    throw new Error('Это вложение не поддерживает ответы');
  }

  // IDOR-защита: отвечать может только участник чата.
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId: attachment.message.chatId } },
    select: { id: true },
  });
  if (!membership) {
    throw new Error('Вы не являетесь участником чата');
  }

  const size = itemCount(attachment.type, attachment.data);
  if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= size) {
    throw new Error('Такого пункта нет во вложении');
  }

  const existing = await prisma.attachmentResponse.findUnique({
    where: { attachmentId_userId: { attachmentId, userId } },
    select: { selected: true },
  });
  const current = existing?.selected ?? [];

  let next: number[];
  if (isMultiple(attachment.type, attachment.data)) {
    next = current.includes(itemIndex)
      ? current.filter((i) => i !== itemIndex)
      : [...current, itemIndex].sort((a, b) => a - b);
  } else {
    next = [itemIndex];
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  await prisma.attachmentResponse.upsert({
    where: { attachmentId_userId: { attachmentId, userId } },
    create: { attachmentId, userId, selected: next, createdAt: now, updatedAt: now },
    update: { selected: next, updatedAt: now },
  });

  const rows = await prisma.attachmentResponse.findMany({
    where: { attachmentId },
    select: { userId: true, selected: true },
  });
  const agg = aggregate(rows, size, userId);

  // Остальным участникам — обновлённые счётчики (свой выбор клиент уже знает).
  try {
    roomManager.broadcastToRoom(
      attachment.message.chatId,
      serializeWsMessage({
        type: 'attachment.responded',
        chatId: attachment.message.chatId,
        messageId: attachment.message.id,
        attachmentId,
        counts: agg.counts,
        total: agg.total,
      })
    );
  } catch (err) {
    // Ответ записан — сбой рассылки не должен превращать его в 500.
    console.error('[attachments] broadcast attachment.responded failed:', err);
  }

  return {
    attachmentId,
    messageId: attachment.message.id,
    chatId: attachment.message.chatId,
    ...agg,
    interactive: true,
  };
};

/** Пункты вложения: options у опроса/квиза, items у списков. */
const readOptions = (data: Record<string, unknown> | null): string[] => {
  if (!data) return [];
  const raw = Array.isArray(data.options) ? data.options : Array.isArray(data.items) ? data.items : [];
  return raw.map((item) => String(item ?? ''));
};

/**
 * Подробности интерактивного вложения (тик. 1796027870 A).
 * Проверки: вложение существует, тип интерактивный, зритель — участник чата.
 * «Просмотрели» — уникальные прочитавшие сообщение с этим вложением
 * (MessageReadCount), знаменатель — участники чата (UserChat).
 */
export const getAttachmentDetails = async (
  attachmentId: string,
  viewerId: string
): Promise<AttachmentDetailsResponse> => {
  const attachment = await prisma.messageAttachment.findUnique({
    where: { id: attachmentId },
    include: { message: { select: { id: true, chatId: true } } },
  });

  if (!attachment) {
    throw new Error('Вложение не найдено');
  }
  if (!INTERACTIVE_ATTACHMENT_TYPES.includes(attachment.type)) {
    throw new Error('Это вложение не поддерживает ответы');
  }

  const chatId = attachment.message.chatId;
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId: viewerId, chatId } },
    select: { id: true },
  });
  if (!membership) {
    throw new Error('Вы не являетесь участником чата');
  }

  const data = (attachment.data ?? {}) as Record<string, unknown>;
  const options = readOptions(attachment.data as Record<string, unknown> | null);
  const title =
    typeof data.question === 'string'
      ? data.question
      : typeof data.title === 'string'
        ? data.title
        : '';
  const correctIndex =
    typeof data.correctIndex === 'number' && data.correctIndex >= 0 ? data.correctIndex : null;

  const [responses, totalMembers, readers] = await Promise.all([
    prisma.attachmentResponse.findMany({
      where: { attachmentId },
      include: {
        user: { select: { username: true, displayName: true, avatarUrl: true } },
      },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.userChat.count({ where: { chatId } }),
    prisma.messageReadCount.findMany({
      where: { messageId: attachment.message.id },
      select: { userId: true },
      distinct: ['userId'],
    }),
  ]);

  const participants: AttachmentParticipantDetail[] = responses.map((row) => ({
    userId: row.userId,
    username: row.user.username,
    displayName: row.user.displayName,
    avatarUrl: row.user.avatarUrl,
    selected: row.selected,
    respondedAt: Number(row.updatedAt || row.createdAt),
  }));

  const responded = participants.length;
  const breakdown: AttachmentBreakdownItem[] = options.map((_, index) => {
    const matched = participants.filter((p) => p.selected.includes(index));
    const names = matched
      .slice(0, BREAKDOWN_TOOLTIP_LIMIT)
      .map((p) => p.displayName || p.username || p.userId);
    return {
      index,
      count: matched.length,
      percent: responded > 0 ? Math.round((matched.length / responded) * 100) : 0,
      names,
      extra: matched.length - names.length,
    };
  });

  return {
    attachmentId,
    messageId: attachment.message.id,
    chatId,
    type: attachment.type,
    title,
    options,
    correctIndex,
    multiple: data.multiple === true,
    stats: {
      responded,
      viewed: readers.length,
      totalMembers,
      used: responded,
    },
    participants,
    breakdown,
  };
};
