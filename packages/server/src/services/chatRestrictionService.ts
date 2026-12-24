// chatRestrictionService.ts — мут и бан участника чата (тик. 1797749000).
//
// Решения владельца 20.12.2026 (ответы 1.0–1.4):
//   1.0 «б» — мут = отдельная модель ChatMute (причина, кто выдал, срок),
//             симметрично ChatBan; UserChat.muted НЕ переиспользуется;
//   1.1 — выдаёт owner/админ чата и модератор с правом members.moderate;
//   1.2 — сроки мута: 10m | 1h | 24h | 7d | 30d | 90d | inf (до снятия),
//         дефолт — 1h;
//   1.3 — ChatBan постоянный (expiresAt = null), с отменой (unban);
//   1.4 — системное сообщение в чат при выдаче и при снятии.
//
// Единая точка для мута и бана: проверка прав (hasChatPermission
// 'members.moderate' — owner проходит всегда), запрет ограничивать owner'а и
// того, у кого права выше, запись в журнал действий, системное сообщение.
import { PrismaClient } from '@prisma/client';
import { nowTimestamp } from '@balloo/shared';
import { hasChatPermission } from './reactionService';
import { notifyUser } from './notificationService';
import { getWarningStats } from './warningService';

const prisma = new PrismaClient();

/** Сроки мута (ответ 1.2): код → секунды; null = до снятия. */
export const CHAT_MUTE_DURATIONS: Record<string, number | null> = {
  '10m': 10 * 60,
  '1h': 60 * 60,
  '24h': 24 * 60 * 60,
  '7d': 7 * 24 * 60 * 60,
  '30d': 30 * 24 * 60 * 60,
  '90d': 90 * 24 * 60 * 60,
  inf: null,
};

export const CHAT_MUTE_DEFAULT_DURATION = '1h';

/** Допустимые значения `duration` в теле запроса мута. */
export const CHAT_MUTE_DURATION_CODES = Object.keys(CHAT_MUTE_DURATIONS);

export class ChatRestrictionError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    /** Доп. данные для тела ошибки (например, mutedUntil у CHAT_MUTED). */
    readonly extra?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ChatRestrictionError';
  }
}

export interface ChatRestrictionState {
  chatId: string;
  userId: string;
  /** Активный бан (постоянный) — true, если строка есть. */
  banned: boolean;
  banReason: string | null;
  banCreatedAt: number | null;
  /** Активный мут; mutedUntil = null — до снятия. */
  muted: boolean;
  mutedUntil: number | null;
  muteReason: string | null;
}

/** Порядок ролей: чем больше, тем выше. Нужен для запрета «модератор → админ». */
const ROLE_RANK: Record<string, number> = {
  member: 0,
  writer: 0,
  moderator: 1,
  admin: 2,
  owner: 3,
};

const toNumber = (value: bigint | null | undefined): number | null =>
  value === null || value === undefined ? null : Number(value);

/** Роль участника в чате (null — не состоит в чате). */
const memberRole = async (chatId: string, userId: string): Promise<string | null> => {
  const row = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  return row?.role ?? null;
};

/**
 * Проверка права ограничивать участника (ответ 1.1).
 * Право `members.moderate` (owner проходит всегда); модератор/админ не может
 * ограничить того, кто по роли выше (owner — вообще нельзя, ответ 1.3).
 */
const assertCanRestrict = async (
  chatId: string,
  adminId: string,
  targetId: string
): Promise<void> => {
  const allowed = await hasChatPermission(chatId, adminId, 'members.moderate');
  if (!allowed) {
    throw new ChatRestrictionError(
      'Недостаточно прав: нужна «Модерация участников»',
      403,
      'permission_required'
    );
  }
  if (adminId === targetId) {
    throw new ChatRestrictionError(
      'Нельзя ограничить самого себя',
      400,
      'SELF_RESTRICTION'
    );
  }
  const targetRole = await memberRole(chatId, targetId);
  if (!targetRole) {
    throw new ChatRestrictionError(
      'Пользователь не состоит в этом чате',
      404,
      'NOT_CHAT_MEMBER'
    );
  }
  if (targetRole === 'owner') {
    throw new ChatRestrictionError(
      'Нельзя ограничить владельца чата',
      403,
      'CANNOT_RESTRICT_OWNER'
    );
  }
  const adminRole = await memberRole(chatId, adminId);
  const adminRank = ROLE_RANK[adminRole ?? ''] ?? 0;
  const targetRank = ROLE_RANK[targetRole] ?? 0;
  if (adminRank < targetRank) {
    throw new ChatRestrictionError(
      'Нельзя ограничить участника с более высокой ролью',
      403,
      'TARGET_ROLE_HIGHER'
    );
  }
};

