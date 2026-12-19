// Уведомления пользователя (тикет 1795677854).
//
// Модель `Notification` в БД была, но REST/WS для неё не было вовсе —
// колокольчик показывал заглушку, а морзе-тикер подвала не имел источника.
// Здесь: запись уведомления + доставка онлайн-получателю кадром
// `notification.new`, список и отметка прочтения.

import { PrismaClient } from '@prisma/client';
import { roomManager } from '../ws/room-manager';
import { serializeWsMessage, type WsNotificationNew } from '../ws/types';

const prisma = new PrismaClient();

export type NotificationKind =
  | 'chat'
  | 'group'
  | 'contact'
  | 'invite'
  | 'call'
  | 'update'
  | 'emergency'
  // Тик. 1797603514: предупреждения модерации и уведомления поддержки.
  | 'moderation';
export type NotificationPriority = 'notification' | 'update' | 'emergency';

const PRIORITY_BY_KIND: Record<NotificationKind, NotificationPriority> = {
  emergency: 'emergency',
  update: 'update',
  chat: 'notification',
  group: 'notification',
  contact: 'notification',
  invite: 'notification',
  call: 'notification',
  moderation: 'notification',
};

const PREVIEW_LIMIT = 200;

export interface NotifyInput {
  userId: string;
  kind: NotificationKind;
  /** Левый тикер: источник (чат/группа/контакт/приглашение/вызов/обновление) */
  source: string;
  /** Правый тикер: тело уведомления */
  body: string;
  payload?: Record<string, unknown>;
}

/**
 * Пишет уведомление в БД и, если получатель онлайн, шлёт `notification.new`.
 * Ошибка доставки не должна ломать основной сценарий (сообщение отправлено).
 */
export const notifyUser = async (input: NotifyInput) => {
  const now = Date.now();
  const preview = input.body.slice(0, PREVIEW_LIMIT);

  const row = await prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.kind,
      preview,
      payload: (input.payload ?? {}) as object,
      createdAt: BigInt(Math.floor(now / 1000)),
    },
  });

  const frame: WsNotificationNew = {
    type: 'notification.new',
    notificationId: row.id,
    kind: input.kind,
    source: input.source,
    body: preview,
    priority: PRIORITY_BY_KIND[input.kind] ?? 'notification',
    timestamp: now,
  };

  try {
    roomManager.sendToUser(input.userId, serializeWsMessage(frame));
  } catch {
    // Получатель офлайн / сокет закрыт — уведомление осталось в БД,
    // клиент дочитает его через GET /api/notifications.
  }

  return row;
};

/** Список уведомлений пользователя (новые первыми). */
export const listNotifications = async (userId: string, limit = 30) => {
  const rows = await prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: Math.min(Math.max(limit, 1), 100),
  });

  return {
    items: rows.map((r) => ({
      id: r.id,
      type: r.type,
      preview: r.preview,
      isRead: r.isRead,
      payload: r.payload ?? null,
      createdAt: r.createdAt,
    })),
    unread: rows.filter((r) => !r.isRead).length,
  };
};

/** Отметить прочитанным (свое — проверяется по userId в where). */
export const markNotificationRead = async (userId: string, notificationId: string) => {
  const result = await prisma.notification.updateMany({
    where: { id: notificationId, userId },
    data: { isRead: true },
  });
  return result.count > 0;
};

/** Имя пользователя для текста уведомления. */
const displayNameOf = async (userId: string): Promise<string> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, displayName: true },
  });
  return user?.displayName || user?.username || 'Пользователь';
};

/**
 * Приглашение принято (тик. 1796817226 B1): уведомляем пригласившего.
 * Вызывается после успешного вступления по ссылке.
 */
export const notifyInviteAccepted = async (
  inviterId: string,
  inviteeId: string,
  chatName?: string | null
) => {
  if (!inviterId || inviterId === inviteeId) return;
  const name = await displayNameOf(inviteeId);
  const body = chatName
    ? `${name} присоединился в «${chatName}»`
    : `${name} принял ваше приглашение`;

  await notifyUser({
    userId: inviterId,
    kind: 'invite',
    source: 'Приглашение',
    body,
    payload: { inviteeId, chatName: chatName ?? null },
  });
};

/**
 * Входящий звонок (тик. 1796817226 B1): уведомляем вызываемого.
 * WS-кадр `call.incoming` шлёт контроллер; здесь — запись в колокольчик
 * и морзе-тикер подвала.
 */
