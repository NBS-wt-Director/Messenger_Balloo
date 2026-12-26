// groupCallService.ts — серверная сигнализация групповых звонков
// (тик. 1797603508, решения владельца 19.12.2026 — ОТВЕТЫ §8).
//
//   37.1 — три точки входа: чат группы (шапка) / канал (трансляция) / /calls;
//   37.2 — по умолчанию звонок начинают owner/админы; в настройках группы
//          можно выбрать «любой участник» (chat_settings.whoCanStartCall);
//   37.3 — по умолчанию звонок видят инициатор + админы; в настройках —
//          «только участник у себя» (self_only) и «все» (all)
//          (chat_settings.callVisibility);
//   37.4 — своя схема прав звонка (не chat_admin_permissions);
//   37.5 — до MVP2 лимит 30 участников бесплатно (GROUP_CALL_MAX_PARTICIPANTS);
//   37.6 — отключить участника (мут) решает админ/инициатор звонка.
//
// Медиа-транспорт (mediasoup + coturn) поднимается на проде владельцем
// (тикет 1797603502, R3); здесь — только сигнализация и состояние звонка.

import { PrismaClient } from '@prisma/client';
import { roomManager } from '../ws/room-manager';
import { serializeWsMessage, WsOutgoingMessage } from '../ws/types';
import { closeCallMedia, closeUserMedia } from './groupCallMediaService';

const prisma = new PrismaClient();

/** Лимит участников группового звонка до MVP2 (37.5). */
export const GROUP_CALL_MAX_PARTICIPANTS = 30;

/** Кто может начинать групповой звонок (37.2). */
export type WhoCanStartCall = 'admins' | 'all';

/** Кто видит звонок и может в нём участвовать (37.3). */
export type GroupCallVisibility = 'initiator_admins' | 'self_only' | 'all';

export interface GroupCallError extends Error {
  code?: string;
  status?: number;
}

const groupCallError = (message: string, code: string, status = 400): GroupCallError => {
  const err = new Error(message) as GroupCallError;
  err.code = code;
  err.status = status;
  return err;
};

/** Отправить WS-событие пользователю (best effort). */
const sendToUser = (userId: string, payload: WsOutgoingMessage): void => {
  try {
    roomManager.sendToUser(userId, serializeWsMessage(payload));
  } catch (err) {
    console.warn('[group-calls] sendToUser failed:', err);
  }
};

/** Разослать событие всем активным участникам звонка. */
const broadcastToParticipants = (
  participantIds: string[],
  payload: WsOutgoingMessage,
  exceptUserId?: string
): void => {
  for (const userId of participantIds) {
    if (userId === exceptUserId) continue;
    sendToUser(userId, payload);
  }
};

/** Роль пользователя в чате (null — не участник). */
const getMemberRole = async (chatId: string, userId: string): Promise<string | null> => {
  const member = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  return member?.role ?? null;
};

const isChatAdminRole = (role: string | null): boolean =>
  role === 'owner' || role === 'admin';

/** Настройки звонков чата (дефолты — решения 37.2/37.3). */
export const getCallSettings = async (chatId: string): Promise<{
  whoCanStartCall: WhoCanStartCall;
  callVisibility: GroupCallVisibility;
}> => {
  const row = await prisma.chatSettings.findUnique({
    where: { chatId },
    select: { whoCanStartCall: true, callVisibility: true },
  });
  return {
    whoCanStartCall: (row?.whoCanStartCall as WhoCanStartCall) || 'admins',
    callVisibility: (row?.callVisibility as GroupCallVisibility) || 'initiator_admins',
  };
};

/**
 * Право начинать групповой звонок (37.2): owner/админы всегда; при
 * `whoCanStartCall = 'all'` — любой участник.
 */
export const canStartGroupCall = async (chatId: string, userId: string): Promise<boolean> => {
  const role = await getMemberRole(chatId, userId);
  if (!role) return false;
  if (isChatAdminRole(role)) return true;
  const settings = await getCallSettings(chatId);
  return settings.whoCanStartCall === 'all';
};

/**
 * Кто видит звонок (37.3): возвращает userId, которым можно отправить
 * приглашение и которым разрешено войти.
 *   - `all` — все участники чата;
 *   - `self_only` — только инициатор звонка;
 *   - `initiator_admins` (дефолт) — инициатор + owner/админы чата.
 */
