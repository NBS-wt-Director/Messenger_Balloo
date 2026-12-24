// reactionService — наборы реакций (глобальный и чатов) + статистика.
// Тик. 1797324754 (решения владельца 15.12.2026):
//   • глобальный набор хранится в global_reactions (стартовые 20 эмодзи —
//     сид миграции); управляют superadmin и admin с правом reactions.manage;
//   • набор чата/канала — копия глобального при создании (chat_reactions),
//     дальше независим; меняют owner и выданные им права;
//   • удалять можно только эмодзи, которые ни разу не поставили (глобально —
//     по всей базе, в чате — по этому чату);
//   • статистика: эмодзи → количество + прирост, периоды день/неделя/месяц/
//     год/всё время, без графиков;
//   • история реакций — append-only reaction_events (история с самого первого).
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export type ReactionPeriod = 'day' | 'week' | 'month' | 'year' | 'all';

const PERIOD_SECONDS: Record<ReactionPeriod, number> = {
  day: 24 * 60 * 60,
  week: 7 * 24 * 60 * 60,
  month: 30 * 24 * 60 * 60,
  year: 365 * 24 * 60 * 60,
  all: 0,
};

/** Ошибка сервиса с HTTP-статусом (контроллер транслирует как есть). */
export class ReactionError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 400, code?: string) {
    super(message);
    this.name = 'ReactionError';
    this.status = status;
    this.code = code;
  }
}

const nowSec = (): bigint => BigInt(Math.floor(Date.now() / 1000));

/** Проверка и нормализация эмодзи для набора. */
export const normalizeEmoji = (raw: unknown): string => {
  if (typeof raw !== 'string') {
    throw new ReactionError('Поле emoji обязательно', 400, 'EMOJI_REQUIRED');
  }
  const emoji = raw.trim();
  if (!emoji) {
    throw new ReactionError('Поле emoji обязательно', 400, 'EMOJI_REQUIRED');
  }
  // Ограничение колонки VARCHAR(20) + должно содержать пиктограмму.
  if (emoji.length > 20) {
    throw new ReactionError('Эмодзи слишком длинный', 400, 'EMOJI_TOO_LONG');
  }
  if (!/\p{Extended_Pictographic}/u.test(emoji)) {
    throw new ReactionError('Некорректный эмодзи', 400, 'EMOJI_INVALID');
  }
  return emoji;
};

// ============================================================
// Журнал событий реакций (append-only история)
// ============================================================

export const recordReactionEvent = async (input: {
  messageId: string;
  chatId: string;
  userId: string;
  emoji: string;
  action: 'add' | 'replace' | 'remove';
}): Promise<void> => {
  try {
    await prisma.reactionEvent.create({
      data: {
        messageId: input.messageId,
        chatId: input.chatId,
        userId: input.userId,
        emoji: input.emoji,
        action: input.action,
        createdAt: nowSec(),
      },
    });
  } catch (err) {
    // История не должна валить основную операцию реакции.
    console.error('[reactions] recordReactionEvent failed:', err);
  }
};

// ============================================================
// Статистика: эмодзи → количество + прирост
// ============================================================

export interface ReactionStatItem {
  emoji: string;
  /** Количество постановок (add/replace) за выбранный период. */
  count: number;
  /** Прирост: постановки за период минус постановки за предыдущий равный период. */
  growth: number;
}

const countByEmoji = async (
  where: Record<string, unknown>,
  from: bigint,
  to?: bigint
): Promise<Map<string, number>> => {
  const rows = await prisma.reactionEvent.groupBy({
    by: ['emoji'],
    where: {
      ...where,
      action: { in: ['add', 'replace'] },
      createdAt: to === undefined ? { gte: from } : { gte: from, lt: to },
    },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.emoji, r._count._all]));
};

/**
 * Статистика реакций. `chatId` не задан → по всему Balloo (глобально);
 * задан → только по этому чату/каналу.
 */
