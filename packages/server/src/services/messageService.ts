import { PrismaClient } from '@prisma/client';
import { roomManager } from '../ws/room-manager';
import { serializeWsMessage } from '../ws/types';
import { sendVapidPushToUsers } from './pushService';
import { notifyUser } from './notificationService';
// Тик. 1795894524: ответы на не-файловые вложения (активный список и др.).
// Импорт типизирован через `import type` только для форм — сами функции нужны
// значениями, поэтому обычный импорт.
import {
  getResponsesForAttachments,
  emptyResponses,
  INTERACTIVE_ATTACHMENT_TYPES,
} from './attachmentResponseService';

const prisma = new PrismaClient();

// ============================================================
// Типы входных данных
// ============================================================

export interface SendMessageInput {
  chatId: string;
  type:
    | 'text'
    | 'image'
    | 'file'
    | 'voice'
    | 'video'
    | 'poll'
    | 'quiz'
    | 'list_active'
    | 'list_passive'
    | 'personali'
    | 'system';
  content?: string;
  replyToId?: string;
  attachments?: Array<{
    type: string;
    url?: string;
    thumbnail?: string;
    size?: number;
    name?: string;
    width?: number;
    height?: number;
    duration?: number;
    /** Не-файловые вложения (тик. 1795677071): данные формы. */
    data?: Record<string, unknown>;
  }>;
}

export interface UpdateMessageInput {
  content?: string;
}

export interface GetMessagesInput {
  chatId: string;
  userId: string;
  cursor?: string; // messageId
  limit?: number;
  before?: BigInt; // timestamp
  after?: BigInt; // timestamp
  search?: string;
}

// Проверка членства в чате (IDOR-защита, тикет «исправить-IDOR-чтение-чатов-без-auth»).
// Бросает «Сообщение не найдено»/«Чат не найден» для несуществующих id и
// «Вы не являетесь участником этого чата» для чужих чатов.
async function assertChatMember(userId: string, chatId: string): Promise<void> {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  if (!membership) {
    throw new Error('Вы не являетесь участником этого чата');
  }
}

// ============================================================
// Вспомогательная функция: форматирование sender
// ============================================================

const formatSender = (user: any) => ({
  id: user.id,
  username: user.username,
  avatarUrl: user.avatarUrl,
  displayName: user.publicProfile?.displayName || user.username || '',
});

// ============================================================
// Отправка сообщения
// ============================================================

