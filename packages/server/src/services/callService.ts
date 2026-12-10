// callService.ts — Сервис для истории и инициации звонков (тик. 1792160007)

import { PrismaClient } from '@prisma/client';
import { ensureMutualContacts } from './userService';
import { notifyIncomingCall } from './notificationService';

const prisma = new PrismaClient();

export interface CallRecord {
  id: string;
  contactName: string;
  contactAvatar?: string | null;
  type: 'incoming' | 'outgoing' | 'missed';
  timestamp: number;
  duration: number;
}

// Получить историю звонков (GET /api/calls)
export const getCallHistory = async (
  userId: string,
  filter?: 'all' | 'incoming' | 'outgoing' | 'missed',
  page = 1,
  limit = 50
) => {
  const skip = (page - 1) * limit;

  const where: any = { participants: { some: { userId } } };
  if (filter === 'missed') {
    where.status = 'missed';
  }

  const [calls, total] = await Promise.all([
    prisma.call.findMany({
      where,
      include: {
        participants: {
          include: { user: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.call.count({ where }),
  ]);

  const items: CallRecord[] = calls.map((c) => {
    const other = c.participants.find((p) => p.userId !== userId);
    const otherUser = other?.user;
    let type: 'incoming' | 'outgoing' | 'missed' = 'outgoing';
    if (c.status === 'missed') type = 'missed';
    else if (otherUser && c.participants.some((p) => p.userId === userId && p.joinedAt === c.startedAt)) {
      type = 'incoming';
    }

    return {
      id: c.id,
      contactName: otherUser?.displayName || otherUser?.username || 'Неизвестный',
      contactAvatar: otherUser?.avatarUrl,
      type,
      timestamp: Number(c.startedAt ?? c.createdAt),
      duration: c.endedAt && c.startedAt ? Number(c.endedAt) - Number(c.startedAt) : 0,
    };
  });

  return {
    calls: items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  };
};

// Инициация звонка (POST /api/calls)
export const createCall = async (
  callerId: string,
  calleeId: string,
  type: 'audio' | 'video' = 'audio'
) => {
  if (callerId === calleeId) {
    throw new Error('Нельзя позвонить самому себе');
  }

  const callee = await prisma.user.findUnique({ where: { id: calleeId } });
  if (!callee) {
    throw new Error('Пользователь не найден');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  // Прямой чат между caller и callee (создаётся при необходимости).
  // `every` не годится: для чата с 0 участников он истинен vacuously.
  const found = await prisma.chat.findFirst({
    where: {
      type: 'direct',
      AND: [
        { members: { some: { userId: callerId } } },
        { members: { some: { userId: calleeId } } },
      ],
    },
    include: { members: { select: { userId: true } } },
  });
  const existing = found && found.members.length === 2 ? found : null;

  const chat =
    existing ??
    (await prisma.chat.create({
      data: {
        type: 'direct',
        createdAt: now,
        updatedAt: now,
        members: {
          create: [
            { userId: callerId, role: 'member', joinedAt: now },
            { userId: calleeId, role: 'member', joinedAt: now },
          ],
        },
      },
    }));

  // Автосоздание контактов (тик. 1795270823): позвонившие становятся
  // контактами друг друга.
  await ensureMutualContacts(callerId, calleeId);

  const call = await prisma.call.create({
    data: {
      chatId: chat.id,
      type,
      status: 'ongoing',
      isGroup: false,
      startedAt: now,
      createdAt: now,
      participants: {
        create: [
          { userId: callerId, joinedAt: now },
          { userId: calleeId, joinedAt: now },
        ],
      },
    },
  });

  // Тик. 1796817226 B1: входящий звонок в колокольчик и морзе-тикер подвала.
  // WS-сигнализации `call.start` клиенты не шлют (только POST /api/calls),
  // поэтому источник уведомления — здесь. Ошибка не отменяет звонок.
  await notifyIncomingCall(callerId, calleeId, type).catch((err) =>
    console.warn('[calls] notifyIncomingCall failed:', err)
  );

  return { id: call.id, chatId: call.chatId, status: call.status, startedAt: Number(call.startedAt) };
};

// Завершение звонка (POST /api/calls/:id/end)
export const endCall = async (userId: string, callId: string) => {
  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { where: { userId } } },
  });

  if (!call) {
    throw new Error('Звонок не найден');
  }

  if (call.participants.length === 0) {
    throw new Error('Доступ запрещён: вы не участник звонка');
  }

  const now = BigInt(Math.floor(Date.now() / 1000));

  await prisma.$transaction([
    prisma.call.update({
      where: { id: callId },
      data: { status: 'ended', endedAt: now },
    }),
    prisma.callParticipant.updateMany({
      where: { callId, userId },
      data: { leftAt: now },
    }),
  ]);

  return { id: callId, status: 'ended', endedAt: Number(now) };
};
