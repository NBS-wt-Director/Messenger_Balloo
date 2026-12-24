import { PrismaClient } from '@prisma/client';
import { createHash } from 'crypto';
import { ensureMutualContacts } from './userService';
import { roomManager } from '../ws/room-manager';
import { copyGlobalReactionsToChat, hasChatPermission } from './reactionService';
import { serializeWsMessage, WsOutgoingMessage } from '../ws/types';

const prisma = new PrismaClient();

// Решения владельца 23.12.2026 по группам (тик. 1798026591):
//   ответ 2 — лимиты участников отключены; при > 10 000 участников
//             предупреждаем, что по закону требуется передавать данные;
//   ответ 6 — только slug-ссылки-приглашения;
//   ответ 14 — правила группы не длиннее 5000 символов.
export const GROUP_MEMBER_WARNING_THRESHOLD = 10000;
export const GROUP_MEMBER_WARNING_TEXT =
  'В группе более 10 000 участников: по закону требуется передавать данные о группе. ' +
  'В MVP2 передача выполняется автоматически (с верификацией через Госуслуги).';
export const RULES_MAX_LENGTH = 5000;
export const INVITE_TTL_TYPES = ['permanent', 'timed', 'onetime'] as const;
export const INVITE_TIMED_MIN_DAYS = 1;
export const INVITE_TIMED_MAX_DAYS = 90;
const INVITE_SLUG_RE = /^[a-z0-9][a-z0-9-]{2,19}$/;

/** Предупреждение о пороге 10 000 участников (ответ 2) или null. */
export const getGroupMemberWarning = (memberCount: number): string | null =>
  memberCount > GROUP_MEMBER_WARNING_THRESHOLD ? GROUP_MEMBER_WARNING_TEXT : null;

/**
 * Рассылка WS-события группы (ответ 10: события `group:*`).
 * broadcastToRoom — участникам, уже подписанным на комнату чата;
 * directUserIds — адресно (например, создателю, который ещё не в комнате).
 */
export const emitGroupEvent = (
  chatId: string,
  payload: WsOutgoingMessage,
  directUserIds: string[] = []
): void => {
  try {
    const serialized = serializeWsMessage(payload);
    roomManager.broadcastToRoom(chatId, serialized);
    for (const userId of directUserIds) {
      roomManager.sendToUser(userId, serialized);
    }
  } catch (err) {
    console.warn('[chats] emitGroupEvent failed:', err);
  }
};

const generateInviteCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

const generateUniqueInviteCode = async (): Promise<string> => {
  let code = generateInviteCode();
  let exists = true;
  while (exists) {
    const existing = await prisma.chat.findFirst({ where: { inviteCode: code } });
    if (!existing) {
      exists = false;
    } else {
      code = generateInviteCode();
    }
  }
  return code;
};

const getUserRoleInChat = async (userId: string, chatId: string): Promise<string | null> => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  return membership?.role ?? null;
};

const canDeleteChat = (role: string): boolean => {
  return role === 'owner';
};

// Тик. 1797603513: единый guard действий в чате — по chat_admin_permissions
// (hasChatPermission), а не по грубому списку ролей. Owner проходит всегда;
// admin/moderator — по дефолтному набору роли или явной записи прав.
// Глобальный админ (admin_permissions) здесь НЕ проходит: он не участник чата.

interface CreateChatInput {
  type: 'group' | 'channel' | 'direct';
  name?: string;
  description?: string;
  avatarUrl?: string;
  memberIds?: string[];
}

/**
 * Chat «Заметки» — self-chat (type=direct, единственный участник = пользователь).
 * Идемпотентен: повторный вызов возвращает существующий чат.
 */
export const getOrCreateNotesChat = async (userId: string) => {
  const now = BigInt(Math.floor(Date.now() / 1000));

  const existing = await prisma.chat.findFirst({
    where: {
      type: 'direct',
      name: '📝 Заметки',
      members: { some: { userId } },
    },
    include: { members: true },
  });

  if (existing) {
    return {
      id: existing.id,
      type: existing.type,
      name: existing.name,
      avatarUrl: existing.avatarUrl,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt,
      memberCount: existing.members.length,
    };
  }

  const chat = await prisma.chat.create({
    data: {
      type: 'direct',
      name: '📝 Заметки',
      createdAt: now,
      updatedAt: now,
      members: {
        create: {
          userId,
          role: 'owner',
          joinedAt: now,
          lastRead: now,
          unread: 0,
          pinned: true,
          muted: false,
        },
      },
    },
    include: { members: true },
  });

  return {
    id: chat.id,
    type: chat.type,
    name: chat.name,
    avatarUrl: chat.avatarUrl,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    memberCount: chat.members.length,
  };
};