export const sendMessage = async (userId: string, input: SendMessageInput) => {
  const now = BigInt(Math.floor(Date.now() / 1000));

  // Проверка существования чата и принадлежности пользователя
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId: input.chatId } },
    select: { role: true, muted: true },
  });

  if (!membership) {
    throw new Error('Вы не являетесь участником этого чата');
  }

  // Проверка, не замучен ли чат
  if (membership.muted) {
    throw new Error('Вы заблокировали уведомления в этом чате');
  }

  // Проверка replyTo
  if (input.replyToId) {
    const replyTo = await prisma.message.findUnique({
      where: { id: input.replyToId },
    });
    if (!replyTo || replyTo.chatId !== input.chatId) {
      throw new Error('Сообщение для ответа не найдено');
    }
  }

  // Создание сообщения с вложениями
  const message = await prisma.message.create({
    data: {
      chatId: input.chatId,
      senderId: userId,
      type: input.type as any,
      content: input.content || null,
      replyToId: input.replyToId || null,
      attachments: input.attachments && input.attachments.length > 0
        ? {
            create: input.attachments.map((att) => ({
              type: att.type,
              // Не-файловые вложения (тик. 1795677071) не имеют файла: url пустой.
              url: att.url || '',
              thumbnail: att.thumbnail || null,
              size: BigInt(att.size || 0),
              name: att.name || null,
              width: att.width || null,
              height: att.height || null,
              duration: att.duration || null,
              data: (att.data as any) ?? undefined,
            })),
          }
        : undefined,
      status: 'sent',
      createdAt: now,
      updatedAt: now,
    },
    include: {
      sender: {
        include: {
          publicProfile: {
            select: { displayName: true },
          },
        },
      },
      attachments: true,
      replyTo: {
        include: {
          sender: {
            include: {
              publicProfile: {
                select: { displayName: true },
              },
            },
          },
        },
      },
    },
  });

  // Обновление unread у всех участников чата (кроме отправителя)
  await prisma.userChat.updateMany({
    where: {
      chatId: input.chatId,
      userId: { not: userId },
    },
    data: {
      unread: { increment: 1 },
    },
  });

  // Обновление lastMessage у чата (для сортировки в списке чатов)
  await prisma.chat.update({
    where: { id: input.chatId },
    data: { updatedAt: now },
  });

  const payload = {
    id: message.id,
    chatId: message.chatId,
    senderId: message.senderId,
    type: message.type,
    content: message.content,
    replyToId: message.replyToId,
    replyTo: message.replyTo
      ? {
          id: message.replyTo.id,
          type: message.replyTo.type,
          content: message.replyTo.content,
          sender: formatSender(message.replyTo.sender),
        }
      : null,
    sender: formatSender(message.sender),
    attachments: message.attachments.map((att) => ({
      id: att.id,
      type: att.type,
      url: att.url,
      thumbnail: att.thumbnail,
      size: Number(att.size),
      name: att.name,
      width: att.width,
      height: att.height,
      duration: att.duration,
      data: att.data ?? undefined,
      // Тик. 1795894524: свежее вложение ещё без ответов, но признак
      // интерактивности клиент должен получить сразу — иначе чекбоксы не
      // появятся до перезагрузки чата.
      responses: emptyResponses(INTERACTIVE_ATTACHMENT_TYPES.includes(att.type)),
    })),
    editCount: message.editCount,
    deleted: message.deleted,
    status: message.status,
    createdAt: message.createdAt,
    updatedAt: message.updatedAt,
  };

  // Доставка в реальном времени: получатели с открытым этим чатом видят
  // сообщение без перезагрузки. Сокеты отправителя исключены — он уже добавил
  // сообщение в интерфейс из ответа REST/WS.
  // Ошибку рассылки не поднимаем: сообщение в БД создано, и 500 на успешную
  // отправку был бы хуже, чем недоставка в одну вкладку (см. правило
  // «опциональный сервис не валит процесс» в AGENTS.md).
  try {
    const event = serializeWsMessage({
      type: 'message.received',
      chatId: input.chatId,
      message: payload,
      messageId: payload.id,
      senderId: payload.senderId,
      senderName: payload.sender?.displayName || payload.sender?.username,
      content: payload.content ?? '',
      messageType: payload.type,
      replyToId: payload.replyToId ?? undefined,
      timestamp: payload.createdAt,
    });
    roomManager.broadcastToRoomExceptUser(input.chatId, event, userId);
  } catch (err) {
    console.error('[messages] broadcast message.received failed:', err);
  }

  // Уведомление получателям (тик. 1795677854): пишет Notification и шлёт
  // `notification.new` — источник для морзе-тикера подвала и колокольчика.
  // Ошибку не поднимаем (то же правило, что выше).
  prisma.userChat
    .findMany({ where: { chatId: input.chatId }, select: { userId: true } })
    .then(async (rows) => {
      const recipients = rows.map((r) => r.userId).filter((id) => id !== userId);
      if (recipients.length === 0) return;
      const chat = await prisma.chat.findUnique({
        where: { id: input.chatId },
        select: { type: true, name: true },
      });
      const senderName =
        payload.sender?.displayName || payload.sender?.username || 'Balloo';
      const source =
        chat?.type === 'direct'
          ? senderName
          : chat?.name || (chat?.type === 'channel' ? 'Канал' : 'Группа');
      const kind: 'chat' | 'group' =
        chat?.type === 'direct' ? 'chat' : 'group';
      await Promise.all(
        recipients.map((id) =>
          notifyUser({
            userId: id,
            kind,
            source,
            body: payload.content ?? '',
            payload: { chatId: input.chatId, messageId: payload.id },
          }).catch((err) => console.warn('[messages] notifyUser failed:', err))
        )
      );
    })
    .catch((err) => console.warn('[messages] notifications failed:', err));

  // Тикет 1794831100 (A.4): push для получателей без активного WS-соединения.
  // Ошибку не поднимаем: push — опциональный сервис, не блокирует доставку.
  prisma.userChat
    .findMany({ where: { chatId: input.chatId }, select: { userId: true } })
    .then((rows) => {
      const offlineIds = rows
        .map((r) => r.userId)
        .filter((id) => id !== userId && !roomManager.isUserOnline(id));
      if (offlineIds.length > 0) {
        sendVapidPushToUsers(offlineIds, {
          title: payload.sender?.displayName || payload.sender?.username || 'Balloo',
          body: payload.content ?? '',
          data: { chatId: input.chatId, messageId: payload.id },
        }).catch((err) => {
          console.warn('[messages] sendVapidPushToUsers failed:', err);
        });
      }
    })
    .catch((err) => {
      console.warn('[messages] push userChat query failed:', err);
    });

  return payload;
};

