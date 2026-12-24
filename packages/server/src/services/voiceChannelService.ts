// voiceChannelService.ts — голосовые каналы группы (MVP1)
// (тик. 1798055407, решения владельца 24.12.2026 — РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §33).
//
//   В-1 — лимит участников канала: 300, но не больше числа членов группы
//         (фактический предел = min(VOICE_CHANNEL_MAX, memberCount));
//   В-2 — в MVP1 один канал «Общий» на группу; создание дополнительных — v2
//         (POST …/voice-channels возвращает 501 VOICE_CHANNELS_V2);
//   В-3 — создание/удаление/переименование — owner/admin; модерация
//         (mute/pin/kick) — owner/admin/moderator;
//   В-4 — микрофон при входе: запоминаем последний выбор пользователя
//         (VoicePresence.micMuted); первый вход — выключен;
//   В-5 — «трибуна» (pin): закреплённый всегда получает subscription от SFU,
//         остальные — по activity-детекции.
//
// Канал — постоянная «голосовая комната»: заходят/выходят в любой момент без
// инициатора (отличие от группового звонка, тик. 1797603508). Медиа-транспорт
// (mediasoup + coturn) поднимается владельцем (R3, тик. 1797603502); здесь —
// сигнализация и состояние присутствия.

import { PrismaClient } from '@prisma/client';
import { emitGroupEvent } from './chatService';
import { WsOutgoingMessage } from '../ws/types';

const prisma = new PrismaClient();

/** Жёсткий предел канала (В-1); фактический — min(этого, размера группы). */
export const VOICE_CHANNEL_MAX_PARTICIPANTS = 300;
export const VOICE_CHANNEL_NAME_MAX = 120;
export const VOICE_CHANNEL_DEFAULT_NAME = 'Общий';

export interface VoiceChannelError extends Error {
  code?: string;
  status?: number;
}

const voiceError = (message: string, code: string, status = 400): VoiceChannelError => {
  const err = new Error(message) as VoiceChannelError;
  err.code = code;
  err.status = status;
  return err;
};

const nowSeconds = (): bigint => BigInt(Math.floor(Date.now() / 1000));

const getUserRoleInChat = async (userId: string, chatId: string): Promise<string | null> => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  return membership?.role ?? null;
};

const isChatManager = (role: string | null): boolean =>
  role === 'owner' || role === 'admin';

const isChannelModerator = (role: string | null): boolean =>
  role === 'owner' || role === 'admin' || role === 'moderator';

const assertMember = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw voiceError('Доступ запрещён: вы не участник чата', 'VOICE_NOT_MEMBER', 403);
  }
};

/** В-3: каналы создаёт/удаляет owner/admin. */
const assertChannelManager = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw voiceError('Доступ запрещён: вы не участник чата', 'VOICE_NOT_MEMBER', 403);
  }
  if (!isChatManager(role)) {
    throw voiceError(
      'Доступ запрещён: каналы настраивают owner или admin',
      'VOICE_MANAGE_FORBIDDEN',
      403
    );
  }
};

/** В-3: модерация канала — owner/admin/moderator. */
const assertChannelModerator = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw voiceError('Доступ запрещён: вы не участник чата', 'VOICE_NOT_MEMBER', 403);
  }
  if (!isChannelModerator(role)) {
    throw voiceError(
      'Доступ запрещён: модерировать канал могут owner, admin или moderator',
      'VOICE_MODERATE_FORBIDDEN',
      403
    );
  }
};

/** Лимит канала (В-1): min(300, размер группы). */
export const getChannelLimit = async (chatId: string): Promise<number> => {
  const memberCount = await prisma.userChat.count({ where: { chatId } });
  return Math.min(VOICE_CHANNEL_MAX_PARTICIPANTS, memberCount);
};

/**
 * Канал «Общий» создаётся лениво (В-2: в MVP1 он один на группу) — при первом
 * обращении к каналам чата.
 */