export const createChat = async (ownerId: string, input: CreateChatInput) => {
  const now = BigInt(Math.floor(Date.now() / 1000));

  // Личный чат (тик. 1795369072): find-or-create между ownerId и единственным
  // собеседником — идемпотентен, повторный вызов отдаёт тот же чат. Паттерн
  // взят из callService.ts (там direct-чат создаётся при звонке).
  if (input.type === 'direct') {
    const peerId = input.memberIds?.[0];

    // Self-chat → notes chat (чат с самим собой)
    if (peerId === ownerId) {
      return getOrCreateNotesChat(ownerId);
    }

    if (!peerId) {
      throw new Error('Для личного чата нужен ровно один собеседник');
    }

    // Ищем именно чат между этими двумя: `every` не годится — для чата с 0
    // участников (сирота после уборки) условие истинно vacuously и клиент
    // попадал в чат без membership (404/403). Требуем обоих участников и ровно 2.
    const existing = await prisma.chat.findFirst({
      where: {
        type: 'direct',
        AND: [
          { members: { some: { userId: ownerId } } },
          { members: { some: { userId: peerId } } },
        ],
      },
      include: { members: true },
    });

    if (existing && existing.members.length === 2) {
      await ensureMutualContacts(ownerId, peerId);
      return {
        id: existing.id,
        type: existing.type,
        name: existing.name,
        avatarUrl: existing.avatarUrl,
        inviteCode: existing.inviteCode,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
        memberCount: existing.members.length,
      };
    }

    const chat = await prisma.chat.create({
      data: {
        type: 'direct',
        createdAt: now,
        updatedAt: now,
        members: {
          create: [
            { userId: ownerId, role: 'member', joinedAt: now, lastRead: now, unread: 0, pinned: false, muted: false },
            { userId: peerId, role: 'member', joinedAt: now, lastRead: now, unread: 0, pinned: false, muted: false },
          ],
        },
      },
      include: { members: true },
    });

    // Автосоздание контактов (тик. 1795270823): начавшие переписку становятся
    // контактами друг друга.
    await ensureMutualContacts(ownerId, peerId);

    return {
      id: chat.id,
      type: chat.type,
      name: chat.name,
      avatarUrl: chat.avatarUrl,
      inviteCode: chat.inviteCode,
      createdAt: chat.createdAt,
      updatedAt: chat.updatedAt,
      memberCount: chat.members.length,
    };
  }

  const inviteCode = await generateUniqueInviteCode();

  const chat = await prisma.chat.create({
    data: {
      type: input.type === 'group' ? 'group' : 'channel',
      name: input.name,
      // Тик. 1796379696 S1: контроллер принимает description и передаёт его
      // сюда, но в create поле не попадало — правая панель группы оставалась
      // без описания, даже если пользователь его задал.
      description: input.description || null,
      avatarUrl: input.avatarUrl || null,
      inviteCode,
      createdAt: now,
      updatedAt: now,
      members: {
        create: {
          userId: ownerId,
          role: 'owner',
          joinedAt: now,
          lastRead: now,
          unread: 0,
          pinned: false,
          muted: false,
        },
      },
      settings: {
        create: {
          allowMessages: true,
          allowMedia: true,
          allowPolls: true,
          allowStories: false,
          requiredApprove: false,
        },
      },
    },
    include: {
      members: true,
      settings: true,
    },
  });

  if (input.memberIds && input.type === 'group') {
    const memberData = input.memberIds.map((userId) => ({
      userId,
      chatId: chat.id,
      role: 'member',
      joinedAt: now,
      lastRead: now,
      unread: 0,
      pinned: false,
      muted: false,
    }));

    await prisma.userChat.createMany({
      data: memberData,
      skipDuplicates: true,
    });
  }

  // Тик. 1797324754 (решение п.3): набор реакций чата — копия глобального
  // при создании группы/канала; дальше чат может менять его у себя.
  await copyGlobalReactionsToChat(chat.id);

  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 10): WS-событие группы.
  emitGroupEvent(
    chat.id,
    {
      type: 'group:created',
      chatId: chat.id,
      name: chat.name ?? '',
      createdBy: ownerId,
      timestamp: Date.now(),
    },
    [ownerId]
  );

  return {
    id: chat.id,
    type: chat.type,
    name: chat.name,
    avatarUrl: chat.avatarUrl,
    inviteCode: chat.inviteCode,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    memberCount: chat.members.length,
  };
};

interface GetChatsInput {
  userId: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  search?: string;
}

export const getChats = async ({ userId, page = 1, limit = 20, sortBy = 'lastMessage', search }: GetChatsInput) => {
  const skip = (page - 1) * limit;

  // Сначала получаем все чаты пользователя
  const memberships = await prisma.userChat.findMany({
    where: { userId },
    include: {
      chat: {
        include: {
          settings: true,
          // memberIds нужны клиенту, чтобы прятать контакты с уже открытым
          // чатом, и чтобы определить собеседника direct-чата (тик. 1795369072).
          members: { select: { userId: true } },
          _count: {
            select: { members: true },
          },
          // Тикет 1795560003: клиент показывает последнее сообщение в sidebar.
          // Берём одно самое свежее + автора + вложения (для превью фото/голоса).
          messages: {
            take: 1,
            orderBy: { createdAt: 'desc' },
            include: {
              sender: {
                select: { id: true, username: true, displayName: true, avatarUrl: true },
              },
              attachments: {
                select: {
                  id: true,
                  type: true,
                  url: true,
                  thumbnail: true,
                  name: true,
                  size: true,
                  width: true,
                  height: true,
                  duration: true,
                },
              },
            },
          },
        },
      },
    },
    orderBy: { joinedAt: 'desc' },
    skip,
    take: limit + 1,
  });

  // Фильтруем по поиску на уровне приложения
  let filtered = memberships;
  if (search && typeof search === 'string' && search.trim().length > 0) {
    const searchTrimmed = search.trim().toLowerCase();
    filtered = memberships.filter((m) => {
      const chat = m.chat;
      return chat.name && chat.name.toLowerCase().includes(searchTrimmed);
    });
  }

  let chats = filtered.map((m) => {
    const chat = m.chat;
    const lastMsg = chat.messages[0] ?? null;
    return {
      id: chat.id,
      type: chat.type,
      name: chat.name || '',
      // Тик. 1796379696 S2: правая панель (ChatInfoPanel) читает chat.description
      // из стора — без этого поля в getChats описание группы не показано никогда.
      description: chat.description ?? null,
      // Тик. 1798026591 (решение 13): вкладка «Группы» контактов показывает
      // обычные группы, не СМИ/каналы — клиенту нужен groupType для фильтра.
      groupType: chat.groupType ?? null,
      avatarUrl: chat.avatarUrl,
      role: m.role,
      pinned: m.pinned,
      muted: m.muted,
      unread: Number(m.unread),
      // Тикет 1795560003: клиент (ChatList/ChatViewScreen) читает unreadCount,
      // а не unread. Оставляем оба для совместимости со старыми клиентами.
      unreadCount: Number(m.unread),
      lastRead: m.lastRead,
      // Тикет 1795560003: превью последнего сообщения для sidebar.
      // null когда сообщений нет — клиент покажет «Нет сообщений».
      lastMessage: lastMsg
        ? {
            id: lastMsg.id,
            type: lastMsg.type,
            content: lastMsg.content,
            createdAt: Number(lastMsg.createdAt),
            sender: {
              id: lastMsg.sender.id,
              username: lastMsg.sender.username,
              displayName: lastMsg.sender.displayName,
              avatarUrl: lastMsg.sender.avatarUrl,
            },
            attachments: lastMsg.attachments.map((a) => ({
              id: a.id,
              type: a.type,
              url: a.url,
              thumbnail: a.thumbnail,
              name: a.name,
              size: Number(a.size ?? 0),
              width: a.width,
              height: a.height,
              duration: a.duration,
            })),
          }
        : null,
      inviteCode: chat.inviteCode,
      memberCount: chat._count.members,
      memberIds: chat.members.map((mm) => mm.userId),
      peer: null as null | {
        id: string;
        username: string | null;
        displayName: string | null;
        avatarUrl: string | null;
      },
      settings: chat.settings
        ? {
            allowMessages: chat.settings.allowMessages,
            allowMedia: chat.settings.allowMedia,
            allowPolls: chat.settings.allowPolls,
            allowStories: chat.settings.allowStories,
            requiredApprove: chat.settings.requiredApprove,
          }
        : null,
    };
  });

  // Собеседник для direct-чатов (тик. 1795369072): клиент показывает его имя
  // вместо пустого chat.name. Один запрос на все direct-чаты.
  const peerIds = [
    ...new Set(
      chats
        .filter((c) => c.type === 'direct')
        .flatMap((c) => c.memberIds.filter((id) => id !== userId))
    ),
  ];
  if (peerIds.length > 0) {
    const peers = await prisma.user.findMany({
      where: { id: { in: peerIds } },
      select: { id: true, username: true, displayName: true, avatarUrl: true },
    });
    const byId = new Map(peers.map((p) => [p.id, p]));
    chats = chats.map((c) => {
      if (c.type !== 'direct') return c;
      const peerId = c.memberIds.find((id) => id !== userId);
      const peer = peerId ? byId.get(peerId) ?? null : null;
      // Тикет 1795560001: presence собеседника direct-чата из roomManager.
      const withPresence = peer
        ? { ...peer, online: roomManager.isUserOnline(peer.id) }
        : null;
      return { ...c, peer: withPresence };
    });
  }

  if (sortBy === 'name') {
    chats.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } else if (sortBy === 'unread') {
    chats.sort((a, b) => b.unread - a.unread);
  } else {
    // Тикет 1795560003: сортировка по дате последнего сообщения (не по lastRead,
    // который обновляется только когда пользователь читает чат).
    chats.sort((a, b) => (b.lastMessage?.createdAt ?? 0) - (a.lastMessage?.createdAt ?? 0));
  }

  chats.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));

  const hasMore = chats.length > limit;
  if (hasMore) {
    chats = chats.slice(0, limit);
  }

  // Total count для пагинации
  let totalCount = filtered.length;
  if (filtered.length > limit) {
    // Если есть больше элементов, чем limit, значит есть ещё страницы
    const allCount = await prisma.userChat.count({ where: { userId } });
    totalCount = allCount;
  }

  return {
    chats,
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages: Math.ceil(totalCount / limit),
      hasNext: page * limit < totalCount,
      hasPrev: page > 1,
    },
  };
};