export const getReactionStats = async (opts: {
  chatId?: string | null;
  period?: string;
}): Promise<{ period: ReactionPeriod; items: ReactionStatItem[] }> => {
  const period: ReactionPeriod =
    opts.period && (PERIOD_SECONDS as Record<string, number>)[opts.period] !== undefined
      ? (opts.period as ReactionPeriod)
      : 'day';
  const scope = opts.chatId ? { chatId: opts.chatId } : {};
  const now = Number(nowSec());
  const len = PERIOD_SECONDS[period];

  let current: Map<string, number>;
  let previous: Map<string, number>;

  if (period === 'all') {
    current = await countByEmoji(scope, BigInt(0));
    previous = new Map();
  } else {
    const periodStart = BigInt(now - len);
    const prevStart = BigInt(now - 2 * len);
    [current, previous] = await Promise.all([
      countByEmoji(scope, periodStart),
      countByEmoji(scope, prevStart, periodStart),
    ]);
  }

  // К эмодзи из событий добавляем эмодзи из текущего набора (даже с нулём),
  // чтобы админ видел весь набор в таблице.
  const setEmojis = opts.chatId
    ? (await prisma.chatReaction.findMany({ where: { chatId: opts.chatId }, select: { emoji: true } })).map((r) => r.emoji)
    : (await prisma.globalReaction.findMany({ select: { emoji: true } })).map((r) => r.emoji);

  const emojis = new Set<string>([...setEmojis, ...current.keys(), ...previous.keys()]);
  const items: ReactionStatItem[] = [...emojis].map((emoji) => {
    const count = current.get(emoji) ?? 0;
    const prev = previous.get(emoji) ?? 0;
    return { emoji, count, growth: period === 'all' ? count : count - prev };
  });

  items.sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji));
  return { period, items };
};

// ============================================================
// Глобальный набор
// ============================================================

export interface GlobalReactionDto {
  id: string;
  emoji: string;
  position: number;
  /** Сколько раз эмодзи уже ставили (0 → можно удалять). */
  usageCount: number;
}

export const listGlobalReactions = async (): Promise<GlobalReactionDto[]> => {
  const [rows, usage] = await Promise.all([
    prisma.globalReaction.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] }),
    prisma.messageReaction.groupBy({
      by: ['emoji'],
      _count: { _all: true },
    }),
  ]);
  const usageMap = new Map(usage.map((u) => [u.emoji, u._count._all]));
  return rows.map((r) => ({
    id: r.id,
    emoji: r.emoji,
    position: r.position,
    usageCount: usageMap.get(r.emoji) ?? 0,
  }));
};

export const addGlobalReaction = async (rawEmoji: unknown): Promise<GlobalReactionDto> => {
  const emoji = normalizeEmoji(rawEmoji);
  const existing = await prisma.globalReaction.findUnique({ where: { emoji } });
  if (existing) {
    throw new ReactionError('Этот эмодзи уже есть в наборе', 409, 'EMOJI_EXISTS');
  }
  const last = await prisma.globalReaction.findFirst({ orderBy: { position: 'desc' } });
  const row = await prisma.globalReaction.create({
    data: { emoji, position: (last?.position ?? -1) + 1, createdAt: nowSec() },
  });
  return { id: row.id, emoji: row.emoji, position: row.position, usageCount: 0 };
};

export const deleteGlobalReaction = async (id: string): Promise<{ emoji: string }> => {
  const row = await prisma.globalReaction.findUnique({ where: { id } });
  if (!row) throw new ReactionError('Эмодзи не найден в наборе', 404, 'NOT_FOUND');
  // Решение владельца п.4/п.13: удалять можно только ни разу не поставленные —
  // проверяем по всей базе (все чаты).
  const used = await prisma.messageReaction.count({ where: { emoji: row.emoji } });
  if (used > 0) {
    throw new ReactionError(
      `Эмодзи «${row.emoji}» уже использовали (${used}) — удалить нельзя`,
      409,
      'IN_USE'
    );
  }
  await prisma.globalReaction.delete({ where: { id } });
  return { emoji: row.emoji };
};

// ============================================================
// Набор чата/канала
// ============================================================

export interface ChatReactionDto {
  /** id строки chat_reactions; для глобального fallback — id global_reactions. */
  id: string;
  emoji: string;
  position: number;
  usageCount: number;
}