/** Актуальное состояние ограничений участника (просроченный мут не считается). */
export const getChatRestrictionState = async (
  chatId: string,
  userId: string
): Promise<ChatRestrictionState> => {
  const now = nowTimestamp();
  const [ban, mute] = await Promise.all([
    prisma.chatBan.findUnique({
      where: { chatId_userId: { chatId, userId } },
      select: { reason: true, expiresAt: true, createdAt: true },
    }),
    prisma.chatMute.findUnique({
      where: { chatId_userId: { chatId, userId } },
      select: { reason: true, mutedUntil: true, createdAt: true },
    }),
  ]);

  const banActive = !!ban && (ban.expiresAt === null || Number(ban.expiresAt) > now);
  const mutedUntil = mute ? toNumber(mute.mutedUntil) : null;
  const muteActive = !!mute && (mutedUntil === null || mutedUntil > now);

  return {
    chatId,
    userId,
    banned: banActive,
    banReason: banActive ? ban?.reason ?? null : null,
    banCreatedAt: banActive ? toNumber(ban?.createdAt) : null,
    muted: muteActive,
    mutedUntil: muteActive ? mutedUntil : null,
    muteReason: muteActive ? mute?.reason ?? null : null,
  };
};

/**
 * Системное сообщение в чат (ответ 1.4). Пишется от имени админа, который
 * выдал ограничение: в схеме у Message.senderId обязательный FK на users.
 * Рассылка WS — опциональна, ошибка не валит операцию.
 */
const postSystemMessage = async (
  chatId: string,
  senderId: string,
  content: string
): Promise<void> => {
  const now = BigInt(nowTimestamp());
  await prisma.message.create({
    data: {
      chatId,
      senderId,
      type: 'system',
      content,
      status: 'sent',
      createdAt: now,
      updatedAt: now,
    },
  });
  await prisma.chat.update({ where: { id: chatId }, data: { updatedAt: now } }).catch(() => {});
  try {
    // Ленивый импорт: сервис ограничений не должен тянуть ws-стек при
    // юнит-тестах (тесты подменяют @prisma/client и не поднимают сервер).
    const { roomManager } = await import('../ws/room-manager');
    const { serializeWsMessage } = await import('../ws/types');
    roomManager.broadcastToRoom(
      chatId,
      serializeWsMessage({
        type: 'message.received',
        chatId,
        message: {
          id: `system-${Date.now()}`,
          chatId,
          senderId,
          type: 'system',
          content,
          createdAt: nowTimestamp(),
        },
        messageId: `system-${Date.now()}`,
        senderId,
        content,
        messageType: 'system',
        timestamp: nowTimestamp(),
      } as any)
    );
  } catch (err) {
    console.warn('[chatRestrictions] broadcast system message failed:', err);
  }
};

/** Запись в журнал действий админки (не критична — не роняем операцию). */
const audit = async (
  adminId: string,
  action: string,
  target: string,
  details: Record<string, unknown>
): Promise<void> => {
  await prisma.auditLog
    .create({
      data: {
        adminId,
        action,
        target,
        details: JSON.stringify(details),
        createdAt: BigInt(nowTimestamp()),
      },
    })
    .catch((err) => console.warn('[chatRestrictions] auditLog failed:', err));
};

/** Уведомление участнику (колокольчик) — опционально. */
const notifyTarget = async (
  userId: string,
  body: string,
  payload: Record<string, unknown>
): Promise<void> => {
  await notifyUser({ userId, kind: 'moderation', source: 'Модерация Balloo', body, payload }).catch(
    (err) => console.warn('[chatRestrictions] notify failed:', err)
  );
};

export interface MuteInput {
  chatId: string;
  userId: string;
  adminId: string;
  /** Код срока из CHAT_MUTE_DURATIONS; по умолчанию 1h (ответ 1.2). */
  duration?: string;
  reason?: string;
}

/**
 * Выдать мут (ответы 1.0 «б», 1.2, 1.4). Повторная выдача перезаписывает
 * срок (upsert по chatId+userId — как у бана одна строка на участника).
 */