export const getChatInfo = async (
  chatId: string,
  userId: string,
  membersLimit?: number,
  membersOffset?: number,
) => {
  // Тик. 1796379696 S1: правая панель показывает участников постранично
  // (требование 4: «если больше 20 → догрузка по 20»). Без параметров
  // выборка остаётся полной — старые клиенты (chatStore.addChat) не ломаются.
  const take = membersLimit && membersLimit > 0 ? membersLimit : undefined;
  const skip = membersOffset && membersOffset > 0 ? membersOffset : 0;

  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
    include: {
      settings: true,
      members: {
        orderBy: { joinedAt: 'asc' },
        ...(take ? { take, skip } : {}),
        include: {
          user: {
            select: {
              id: true,
              username: true,
              // Тик. 1796379696 S1: панель показывает имя, а не только @логин;
              // status нужен для «в сети / не в сети» наравне с presence.
              displayName: true,
              avatarUrl: true,
              status: true,
            },
          },
        },
      },
      _count: {
        select: { members: true },
      },
      // Тикет 1795560003: превью последнего сообщения — для addChat в сторе,
      // когда клиент открывает чат по прямой ссылке без загрузки getChats.
      messages: {
        take: 1,
        orderBy: { createdAt: 'desc' },
        include: {
          sender: {
            select: { id: true, username: true, displayName: true, avatarUrl: true },
          },
          attachments: {
            select: {
              id: true,
              type: true,
              url: true,
              thumbnail: true,
              name: true,
              size: true,
              width: true,
              height: true,
              duration: true,
            },
          },
        },
      },
    },
  });

  if (!chat) {
    throw new Error('Чат не найден');
  }

  // IDOR-защита (тик. «исправить-IDOR-чтение-чатов-без-auth»): чаты приватные
  // по умолчанию. Неучастнику отдаём то же 404, что и несуществующему чату, —
  // иначе any logged-in user мог перечислением id получать name/inviteCode чужих чатов.
  const userRole = await getUserRoleInChat(userId, chatId);

  if (!userRole) {
    // Тик. 1797749000 п.8: участник исключён из чата баном — отдаём причину и
    // код CHAT_BANNED, чтобы клиент показал «Вы заблокированы в этом чате»
    // с кнопкой «Обжаловать», а не голое «Чат не найден».
    const ban = await prisma.chatBan.findUnique({
      where: { chatId_userId: { chatId, userId } },
      select: { reason: true, createdAt: true },
    });
    if (ban && (ban.reason || Number(ban.createdAt) > 0)) {
      const error = new Error(
        ban.reason ? `Вы заблокированы в этом чате: ${ban.reason}` : 'Вы заблокированы в этом чате'
      ) as Error & { code?: string; chatBan?: { reason: string | null; createdAt: number } };
      error.code = 'CHAT_BANNED';
      error.chatBan = { reason: ban.reason, createdAt: Number(ban.createdAt) };
      throw error;
    }
    throw new Error('Чат не найден');
  }

  // Тикет 1795560003: счётчик непрочитанных текущего участника.
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { unread: true },
  });
  const lastMsg = chat.messages[0] ?? null;

  // Тик. 1797749000 п.7: индикатор мута в списке участников («🔇 до 12:34»).
  // Просроченные муты не отдаём — как и в chatRestrictionService.
  const nowSec = Math.floor(Date.now() / 1000);
  const muteRows = await prisma.chatMute.findMany({
    where: { chatId },
    select: { userId: true, mutedUntil: true },
  });
  const muteByUser = new Map(
    muteRows
      .filter((m) => m.mutedUntil === null || Number(m.mutedUntil) > nowSec)
      .map((m) => [m.userId, m.mutedUntil === null ? null : Number(m.mutedUntil)])
  );

  return {
    id: chat.id,
    type: chat.type,
    name: chat.name || '',
    avatarUrl: chat.avatarUrl,
    // Тик. 1796379696 S1: правая панель показывает описание чата (требование 4
    // «информация группы») — раньше description не отдавался никогда.
    description: chat.description ?? null,
    groupType: chat.groupType ?? null,
    inviteCode: chat.inviteCode,
    memberCount: chat._count.members,
    unreadCount: Number(membership?.unread ?? 0),
    lastMessage: lastMsg
      ? {
          id: lastMsg.id,
          type: lastMsg.type,
          content: lastMsg.content,
          createdAt: Number(lastMsg.createdAt),
          sender: {
            id: lastMsg.sender.id,
            username: lastMsg.sender.username,
            displayName: lastMsg.sender.displayName,
            avatarUrl: lastMsg.sender.avatarUrl,
          },
          attachments: lastMsg.attachments.map((a) => ({
            id: a.id,
            type: a.type,
            url: a.url,
            thumbnail: a.thumbnail,
            name: a.name,
            size: Number(a.size ?? 0),
            width: a.width,
            height: a.height,
            duration: a.duration,
          })),
        }
      : null,
    settings: chat.settings
      ? {
          allowMessages: chat.settings.allowMessages,
          allowMedia: chat.settings.allowMedia,
          allowPolls: chat.settings.allowPolls,
          allowStories: chat.settings.allowStories,
          requiredApprove: chat.settings.requiredApprove,
        }
      : null,
    isMember: true,
    role: userRole,
    // Тик. 1796379696 S1: есть ли ещё участники за пределами страницы —
    // клиент по этому флагу показывает/прячет кнопку «…».
    membersHasMore: take ? skip + chat.members.length < chat._count.members : false,
    members: chat.members.map((m) => ({
      id: m.user.id,
      username: m.user.username,
      displayName: m.user.displayName,
      avatarUrl: m.user.avatarUrl,
      role: m.role,
      joinedAt: m.joinedAt,
      // Тик. 1796379696 S1: активен ли аккаунт (заблокированный/удалённый
      // участник не должен выглядеть «в сети»).
      accountStatus: m.user.status,
      // Тикет 1795560001: presence собеседника direct-чата из roomManager.
      online: roomManager.isUserOnline(m.user.id),
      // Тик. 1797749000: активный мут участника (null — не в муте,
      // число — unix-секунды окончания; null внутри muted — «до снятия»).
      muted: muteByUser.has(m.user.id),
      mutedUntil: muteByUser.get(m.user.id) ?? null,
    })),
  };
};