export const notifyIncomingCall = async (
  callerId: string,
  calleeId: string,
  type: 'audio' | 'video'
) => {
  if (!callerId || callerId === calleeId) return;
  const name = await displayNameOf(callerId);

  await notifyUser({
    userId: calleeId,
    kind: 'call',
    source: name,
    body: type === 'video' ? 'Входящий видеозвонок' : 'Входящий звонок',
    payload: { callerId, callType: type },
  });
};

/**
 * Заявка в контакт (тик. 1796817226 B1). В модели Contact нет статуса заявки —
 * `addContact` добавляет пользователя сразу, поэтому уведомляем добавленного:
 * «X добавил вас в контакты». kind=contact — левый тикер подвала «Контакт».
 */
export const notifyContactAdded = async (adderId: string, addedId: string) => {
  if (!adderId || adderId === addedId) return;
  const name = await displayNameOf(adderId);

  await notifyUser({
    userId: addedId,
    kind: 'contact',
    source: 'Контакт',
    body: `${name} добавил вас в контакты`,
    payload: { addedById: adderId },
  });
};

/** Разослать обновление всем онлайн (service API, тик. 1795677854 шаг 7). */
export const announceUpdate = async (text: string) => {
  const online = Array.from(roomManager.getOnlineUsers().keys());
  let delivered = 0;

  for (const userId of online) {
    await notifyUser({ userId, kind: 'update', source: 'Обновление', body: text });
    delivered += 1;
  }

  return { online: online.length, delivered };
};

// ============================================================
// Настройки уведомлений (тик. 1796458062 C1, решение Q7)
// ============================================================

/**
 * Набор полей, который экран «Уведомления» реально хранит в MVP0.5.
 * Экран показывал 34 поля, а PUT /api/users/me/notifications принимал только
 * {enabled} — всё остальное терялось. DND,quiet-режим, «Отложенные» и
 * настройки звонков скрыты на фронте до MVP1 (решение Q7).
 */
export const NOTIFICATION_PREF_DEFAULTS = {
  pushEnabled: true,
  showSenderName: true,
  showPreview: true,
  previewChars: 20,
  sound: 'standard1',
  vibration: 'weak',
  groupMentionsOnly: false,
} as const;

export type NotificationPrefKey = keyof typeof NOTIFICATION_PREF_DEFAULTS;

const PREF_KEYS = Object.keys(NOTIFICATION_PREF_DEFAULTS) as NotificationPrefKey[];

export interface NotificationPrefsResponse {
  prefs: Record<NotificationPrefKey, unknown>;
}

/** Настройки пользователя со значениями по умолчанию для незаписанных полей. */
export const getNotificationPrefs = async (userId: string): Promise<NotificationPrefsResponse> => {
  const row = await prisma.notificationPrefs.findUnique({ where: { userId } });
  const stored = (row?.prefs ?? {}) as Record<string, unknown>;

  const prefs = { ...NOTIFICATION_PREF_DEFAULTS } as Record<NotificationPrefKey, unknown>;
  for (const key of PREF_KEYS) {
    if (stored[key] !== undefined) prefs[key] = stored[key];
  }
  return { prefs };
};

/**
 * Partial-merge: обновляются только присланные ключи из белого списка.
 * Неизвестные ключи отбрасываются — иначе экран мог бы записать в JSON что
 * угодно, и форма перестала бы быть управляемой.
 */
export const updateNotificationPrefs = async (
  userId: string,
  patch: Record<string, unknown>
): Promise<NotificationPrefsResponse> => {
  const now = BigInt(Math.floor(Date.now() / 1000));
  const current = await prisma.notificationPrefs.findUnique({ where: { userId } });
  const merged = { ...((current?.prefs ?? {}) as Record<string, unknown>) };

  for (const key of PREF_KEYS) {
    if (patch[key] !== undefined) merged[key] = patch[key];
  }

  await prisma.notificationPrefs.upsert({
    where: { userId },
    update: { prefs: merged as object, updatedAt: now },
    create: {
      userId,
      prefs: merged as object,
      createdAt: now,
      updatedAt: now,
    },
  });

  return getNotificationPrefs(userId);
};

/**
 * Итог: слать ли пользователю уведомление в этот чат. Mute чата решает всегда;
 * pushEnabled выключает всплывающие push, но не колокольчик в приложении.
 */
export const shouldNotifyForChat = async (userId: string, chatId: string): Promise<boolean> => {
  const [membership, prefs] = await Promise.all([
    prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
      select: { muted: true },
    }),
    getNotificationPrefs(userId),
  ]);
  if (!membership || membership.muted) return false;
  return true;
};