export const muteChatMember = async (input: MuteInput): Promise<ChatRestrictionState> => {
  const { chatId, userId, adminId } = input;
  await assertCanRestrict(chatId, adminId, userId);

  const durationCode = (input.duration ?? CHAT_MUTE_DEFAULT_DURATION).trim();
  if (!(durationCode in CHAT_MUTE_DURATIONS)) {
    throw new ChatRestrictionError(
      `Неизвестный срок мута: ${durationCode} (допустимо: ${CHAT_MUTE_DURATION_CODES.join(', ')})`,
      400,
      'INVALID_DURATION'
    );
  }
  const seconds = CHAT_MUTE_DURATIONS[durationCode];
  const now = nowTimestamp();
  const mutedUntil = seconds === null ? null : now + seconds;
  const reason = (input.reason ?? '').trim() || null;

  await prisma.chatMute.upsert({
    where: { chatId_userId: { chatId, userId } },
    create: {
      chatId,
      userId,
      adminId,
      reason,
      mutedUntil: mutedUntil === null ? null : BigInt(mutedUntil),
      createdAt: BigInt(now),
    },
    update: {
      adminId,
      reason,
      mutedUntil: mutedUntil === null ? null : BigInt(mutedUntil),
      createdAt: BigInt(now),
    },
  });

  const untilText =
    mutedUntil === null
      ? 'до снятия'
      : new Date(mutedUntil * 1000).toLocaleString('ru-RU');
  await postSystemMessage(
    chatId,
    adminId,
    `Участник ограничен в отправке сообщений ${untilText}${reason ? `: ${reason}` : ''}`
  );
  await audit(adminId, 'CHAT_MUTE_MEMBER', userId, { chatId, durationCode, reason });
  await notifyTarget(userId, `Вы ограничены в отправке сообщений в чате ${untilText}`, {
    chatId,
    mutedUntil,
    reason,
  });

  return getChatRestrictionState(chatId, userId);
};

/** Снять мут (ответ 1.2: срок «до снятия» снимается так же). */
export const unmuteChatMember = async (input: {
  chatId: string;
  userId: string;
  adminId: string;
}): Promise<ChatRestrictionState> => {
  const { chatId, userId, adminId } = input;
  await assertCanRestrict(chatId, adminId, userId);

  const existing = await prisma.chatMute.findUnique({
    where: { chatId_userId: { chatId, userId } },
    select: { id: true },
  });
  if (!existing) {
    throw new ChatRestrictionError('Участник не в муте', 404, 'NOT_MUTED');
  }

  await prisma.chatMute.delete({ where: { chatId_userId: { chatId, userId } } });
  await postSystemMessage(chatId, adminId, 'Ограничение на отправку сообщений снято');
  await audit(adminId, 'CHAT_UNMUTE_MEMBER', userId, { chatId });

  return getChatRestrictionState(chatId, userId);
};

/**
 * Заблокировать участника в чате (ответ 1.3): срок постоянный
 * (`expiresAt = null`), снимается только разбаном (unbanChatMember).
 */
export const banChatMember = async (input: {
  chatId: string;
  userId: string;
  adminId: string;
  reason?: string;
}): Promise<ChatRestrictionState> => {
  const { chatId, userId, adminId } = input;
  await assertCanRestrict(chatId, adminId, userId);

  // Решение владельца 23.12.2026 (тик. 1798026591, ответ 3): бан мгновенный,
  // но выписать его можно только после 7-го предупреждения пользователя
  // (порог WARNING_BAN_THRESHOLD = 7, warningService).
  const warningStats = await getWarningStats(userId);
  if (!warningStats.banRoadOpen) {
    throw new ChatRestrictionError(
      `Бан возможен только после 7 предупреждений (сейчас ${warningStats.total})`,
      400,
      'WARNING_THRESHOLD'
    );
  }

  const reason = (input.reason ?? '').trim() || null;
  const now = nowTimestamp();

  await prisma.chatBan.upsert({
    where: { chatId_userId: { chatId, userId } },
    create: {
      chatId,
      userId,
      adminId,
      reason,
      expiresAt: null,
      createdAt: BigInt(now),
    },
    update: { adminId, reason, expiresAt: null, createdAt: BigInt(now) },
  });

  // Забаненный не может состоять в чате (ответ 1.3: «нельзя войти/писать»):
  // убираем членство, чтобы getChats/getChatInfo его не отдавали. Снять бан —
  // значит вернуть участника (см. unbanChatMember).
  await prisma.userChat
    .delete({ where: { userId_chatId: { userId, chatId } } })
    .catch(() => {});

  await postSystemMessage(
    chatId,
    adminId,
    `Участник заблокирован в этом чате${reason ? `: ${reason}` : ''}`
  );
  await audit(adminId, 'CHAT_BAN_MEMBER', userId, { chatId, reason });
  await notifyTarget(userId, `Вы заблокированы в этом чате${reason ? `: ${reason}` : ''}`, {
    chatId,
    reason,
  });

  return getChatRestrictionState(chatId, userId);
};