export const getCallAudience = async (
  chatId: string,
  initiatorId: string
): Promise<string[]> => {
  const settings = await getCallSettings(chatId);
  const members = await prisma.userChat.findMany({
    where: { chatId },
    select: { userId: true, role: true },
  });
  if (settings.callVisibility === 'all') {
    return members.map((m) => m.userId);
  }
  if (settings.callVisibility === 'self_only') {
    return [initiatorId];
  }
  return members
    .filter((m) => m.userId === initiatorId || isChatAdminRole(m.role))
    .map((m) => m.userId);
};

/** Активный групповой звонок чата (ringing/ongoing). */
export const getActiveGroupCall = async (chatId: string) => {
  return prisma.call.findFirst({
    where: {
      chatId,
      isGroup: true,
      status: { in: ['ringing', 'ongoing'] },
    },
    include: {
      participants: {
        where: { leftAt: null },
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: { username: true, displayName: true } } },
      },
    },
    orderBy: { createdAt: 'desc' },
  });
};

export interface GroupCallView {
  id: string;
  chatId: string;
  type: 'audio' | 'video';
  status: string;
  initiatorId: string;
  startedAt: number;
  participants: Array<{
    userId: string;
    displayName: string;
    isMuted: boolean;
    videoOn: boolean;
    isScreenSharing: boolean;
    joinedAt: number;
  }>;
}

/** Инициатор = участник с самым ранним joinedAt. */
const initiatorOf = (call: { participants: Array<{ userId: string; joinedAt: bigint }> }): string =>
  call.participants.length > 0 ? call.participants[0].userId : '';

export const toGroupCallView = (call: any): GroupCallView => ({
  id: call.id,
  chatId: call.chatId,
  type: call.type === 'video' ? 'video' : 'audio',
  status: call.status,
  initiatorId: initiatorOf(call),
  startedAt: Number(call.startedAt ?? call.createdAt ?? 0),
  participants: (call.participants ?? []).map((p: any) => ({
    userId: p.userId,
    displayName: p.user?.displayName || p.user?.username || p.userId,
    isMuted: !!p.isMuted,
    videoOn: !!p.videoOn,
    isScreenSharing: !!p.isScreenSharing,
    joinedAt: Number(p.joinedAt ?? 0),
  })),
});

/**
 * Начать групповой звонок (37.1/37.2/37.5).
 * `replaceActive` — решение админа/инициатора (37.6): завершить текущий
 * звонок и начать новый. Без него активный звонок — 409 GROUP_CALL_ACTIVE.
 */
export const createGroupCall = async (
  chatId: string,
  initiatorId: string,
  type: 'audio' | 'video' = 'audio',
  replaceActive = false
): Promise<GroupCallView> => {
  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
    select: { id: true, type: true },
  });
  if (!chat) throw groupCallError('Чат не найден', 'CHAT_NOT_FOUND', 404);
  if (chat.type === 'direct') {
    throw groupCallError('Групповой звонок доступен только в группе или канале', 'INVALID_CHAT_TYPE');
  }

  const allowed = await canStartGroupCall(chatId, initiatorId);
  if (!allowed) {
    throw groupCallError(
      'Групповой звонок могут начинать администраторы группы',
      'CALL_START_FORBIDDEN',
      403
    );
  }

  const active = await getActiveGroupCall(chatId);
  if (active && !replaceActive) {
    throw Object.assign(
      groupCallError('В группе уже идёт звонок', 'GROUP_CALL_ACTIVE', 409),
      { callId: active.id }
    );
  }
  if (active && replaceActive) {
    await endGroupCall(active.id, initiatorId, 'Заменён новым звонком');
  }

  const audience = await getCallAudience(chatId, initiatorId);
  const now = BigInt(Math.floor(Date.now() / 1000));

  const call = await prisma.call.create({
    data: {
      chatId,
      type: type === 'video' ? 'video' : 'audio',
      status: 'ongoing',
      isGroup: true,
      startedAt: now,
      createdAt: now,
      participants: {
        create: [{ userId: initiatorId, joinedAt: now }],
      },
    },
    include: {
      participants: {
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: { username: true, displayName: true } } },
      },
    },
  });

  const initiator = await prisma.user.findUnique({
    where: { id: initiatorId },
    select: { username: true, displayName: true },
  });
  const initiatorName = initiator?.displayName || initiator?.username || initiatorId;

  // Приглашение — аудитории звонка, кроме инициатора (37.3).
  broadcastToParticipants(
    audience,
    {
      type: 'call.group.incoming',
      callId: call.id,
      chatId,
      initiatorId,
      initiatorName,
      callType: call.type === 'video' ? 'video' : 'audio',
      participantLimit: GROUP_CALL_MAX_PARTICIPANTS,
      timestamp: Date.now(),
    } as WsOutgoingMessage,
    initiatorId
  );

  return toGroupCallView(call);
};

