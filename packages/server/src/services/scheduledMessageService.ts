// Отложенные сообщения (тик. 1796027870 C7)
//
// Сервис: создание / список / отмена отложенных сообщений.
// Воркер (cron) — в отдельном файле: выбирает pending с sendAt <= now,
// отправляет как обычные сообщения, обновляет статус.

import { PrismaClient, Prisma } from '@prisma/client';
import { sendMessage, type SendMessageInput } from '../services/messageService';
import { roomManager } from '../ws/room-manager';
import { serializeWsMessage } from '../ws/types';

const prisma = new PrismaClient();

/** Типы, которые можно ставить в очередь (интерактивные + текстовые). */
const SCHEDULABLE_TYPES = ['text', 'poll', 'quiz', 'list_active', 'list_passive', 'personali'];

export interface ScheduledMessageInput {
  chatId: string;
  authorId: string;
  content: string;
  type: string;
  attachments?: SendMessageInput['attachments'];
  replyToId?: string;
  sendAt: number; // Unix seconds
}

export interface ScheduledMessageDTO {
  id: string;
  chatId: string;
  authorId: string;
  content: string;
  type: string;
  attachments: unknown;
  replyToId: string | null;
  sendAt: number;
  status: string;
  sentMessageId: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Создать отложенное сообщение. */
export const createScheduledMessage = async (
  input: ScheduledMessageInput
): Promise<ScheduledMessageDTO> => {
  if (!SCHEDULABLE_TYPES.includes(input.type)) {
    throw new Error(`Тип "${input.type}" не поддерживается для отложенной отправки`);
  }

  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId: input.authorId, chatId: input.chatId } },
    select: { id: true },
  });
  if (!membership) {
    throw new Error('Вы не являетесь участником чата');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  const sm = await prisma.scheduledMessage.create({
    data: {
      chatId: input.chatId,
      authorId: input.authorId,
      content: input.content,
      type: input.type,
      attachments: input.attachments as Prisma.InputJsonValue,
      replyToId: input.replyToId,
      sendAt: BigInt(input.sendAt),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    },
  });

  // WS: уведомление придёт только автору (список отложенных — приватный).
  try {
    roomManager.sendToUser(
      input.authorId,
      serializeWsMessage({
        type: 'scheduled.created',
        scheduledMessageId: sm.id,
        chatId: input.chatId,
        sendAt: Number(sm.sendAt),
      })
    );
  } catch (err) {
    console.error('[scheduled] broadcast created failed:', err);
  }

  return serializeScheduledMessage(sm);
};

/** Список отложенных сообщений чата автора. */
export const listScheduledMessages = async (
  chatId: string,
  authorId: string
): Promise<ScheduledMessageDTO[]> => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId: authorId, chatId } },
    select: { id: true },
  });
  if (!membership) {
    throw new Error('Вы не являетесь участником чата');
  }

  const messages = await prisma.scheduledMessage.findMany({
    where: { chatId, authorId },
    orderBy: { sendAt: 'asc' },
  });
  return messages.map(serializeScheduledMessage);
};

/** Отменить отложенное сообщение (только автор). */
export const cancelScheduledMessage = async (
  scheduledMessageId: string,
  authorId: string
): Promise<void> => {
  const sm = await prisma.scheduledMessage.findUnique({
    where: { id: scheduledMessageId },
    select: { chatId: true, authorId: true, status: true },
  });
  if (!sm) {
    throw new Error('Отложенное сообщение не найдено');
  }
  if (sm.authorId !== authorId) {
    throw new Error('Отменить может только автор');
  }
  if (sm.status !== 'pending') {
    throw new Error(`Нельзя отменить — статус "${sm.status}"`);
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  await prisma.scheduledMessage.update({
    where: { id: scheduledMessageId },
    data: { status: 'canceled', updatedAt: now },
  });

  // WS: уведомление об отмене — только автору.
  try {
    roomManager.sendToUser(
      authorId,
      serializeWsMessage({
        type: 'scheduled.canceled',
        scheduledMessageId,
        chatId: sm.chatId,
      })
    );
  } catch (err) {
    console.error('[scheduled] broadcast canceled failed:', err);
  }
};

/** Отправить все pending-сообщения с sendAt <= now (воркер). */
export const sendPendingScheduledMessages = async (now: bigint = BigInt(Math.floor(Date.now() / 1000))): Promise<number> => {
  const pending = await prisma.scheduledMessage.findMany({
    where: {
      status: 'pending',
      sendAt: { lte: now },
    },
    select: {
      id: true,
      chatId: true,
      authorId: true,
      content: true,
      type: true,
      attachments: true,
      replyToId: true,
    },
  });

  let sent = 0;
  const nowBigInt = BigInt(Math.floor(Date.now() / 1000));

  for (const sm of pending) {
    try {
      const res = await sendMessage(sm.authorId, {
        chatId: sm.chatId,
        content: sm.content,
        type: sm.type as 'text',
        replyToId: sm.replyToId ?? undefined,
        attachments: (sm.attachments as SendMessageInput['attachments']) ?? undefined,
      });

      await prisma.scheduledMessage.update({
        where: { id: sm.id },
        data: { status: 'sent', sentMessageId: res.id, updatedAt: nowBigInt },
      });
      // WS автору: сообщение ушло — убрать из списка отложенных.
      try {
        roomManager.sendToUser(
          sm.authorId,
          serializeWsMessage({
            type: 'scheduled.sent',
            scheduledMessageId: sm.id,
            chatId: sm.chatId,
            messageId: res.id,
          })
        );
      } catch (err) {
        console.error('[scheduled] broadcast sent failed:', err);
      }
      sent++;
    } catch (err) {
      console.error('[scheduled] send failed:', sm.id, err);
      await prisma.scheduledMessage.update({
        where: { id: sm.id },
        data: { status: 'failed', updatedAt: nowBigInt },
      });
    }
  }

  return sent;
};

function serializeScheduledMessage(sm: {
  id: string;
  chatId: string;
  authorId: string;
  content: string;
  type: string;
  attachments: unknown;
  replyToId: string | null;
  sendAt: bigint;
  status: string;
  sentMessageId: string | null;
  createdAt: bigint;
  updatedAt: bigint;
}): ScheduledMessageDTO {
  return {
    id: sm.id,
    chatId: sm.chatId,
    authorId: sm.authorId,
    content: sm.content,
    type: sm.type,
    attachments: sm.attachments,
    replyToId: sm.replyToId,
    sendAt: Number(sm.sendAt),
    status: sm.status,
    sentMessageId: sm.sentMessageId,
    createdAt: Number(sm.createdAt),
    updatedAt: Number(sm.updatedAt),
  };
}