/**
 * Разбанить участника (отмена постоянного бана, ответ 1.3).
 * Право проверяется без `assertCanRestrict`: бан удалил запись `userChat`,
 * поэтому `hasChatPermission` вернул бы false и owner не смог бы разбанить.
 * Правила owner/самости для разбана неприменимы (забаненный не owner и не может
 * разбанить сам себя — у него нет доступа к маршруту).
 */
export const unbanChatMember = async (input: {
  chatId: string;
  userId: string;
  adminId: string;
}): Promise<ChatRestrictionState> => {
  const { chatId, userId, adminId } = input;
  const allowed = await hasChatPermission(chatId, adminId, 'members.moderate');
  if (!allowed) {
    throw new ChatRestrictionError(
      'Недостаточно прав: нужна «Модерация участников»',
      403,
      'permission_required'
    );
  }

  const existing = await prisma.chatBan.findUnique({
    where: { chatId_userId: { chatId, userId } },
    select: { id: true },
  });
  if (!existing) {
    throw new ChatRestrictionError('Участник не заблокирован', 404, 'NOT_BANNED');
  }

  await prisma.chatBan.delete({ where: { chatId_userId: { chatId, userId } } });

  // Возвращаем участника в чат (бан убирал членство).
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { id: true },
  });
  if (!membership) {
    const now = BigInt(nowTimestamp());
    await prisma.userChat
      .create({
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
      })
      .catch(() => {});
  }

  await postSystemMessage(chatId, adminId, 'Блокировка участника снята');
  await audit(adminId, 'CHAT_UNBAN_MEMBER', userId, { chatId });

  return getChatRestrictionState(chatId, userId);
};

