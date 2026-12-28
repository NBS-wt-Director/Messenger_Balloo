import { PrismaClient } from '@prisma/client';
import { roomManager } from '../ws/room-manager';
import { serializeWsMessage } from '../ws/types';
// Тик. 1797603513: единый guard действий модерации в чате по
// chat_admin_permissions (messages.moderate) вместо списка ролей.
import { hasChatPermission } from './reactionService';
import { sendVapidPushToUsers, buildMessagePushPayload } from './pushService';
import { notifyUser } from './notificationService';
// Тик. 1795894524: ответы на не-файловые вложения (активный список и др.).
// Импорт типизирован через `import type` только для форм — сами функции нужны
// значениями, поэтому обычный импорт.
import {
  getResponsesForAttachments,
  emptyResponses,
  INTERACTIVE_ATTACHMENT_TYPES,
} from './attachmentResponseService';
// Тик. 1797324754: append-only журнал реакций (история ранних реакций,
// источник статистики «эмодзи → количество + прирост»).
import { recordReactionEvent } from './reactionService';
// Тик. 1797749000: мут/бан участника блокируют отправку (ChatMute/ChatBan).
import { assertCanPostMessage } from './chatRestrictionService';
// Тик. 1798401132 (шаг 2б): webhook-доставка обновлений боту, привязанному к
// группе (решение 30 → (А)). Fire-and-forget, ошибки логируются, ретраев нет.
import { notifyBotOfNewMessage } from './botWebhookService';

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
  /**
   * Пересылка (тик. 1796458062 B): исходное сообщение-источник. Заполняется
   * только сервером из forwardMessages — клиент не может подделать источник.
   */
  forwardedFrom?: {
    userId: string;
    chatId: string;
    at: number;
  };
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
// Тик. 1798401124, этап 1 «скрывать вместо удалять» (вопросы 23–25)
// ============================================================

/**
 * Модель А (вопрос 24, решение владельца 28.12.2026): восстанавливать/скрывать
 * и видеть оригинал удалённого — только автор сообщения, owner чата и admin
 * (роль участника чата). Глобальный админ внутри чужого чата прав не имеет
 * (как и в chat-rights-unified: он не участник).
 */