const ensureManageableChat = async (chatId: string): Promise<{ type: string }> => {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { id: true, type: true } });
  if (!chat) throw new ReactionError('Чат не найден', 404, 'CHAT_NOT_FOUND');
  if (chat.type !== 'group' && chat.type !== 'channel') {
    throw new ReactionError('Набор реакций меняется только у групп и каналов', 400, 'CHAT_TYPE');
  }
  return chat;
};

/**
 * Набор реакций чата. У групп/каналов — своя копия (chat_reactions);
 * у личных чатов (и чатов без копии) — глобальный набор (source: 'global').
 */
export const listChatReactions = async (
  chatId: string
): Promise<{ source: 'chat' | 'global'; emojis: ChatReactionDto[] }> => {
  const chat = await prisma.chat.findUnique({ where: { id: chatId }, select: { type: true } });
  if (!chat) throw new ReactionError('Чат не найден', 404, 'CHAT_NOT_FOUND');

  const messagesScope = { message: { chatId } };
  const [rows, usage] = await Promise.all([
    prisma.chatReaction.findMany({ where: { chatId }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] }),
    prisma.messageReaction.groupBy({
      by: ['emoji'],
      where: messagesScope,
      _count: { _all: true },
    }),
  ]);
  const usageMap = new Map(usage.map((u) => [u.emoji, u._count._all]));

  if (rows.length > 0) {
    return {
      source: 'chat',
      emojis: rows.map((r) => ({
        id: r.id,
        emoji: r.emoji,
        position: r.position,
        usageCount: usageMap.get(r.emoji) ?? 0,
      })),
    };
  }

  // Личный чат / чат без своей копии — глобальный набор.
  const global = await listGlobalReactions();
  return {
    source: 'global',
    emojis: global.map((g) => ({
      id: g.id,
      emoji: g.emoji,
      position: g.position,
      usageCount: usageMap.get(g.emoji) ?? 0,
    })),
  };
};

export const addChatReaction = async (
  chatId: string,
  rawEmoji: unknown
): Promise<ChatReactionDto> => {
  await ensureManageableChat(chatId);
  const emoji = normalizeEmoji(rawEmoji);

  // Если у чата ещё нет своей копии — сначала копируем глобальный набор.
  const count = await prisma.chatReaction.count({ where: { chatId } });
  if (count === 0) await copyGlobalReactionsToChat(chatId);

  const existing = await prisma.chatReaction.findUnique({ where: { chatId_emoji: { chatId, emoji } } });
  if (existing) throw new ReactionError('Этот эмодзи уже есть в наборе чата', 409, 'EMOJI_EXISTS');

  const last = await prisma.chatReaction.findFirst({ where: { chatId }, orderBy: { position: 'desc' } });
  const row = await prisma.chatReaction.create({
    data: { chatId, emoji, position: (last?.position ?? -1) + 1, createdAt: nowSec() },
  });
  return { id: row.id, emoji: row.emoji, position: row.position, usageCount: 0 };
};

export const deleteChatReaction = async (
  chatId: string,
  id: string
): Promise<{ emoji: string }> => {
  await ensureManageableChat(chatId);
  const row = await prisma.chatReaction.findFirst({ where: { id, chatId } });
  if (!row) throw new ReactionError('Эмодзи не найден в наборе чата', 404, 'NOT_FOUND');
  const used = await prisma.messageReaction.count({
    where: { emoji: row.emoji, message: { chatId } },
  });
  if (used > 0) {
    throw new ReactionError(
      `Эмодзи «${row.emoji}» уже использовали в чате (${used}) — удалить нельзя`,
      409,
      'IN_USE'
    );
  }
  await prisma.chatReaction.delete({ where: { id: row.id } });
  return { emoji: row.emoji };
};

/** Копия глобального набора в чат (при создании группы/канала и лениво). */
export const copyGlobalReactionsToChat = async (chatId: string): Promise<number> => {
  const global = await prisma.globalReaction.findMany({
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });
  if (global.length === 0) return 0;
  const now = nowSec();
  const res = await prisma.chatReaction.createMany({
    data: global.map((g) => ({
      chatId,
      emoji: g.emoji,
      position: g.position,
      createdAt: now,
    })),
    skipDuplicates: true,
  });
  return res.count;
};

