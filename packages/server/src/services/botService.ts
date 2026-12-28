// botService.ts — Сервис для управления ботами
//
// Тик. 1798401132 «Боты — этап 1» (решения владельца 28.12.2026):
//  - 30 → (А) доставка обновлений боту — webhook (поле webhookUrl модели);
//  - 31 → (А) бота создаёт только админ группы (owner/admin), бот = группа,
//    привязка 1:1 сразу при создании (уникальность по groupId);
//  - токен отдаётся только владельцу при создании (тик. 1798401121).

import { PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';

const prisma = new PrismaClient();

export interface CreateBotData {
  name: string;
  description?: string;
  webhookUrl?: string;
  /** Группа привязки (обязательна, тик. 1798401132: бот = группа, 1:1). */
  groupId: string;
}

export interface BotResponse {
  id: string;
  name: string;
  description: string | null;
  avatarUrl: string | null;
  isPublic: boolean;
  creatorId: string;
  groupId: string | null;
  webhookUrl: string | null;
  createdAt: number;
  updatedAt: number;
}

// Токен отдаётся ТОЛЬКО владельцу и только при создании (тик. 1798401121,
// вопрос 34: утечка токенов в списках)
export interface CreatedBotResponse extends BotResponse {
  token: string;
}

/** Коды ошибок сервиса — контроллер мапит их в HTTP-статусы. */
export class BotError extends Error {
  constructor(
    message: string,
    /** not_found | forbidden | conflict | bad_request */
    public readonly code: 'not_found' | 'forbidden' | 'conflict' | 'bad_request'
  ) {
    super(message);
    this.name = 'BotError';
  }
}

const nowSeconds = () => BigInt(Math.floor(Date.now() / 1000));

const BOT_SELECT = {
  id: true,
  name: true,
  description: true,
  avatarUrl: true,
  isPublic: true,
  creatorId: true,
  groupId: true,
  webhookUrl: true,
  createdAt: true,
  updatedAt: true,
} as const;

const toBotResponse = (bot: any): BotResponse => ({
  ...bot,
  createdAt: Number(bot.createdAt),
  updatedAt: Number(bot.updatedAt),
});

// Создать бота и привязать к группе (тик. 1798401132, шаг 3)
export const createBot = async (creatorId: string, data: CreateBotData): Promise<CreatedBotResponse> => {
  if (!data.groupId || typeof data.groupId !== 'string') {
    throw new BotError('Поле "groupId" обязательно: бот привязывается к группе', 'bad_request');
  }

  // Группа существует и это не личный чат
  const chat = await prisma.chat.findUnique({
    where: { id: data.groupId },
    select: { type: true },
  });
  if (!chat) {
    throw new BotError('Группа не найдена', 'not_found');
  }
  if (chat.type === 'direct') {
    throw new BotError('Бот привязывается к группе, а не к личному чату', 'bad_request');
  }

  // Права: создаёт только админ группы — owner/admin (модератор — нет,
  // решение 31 (А))
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId: creatorId, chatId: data.groupId } },
    select: { role: true },
  });
  if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
    throw new BotError('Создать бота может только администратор группы', 'forbidden');
  }

  // Один бот на группу (1:1). Гонку параллельных созданий держит уникальный
  // индекс bots_groupId_key (P2002 ниже), здесь — штатный конфликт для клиента.
  const existing = await prisma.bot.findUnique({
    where: { groupId: data.groupId },
    select: { id: true },
  });
  if (existing) {
    throw new BotError('К этой группе уже привязан бот', 'conflict');
  }

  // User-учётка бота (паттерн support/bug-ботов): от её имени бот пишет
  // сообщения в группу через messageService (Message.senderId — FK на users).
  // Роль 'writer' в членстве — пишет при любом ChatSettings.whoCanWrite,
  // но правами управления в группе не обладает.
  const accountName = `bot_${randomBytes(8).toString('hex')}`;
  const ts = nowSeconds();

  try {
    const bot = await prisma.$transaction(async (tx) => {
      const account = await tx.user.create({
        data: {
          username: accountName,
          displayName: data.name,
          role: 'user',
          status: 'active',
          language: 'ru',
          createdAt: ts,
          updatedAt: ts,
        },
      });
      await tx.publicProfile.create({
        data: {
          userId: account.id,
          username: accountName,
          displayName: data.name,
          createdAt: ts,
          updatedAt: ts,
        },
      });
      await tx.userChat.create({
        data: {
          userId: account.id,
          chatId: data.groupId,
          role: 'writer',
          joinedAt: ts,
          lastRead: ts,
        },
      });
      return tx.bot.create({
        data: {
          creatorId,
          name: data.name,
          description: data.description ?? null,
          webhookUrl: data.webhookUrl ?? null,
          groupId: data.groupId,
          botUserId: account.id,
          isPublic: true,
        },
        select: { ...BOT_SELECT, token: true },
      });
    });

    return {
      ...toBotResponse(bot),
      token: bot.token,
    };
  } catch (e: any) {
    // Гонка двух одновременных созданий для одной группы ловится индексом
    if (e?.code === 'P2002') {
      throw new BotError('К этой группе уже привязан бот', 'conflict');
    }
    throw e;
  }
};

// Получить все публичные боты (без токенов — тик. 1798401121)
export const getBots = async (): Promise<BotResponse[]> => {
  const bots = await prisma.bot.findMany({
    where: { isPublic: true },
    select: BOT_SELECT,
    orderBy: { createdAt: 'desc' },
  });

  return bots.map(toBotResponse);
};

// Получить одного бота по ID (без токена — тик. 1798401121)
export const getBot = async (botId: string): Promise<BotResponse | null> => {
  const bot = await prisma.bot.findUnique({
    where: { id: botId },
    select: BOT_SELECT,
  });

  if (!bot) return null;

  return toBotResponse(bot);
};

// Удалить бота
export const deleteBot = async (botId: string, userId: string): Promise<void> => {
  const bot = await prisma.bot.findUnique({
    where: { id: botId },
  });

  if (!bot) {
    throw new BotError('Бот не найден', 'not_found');
  }

  if (bot.creatorId !== userId) {
    throw new BotError('Доступ запрещён', 'forbidden');
  }

  await prisma.bot.delete({
    where: { id: botId },
  });

  // Чистка учётки бота (тик. 1798401132): членство убираем всегда, саму
  // User-строку — только если бот не успел написать сообщений (FK
  // messages.senderId → users.id запрещает удаление автора сообщений).
  if (bot.botUserId) {
    if (bot.groupId) {
      await prisma.userChat.deleteMany({
        where: { userId: bot.botUserId, chatId: bot.groupId },
      });
    }
    try {
      await prisma.user.delete({ where: { id: bot.botUserId } });
    } catch {
      // Учётка остаётся: её сообщения уже в истории группы
    }
  }
};