interface UpdateChatInput {
  name?: string;
  description?: string;
  avatarUrl?: string;
}

export const updateChat = async (chatId: string, userId: string, input: UpdateChatInput) => {
  const role = await getUserRoleInChat(userId, chatId);

  if (!role) {
    throw new Error('Доступ запрещён');
  }

  // Тик. 1797603513: settings.manage вместо canEditChat(role).
  if (!(await hasChatPermission(chatId, userId, 'settings.manage'))) {
    throw new Error('Доступ запрещён: только владелец или админ');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  const updateData: Record<string, unknown> = { updatedAt: now };
  if (input.name !== undefined) updateData.name = input.name;
  // Тик. 1796379696 S2: контроллер принимает description и передаёт его сюда,
  // но в запись поле не попадало — правая панель оставалась без описания.
  if (input.description !== undefined) updateData.description = input.description;
  if (input.avatarUrl !== undefined) updateData.avatarUrl = input.avatarUrl;

  const chat = await prisma.chat.update({
    where: { id: chatId },
    data: updateData,
  });

  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 10).
  emitGroupEvent(chatId, {
    type: 'group:updated',
    chatId,
    updatedBy: userId,
    timestamp: Date.now(),
  });

  return {
    id: chat.id,
    type: chat.type,
    name: chat.name || '',
    description: chat.description ?? null,
    avatarUrl: chat.avatarUrl,
    updatedAt: chat.updatedAt,
  };
};

/**
 * Авто-удаление чата при 0 участников (решение владельца 23.12.2026,
 * тик. 1798026591, ответ 4: «при нуле пользователей автоматически»).
 */
const deleteChatIfEmpty = async (chatId: string): Promise<void> => {
  const remaining = await prisma.userChat.count({ where: { chatId } });
  if (remaining === 0) {
    await prisma.chat.delete({ where: { id: chatId } }).catch(() => {});
  }
};

export const deleteChat = async (chatId: string, userId: string) => {
  const role = await getUserRoleInChat(userId, chatId);

  if (!role) {
    throw new Error('Доступ запрещён');
  }

  if (!canDeleteChat(role)) {
    throw new Error('Доступ запрещён: только владелец может удалить чат');
  }

  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 4): создатель может
  // удалить группу, только если в ней нет других участников; при 0 участников
  // группа удаляется автоматически (deleteChatIfEmpty).
  const memberCount = await prisma.userChat.count({ where: { chatId } });
  if (memberCount > 1) {
    throw new Error('Нельзя удалить группу, пока в ней есть другие участники');
  }

  await prisma.chat.delete({
    where: { id: chatId },
  });

  return { message: 'Чат удалён' };
};

export const addMember = async (chatId: string, operatorId: string, memberId: string) => {
  const role = await getUserRoleInChat(operatorId, chatId);

  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }

  // Тик. 1797603513: единый guard — members.manage по chat_admin_permissions.
  if (!(await hasChatPermission(chatId, operatorId, 'members.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }

  const member = await prisma.user.findUnique({ where: { id: memberId } });
  if (!member) {
    throw new Error('Пользователь не найден');
  }

  const existing = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId: memberId, chatId } },
  });

  if (existing) {
    throw new Error('Пользователь уже является участником');
  }

  const chatBan = await prisma.chatBan.findUnique({
    where: { chatId_userId: { chatId, userId: memberId } },
  });

  if (chatBan) {
    throw new Error('Пользователь заблокирован в этом чате');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  await prisma.userChat.create({
    data: {
      userId: memberId,
      chatId,
      role: 'member',
      joinedAt: now,
      lastRead: now,
      unread: 0,
      pinned: false,
      muted: false,
    },
  });

  // Решение владельца 23.12.2026 (тик. 1798026591): ответ 10 — WS-событие;
  // ответ 2 — предупреждение при > 10 000 участников (лимит отключён).
  emitGroupEvent(chatId, {
    type: 'group:member_joined',
    chatId,
    userId: memberId,
    role: 'member',
    timestamp: Date.now(),
  });

  const memberCount = await prisma.userChat.count({ where: { chatId } });
  const warning = getGroupMemberWarning(memberCount);

  return warning ? { message: 'Участник добавлен', warning } : { message: 'Участник добавлен' };
};

export const removeMember = async (chatId: string, operatorId: string, memberId: string) => {
  const operatorRole = await getUserRoleInChat(operatorId, chatId);

  if (!operatorRole) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }

  // Тик. 1797603513: единый guard — members.manage по chat_admin_permissions.
  if (!(await hasChatPermission(chatId, operatorId, 'members.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }

  if (operatorId === memberId) {
    throw new Error('Используйте leaveChat для выхода из чата');
  }

  const memberRole = await getUserRoleInChat(memberId, chatId);

  if (memberRole === 'owner') {
    throw new Error('Нельзя удалить владельца чата');
  }

  if (operatorRole === 'moderator' && (memberRole === 'admin' || memberRole === 'owner')) {
    throw new Error('Модератор не может удалять администраторов');
  }

  const existing = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId: memberId, chatId } },
  });

  if (!existing) {
    throw new Error('Пользователь не является участником чата');
  }

  await prisma.userChat.delete({
    where: { userId_chatId: { userId: memberId, chatId } },
  });

  // Ответ 4: при 0 участников группа удаляется автоматически.
  await deleteChatIfEmpty(chatId);

  return { message: 'Участник удалён' };
};