/** Состояние звонка (для UI и проверки права входа). */
export const getGroupCall = async (callId: string) => {
  return prisma.call.findUnique({
    where: { id: callId },
    include: {
      participants: {
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: { username: true, displayName: true } } },
      },
    },
  });
};

/**
 * Войти в групповой звонок (37.3/37.5). Инициатор и участники чата по
 * настройке видимости; лимит — GROUP_CALL_MAX_PARTICIPANTS.
 */
export const joinGroupCall = async (callId: string, userId: string): Promise<GroupCallView> => {
  const call = await getGroupCall(callId);
  if (!call) throw groupCallError('Звонок не найден', 'CALL_NOT_FOUND', 404);
  if (!call.isGroup) throw groupCallError('Это не групповой звонок', 'NOT_GROUP_CALL');
  if (call.status !== 'ongoing') {
    throw groupCallError('Звонок уже завершён', 'CALL_ENDED', 409);
  }

  const audience = await getCallAudience(call.chatId, initiatorOf(call));
  if (!audience.includes(userId)) {
    throw groupCallError('Вход в этот звонок вам недоступен', 'CALL_JOIN_FORBIDDEN', 403);
  }

  const existing = call.participants.find((p: any) => p.userId === userId);
  if (existing && !existing.leftAt) {
    return toGroupCallView(call); // идемпотентно: уже в звонке
  }

  const activeCount = call.participants.filter((p: any) => !p.leftAt).length;
  if (activeCount >= GROUP_CALL_MAX_PARTICIPANTS) {
    throw groupCallError(
      `В звонке уже ${GROUP_CALL_MAX_PARTICIPANTS} участников`,
      'GROUP_CALL_FULL',
      409
    );
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  if (existing) {
    await prisma.callParticipant.update({
      where: { id: existing.id },
      data: { joinedAt: now, leftAt: null, isMuted: false },
    });
  } else {
    await prisma.callParticipant.create({
      data: { callId, userId, joinedAt: now },
    });
  }

  const fresh = await getGroupCall(callId);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, displayName: true },
  });

  broadcastToParticipants(
    (fresh?.participants ?? []).filter((p: any) => !p.leftAt).map((p: any) => p.userId),
    {
      type: 'call.group.joined',
      callId,
      userId,
      displayName: user?.displayName || user?.username || userId,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toGroupCallView(fresh!);
};

/**
 * Выйти из звонка. Если активных участников не осталось — звонок завершается.
 */
export const leaveGroupCall = async (callId: string, userId: string): Promise<GroupCallView> => {
  const call = await getGroupCall(callId);
  if (!call) throw groupCallError('Звонок не найден', 'CALL_NOT_FOUND', 404);

  const participant = call.participants.find((p: any) => p.userId === userId && !p.leftAt);
  if (!participant) {
    throw groupCallError('Вы не в этом звонке', 'NOT_IN_CALL', 409);
  }

  const now = BigInt(Math.floor(Date.now() / 1000));
  await prisma.callParticipant.update({
    where: { id: participant.id },
    data: { leftAt: now },
  });

  // Тик. 1798282000: освободить медиа участника (транспорты/transports →
  // producers/consumers закрываются на сервере, остальные получают
  // call.group.producer.closed).
  await closeUserMedia(callId, userId).catch((err) =>
    console.warn('[group-calls] closeUserMedia failed:', err)
  );

  const remaining = call.participants.filter(
    (p: any) => !p.leftAt && p.userId !== userId
  );

  if (remaining.length === 0) {
    await prisma.call.update({
      where: { id: callId },
      data: { status: 'ended', endedAt: now },
    });
  }

  const fresh = await getGroupCall(callId);
  broadcastToParticipants(
    remaining.map((p: any) => p.userId),
    {
      type: 'call.group.left',
      callId,
      userId,
      status: fresh?.status ?? 'ended',
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toGroupCallView(fresh!);
};

/** Право управлять звонком (37.6): инициатор или owner/админ чата. */
const assertCallManager = async (call: any, actorId: string): Promise<void> => {
  const initiatorId = initiatorOf(call);
  if (actorId === initiatorId) return;
  const role = await getMemberRole(call.chatId, actorId);
  if (!isChatAdminRole(role)) {
    throw groupCallError(
      'Управлять звонком может инициатор или администратор группы',
      'CALL_MANAGE_FORBIDDEN',
      403
    );
  }
};

/**
 * Отключить/включить микрофон участника (37.6): решает админ/инициатор.
 */
export const setParticipantMuted = async (
  callId: string,
  actorId: string,
  targetUserId: string,
  muted: boolean
): Promise<GroupCallView> => {
  const call = await getGroupCall(callId);
  if (!call) throw groupCallError('Звонок не найден', 'CALL_NOT_FOUND', 404);
  if (!call.isGroup) throw groupCallError('Это не групповой звонок', 'NOT_GROUP_CALL');

  await assertCallManager(call, actorId);

  const target = call.participants.find((p: any) => p.userId === targetUserId && !p.leftAt);
  if (!target) throw groupCallError('Участник не в звонке', 'NOT_IN_CALL', 404);

  await prisma.callParticipant.update({
    where: { id: target.id },
    data: { isMuted: muted },
  });

  const fresh = await getGroupCall(callId);
  broadcastToParticipants(
    (fresh?.participants ?? []).filter((p: any) => !p.leftAt).map((p: any) => p.userId),
    {
      type: 'call.group.muted',
      callId,
      userId: targetUserId,
      muted,
      changedBy: actorId,
      timestamp: Date.now(),
    } as WsOutgoingMessage
  );

  return toGroupCallView(fresh!);
};

/**
 * Тик. 1798282000: обрыв WS-соединения участника (закрыл вкладку, пропала
 * сеть). В БД он остаётся «в звонке», но медиа недоступны — снимаем его с
 * активных групповых звонков как leave: если он единственный участник,
 * звонок завершается, остальные получают `call.group.left`/`ended`.
 */
export const handleGroupCallUserDisconnect = async (userId: string): Promise<void> => {
  try {
    const active = await prisma.call.findMany({
      where: {
        isGroup: true,
        status: 'ongoing',
        participants: { some: { userId, leftAt: null } },
      },
      select: { id: true },
    });
    for (const call of active) {
      await leaveGroupCall(call.id, userId).catch((err) =>
        console.warn('[group-calls] disconnect leave failed:', err)
      );
    }
  } catch (err) {
    console.warn('[group-calls] handleGroupCallUserDisconnect failed:', err);
  }
};

/** Завершить групповой звонок (все получают `call.group.ended`). */
export const endGroupCall = async (
  callId: string,
  actorId: string,
  reason?: string
): Promise<void> => {
  const call = await getGroupCall(callId);
  if (!call) throw groupCallError('Звонок не найден', 'CALL_NOT_FOUND', 404);
  if (call.status !== 'ongoing' && call.status !== 'ringing') return;

  const now = BigInt(Math.floor(Date.now() / 1000));
  await prisma.call.update({
    where: { id: callId },
    data: { status: 'ended', endedAt: now },
  });

  // Тик. 1798282000: завершение звонка освобождает медиастек целиком.
  await closeCallMedia(callId).catch((err) =>
    console.warn('[group-calls] closeCallMedia failed:', err)
  );

  const activeIds = call.participants.filter((p: any) => !p.leftAt).map((p: any) => p.userId);
  broadcastToParticipants(activeIds, {
    type: 'call.group.ended',
    callId,
    endedBy: actorId,
    reason: reason ?? null,
    timestamp: Date.now(),
  } as WsOutgoingMessage);
};