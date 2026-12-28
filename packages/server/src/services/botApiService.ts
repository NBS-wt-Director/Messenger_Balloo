// botApiService.ts — Bot API (тик. 1798401132, шаг 2): бот отправляет
// сообщения в привязанную группу и читает её историю по своему API-токену.
//
// Авторизация бота (решено по стилю кода): Authorization: Bearer <bot token>
// (как у пользовательского API) либо токен в пути /api/v1/bots/<token>/...
// (контракт UI-заглушки BotsScreen: POST /api/v1/bots/{token}/sendMessage).
//
// Сообщения создаются через существующий messageService от имени User-учётки
// бота (botUserId, паттерн support/bug-ботов): реальные строки Message,
// доставка WS-клиентам (message.received) и webhook-уведомления — без дублей
// логики.

import { PrismaClient } from '@prisma/client';
import { sendMessage, getMessages } from './messageService';
import type { SendMessageInput } from './messageService';

const prisma = new PrismaClient();

export interface BotAccount {
  id: string;
  name: string;
  token: string;
  groupId: string | null;
  botUserId: string | null;
  webhookUrl: string | null;
}

export class BotApiError extends Error {
  constructor(
    message: string,
    /** unauthorized | forbidden | bad_request */
    public readonly code: 'unauthorized' | 'forbidden' | 'bad_request'
  ) {
    super(message);
    this.name = 'BotApiError';
  }
}

// Найти бота по API-токену (тик. 1798401121: токен известен только владельцу)
export const findBotByToken = async (token: string): Promise<BotAccount | null> => {
  if (!token || typeof token !== 'string') return null;
  const bot = await prisma.bot.findUnique({
    where: { token },
    select: { id: true, name: true, token: true, groupId: true, botUserId: true, webhookUrl: true },
  });
  return bot ?? null;
};

/**
 * Бот отправляет сообщение в свою привязанную группу (тик. 1798401132, шаг 2а).
 * Бот работает только в своей группе: chatId в запросе не обязателен, но если
 * указан — обязан совпадать с groupId.
 */
export const sendBotMessage = async (
  bot: BotAccount,
  input: { content?: string; chatId?: string; replyToId?: string; type?: string }
) => {
  if (!bot.groupId || !bot.botUserId) {
    throw new BotApiError('Бот не привязан к группе', 'bad_request');
  }
  if (input.chatId && input.chatId !== bot.groupId) {
    throw new BotApiError('Бот работает только в своей привязанной группе', 'forbidden');
  }
  if (!input.content || typeof input.content !== 'string' || input.content.trim() === '') {
    throw new BotApiError('Поле "content" обязательно', 'bad_request');
  }

  const messageInput: SendMessageInput = {
    chatId: bot.groupId,
    type: (input.type as SendMessageInput['type']) || 'text',
    content: input.content,
    replyToId: input.replyToId,
  };

  // sendMessage пишет реальное сообщение (Message.senderId = botUserId),
  // рассылает message.received по WS и триггерит webhook-доставку боту.
  return sendMessage(bot.botUserId, messageInput);
};

/**
 * Чтение ботом последних сообщений/истории привязанной группы
 * (тик. 1798401132, шаг 2в). Cursor/limit — как у обычной истории чата.
 */
export const getBotMessages = async (
  bot: BotAccount,
  params: { limit?: number; cursor?: string; before?: string; after?: string; search?: string }
) => {
  if (!bot.groupId || !bot.botUserId) {
    throw new BotApiError('Бот не привязан к группе', 'bad_request');
  }

  return getMessages({
    chatId: bot.groupId,
    userId: bot.botUserId,
    limit: params.limit,
    cursor: params.cursor,
    before: params.before ? BigInt(params.before) : undefined,
    after: params.after ? BigInt(params.after) : undefined,
    search: params.search,
  });
};