export const joinByInvite = async (chatId: string, userId: string) => {
  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
    include: { settings: true },
  });

  if (!chat) {
    throw new Error('Чат не найден');
  }

  const existing = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
  });

  if (existing) {
    throw new Error('Вы уже являетесь участником этого чата');
  }

  const chatBan = await prisma.chatBan.findUnique({
    where: { chatId_userId: { chatId, userId } },
  });

  if (chatBan) {
    throw new Error('Вы заблокированы в этом чате');
  }

  const needsApproval = chat.settings?.requiredApprove ?? false;
  const now = BigInt(Math.floor(Date.now() / 1000));

  if (needsApproval) {
    // Решение владельца 23.12.2026 (тик. 1798026591, ответ 5): заявка на
    // вступление сохраняется, админ группы одобряет или отклоняет её.
    await prisma.chatJoinRequest.upsert({
      where: { chatId_userId: { chatId, userId } },
      update: { status: 'pending', comment: null, reviewedBy: null, reviewedAt: null, updatedAt: now },
      create: { chatId, userId, status: 'pending', createdAt: now, updatedAt: now },
    });
    return {
      message: 'Заявка на вступление отправлена. Ожидает одобрения администратора.',
      needsApproval: true,
    };
  }

  if (chat.type === 'direct') {
    throw new Error('В личных чатах нет invite links');
  }

  await prisma.userChat.create({
    data: {
      userId,
      chatId,
      role: 'member',
      joinedAt: now,
      lastRead: now,
      unread: 0,
      pinned: false,
      muted: false,
    },
  });

  emitGroupEvent(chatId, {
    type: 'group:member_joined',
    chatId,
    userId,
    role: 'member',
    timestamp: Date.now(),
  });

  const memberCount = await prisma.userChat.count({ where: { chatId } });
  const warning = getGroupMemberWarning(memberCount);

  return warning
    ? { message: 'Вы присоединились к чату', warning }
    : { message: 'Вы присоединились к чату' };
};

interface CreateInviteLinkInput {
  maxUses?: number | null;
  expiresAt?: number | null;
  /** «Добавлять приглашённых в контакты создателя» (тик. 1796646000 J2). */
  addToContacts?: boolean;
  /** Решение владельца 23.12.2026 (тик. 1798026591, ответ 6): 3 типа срока. */
  ttlType?: string;
  /** Для ttlType = timed: 1–90 дней. */
  durationDays?: number;
  /** Slug-ссылка /join/<slug> (только slug, ответ 6). */
  slug?: string;
}

/** Транслитерация названия в slug: латиница/цифры/дефис, 3–32 символа. */
const toSlug = (raw: string): string => {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
    й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
    у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya',
  };
  const slug = raw
    .toLowerCase()
    .split('')
    .map((ch) => (map[ch] !== undefined ? map[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);
  return slug;
};

export const createInviteLink = async (chatId: string, creatorId: string, input: CreateInviteLinkInput) => {
  const role = await getUserRoleInChat(creatorId, chatId);

  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }

  // Тик. 1797603513: единый guard — members.manage по chat_admin_permissions.
  if (!(await hasChatPermission(chatId, creatorId, 'members.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }

  const chat = await prisma.chat.findUnique({ where: { id: chatId } });

  if (!chat) {
    throw new Error('Чат не найден');
  }

  if (chat.type === 'direct') {
    throw new Error('В личных чатах нет invite links');
  }

  const nowSec = Math.floor(Date.now() / 1000);

  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 6): 3 типа срока.
  const ttlType = input.ttlType ?? 'permanent';
  if (!(INVITE_TTL_TYPES as readonly string[]).includes(ttlType)) {
    throw new Error(`ttlType должен быть: ${INVITE_TTL_TYPES.join(', ')}`);
  }

  let expiresAt: number | null = input.expiresAt ?? null;
  let maxUses: number | null = input.maxUses ?? null;

  if (ttlType === 'timed') {
    const days = input.durationDays ?? 7;
    if (!Number.isInteger(days) || days < INVITE_TIMED_MIN_DAYS || days > INVITE_TIMED_MAX_DAYS) {
      throw new Error(
        `durationDays должен быть целым числом от ${INVITE_TIMED_MIN_DAYS} до ${INVITE_TIMED_MAX_DAYS}`
      );
    }
    expiresAt = nowSec + days * 86400;
  } else if (ttlType === 'onetime') {
    maxUses = 1;
  } else {
    expiresAt = null;
    maxUses = null;
  }

  // Slug-ссылка (ответ 6: только slug-ссылки, /join/<slug>).
  let code: string;
  if (input.slug !== undefined && input.slug !== '') {
    const slug = String(input.slug).trim().toLowerCase();
    if (!INVITE_SLUG_RE.test(slug)) {
      throw new Error('slug должен быть 3–20 символов: латиница, цифры и дефис');
    }
    code = slug;
  } else if (chat.slug) {
    code = chat.slug;
  } else {
    const base = toSlug(chat.name ?? '');
    code = base.length >= 3 ? base : `group-${chat.id.toLowerCase().slice(0, 8)}`;
  }

  // Уникальность slug: вход по ссылке ищет InviteLink по коду глобально
  // (`findFirst({ where: { code } })`), поэтому код обязан быть уникальным
  // среди ВСЕХ чатов, а не только в пределах своего (иначе два чата с
  // одинаковым названием получат общую ссылку). InviteLink.code — VarChar(20).
  const findGlobal = (value: string) => prisma.inviteLink.findFirst({ where: { code: value } });
  const explicitSlug = input.slug !== undefined && input.slug !== '';
  if (await findGlobal(code)) {
    if (explicitSlug) {
      throw new Error('Такая ссылка уже существует');
    }
    const base = code.slice(0, 15);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = `${base}-${Math.floor(Math.random() * 9000 + 1000)}`;
      if (!(await findGlobal(candidate))) {
        code = candidate;
        break;
      }
    }
    if (await findGlobal(code)) {
      // Крайний случай: 5 попыток не дали свободный суффикс — короткий код.
      code = `g${Math.floor(Math.random() * 1e9).toString(36)}`.slice(0, 12);
    }
  }

  const inviteLink = await prisma.inviteLink.create({
    data: {
      chatId,
      creatorId,
      code,
      maxUses,
      expiresAt,
      usedCount: 0,
      ttlType,
      // Тик. 1796646000 J2: флаг «в контакты» должен сохраняться и для ссылок
      // из панели чата/настроек группы, а не только для /invites.
      addToContacts: input.addToContacts ?? false,
      createdAt: BigInt(nowSec),
    },
  });

  return {
    id: inviteLink.id,
    chatId: inviteLink.chatId,
    code: inviteLink.code,
    url: `https://balloo.su/join/${inviteLink.code}`,
    maxUses: inviteLink.maxUses,
    expiresAt: inviteLink.expiresAt,
    usedCount: inviteLink.usedCount,
    ttlType: inviteLink.ttlType,
    addToContacts: inviteLink.addToContacts,
    createdAt: inviteLink.createdAt,
  };
};

/**
 * Mute чата для текущего пользователя (тик. 1796458062 C4, решение Q8).
 * Пишет UserChat.muted — своему участнику, роль не требуется. Mute гасит
 * уведомления, но не право писать.
 */
export const setChatMuted = async (chatId: string, userId: string, muted: boolean) => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { id: true },
  });

  if (!membership) {
    throw new Error('Вы не являетесь участником этого чата');
  }

  await prisma.userChat.update({
    where: { userId_chatId: { userId, chatId } },
    data: { muted },
  });

  return { chatId, muted };
};