// ============================================================
// Получение истории сообщений (cursor-based pagination)
// ============================================================

export const getMessages = async ({ chatId, userId, cursor, limit = 50, before, after, search }: GetMessagesInput) => {
  // Проверка существования чата
  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
  });

  if (!chat) {
    throw new Error('Чат не найден');
  }

  // IDOR-защита: читать историю может только участник чата
  await assertChatMember(userId, chatId);

  // Фильтры
  const where: Record<string, unknown> = { chatId, deleted: false };

  if (cursor) {
    // cursor — это messageId, ищем сообщения ДО этого сообщения
    const cursorMessage = await prisma.message.findUnique({
      where: { id: cursor },
      select: { createdAt: true },
    });

    if (!cursorMessage) {
      throw new Error('Сообщение-курсор не найдено');
    }

    where.createdAt = {
      lt: cursorMessage.createdAt,
    };
  }

  if (before) {
    where.createdAt = { ...(where.createdAt as any), lt: before };
  }

  if (after) {
    where.createdAt = { ...(where.createdAt as any), gt: after };
  }

  if (search && typeof search === 'string' && search.trim().length > 0) {
    where.content = {
      contains: search.trim(),
      mode: 'insensitive',
    };
  }

  const messages = await prisma.message.findMany({
    where,
    include: {
      sender: {
        include: {
          publicProfile: {
            select: { displayName: true },
          },
        },
      },
      attachments: true,
      // Тик. 1795094089 (A2): история обязана отдавать реакции сразу, чтобы
      // клиент не дёргал GET /reactions на каждое сообщение.
      reactions: {
        include: {
          user: {
            include: {
              publicProfile: {
                select: { displayName: true },
              },
            },
          },
        },
      },
      replyTo: {
        include: {
          sender: {
            include: {
              publicProfile: {
                select: { displayName: true },
              },
            },
          },
        },
      },
      _count: {
        select: { reactions: true },
      },
    },
    orderBy: { createdAt: 'asc' },
    take: limit + 1, // берём +1 для определения hasNext
  });

  const hasMore = messages.length > limit;
  const sliced = hasMore ? messages.slice(0, limit) : messages;

  // Тик. 1795894524: интерактивные вложения (активный список, опрос, квиз,
  // персонали) отдаются вместе с ответами — иначе клиент рисует пустые
  // чекбоксы и не знает, что пользователь уже отмечал.
  const responseMap = await getResponsesForAttachments(
    sliced.flatMap((m) =>
      m.attachments.map((att) => ({ id: att.id, type: att.type, data: att.data }))
    ),
    userId
  );
  const responsesFor = (att: { id: string; type: string }) =>
    responseMap.get(att.id) ??
    emptyResponses(INTERACTIVE_ATTACHMENT_TYPES.includes(att.type));

  return {
    messages: sliced.map((msg) => ({
      id: msg.id,
      chatId: msg.chatId,
      senderId: msg.senderId,
      sender: formatSender(msg.sender),
      type: msg.type,
      content: msg.content,
      replyToId: msg.replyToId,
      replyTo: msg.replyTo
        ? {
            id: msg.replyTo.id,
            type: msg.replyTo.type,
            content: msg.replyTo.content,
            sender: formatSender(msg.replyTo.sender),
          }
        : null,
      attachments: msg.attachments.map((att) => ({
        id: att.id,
        type: att.type,
        url: att.url,
        thumbnail: att.thumbnail,
        size: Number(att.size),
        name: att.name,
        width: att.width,
        height: att.height,
        duration: att.duration,
        data: att.data ?? undefined,
        responses: responsesFor(att),
      })),
      // Тик. 1795094089 (A2): форма идентична getReactions() ниже — клиент
      // получает один и тот же объект и из истории, и из точечного запроса.
      reactions: msg.reactions.map((r) => ({
        id: r.id,
        messageId: r.messageId,
        userId: r.userId,
        user: formatSender(r.user),
        emoji: r.emoji,
        createdAt: r.createdAt,
      })),
      editCount: msg.editCount,
      deleted: msg.deleted,
      status: msg.status,
      createdAt: msg.createdAt,
      updatedAt: msg.updatedAt,
    })),
    pagination: {
      hasMore,
      nextCursor: hasMore ? sliced[sliced.length - 1]?.id : null,
      prevCursor: cursor || null,
      limit,
    },
  };
};