export const canManageDeletedMessage = async (
  userId: string,
  message: { senderId: string; chatId: string }
): Promise<boolean> => {
  if (message.senderId === userId) return true;
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId: message.chatId } },
    select: { role: true },
  });
  return membership?.role === 'owner' || membership?.role === 'admin';
};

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
    select: { role: true },
  });

  if (!membership) {
    throw new Error('Вы не являетесь участником этого чата');
  }

  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 3): 6 ролей,
  // «Читатель» (reader) писать не может. Роль «Автор» (author) — наследник
  // подроли writer (пишет при любом whoCanWrite).
  if (membership.role === 'reader') {
    throw new Error('Роль «Читатель» не позволяет отправлять сообщения');
  }

  // Тик. 1797749000 п.5: мут и бан участника (ChatMute/ChatBan) блокируют
  // отправку. Ошибка несёт код (CHAT_BANNED / CHAT_MUTED) и mutedUntil —
  // контроллер и WS-обработчик переводят её в 403/WS-ошибку.
  await assertCanPostMessage(input.chatId, userId);

  // Тик. 1796458062 C5 (решение Q8): mute гасит УВЕДОМЛЕНИЯ, а не возможность
  // писать. Прежде здесь бросалось «Вы заблокировали уведомления в этом чате»,
  // и замьЮченный чат становился недоступен для отправки сообщений.

  // Кто может писать (тик. 1796458062 G2/G3): ChatSettings.whoCanWrite.
  // Строки настроек у большинства чатов нет — тогда пишем по умолчанию 'all',
  // поведение прежнее. Подроль writer (Q14) пишет при любом значении: это её
  // смысл, при этом управлением она не владеет (проверки owner/admin её не
  // пускают).
  const chatSettingsRow = await prisma.chatSettings.findUnique({
    where: { chatId: input.chatId },
    select: { whoCanWrite: true },
  });
  const whoCanWrite = chatSettingsRow?.whoCanWrite ?? 'all';
  if (
    whoCanWrite !== 'all' &&
    membership.role !== 'writer' &&
    membership.role !== 'author'
  ) {
    const writers =
      whoCanWrite === 'admin'
        ? ['owner', 'admin']
        : whoCanWrite === 'admin_moderators'
          ? ['owner', 'admin', 'moderator']
          : null;
    if (writers && !writers.includes(membership.role)) {
      throw new Error('Писать в этот чат могут только администраторы');
    }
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

  // Вложения «Контакт» (тик. 1796458062 E): данные — СНАПШОТ (userId + имя +
  // ник + аватар), поэтому карточка в чате переживает удаление аккаунта.
  // Проверяем только форму: без userId карточка нерабочая, а Prisma принял бы
  // любой JSON и ошибка всплыла бы только на клиенте.
  for (const att of input.attachments ?? []) {
    if (att.type !== 'contact') continue;
    const userIdValue = (att.data as Record<string, unknown> | undefined)?.userId;
    if (typeof userIdValue !== 'string' || userIdValue.trim() === '') {
      throw new Error('Вложение «Контакт»: не указан id контакта');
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
      // Пересылка: источник проставляется только из forwardMessages (см. ниже).
      forwardedFromUserId: input.forwardedFrom?.userId ?? null,
      forwardedFromChatId: input.forwardedFrom?.chatId ?? null,
      forwardedAt: input.forwardedFrom ? BigInt(input.forwardedFrom.at) : null,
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

  // Метка пересылки в realtime: кто и откуда (см. payload.forwardedFrom ниже).
  const [forwardedSourceUser, forwardedSourceChat] = message.forwardedFromUserId
    ? await Promise.all([
        prisma.user.findUnique({
          where: { id: message.forwardedFromUserId },
          include: { publicProfile: { select: { displayName: true } } },
        }),
        message.forwardedFromChatId
          ? prisma.chat.findUnique({
              where: { id: message.forwardedFromChatId },
              select: { name: true, type: true },
            })
          : Promise.resolve(null),
      ])
    : [null, null];
  const forwardedSourceChatName = forwardedSourceChat
    ? forwardedSourceChat.name || (forwardedSourceChat.type === 'channel' ? 'Канал' : 'Группа')
    : null;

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
    forwardedFrom: message.forwardedFromUserId
      ? {
          userId: message.forwardedFromUserId,
          chatId: message.forwardedFromChatId,
          at: message.forwardedAt,
          // Имя автора и название чата нужны метке сразу — иначе получатель в
          // realtime видит «Переслано от неизвестного» до перезагрузки чата.
          sender: forwardedSourceUser
            ? formatSender(forwardedSourceUser)
            : {
                id: message.forwardedFromUserId,
                username: null,
                avatarUrl: null,
                displayName: 'Удалённый пользователь',
              },
          chatName: forwardedSourceChatName,
        }
      : null,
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

  // Тик. 1798401132: бот, привязанный к группе, получает webhook о новом
  // сообщении. Асинхронно, не блокирует отправку (см. botWebhookService).
  notifyBotOfNewMessage(input.chatId, payload);

  // Получатели уведомлений — одни участники, замьЮтившие чат, получают
  // молчание (тик. 1796458062 C5, решение Q8: mute убирает уведомления,
  // а не право писать). Один запрос на Notification и push, чтобы не
  // читать участников дважды.
  prisma.userChat
    .findMany({
      where: { chatId: input.chatId },
      select: { userId: true, muted: true },
    })
    .then(async (rows) => {
      const recipients = rows.filter((r) => !r.muted && r.userId !== userId).map((r) => r.userId);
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
    .findMany({
      where: { chatId: input.chatId },
      select: { userId: true, muted: true },
    })
    .then((rows) => {
      const offlineIds = rows
        .filter((r) => !r.muted)
        .map((r) => r.userId)
        .filter((id) => id !== userId && !roomManager.isUserOnline(id));
      if (offlineIds.length > 0) {
        const pushPayload = buildMessagePushPayload({
          title: payload.sender?.displayName || payload.sender?.username || 'Balloo',
          body: payload.content ?? '',
          chatId: input.chatId,
          messageId: payload.id,
          senderId: payload.sender?.id,
        });
        sendVapidPushToUsers(offlineIds, pushPayload).catch((err) => {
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

  // Фильтры. Тик. 1798401124: удалённые НЕ выпадают из истории — они отдаются
  // плейсхолдером «Сообщение удалено» (поиск по content их и так не найдёт:
  // content у soft-deleted обнулён).
  const where: Record<string, unknown> = { chatId };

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

  // Метка пересылки (решение Q4): «от кого» и «из какого чата» должны быть
  // готовы сразу, без запроса на каждое сообщение. Источник мог быть удалён —
  // тогда вместо имени подставляется заглушка, сообщение остаётся читаемым.
  const forwardUserIds = Array.from(
    new Set(sliced.filter((m) => m.forwardedFromUserId).map((m) => m.forwardedFromUserId!))
  );
  const forwardChatIds = Array.from(
    new Set(sliced.filter((m) => m.forwardedFromChatId).map((m) => m.forwardedFromChatId!))
  );
  const [forwardUsers, forwardChats] = await Promise.all([
    forwardUserIds.length
      ? prisma.user.findMany({
          where: { id: { in: forwardUserIds } },
          include: { publicProfile: { select: { displayName: true } } },
        })
      : Promise.resolve([]),
    forwardChatIds.length
      ? prisma.chat.findMany({
          where: { id: { in: forwardChatIds } },
          select: { id: true, name: true, type: true },
        })
      : Promise.resolve([]),
  ]);
  const forwardUserById = new Map(forwardUsers.map((u) => [u.id, u]));
  const forwardChatById = new Map(forwardChats.map((c) => [c.id, c]));

  const formatForwardedFrom = (msg: {
    forwardedFromUserId: string | null;
    forwardedFromChatId: string | null;
    forwardedAt: BigInt | null;
  }) => {
    if (!msg.forwardedFromUserId) return null;
    const srcUser = forwardUserById.get(msg.forwardedFromUserId);
    const srcChat = msg.forwardedFromChatId ? forwardChatById.get(msg.forwardedFromChatId) : undefined;
    return {
      userId: msg.forwardedFromUserId,
      chatId: msg.forwardedFromChatId,
      at: msg.forwardedAt,
      sender: srcUser
        ? formatSender(srcUser)
        : {
            id: msg.forwardedFromUserId,
            username: null,
            avatarUrl: null,
            displayName: 'Удалённый пользователь',
          },
      chatName: srcChat?.name || (srcChat?.type === 'channel' ? 'Канал' : srcChat ? 'Группа' : null),
    };
  };

  // Тик. 1798401124 (модель А, вопрос 24): оригинал удалённого и право
  // восстановления — только автору сообщения, owner/admin чата. Роль зрителя
  // одна на весь чат, авторство — на каждое сообщение.
  const viewerMembership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  const viewerIsChatAdmin =
    viewerMembership?.role === 'owner' || viewerMembership?.role === 'admin';

  return {
    messages: sliced.map((msg) => {
      const canManage = msg.deleted && (msg.senderId === userId || viewerIsChatAdmin);
      return {
        id: msg.id,
        chatId: msg.chatId,
        senderId: msg.senderId,
        sender: formatSender(msg.sender),
        type: msg.type,
        // Soft-deleted: вместо текста клиент рисует плейсхолдер, оригинал
        // уходит в originalBody и отдаётся только имеющим право (ниже).
        content: msg.deleted ? null : msg.content,
        replyToId: msg.replyToId,
        forwardedFrom: formatForwardedFrom(msg),
        replyTo: msg.replyTo
          ? {
              id: msg.replyTo.id,
              type: msg.replyTo.type,
              // У удалённого replyTo content обнулён в БД — цитата не утекает.
              content: msg.replyTo.content,
              sender: formatSender(msg.replyTo.sender),
            }
          : null,
        // Вложения удалённого сообщения — часть его оригинала: чужим не отдаём
        // (медиа-строки в БД целы, показ возвращается восстановлением).
        attachments: (msg.deleted && !canManage ? [] : msg.attachments).map((att) => ({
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
        deletedAt: msg.deletedAt ?? null,
        deletedById: msg.deletedById ?? null,
        // Оригинал — только автору/owner/admin; остальные получают плейсхолдер.
        originalBody: canManage ? msg.originalBody : undefined,
        canRestore: canManage,
        canViewOriginal: canManage,
        status: msg.status,
        createdAt: msg.createdAt,
        updatedAt: msg.updatedAt,
      };
    }),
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
// Пересылка сообщений (тик. 1796458062 B)
// ============================================================

/** Ошибка «пересылка из чата запрещена» — несёт chatId, чтобы клиент показал причину. */
export class ForwardingDisabledError extends Error {
  chatId: string;
  constructor(chatId: string) {
    super('Пересылка из этого чата запрещена');
    this.name = 'ForwardingDisabledError';
    this.chatId = chatId;
  }
}

export interface ForwardResultItem {
  chatId: string;
  message: ReturnType<typeof serializeForwarded>;
}

const serializeForwarded = (payload: any) => payload;

/**
 * Пересылка 1..N сообщений в 1..N чатов (решение Q5).
 *
 * Правила:
 * - отправитель обязан состоять в каждом исходном и каждом целевом чате;
 * - `ChatSettings.allowForward = false` у ИСХОДНОГО чата блокирует пересылку
 *   из него (решение Q6: уважаем и показываем причину, по умолчанию запрета нет);
 * - вложения копируются ссылками: файл остаётся на том же `url`, не-файловое
 *   вложение копирует `data` целиком (опрос/квиз/список становятся новыми
 *   экземплярами со своей историей ответов);
 * - исходное сообщение не мутируется, копия живёт независимо (поэтому у
 *   forwardedFrom* нет внешних ключей).
 */
export const forwardMessages = async (
  userId: string,
  messageIds: string[],
  chatIds: string[]
): Promise<ForwardResultItem[]> => {
  if (messageIds.length === 0) throw new Error('Не указано ни одного сообщения');
  if (chatIds.length === 0) throw new Error('Не указан чат-получатель');

  const sources = await prisma.message.findMany({
    where: { id: { in: messageIds }, deleted: false },
    include: { attachments: true },
  });
  if (sources.length === 0) throw new Error('Сообщение не найдено');

  // Участие в исходных чатах (пересылать можно то, что видишь).
  const sourceChatIds = Array.from(new Set(sources.map((m) => m.chatId)));
  const sourceMemberships = await prisma.userChat.findMany({
    where: { userId, chatId: { in: sourceChatIds } },
    select: { chatId: true },
  });
  if (sourceMemberships.length !== sourceChatIds.length) {
    throw new Error('Вы не являетесь участником чата-источника');
  }

  // Запрет пересылки на стороне исходного чата (ChatSettings.allowForward).
  const sourceSettings = await prisma.chatSettings.findMany({
    where: { chatId: { in: sourceChatIds } },
    select: { chatId: true, allowForward: true },
  });
  const blocked = sourceSettings.find((s) => s.allowForward === false);
  if (blocked) throw new ForwardingDisabledError(blocked.chatId);

  // Участие в целевых чатах.
  const targetMemberships = await prisma.userChat.findMany({
    where: { userId, chatId: { in: chatIds } },
    select: { chatId: true },
  });
  if (targetMemberships.length !== chatIds.length) {
    throw new Error('Вы не являетесь участником одного из чатов-получателей');
  }

  const results: ForwardResultItem[] = [];

  // Порядок детерминированный: сначала по исходным сообщениям в переданном
  // порядке, затем по чатам — так пачка в 3×3 выглядит предсказуемо.
  const ordered = messageIds
    .map((id) => sources.find((m) => m.id === id))
    .filter((m): m is (typeof sources)[number] => Boolean(m));

  for (const source of ordered) {
    for (const chatId of chatIds) {
      // Ответ на сообщение из другого чата теряет смысл — не переносим.
      const created = await sendMessage(userId, {
        chatId,
        type: source.type as any,
        content: source.content ?? undefined,
        attachments: source.attachments.map((att) => ({
          type: att.type,
          url: att.url || undefined,
          thumbnail: att.thumbnail ?? undefined,
          size: Number(att.size),
          name: att.name ?? undefined,
          width: att.width ?? undefined,
          height: att.height ?? undefined,
          duration: att.duration ?? undefined,
          data: (att.data as Record<string, unknown>) ?? undefined,
        })),
        forwardedFrom: {
          userId: source.senderId,
          chatId: source.chatId,
          at: Number(source.createdAt),
        },
      });

      results.push({ chatId, message: serializeForwarded(created) });
    }
  }

  return results;
};

// ============================================================
// Получение сообщений чата
// ============================================================


export const deleteMessage = async (userId: string, messageId: string) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  // Тик. 1798401124 (модель А, вопрос 24): скрывать может только автор,
  // owner чата или admin — модераторы правом удаления больше не обладают.
  const canManage = await canManageDeletedMessage(userId, message);
  if (!canManage) {
    throw new Error('Доступ запрещён');
  }

  // Уже удалено — идемпотентно: повторное удаление ничего не меняет.
  if (message.deleted) {
    return {
      message: 'Сообщение удалено',
      id: messageId,
      chatId: message.chatId,
      deleted: true,
      deletedAt: message.deletedAt,
      deletedById: message.deletedById,
    };
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  const deletedAt = new Date();

  // Soft-delete (этап 1 «скрывать вместо удалять»): оригинал переносится в
  // originalBody, content обнуляется, чтобы текст не утёк через цитаты/поиск.
  // Вложения (message_attachments) не трогаются — медиа остаётся на месте.
  const updated = await prisma.message.update({
    where: { id: messageId },
    data: {
      deleted: true,
      deletedAt,
      deletedById: userId,
      originalBody: message.originalBody ?? message.content,
      content: null,
      updatedAt: now,
    },
  });

  // Тик. 1798401124: WS message.deleted всем участникам чата (баг «события
  // удаления нет вообще» — доклад п.34). Ошибку рассылки не поднимаем:
  // сообщение уже помечено удалённым (то же правило, что у message.received).
  try {
    const event = serializeWsMessage({
      type: 'message.deleted',
      chatId: message.chatId,
      messageId,
      deletedAt: updated.deletedAt,
    });
    roomManager.broadcastToRoom(message.chatId, event);
  } catch (err) {
    console.error('[messages] broadcast message.deleted failed:', err);
  }

  return {
    message: 'Сообщение удалено',
    id: messageId,
    chatId: message.chatId,
    deleted: true,
    deletedAt: updated.deletedAt,
    deletedById: updated.deletedById,
  };
};

/**
 * Тик. 1798401124: восстановление удалённого сообщения (модель А, вопрос 24).
 * Оригинал возвращается из originalBody; тем же правом (автор/owner/admin)
 * ограничено и само восстановление. Физического удаления нет — восстановить
 * можно любое soft-deleted сообщение.
 */
export const restoreMessage = async (userId: string, messageId: string) => {
  const message = await prisma.message.findUnique({
    where: { id: messageId },
    include: {
      sender: {
        include: {
          publicProfile: { select: { displayName: true } },
        },
      },
    },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  const canManage = await canManageDeletedMessage(userId, message);
  if (!canManage) {
    throw new Error('Доступ запрещён');
  }

  if (!message.deleted) {
    throw new Error('Сообщение не удалено');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  const restored = await prisma.message.update({
    where: { id: messageId },
    data: {
      deleted: false,
      deletedAt: null,
      deletedById: null,
      content: message.originalBody ?? message.content,
      originalBody: null,
      updatedAt: now,
    },
    include: {
      sender: {
        include: {
          publicProfile: { select: { displayName: true } },
        },
      },
      attachments: true,
    },
  });

  // Полный объект сообщения — та же форма, что в истории (без originalBody:
  // сообщение снова обычное). Клиенты заменяют плейсхолдер без перезагрузки.
  const payload = {
    id: restored.id,
    chatId: restored.chatId,
    senderId: restored.senderId,
    sender: formatSender(restored.sender),
    type: restored.type,
    content: restored.content,
    replyToId: restored.replyToId,
    attachments: restored.attachments.map((att) => ({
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
    })),
    editCount: restored.editCount,
    deleted: false,
    deletedAt: null,
    deletedById: null,
    status: restored.status,
    createdAt: restored.createdAt,
    updatedAt: restored.updatedAt,
  };

  try {
    const event = serializeWsMessage({
      type: 'message.restored',
      chatId: restored.chatId,
      messageId,
      message: payload,
    });
    roomManager.broadcastToRoom(restored.chatId, event);
  } catch (err) {
    console.error('[messages] broadcast message.restored failed:', err);
  }

  return {
    message: 'Сообщение восстановлено',
    ...payload,
  };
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

  // Тик. 1797324754 (решение п.7): append-only журнал — каждое появление и
  // замена реакции сохраняется с самого первого. replace — когда пользователь
  // сменил эмодзи своей реакции.
  await recordReactionEvent({
    messageId,
    chatId: message.chatId,
    userId,
    emoji,
    action: existing ? (existing.emoji === emoji ? 'add' : 'replace') : 'add',
  });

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
      // Тик. 1797324754: снятие реакции — событие в append-only журнале.
      await recordReactionEvent({
        messageId,
        chatId: message.chatId,
        userId,
        emoji,
        action: 'remove',
      });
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

  // Тик. 1797603513: единый guard — messages.moderate по chat_admin_permissions.
  if (!(await hasChatPermission(message.chatId, userId, 'messages.moderate'))) {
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
    select: { chatId: true, senderId: true, deleted: true },
  });

  if (!message) {
    throw new Error('Сообщение не найдено');
  }

  await assertChatMember(userId, message.chatId);

  // Тик. 1798401124: правки удалённого сообщения раскрывают оригинал текста —
  // видеть их может только автор/owner/admin (модель А, вопрос 24).
  if (message.deleted && !(await canManageDeletedMessage(userId, message))) {
    return [];
  }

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