export const leaveChat = async (chatId: string, userId: string) => {
  const role = await getUserRoleInChat(userId, chatId);

  if (!role) {
    throw new Error('Вы не являетесь участником этого чата');
  }

  if (role === 'owner') {
    throw new Error('Владелец не может выйти из чата. Сначала передайте права другому участнику.');
  }

  await prisma.userChat.delete({
    where: { userId_chatId: { userId, chatId } },
  });

  // Ответ 4: при 0 участников группа удаляется автоматически.
  await deleteChatIfEmpty(chatId);

  return { message: 'Вы вышли из чата' };
};

// ============================================================
// Настройки чата/канала (тик. 1796458062 G2)
// ============================================================

/**
 * Значения по умолчанию для чатов, у которых строки ChatSettings нет вовсе
 * (таких большинство: до этого тикета таблица не читалась нигде, кроме
 * проверки allowMessages в ws/handlers и allowForward при пересылке).
 */
export const CHAT_SETTINGS_DEFAULTS = {
  allowMessages: true,
  allowMedia: true,
  allowPolls: true,
  allowStories: false,
  requiredApprove: false,
  requireRules: false,
  rulesText: null as string | null,
  whoCanWrite: 'all',
  editPosts: '24h',
  allowForward: true,
  hideSubscribers: false,
  enableDiscussion: false,
  // Групповые звонки (тик. 1797603508, решения 37.2/37.3 от 19.12.2026).
  whoCanStartCall: 'admins',
  callVisibility: 'initiator_admins',
  // PDF-экспорт (тик. 1798026591, решение 32.2 от 23.12.2026): по умолчанию —
  // все члены группы; настройкой ограничивается модераторами.
  exportAccess: 'all',
};

const WHO_CAN_WRITE = ['admin', 'admin_moderators', 'all'];
const EDIT_POSTS = ['24h', 'forever', 'never'];
const WHO_CAN_START_CALL = ['admins', 'all'];
const CALL_VISIBILITY = ['initiator_admins', 'self_only', 'all'];
export const EXPORT_ACCESS = ['all', 'mods'];

export interface ChatSettingsPatch {
  allowMessages?: boolean;
  allowMedia?: boolean;
  allowPolls?: boolean;
  allowStories?: boolean;
  requiredApprove?: boolean;
  requireRules?: boolean;
  rulesText?: string | null;
  whoCanWrite?: string;
  editPosts?: string;
  allowForward?: boolean;
  hideSubscribers?: boolean;
  enableDiscussion?: boolean;
  whoCanStartCall?: string;
  callVisibility?: string;
  exportAccess?: string;
}

/**
 * Настройки чата: читать может любой участник, менять — owner/admin
 * (та же проверка роли, что у updateChat/updateMemberRole).
 */
export const getChatSettings = async (chatId: string, userId: string) => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) throw new Error('Чат не найден');

  const row = await prisma.chatSettings.findUnique({ where: { chatId } });
  return {
    settings: {
      ...CHAT_SETTINGS_DEFAULTS,
      ...(row
        ? {
            allowMessages: row.allowMessages,
            allowMedia: row.allowMedia,
            allowPolls: row.allowPolls,
            allowStories: row.allowStories,
            requiredApprove: row.requiredApprove,
            requireRules: row.requireRules,
            rulesText: row.rulesText,
            whoCanWrite: row.whoCanWrite ?? CHAT_SETTINGS_DEFAULTS.whoCanWrite,
            editPosts: row.editPosts ?? CHAT_SETTINGS_DEFAULTS.editPosts,
            allowForward: row.allowForward,
            hideSubscribers: row.hideSubscribers,
            enableDiscussion: row.enableDiscussion,
            whoCanStartCall: row.whoCanStartCall ?? CHAT_SETTINGS_DEFAULTS.whoCanStartCall,
            callVisibility: row.callVisibility ?? CHAT_SETTINGS_DEFAULTS.callVisibility,
            exportAccess: row.exportAccess ?? CHAT_SETTINGS_DEFAULTS.exportAccess,
          }
        : {}),
    },
    role,
  };
};