// ============================================================
// Редактирование сообщения
// ============================================================

export const updateMessage = async (userId: string, messageId: string, input: UpdateMessageInput) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  if (message.senderId !== userId) {
    throw new Error('Доступ запрещён: только автор может редактировать сообщение');
  }

  if (message.deleted) {
    throw new Error('Нельзя редактировать удалённое сообщение');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  const newContent = input.content ?? message.content ?? '';

  await prisma.message.update({
    where: { id: messageId },
    data: {
      content: newContent,
      editCount: { increment: 1 },
      updatedAt: now,
    },
  });

  // Сохраняем историю изменений (тик. 1792160004)
  await prisma.messageEdit.create({
    data: {
      messageId,
      oldText: message.content ?? '',
      newText: newContent,
      editedAt: now,
    },
  });

  return {
    id: messageId,
    content: newContent,
    editCount: message.editCount + 1,
    updatedAt: now,
  };
};

// ============================================================
// Удаление сообщения
// ============================================================

export const deleteMessage = async (userId: string, messageId: string) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  // Проверка: только автор или админ/модератор чата может удалить
  const isAuthor = message.senderId === userId;
  let isAdminOrMod = false;

  if (!isAuthor) {
    const membership = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId: message.chatId } },
      select: { role: true },
    });

    if (membership && ['admin', 'moderator', 'owner'].includes(membership.role)) {
      isAdminOrMod = true;
    }
  }

  if (!isAuthor && !isAdminOrMod) {
    throw new Error('Доступ запрещён');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  await prisma.message.update({
    where: { id: messageId },
    data: {
      deleted: true,
      content: '[Удалено]',
      updatedAt: now,
    },
  });

  return { message: 'Сообщение удалено' };
};

// ============================================================
// Реакции на сообщения
// ============================================================

export const addReaction = async (userId: string, messageId: string, emoji: string) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  // Проверяем, есть ли уже реакция от этого пользователя
  const existing = await prisma.messageReaction.findUnique({
    where: { messageId_userId: { messageId, userId } },
  });

  let result: {
    id: string;
    messageId: string;
    userId: string;
    emoji: string;
    createdAt: bigint;
  };

  if (existing) {
    // Обновляем существующую реакцию
    const updated = await prisma.messageReaction.update({
      where: { messageId_userId: { messageId, userId } },
      data: { emoji, updatedAt: now },
    });
    result = {
      id: updated.id,
      messageId: updated.messageId,
      userId: updated.userId,
      emoji: updated.emoji,
      createdAt: updated.createdAt,
    };
  } else {
    // Создаём новую реакцию
    const reaction = await prisma.messageReaction.create({
      data: {
        messageId,
        userId,
        emoji,
        createdAt: now,
        updatedAt: now,
      },
    });
    result = {
      id: reaction.id,
      messageId: reaction.messageId,
      userId: reaction.userId,
      emoji: reaction.emoji,
      createdAt: reaction.createdAt,
    };
  }

  // Тик. 1796027870 B1: REST-путь не рассылал WS — другие участники видели
  // реакцию только после перезагрузки чата. Рассылаем reaction.update в
  // комнату чата (кроме автора). Ошибку не поднимаем (то же правило, что
  // для message.received выше).
  try {
    const event = serializeWsMessage({
      type: 'reaction.update',
      chatId: message.chatId,
      messageId,
      userId,
      emoji,
      action: 'add',
    });
    roomManager.broadcastToRoomExceptUser(message.chatId, event, userId);
  } catch (err) {
    console.error('[messages] broadcast reaction.update (add) failed:', err);
  }

  return result;
};