// ============================================================
// Список чатов с переопределённым набором (для админки)
// ============================================================

export interface CustomReactionChatDto {
  chatId: string;
  name: string | null;
  type: string;
  memberCount: number;
  /** Эмодзи, которых нет в глобальном наборе. */
  added: string[];
  /** Глобальные эмодзи, убранные из набора чата. */
  removed: string[];
}

export const listChatsWithCustomReactions = async (): Promise<CustomReactionChatDto[]> => {
  const [global, chats] = await Promise.all([
    prisma.globalReaction.findMany({ select: { emoji: true } }),
    prisma.chat.findMany({
      where: { type: { in: ['group', 'channel'] } },
      select: {
        id: true,
        name: true,
        type: true,
        _count: { select: { members: true } },
        reactionEmojis: { select: { emoji: true } },
      },
    }),
  ]);
  const globalSet = new Set(global.map((g) => g.emoji));
  const result: CustomReactionChatDto[] = [];

  for (const chat of chats) {
    // Чаты без копии следуют глобальному набору — не переопределены.
    if (chat.reactionEmojis.length === 0) continue;
    const chatSet = new Set(chat.reactionEmojis.map((r) => r.emoji));
    const added = [...chatSet].filter((e) => !globalSet.has(e));
    const removed = [...globalSet].filter((e) => !chatSet.has(e));
    if (added.length === 0 && removed.length === 0) continue;
    result.push({
      chatId: chat.id,
      name: chat.name,
      type: chat.type,
      memberCount: chat._count.members,
      added,
      removed,
    });
  }
  return result;
};

// ============================================================
// Права администраторов узла «Админ»
// ============================================================

export const getAdminPermissions = async (userId: string): Promise<string[]> => {
  const row = await prisma.adminPermission.findUnique({ where: { userId } });
  return row?.permissions ?? [];
};

/** Есть ли у администратора право на модуль (superadmin — все права). */
export const hasAdminPermission = async (
  user: { id: string; role?: string | null },
  code: string
): Promise<boolean> => {
  if (user.role === 'superadmin') return true;
  if (user.role !== 'admin') return false;
  const permissions = await getAdminPermissions(user.id);
  return permissions.includes(code);
};

export const setAdminPermissions = async (
  userId: string,
  permissions: string[],
  allowed: readonly string[]
): Promise<{ userId: string; permissions: string[] }> => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
  if (!user) throw new ReactionError('Пользователь не найден', 404, 'USER_NOT_FOUND');
  if (user.role !== 'admin' && user.role !== 'superadmin') {
    throw new ReactionError('Права выдаются только администраторам', 400, 'NOT_ADMIN');
  }
  const clean = [...new Set(permissions.filter((p) => allowed.includes(p)))];
  const now = nowSec();
  await prisma.adminPermission.upsert({
    where: { userId },
    update: { permissions: clean, updatedAt: now },
    create: { userId, permissions: clean, createdAt: now, updatedAt: now },
  });
  return { userId, permissions: clean };
};

export const listAdminPermissions = async (): Promise<
  Array<{ userId: string; username: string | null; displayName: string | null; role: string; permissions: string[] }>
> => {
  const admins = await prisma.user.findMany({
    where: { role: { in: ['admin', 'superadmin'] } },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      adminPermissions: { select: { permissions: true } },
    },
    orderBy: { username: 'asc' },
  });
  return admins.map((a) => ({
    userId: a.id,
    username: a.username,
    displayName: a.displayName,
    role: a.role,
    permissions: a.adminPermissions?.permissions ?? [],
  }));
};

// ============================================================
// Права администраторов чата/канала
// ============================================================