/** Partial-merge: обновляются только присланные поля. */
export const updateChatSettings = async (
  chatId: string,
  userId: string,
  patch: ChatSettingsPatch
) => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) throw new Error('Чат не найден');
  // Тик. 1797603513: единый guard — settings.manage по chat_admin_permissions.
  if (!(await hasChatPermission(chatId, userId, 'settings.manage'))) {
    throw new Error('Только владелец или админ может менять настройки');
  }

  if (patch.whoCanWrite !== undefined && !WHO_CAN_WRITE.includes(patch.whoCanWrite)) {
    throw new Error(`whoCanWrite должен быть: ${WHO_CAN_WRITE.join(', ')}`);
  }
  if (patch.editPosts !== undefined && !EDIT_POSTS.includes(patch.editPosts)) {
    throw new Error(`editPosts должен быть: ${EDIT_POSTS.join(', ')}`);
  }
  if (patch.whoCanStartCall !== undefined && !WHO_CAN_START_CALL.includes(patch.whoCanStartCall)) {
    throw new Error(`whoCanStartCall должен быть: ${WHO_CAN_START_CALL.join(', ')}`);
  }
  if (patch.callVisibility !== undefined && !CALL_VISIBILITY.includes(patch.callVisibility)) {
    throw new Error(`callVisibility должен быть: ${CALL_VISIBILITY.join(', ')}`);
  }
  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 32.2): кто может PDF-экспорт.
  if (patch.exportAccess !== undefined && !EXPORT_ACCESS.includes(patch.exportAccess)) {
    throw new Error(`exportAccess должен быть: ${EXPORT_ACCESS.join(', ')}`);
  }
  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 14): правила — до 5000.
  if (
    patch.rulesText !== undefined &&
    patch.rulesText !== null &&
    patch.rulesText.length > RULES_MAX_LENGTH
  ) {
    throw new Error(`rulesText должен быть не длиннее ${RULES_MAX_LENGTH} символов`);
  }

  const data = {
    ...(patch.allowMessages !== undefined && { allowMessages: patch.allowMessages }),
    ...(patch.allowMedia !== undefined && { allowMedia: patch.allowMedia }),
    ...(patch.allowPolls !== undefined && { allowPolls: patch.allowPolls }),
    ...(patch.allowStories !== undefined && { allowStories: patch.allowStories }),
    ...(patch.requiredApprove !== undefined && { requiredApprove: patch.requiredApprove }),
    ...(patch.requireRules !== undefined && { requireRules: patch.requireRules }),
    ...(patch.rulesText !== undefined && { rulesText: patch.rulesText }),
    ...(patch.whoCanWrite !== undefined && { whoCanWrite: patch.whoCanWrite }),
    ...(patch.editPosts !== undefined && { editPosts: patch.editPosts }),
    ...(patch.allowForward !== undefined && { allowForward: patch.allowForward }),
    ...(patch.hideSubscribers !== undefined && { hideSubscribers: patch.hideSubscribers }),
    ...(patch.enableDiscussion !== undefined && { enableDiscussion: patch.enableDiscussion }),
    ...(patch.whoCanStartCall !== undefined && { whoCanStartCall: patch.whoCanStartCall }),
    ...(patch.callVisibility !== undefined && { callVisibility: patch.callVisibility }),
    ...(patch.exportAccess !== undefined && { exportAccess: patch.exportAccess }),
  };

  // У ChatSettings нет createdAt/updatedAt (в отличие от большинства моделей) —
  // upsert пишет только сами поля настроек.
  await prisma.chatSettings.upsert({
    where: { chatId },
    update: data,
    create: { chatId, ...data },
  });

  return getChatSettings(chatId, userId);
};

// ============================================================
// Заявки на вступление в группу (решение владельца 23.12.2026,
// тик. 1798026591, ответ 5: «инвайты + заявки сходу»).
// ============================================================

export const createJoinRequest = async (chatId: string, userId: string, comment?: string) => {
  const chat = await prisma.chat.findUnique({ where: { id: chatId } });

  if (!chat) {
    throw new Error('Чат не найден');
  }

  if (chat.type === 'direct') {
    throw new Error('В личных чатах нет заявок на вступление');
  }

  const existing = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
  });

  if (existing) {
    throw new Error('Вы уже являетесь участником этого чата');
  }

  const chatBan = await prisma.chatBan.findUnique({
    where: { chatId_userId: { chatId, userId } },
  });

  if (chatBan) {
    throw new Error('Вы заблокированы в этом чате');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  const request = await prisma.chatJoinRequest.upsert({
    where: { chatId_userId: { chatId, userId } },
    update: { status: 'pending', comment: comment ?? null, reviewedBy: null, reviewedAt: null, updatedAt: now },
    create: { chatId, userId, status: 'pending', comment: comment ?? null, createdAt: now, updatedAt: now },
  });

  return {
    id: request.id,
    chatId: request.chatId,
    userId: request.userId,
    status: request.status,
    comment: request.comment,
    createdAt: request.createdAt,
  };
};