export const removeReaction = async (userId: string, messageId: string, emoji: string) => {
  const existing = await prisma.messageReaction.findUnique({
    where: { messageId_userId: { messageId, userId } },
  });

  if (!existing || existing.emoji !== emoji) {
    throw new Error('Реакция не найдена');
  }

  await prisma.messageReaction.delete({
    where: { messageId_userId: { messageId, userId } },
  });

  // Тик. 1796027870 B1: та же рассылка, что у addReaction.
  try {
    const message = await prisma.message.findUnique({
      where: { id: messageId },
      select: { chatId: true },
    });
    if (message) {
      const event = serializeWsMessage({
        type: 'reaction.update',
        chatId: message.chatId,
        messageId,
        userId,
        emoji,
        action: 'remove',
      });
      roomManager.broadcastToRoomExceptUser(message.chatId, event, userId);
    }
  } catch (err) {
    console.error('[messages] broadcast reaction.update (remove) failed:', err);
  }

  return { message: 'Реакция удалена' };
};

export const getReactions = async (messageId: string, userId: string) => {
  // IDOR-защита: реакции видны только участнику чата сообщения
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { chatId: true },
  });
  if (!message) {
    throw new Error('Сообщение не найдено');
  }
  await assertChatMember(userId, message.chatId);

  const reactions = await prisma.messageReaction.findMany({
    where: { messageId },
    include: {
      user: {
        include: {
          publicProfile: {
            select: { displayName: true },
          },
        },
      },
    },
  });

  return reactions.map((r) => ({
    id: r.id,
    messageId: r.messageId,
    userId: r.userId,
    user: formatSender(r.user),
    emoji: r.emoji,
    createdAt: r.createdAt,
  }));
};

// ============================================================
// Статус прочтения
// ============================================================

export const markAsRead = async (userId: string, messageId: string) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  // Обновляем lastRead у участника чата
  await prisma.userChat.updateMany({
    where: {
      userId,
      chatId: message.chatId,
    },
    data: {
      lastRead: now,
      unread: 0,
    },
  });

  // Обновляем статус сообщения на "read"
  await prisma.message.update({
    where: { id: messageId },
    data: {
      status: 'read',
      updatedAt: now,
    },
  });

  // Тик. 1796027870 A: таблица MessageReadCount раньше никогда не заполнялась
  // (только читалась), поэтому «сколько участников видели» было всегда 0.
  // Пишем пару (сообщение, читатель) — unique-ограничение даёт идемпотентность.
  await prisma.messageReadCount.upsert({
    where: { messageId_userId: { messageId, userId } },
    create: { messageId, userId, readAt: now },
    update: { readAt: now },
  });

  return { message: 'Сообщение отмечено как прочитанное' };
};