/** Дефолтные права по роли чата (при назначении роли админа/модератора). */
export const DEFAULT_CHAT_PERMISSIONS: Record<string, string[]> = {
  admin: [
    'reactions.manage',
    'members.manage',
    'roles.manage',
    'messages.moderate',
    'media.manage',
    'settings.manage',
    'bots.manage',
    'export.manage',
    // Тик. 1797749000 (ответ 1.1): админ чата по умолчанию может ограничивать
    // участников; модератор — только если owner выдал право явно.
    'members.moderate',
  ],
  moderator: ['reactions.manage', 'messages.moderate'],
  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 3): 6 ролей.
  // «Автор» и «Читатель» — не управленческие роли: админских прав по умолчанию
  // нет (author пишет при любом whoCanWrite, reader писать не может — см.
  // messageService.sendMessage). Ключи нужны, чтобы hasChatPermission не падал
  // на неизвестной роли.
  author: [],
  reader: [],
  member: [],
};

/** Есть ли у пользователя право в чате: owner — всегда; иначе — по списку. */
export const hasChatPermission = async (
  chatId: string,
  userId: string,
  code: string
): Promise<boolean> => {
  const member = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  if (!member) return false;
  if (member.role === 'owner') return true;
  const row = await prisma.chatAdminPermission.findUnique({
    where: { chatId_userId: { chatId, userId } },
  });
  if (row) return row.permissions.includes(code);
  // Роль назначена до появления таблицы прав — даём дефолт по роли.
  const defaults = DEFAULT_CHAT_PERMISSIONS[member.role];
  return !!defaults && defaults.includes(code);
};

export const getChatAdminPermissions = async (
  chatId: string,
  userId: string
): Promise<string[]> => {
  const member = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  if (!member) return [];
  if (member.role === 'owner') {
    return [...new Set([...DEFAULT_CHAT_PERMISSIONS.admin])];
  }
  const row = await prisma.chatAdminPermission.findUnique({
    where: { chatId_userId: { chatId, userId } },
  });
  if (row) return row.permissions;
  return DEFAULT_CHAT_PERMISSIONS[member.role] ?? [];
};

export const setChatAdminPermissions = async (
  chatId: string,
  userId: string,
  permissions: string[],
  allowed: readonly string[]
): Promise<{ chatId: string; userId: string; permissions: string[] }> => {
  const member = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  if (!member) throw new ReactionError('Пользователь не состоит в чате', 404, 'MEMBER_NOT_FOUND');
  if (member.role === 'owner') {
    throw new ReactionError('Права владельца чата не меняются', 400, 'OWNER');
  }
  if (member.role !== 'admin' && member.role !== 'moderator') {
    throw new ReactionError('Права выдаются только администраторам чата', 400, 'NOT_CHAT_ADMIN');
  }
  const clean = [...new Set(permissions.filter((p) => allowed.includes(p)))];
  const now = nowSec();
  await prisma.chatAdminPermission.upsert({
    where: { chatId_userId: { chatId, userId } },
    update: { permissions: clean, role: member.role, updatedAt: now },
    create: { chatId, userId, role: member.role, permissions: clean, createdAt: now, updatedAt: now },
  });
  return { chatId, userId, permissions: clean };
};

export const listChatAdmins = async (chatId: string) => {
  const rows = await prisma.chatAdminPermission.findMany({
    where: { chatId },
    select: { userId: true, role: true, permissions: true },
  });
  return rows;
};

/**
 * Синхронизация прав администратора чата с ролью участника (тик. 1797324754,
 * решение п.9): owner всегда имеет все права; назначенные admin/moderator
 * получают дефолтный набор; снятые с роли — теряют запись прав.
 */
export const syncChatAdminRole = async (
  chatId: string,
  userId: string,
  role: string
): Promise<void> => {
  const now = nowSec();
  if (role === 'admin' || role === 'moderator') {
    const defaults = DEFAULT_CHAT_PERMISSIONS[role];
    await prisma.chatAdminPermission.upsert({
      where: { chatId_userId: { chatId, userId } },
      update: { role, permissions: defaults, updatedAt: now },
      create: { chatId, userId, role, permissions: defaults, createdAt: now, updatedAt: now },
    });
    return;
  }
  // member/writer/owner: запись прав администратора не нужна.
  await prisma.chatAdminPermission
    .deleteMany({ where: { chatId, userId } })
    .catch(() => undefined);
};