/** Список активных ограничений чата (GET .../restrictions). */
export const listChatRestrictions = async (
  chatId: string
): Promise<{
  bans: Array<{ userId: string; username: string | null; displayName: string | null; reason: string | null; createdAt: number | null }>;
  mutes: Array<{ userId: string; username: string | null; displayName: string | null; reason: string | null; mutedUntil: number | null; createdAt: number }>;
}> => {
  const now = nowTimestamp();
  const [bans, mutes] = await Promise.all([
    prisma.chatBan.findMany({
      where: { chatId },
      include: { user: { select: { username: true, displayName: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.chatMute.findMany({
      where: { chatId },
      include: { user: { select: { username: true, displayName: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return {
    bans: bans
      .filter((b) => b.expiresAt === null || Number(b.expiresAt) > now)
      .map((b) => ({
        userId: b.userId,
        username: b.user.username,
        displayName: b.user.displayName,
        reason: b.reason,
        createdAt: toNumber(b.createdAt),
      })),
    mutes: mutes
      .filter((m) => m.mutedUntil === null || Number(m.mutedUntil) > now)
      .map((m) => ({
        userId: m.userId,
        username: m.user.username,
        displayName: m.user.displayName,
        reason: m.reason,
        mutedUntil: toNumber(m.mutedUntil),
        createdAt: Number(m.createdAt),
      })),
  };
};

/**
 * Активные чатовые баны пользователя (п.8: экран «Вы заблокированы в этом
 * чате» + «Обжаловать»).
 */
export const getMyChatBans = async (
  userId: string
): Promise<Array<{ chatId: string; chatName: string | null; reason: string | null; createdAt: number | null }>> => {
  const rows = await prisma.chatBan.findMany({
    where: { userId },
    include: { chat: { select: { id: true, name: true, type: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return rows
    .filter((b) => b.expiresAt === null || Number(b.expiresAt) > nowTimestamp())
    .map((b) => ({
      chatId: b.chatId,
      chatName: b.chat.name || (b.chat.type === 'channel' ? 'Канал' : 'Чат'),
      reason: b.reason,
      createdAt: toNumber(b.createdAt),
    }));
};

/** Максимальная длина текста апелляции (как у глобального бан-апела). */
export const CHAT_BAN_APPEAL_MAX_LENGTH = 2000;

/**
 * Подать апелляцию на чатовый бан (п.8, решение 1.3 «Обжаловать»).
 * Отказы: 400 (пустой/слишком длинный текст), 404 (бана нет), 409 (уже на
 * рассмотрении).
 */
export const submitChatBanAppeal = async (input: {
  chatId: string;
  userId: string;
  text: string;
}): Promise<{ id: string; chatId: string; text: string; decision: string | null; createdAt: number }> => {
  const text = (input.text ?? '').trim();
  if (!text) {
    throw new ChatRestrictionError(
      'Опишите ситуацию: текст обращения обязателен',
      400,
      'APPEAL_TEXT_REQUIRED'
    );
  }
  if (text.length > CHAT_BAN_APPEAL_MAX_LENGTH) {
    throw new ChatRestrictionError(
      `Текст обращения не длиннее ${CHAT_BAN_APPEAL_MAX_LENGTH} символов`,
      400,
      'APPEAL_TEXT_TOO_LONG'
    );
  }

  const ban = await prisma.chatBan.findUnique({
    where: { chatId_userId: { chatId: input.chatId, userId: input.userId } },
    select: { id: true },
  });
  if (!ban) {
    throw new ChatRestrictionError(
      'Блокировка в этом чате не найдена — обжаловать нечего',
      404,
      'NO_ACTIVE_BAN'
    );
  }

  const pending = await prisma.chatBanAppeal.findFirst({
    where: { chatId: input.chatId, userId: input.userId, decision: null },
    select: { id: true },
  });
  if (pending) {
    throw new ChatRestrictionError(
      'Обращение уже подано и находится на рассмотрении',
      409,
      'APPEAL_ALREADY_PENDING'
    );
  }

  const now = BigInt(nowTimestamp());
  const appeal = await prisma.chatBanAppeal.create({
    data: {
      chatId: input.chatId,
      userId: input.userId,
      text,
      decision: null,
      createdAt: now,
      updatedAt: now,
    },
  });

  // Уведомление админам чата (опционально — не роняем подачу).
  const admins = await prisma.userChat.findMany({
    where: { chatId: input.chatId, role: { in: ['owner', 'admin'] } },
    select: { userId: true },
  });
  await Promise.all(
    admins.map((a) =>
      notifyUser({
        userId: a.userId,
        kind: 'moderation',
        source: 'Модерация Balloo',
        body: 'Участник чата обжалует блокировку — проверьте обращение',
        payload: { chatId: input.chatId, appealId: appeal.id },
      }).catch(() => {})
    )
  );

  return {
    id: appeal.id,
    chatId: appeal.chatId,
    text: appeal.text,
    decision: appeal.decision,
    createdAt: Number(appeal.createdAt),
  };
};

/** Последняя апелляция участника по чатовому бану (статус «Обжаловать»). */
export const getChatBanAppealStatus = async (
  chatId: string,
  userId: string
): Promise<{ id: string; text: string; decision: string | null; createdAt: number } | null> => {
  const appeal = await prisma.chatBanAppeal.findFirst({
    where: { chatId, userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, text: true, decision: true, createdAt: true },
  });
  if (!appeal) return null;
  return {
    id: appeal.id,
    text: appeal.text,
    decision: appeal.decision,
    createdAt: Number(appeal.createdAt),
  };
};

/**
 * Проверка ограничений перед отправкой сообщения (п.5 тикета).
 * Возвращает null, если писать можно; иначе — ошибку с кодом и деталями:
 *   • бан → 403 CHAT_BANNED;
 *   • мут → 403 CHAT_MUTED (+ mutedUntil в теле ошибки).
 */
export const assertCanPostMessage = async (
  chatId: string,
  userId: string
): Promise<void> => {
  const state = await getChatRestrictionState(chatId, userId);
  if (state.banned) {
    throw new ChatRestrictionError(
      state.banReason
        ? `Вы заблокированы в этом чате: ${state.banReason}`
        : 'Вы заблокированы в этом чате',
      403,
      'CHAT_BANNED',
      { chatId, reason: state.banReason }
    );
  }
  if (state.muted) {
    throw new ChatRestrictionError(
      state.mutedUntil
        ? `Вы ограничены в отправке сообщений до ${new Date(state.mutedUntil * 1000).toLocaleString('ru-RU')}`
        : 'Вы ограничены в отправке сообщений в этом чате',
      403,
      'CHAT_MUTED',
      { chatId, mutedUntil: state.mutedUntil, reason: state.muteReason }
    );
  }
};