export const getReadStatus = async (messageId: string, userId: string) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: {
      chat: {
        include: {
          members: {
            include: {
              user: {
                select: {
                  id: true,
                  username: true,
                  avatarUrl: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  // IDOR-защита: статус прочтения виден только участнику чата
  await assertChatMember(userId, message.chatId);

  // Считаем уникальных читателей
  const readCount = await prisma.messageReadCount.count({
    where: { messageId },
  });

  return {
    messageId: message.id,
    status: message.status,
    readCount,
    totalRecipients: message.chat.members.length - 1, // минус отправитель
  };
};

// ============================================================
// Закрепление сообщения
// ============================================================

export const pinMessage = async (userId: string, messageId: string) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: { chat: true },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  // Проверка прав
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId: message.chatId } },
    select: { role: true },
  });

  if (!membership || !['owner', 'admin', 'moderator'].includes(membership.role)) {
    throw new Error('Доступ запрещён: только администратор может закреплять сообщения');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  // Сначала снимаем все закреплённые сообщения в чате
  await prisma.message.updateMany({
    where: { chatId: message.chatId, pinned: true },
    data: { pinned: false, updatedAt: now },
  });

  // Закрепляем новое
  const pinned = await prisma.message.update({
    where: { id: messageId },
    data: { pinned: true, updatedAt: now },
  });

  // Записываем в PinnedMessage (тик. 1792160004)
  await prisma.pinnedMessage.upsert({
    where: { chatId_messageId: { chatId: message.chatId, messageId } },
    create: {
      chatId: message.chatId,
      messageId,
      pinnedBy: userId,
      createdAt: now,
    },
    update: {
      pinnedBy: userId,
      createdAt: now,
    },
  });

  return {
    id: pinned.id,
    content: pinned.content,
    pinned: true,
    pinnedAt: now,
  };
};

// ============================================================
// Поиск по сообщениям
// ============================================================

export const searchMessages = async (chatId: string, query: string, userId: string, limit = 20) => {
  if (!query || query.trim().length === 0) {
    return { messages: [], total: 0 };
  }

  // IDOR-защита: поиск по сообщениям доступен только участнику чата
  await assertChatMember(userId, chatId);

  const messages = await prisma.message.findMany({
    where: {
      chatId,
      deleted: false,
      content: {
        contains: query.trim(),
        mode: 'insensitive',
      },
    },
    include: {
      sender: {
        include: {
          publicProfile: {
            select: { displayName: true },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  return {
    messages: messages.map((msg) => ({
      id: msg.id,
      content: msg.content,
      sender: formatSender(msg.sender),
      type: msg.type,
      createdAt: msg.createdAt,
    })),
    total: messages.length,
  };
};

// ============================================================
// Вложения чата (GET /api/chats/:id/attachments) — тик. 1792335000
// ============================================================

// Маппинг вкладок клиента на типы вложений MessageAttachment.type
// Тик. 1796379696 S5 (требование 2 + Q3): вкладка «список вложений» обязана
// показывать ВСЕ вложения, включая не-файловые. Опросы и списки лежат в той же
// таблице message_attachments (type + data Json, url пустой) — их типы сюда же.
// Ссылок в таблице нет (они в тексте сообщения), для них отдельная ветка ниже.
const ATTACHMENT_TAB_TYPES: Record<string, string[]> = {
  media: ['image', 'video'],
  images: ['image'],
  videos: ['video'],
  audio: ['voice', 'audio'],
  // text — текстовые вложения (txt/md/csv, тик. 1795456886), тоже документы.
  files: ['file', 'text'],
  polls: ['poll', 'quiz', 'list_active', 'list_passive', 'personali'],
  links: [], // см. getChatLinkAttachments
};

// URL в тексте сообщения — то же грубое правило, что у клиента при рендере
// ссылки (протокол обязателен, чтобы не превращать «3.14» в домен).
const LINK_RE = /https?:\/\/[^\s<>"')\]]+/g;

/**
 * Ссылки чата (вкладка «Ссылки»): выбираются из content сообщений, потому что
 * в таблицу вложений ссылки не пишутся. Возвращаемая форма совпадает с
 * getChatAttachments, чтобы клиент рендерил одним списком; `attachmentId` у
 * ссылки нет — окно подробностей для неё недоступно.
 */
const getChatLinkAttachments = async (chatId: string, query?: string) => {
  const where: Record<string, unknown> = {
    chatId,
    deleted: false,
    // Prisma/Postgres: regex-синтаксис MongoDB здесь недоступен. Предфильтр
    // грубый (contains 'http'), точный разбор — регуляркой ниже.
    content: { contains: 'http' },
  };
  if (query && query.trim().length > 0) {
    where.content = { contains: query.trim(), mode: 'insensitive' };
  }

  const messages = await prisma.message.findMany({
    where,
    select: {
      id: true,
      content: true,
      createdAt: true,
      sender: {
        select: {
          username: true,
          displayName: true,
          publicProfile: { select: { displayName: true } },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  const out: Array<Record<string, unknown>> = [];
  for (const msg of messages) {
    const found = msg.content?.match(LINK_RE) || [];
    for (const url of found) {
      // хвостовая пунктуация не относится к URL
      const clean = url.replace(/[.,;:!?]+$/, '');
      out.push({
        id: `link:${msg.id}:${out.length}`,
        messageId: msg.id,
        type: 'link',
        url: clean,
        thumbnail: null,
        // Подписью карточки служит домен — имени файла у ссылки нет.
        name: clean.replace(/^https?:\/\//, '').split('/')[0],
        size: 0,
        width: null,
        height: null,
        duration: null,
        senderName:
          msg.sender.publicProfile?.displayName ||
          msg.sender.displayName ||
          msg.sender.username ||
          '',
        createdAt: Number(msg.createdAt),
      });
    }
  }
  return out;
};

export const getChatAttachments = async (
  chatId: string,
  userId: string,
  type: string,
  query?: string,
): Promise<any[]> => {
  // IDOR-защита: вложения может смотреть только участник чата
  await assertChatMember(userId, chatId);

  // Тик. 1796379696 S5: «all» = весь типовой ряд вложений одним запросом
  // (требование 2: «показывает все вложения чата»).
  if (type === 'all') {
    return [
      ...(await getChatAttachmentsByTypes(chatId, undefined, query)),
      ...(await getChatLinkAttachments(chatId, query)),
    ].sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  }

  if (type === 'links') {
    return getChatLinkAttachments(chatId, query);
  }

  const typeFilter = ATTACHMENT_TAB_TYPES[type];
  // Неизвестная вкладка — пустой список
  if (typeFilter === undefined || typeFilter.length === 0) {
    return [];
  }

  return getChatAttachmentsByTypes(chatId, typeFilter, query);
};

const getChatAttachmentsByTypes = async (
  chatId: string,
  typeFilter: string[] | undefined,
  query?: string,
): Promise<any[]> => {
  const where: Record<string, unknown> = {
    message: { chatId, deleted: false },
  };
  // typeFilter === undefined — без фильтра по типу (вкладка «все»).
  if (typeFilter) {
    where.type = { in: typeFilter };
  }

  if (query && query.trim().length > 0) {
    where.OR = [
      { name: { contains: query.trim(), mode: 'insensitive' } },
      { url: { contains: query.trim(), mode: 'insensitive' } },
    ];
  }

  const attachments = await prisma.messageAttachment.findMany({
    where,
    include: {
      message: {
        select: {
          id: true,
          sender: {
            include: { publicProfile: { select: { displayName: true } } },
          },
        },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  return attachments.map((att) => ({
    id: att.id,
    messageId: att.message.id,
    type: att.type,
    url: att.url,
    thumbnail: att.thumbnail,
    name: att.name,
    size: Number(att.size),
    width: att.width,
    height: att.height,
    duration: att.duration,
    // Тик. 1796379696 S5: у не-файловых вложений (опросы, списки) имени нет —
    // клиент берёт заголовок из payload (question / title).
    data: att.data ?? null,
    senderName:
      att.message.sender.publicProfile?.displayName ||
      att.message.sender.username ||
      '',
    createdAt: Number(att.createdAt),
  }));
};

// ============================================================
// История редактирования сообщения
// ============================================================

export const getMessageHistory = async (
  messageId: string,
  userId: string,
): Promise<{ id: string; oldText: string; newText: string; editedAt: number }[]> => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    select: { chatId: true, deleted: true },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  await assertChatMember(userId, message.chatId);

  const edits = await prisma.messageEdit.findMany({
    where: { messageId },
    orderBy: { editedAt: 'asc' },
    select: {
      id: true,
      oldText: true,
      newText: true,
      editedAt: true,
    },
  });

  return edits.map((e) => ({
    id: e.id,
    oldText: e.oldText,
    newText: e.newText,
    editedAt: Number(e.editedAt),
  }));
};