export const ensureDefaultChannel = async (chatId: string) => {
  const existing = await prisma.voiceChannel.findFirst({
    where: { chatId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });
  if (existing) return existing;

  const now = nowSeconds();
  return prisma.voiceChannel.create({
    data: {
      chatId,
      name: VOICE_CHANNEL_DEFAULT_NAME,
      position: 0,
      isDefault: true,
      createdAt: now,
      updatedAt: now,
    },
  });
};

const getChannelOrThrow = async (chatId: string, channelId: string) => {
  const channel = await prisma.voiceChannel.findFirst({ where: { id: channelId, chatId } });
  if (!channel) {
    throw voiceError('Голосовой канал не найден', 'VOICE_CHANNEL_NOT_FOUND', 404);
  }
  return channel;
};

const displayNameOf = (user: { username?: string | null; displayName?: string | null } | null): string =>
  user?.displayName || user?.username || '';

/** Присутствие в канале: активные (leftAt = null) и все сохранённые. */
const presenceRows = (channelId: string) =>
  prisma.voicePresence.findMany({
    where: { channelId },
    include: { user: { select: { username: true, displayName: true } } },
  });

export interface VoiceChannelView {
  id: string;
  chatId: string;
  name: string;
  position: number;
  isDefault: boolean;
  limit: number;
  activeCount: number;
  members: Array<{
    userId: string;
    displayName: string;
    micMuted: boolean;
    pinned: boolean;
    joinedAt: number;
    active: boolean;
  }>;
}

const toView = (
  channel: { id: string; chatId: string; name: string; position: number; isDefault: boolean },
  presence: Array<{
    id: string;
    userId: string;
    micMuted: boolean;
    pinned: boolean;
    joinedAt: bigint;
    leftAt: bigint | null;
    user: { username: string | null; displayName: string | null } | null;
  }>,
  limit: number
): VoiceChannelView => ({
  id: channel.id,
  chatId: channel.chatId,
  name: channel.name,
  position: channel.position,
  isDefault: channel.isDefault,
  limit,
  activeCount: presence.filter((p) => p.leftAt === null).length,
  members: presence
    .filter((p) => p.leftAt === null)
    .sort((a, b) => Number(a.joinedAt - b.joinedAt))
    .map((p) => ({
      userId: p.userId,
      displayName: displayNameOf(p.user) || p.userId,
      micMuted: p.micMuted,
      pinned: p.pinned,
      joinedAt: Number(p.joinedAt),
      active: true,
    })),
});

/** Список каналов группы + присутствие (для экрана «Голосовые каналы»). */
export const listVoiceChannels = async (chatId: string, userId: string): Promise<VoiceChannelView[]> => {
  await assertMember(chatId, userId);
  const channel = await ensureDefaultChannel(chatId);
  const limit = await getChannelLimit(chatId);

  const rows = await prisma.voiceChannel.findMany({
    where: { chatId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });

  const views: VoiceChannelView[] = [];
  for (const row of rows) {
    const presence = await presenceRows(row.id);
    views.push(toView(row, presence, limit));
  }
  // Канал «Общий» гарантированно есть в списке (ensureDefaultChannel выше).
  if (!views.some((v) => v.id === channel.id)) views.unshift(toView(channel, [], limit));
  return views;
};

/**
 * В-2: создание дополнительных каналов — v2. Канал «Общий» создаётся лениво
 * (ensureDefaultChannel), поэтому POST в MVP1 возвращает 501.
 */
export const createVoiceChannel = async (): Promise<never> => {
  throw voiceError(
    'Создание дополнительных голосовых каналов появится в v2 (в MVP1 — один канал «Общий»)',
    'VOICE_CHANNELS_V2',
    501
  );
};

/** В-3: переименование канала (owner/admin). */
export const renameVoiceChannel = async (
  chatId: string,
  channelId: string,
  userId: string,
  name: unknown
): Promise<VoiceChannelView> => {
  await assertChannelManager(chatId, userId);
  const channel = await getChannelOrThrow(chatId, channelId);

  const value = String(name ?? '').trim();
  if (!value) {
    throw voiceError('Название канала обязательно', 'VOICE_CHANNEL_NAME_REQUIRED');
  }
  if (value.length > VOICE_CHANNEL_NAME_MAX) {
    throw voiceError(
      `Название канала не длиннее ${VOICE_CHANNEL_NAME_MAX} символов`,
      'VOICE_CHANNEL_NAME_TOO_LONG'
    );
  }

  const updated = await prisma.voiceChannel.update({
    where: { id: channel.id },
    data: { name: value, updatedAt: nowSeconds() },
  });
  const limit = await getChannelLimit(chatId);
  const presence = await presenceRows(channel.id);
  return toView(updated, presence, limit);
};

/** В-3: удаление канала (owner/admin); присутствие удаляется каскадом. */
export const deleteVoiceChannel = async (
  chatId: string,
  channelId: string,
  userId: string
): Promise<{ deleted: true; id: string }> => {
  await assertChannelManager(chatId, userId);
  const channel = await getChannelOrThrow(chatId, channelId);

  await prisma.voiceChannel.delete({ where: { id: channel.id } });

  emitGroupEvent(
    chatId,
    {
      type: 'voice.channel.presence',
      chatId,
      channelId: channel.id,
      userId,
      activeCount: 0,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return { deleted: true, id: channel.id };
};

/**
 * Войти в канал (любой участник группы). Лимит — min(300, размер группы) (В-1);
 * микрофон берётся из сохранённого выбора (В-4), при первом входе — выключен.
 */
export const joinVoiceChannel = async (
  chatId: string,
  channelId: string,
  userId: string
): Promise<VoiceChannelView> => {
  await assertMember(chatId, userId);
  const channel = await getChannelOrThrow(chatId, channelId);

  const limit = await getChannelLimit(chatId);
  const presence = await presenceRows(channel.id);
  const active = presence.filter((p) => p.leftAt === null);

  const existing = presence.find((p) => p.userId === userId);
  if (!existing || existing.leftAt !== null) {
    if (active.length >= limit) {
      throw voiceError(
        `В канале уже ${limit} участников`,
        'VOICE_CHANNEL_FULL',
        409
      );
    }
  }

  const now = nowSeconds();
  if (existing) {
    // В-4: micMuted сохраняем — пользователь входит с последним выбором.
    await prisma.voicePresence.update({
      where: { id: existing.id },
      data: { joinedAt: now, leftAt: null },
    });
  } else {
    await prisma.voicePresence.create({
      data: { channelId: channel.id, userId, micMuted: true, joinedAt: now },
    });
  }

  const fresh = await presenceRows(channel.id);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, displayName: true },
  });

  emitGroupEvent(
    chatId,
    {
      type: 'voice.channel.presence',
      chatId,
      channelId: channel.id,
      userId,
      displayName: displayNameOf(user) || userId,
      micMuted: existing?.micMuted ?? true,
      activeCount: fresh.filter((p) => p.leftAt === null).length,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toView(channel, fresh, limit);
};

/** Выйти из канала; сохранённый выбор микрофона остаётся (В-4). */
export const leaveVoiceChannel = async (
  chatId: string,
  channelId: string,
  userId: string
): Promise<VoiceChannelView> => {
  await assertMember(chatId, userId);
  const channel = await getChannelOrThrow(chatId, channelId);

  const presence = await presenceRows(channel.id);
  const active = presence.find((p) => p.userId === userId && p.leftAt === null);
  if (!active) {
    throw voiceError('Вы не в этом канале', 'VOICE_NOT_IN_CHANNEL', 409);
  }

  const now = nowSeconds();
  await prisma.voicePresence.update({
    where: { id: active.id },
    data: { leftAt: now },
  });

  const fresh = await presenceRows(channel.id);
  emitGroupEvent(
    chatId,
    {
      type: 'voice.channel.presence',
      chatId,
      channelId: channel.id,
      userId,
      activeCount: fresh.filter((p) => p.leftAt === null).length,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toView(channel, fresh, await getChannelLimit(chatId));
};

/**
 * Свой микрофон (В-4): участник включает/выключает микрофон; состояние
 * запоминается. Модератор может выключить микрофон любому — см. muteVoiceUser.
 */
export const setOwnMicState = async (
  chatId: string,
  channelId: string,
  userId: string,
  micMuted: unknown
): Promise<VoiceChannelView> => {
  await assertMember(chatId, userId);
  const channel = await getChannelOrThrow(chatId, channelId);

  const presence = await presenceRows(channel.id);
  const mine = presence.find((p) => p.userId === userId && p.leftAt === null);
  if (!mine) {
    throw voiceError('Вы не в этом канале', 'VOICE_NOT_IN_CHANNEL', 409);
  }

  const muted = Boolean(micMuted);
  await prisma.voicePresence.update({
    where: { id: mine.id },
    data: { micMuted: muted },
  });

  const fresh = await presenceRows(channel.id);
  emitGroupEvent(
    chatId,
    {
      type: 'voice.mic_state',
      chatId,
      channelId: channel.id,
      userId,
      micMuted: muted,
      changedBy: userId,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toView(channel, fresh, await getChannelLimit(chatId));
};

/** В-3: модератор выключает/включает микрофон участника. */
export const muteVoiceUser = async (
  chatId: string,
  channelId: string,
  actorId: string,
  targetUserId: string,
  micMuted: unknown
): Promise<VoiceChannelView> => {
  await assertChannelModerator(chatId, actorId);
  const channel = await getChannelOrThrow(chatId, channelId);

  const presence = await presenceRows(channel.id);
  const target = presence.find((p) => p.userId === targetUserId && p.leftAt === null);
  if (!target) {
    throw voiceError('Участник не в канале', 'VOICE_NOT_IN_CHANNEL', 404);
  }

  const muted = Boolean(micMuted);
  await prisma.voicePresence.update({
    where: { id: target.id },
    data: { micMuted: muted },
  });

  const fresh = await presenceRows(channel.id);
  emitGroupEvent(
    chatId,
    {
      type: 'voice.mic_state',
      chatId,
      channelId: channel.id,
      userId: targetUserId,
      micMuted: muted,
      changedBy: actorId,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toView(channel, fresh, await getChannelLimit(chatId));
};

/** В-5: «трибуна» — закреплённый всегда получает subscription от SFU. */
export const setPinned = async (
  chatId: string,
  channelId: string,
  actorId: string,
  targetUserId: string,
  pinned: boolean
): Promise<VoiceChannelView> => {
  await assertChannelModerator(chatId, actorId);
  const channel = await getChannelOrThrow(chatId, channelId);

  const presence = await presenceRows(channel.id);
  const target = presence.find((p) => p.userId === targetUserId && p.leftAt === null);
  if (!target) {
    throw voiceError('Участник не в канале', 'VOICE_NOT_IN_CHANNEL', 404);
  }

  // В MVP1 «трибуна» одна на канал: предыдущая снимается.
  await prisma.voicePresence.updateMany({
    where: { channelId: channel.id, pinned: true },
    data: { pinned: false },
  });
  await prisma.voicePresence.update({
    where: { id: target.id },
    data: { pinned },
  });

  const fresh = await presenceRows(channel.id);
  emitGroupEvent(
    chatId,
    {
      type: 'voice.pinned',
      chatId,
      channelId: channel.id,
      userId: targetUserId,
      pinned,
      changedBy: actorId,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toView(channel, fresh, await getChannelLimit(chatId));
};

/** В-3: модератор выгоняет участника из канала (в канал он может зайти снова). */
export const kickVoiceUser = async (
  chatId: string,
  channelId: string,
  actorId: string,
  targetUserId: string
): Promise<VoiceChannelView> => {
  await assertChannelModerator(chatId, actorId);
  const channel = await getChannelOrThrow(chatId, channelId);

  const presence = await presenceRows(channel.id);
  const target = presence.find((p) => p.userId === targetUserId && p.leftAt === null);
  if (!target) {
    throw voiceError('Участник не в канале', 'VOICE_NOT_IN_CHANNEL', 404);
  }

  const now = nowSeconds();
  await prisma.voicePresence.update({
    where: { id: target.id },
    data: { leftAt: now, pinned: false },
  });

  const fresh = await presenceRows(channel.id);
  emitGroupEvent(
    chatId,
    {
      type: 'voice.kicked',
      chatId,
      channelId: channel.id,
      userId: targetUserId,
      changedBy: actorId,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toView(channel, fresh, await getChannelLimit(chatId));
};