export const listJoinRequests = async (chatId: string, operatorId: string) => {
  const role = await getUserRoleInChat(operatorId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!(await hasChatPermission(chatId, operatorId, 'members.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }

  const rows = await prisma.chatJoinRequest.findMany({
    where: { chatId, status: 'pending' },
    orderBy: { createdAt: 'asc' },
    include: {
      user: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    chatId: r.chatId,
    userId: r.userId,
    status: r.status,
    comment: r.comment,
    createdAt: r.createdAt,
    user: r.user,
  }));
};

export const approveJoinRequest = async (chatId: string, requestId: string, operatorId: string) => {
  const role = await getUserRoleInChat(operatorId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!(await hasChatPermission(chatId, operatorId, 'members.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }

  const request = await prisma.chatJoinRequest.findFirst({
    where: { id: requestId, chatId },
  });

  if (!request) {
    throw new Error('Заявка не найдена');
  }
  if (request.status !== 'pending') {
    throw new Error('Заявка уже рассмотрена');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  await prisma.userChat.upsert({
    where: { userId_chatId: { userId: request.userId, chatId } },
    update: {},
    create: {
      userId: request.userId,
      chatId,
      role: 'member',
      joinedAt: now,
      lastRead: now,
      unread: 0,
      pinned: false,
      muted: false,
    },
  });

  const updated = await prisma.chatJoinRequest.update({
    where: { id: request.id },
    data: { status: 'approved', reviewedBy: operatorId, reviewedAt: now, updatedAt: now },
  });

  emitGroupEvent(chatId, {
    type: 'group:member_joined',
    chatId,
    userId: request.userId,
    role: 'member',
    timestamp: Date.now(),
  });

  return {
    id: updated.id,
    chatId: updated.chatId,
    userId: updated.userId,
    status: updated.status,
    reviewedBy: updated.reviewedBy,
    reviewedAt: updated.reviewedAt,
  };
};

export const rejectJoinRequest = async (
  chatId: string,
  requestId: string,
  operatorId: string,
  comment?: string
) => {
  const role = await getUserRoleInChat(operatorId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!(await hasChatPermission(chatId, operatorId, 'members.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }

  const request = await prisma.chatJoinRequest.findFirst({
    where: { id: requestId, chatId },
  });

  if (!request) {
    throw new Error('Заявка не найдена');
  }
  if (request.status !== 'pending') {
    throw new Error('Заявка уже рассмотрена');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  const updated = await prisma.chatJoinRequest.update({
    where: { id: request.id },
    data: {
      status: 'rejected',
      comment: comment ?? request.comment,
      reviewedBy: operatorId,
      reviewedAt: now,
      updatedAt: now,
    },
  });

  return {
    id: updated.id,
    chatId: updated.chatId,
    userId: updated.userId,
    status: updated.status,
    comment: updated.comment,
    reviewedBy: updated.reviewedBy,
    reviewedAt: updated.reviewedAt,
  };
};

// ============================================================
// Правила группы: факт ознакомления (решение владельца 23.12.2026,
// тик. 1798026591, ответ 14: «факт ознакомления хранить»).
// ============================================================

export const acceptChatRules = async (chatId: string, userId: string) => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { id: true },
  });

  if (!membership) {
    throw new Error('Вы не являетесь участником этого чата');
  }

  const settings = await prisma.chatSettings.findUnique({ where: { chatId } });

  if (!settings?.rulesText) {
    throw new Error('У группы нет правил');
  }

  const rulesHash = createHash('sha256').update(settings.rulesText).digest('hex');
  const now = BigInt(Math.floor(Date.now() / 1000));

  await prisma.chatRulesAcceptance.upsert({
    where: { chatId_userId: { chatId, userId } },
    update: { acceptedAt: now, rulesHash },
    create: { chatId, userId, acceptedAt: now, rulesHash },
  });

  return { accepted: true, acceptedAt: now, rulesHash };
};

export const listRulesAcceptances = async (chatId: string, operatorId: string) => {
  const role = await getUserRoleInChat(operatorId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!(await hasChatPermission(chatId, operatorId, 'members.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }

  const rows = await prisma.chatRulesAcceptance.findMany({
    where: { chatId },
    orderBy: { acceptedAt: 'desc' },
    include: {
      user: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
    },
  });

  return rows.map((r) => ({
    userId: r.userId,
    acceptedAt: r.acceptedAt,
    rulesHash: r.rulesHash,
    user: r.user,
  }));
};

// ============================================================
// Шаблоны сообщений группы (решение владельца 23.12.2026, ответ 9;
// тик. 1798055600). Макет-источник: mockups/balloo-su/group-settings.html,
// Tab 3 «Шаблоны сообщений» (список + статистика + CRUD-модалки).
// ============================================================

export const TEMPLATE_CATEGORIES = ['greeting', 'rules', 'info', 'custom'] as const;
export const TEMPLATE_MAX_TITLE = 120;
export const TEMPLATE_MAX_CONTENT = 4000;

const serializeTemplate = (t: {
  id: string;
  chatId: string;
  title: string;
  category: string;
  content: string;
  usageCount: number;
  createdBy: string | null;
  createdAt: bigint;
  updatedAt: bigint;
}) => ({
  id: t.id,
  chatId: t.chatId,
  title: t.title,
  category: t.category,
  content: t.content,
  usageCount: t.usageCount,
  createdBy: t.createdBy,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
});

/** Права на шаблоны: owner/admin/moderator (явное право тоже считается). */
const assertCanManageTemplates = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  const isModRole = role === 'owner' || role === 'admin' || role === 'moderator';
  if (!isModRole && !(await hasChatPermission(chatId, userId, 'settings.manage'))) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }
};

const assertTemplateInput = (title: unknown, content: unknown): { title: string; content: string } => {
  const t = String(title ?? '').trim();
  const c = String(content ?? '');
  if (!t) {
    throw new Error('Название шаблона обязательно');
  }
  if (t.length > TEMPLATE_MAX_TITLE) {
    throw new Error(`Название шаблона не длиннее ${TEMPLATE_MAX_TITLE} символов`);
  }
  if (!c.trim()) {
    throw new Error('Текст шаблона обязателен');
  }
  if (c.length > TEMPLATE_MAX_CONTENT) {
    throw new Error(`Текст шаблона не длиннее ${TEMPLATE_MAX_CONTENT} символов`);
  }
  return { title: t, content: c };
};

const normalizeTemplateCategory = (category: unknown): string => {
  const c = String(category ?? 'custom');
  return (TEMPLATE_CATEGORIES as readonly string[]).includes(c) ? c : 'custom';
};

export const listChatTemplates = async (chatId: string, userId: string) => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }

  const rows = await prisma.chatTemplate.findMany({
    where: { chatId },
    orderBy: [{ category: 'asc' }, { createdAt: 'asc' }],
  });

  return rows.map(serializeTemplate);
};

export const createChatTemplate = async (
  chatId: string,
  userId: string,
  input: { title?: unknown; category?: unknown; content?: unknown }
) => {
  await assertCanManageTemplates(chatId, userId);

  const { title, content } = assertTemplateInput(input.title, input.content);
  const now = BigInt(Math.floor(Date.now() / 1000));

  const created = await prisma.chatTemplate.create({
    data: {
      chatId,
      title,
      category: normalizeTemplateCategory(input.category),
      content,
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    },
  });

  emitGroupEvent(chatId, {
    type: 'group:template_created',
    chatId,
    templateId: created.id,
    timestamp: Date.now(),
  });

  return serializeTemplate(created);
};

export const updateChatTemplate = async (
  chatId: string,
  templateId: string,
  userId: string,
  input: { title?: unknown; category?: unknown; content?: unknown }
) => {
  await assertCanManageTemplates(chatId, userId);

  const existing = await prisma.chatTemplate.findFirst({ where: { id: templateId, chatId } });
  if (!existing) {
    throw new Error('Шаблон не найден');
  }

  const data: Record<string, unknown> = { updatedAt: BigInt(Math.floor(Date.now() / 1000)) };
  if (input.title !== undefined || input.content !== undefined) {
    const checked = assertTemplateInput(input.title ?? existing.title, input.content ?? existing.content);
    data.title = checked.title;
    data.content = checked.content;
  }
  if (input.category !== undefined) {
    data.category = normalizeTemplateCategory(input.category);
  }

  const updated = await prisma.chatTemplate.update({ where: { id: existing.id }, data });

  emitGroupEvent(chatId, {
    type: 'group:template_updated',
    chatId,
    templateId: updated.id,
    timestamp: Date.now(),
  });

  return serializeTemplate(updated);
};

export const deleteChatTemplate = async (chatId: string, templateId: string, userId: string) => {
  await assertCanManageTemplates(chatId, userId);

  const existing = await prisma.chatTemplate.findFirst({ where: { id: templateId, chatId } });
  if (!existing) {
    throw new Error('Шаблон не найден');
  }

  await prisma.chatTemplate.delete({ where: { id: existing.id } });

  emitGroupEvent(chatId, {
    type: 'group:template_deleted',
    chatId,
    templateId: existing.id,
    timestamp: Date.now(),
  });

  return { deleted: true, id: existing.id };
};

/** Инкремент счётчика при отправке сообщения по шаблону (статистика «7д»). */
export const useChatTemplate = async (chatId: string, templateId: string, userId: string) => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }

  const existing = await prisma.chatTemplate.findFirst({ where: { id: templateId, chatId } });
  if (!existing) {
    throw new Error('Шаблон не найден');
  }

  const updated = await prisma.chatTemplate.update({
    where: { id: existing.id },
    data: { usageCount: existing.usageCount + 1 },
  });

  return serializeTemplate(updated);
};
