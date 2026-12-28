// botApiController.ts — Контроллер Bot API (тик. 1798401132, шаг 2):
// POST .../sendMessage, GET .../messages (чтение истории привязанной группы).
//
// Авторизация бота — токен в пути (:token, контракт UI-заглушки BotsScreen)
// либо Authorization: Bearer <bot token>; проверка выполняется в botAuth
// (routes/botApi.ts), здесь req.bot уже найден.

import { Request, Response, NextFunction } from 'express';
import { internalError } from '../middleware/errorHandler';
import {
  sendBotMessage,
  getBotMessages,
  BotApiError,
  type BotAccount,
} from '../services/botApiService';

export interface BotAuthenticatedRequest extends Request {
  bot?: BotAccount;
}

const mapBotApiError = (res: Response, error: BotApiError): void => {
  const status =
    error.code === 'unauthorized' ? 401 : error.code === 'forbidden' ? 403 : 400;
  res.status(status).json({ error: error.code, message: error.message });
};

// ============================================================
// POST /api/v1/bots/[<token>/]sendMessage — бот пишет в свою группу
// ============================================================

export const sendBotMessageCtrl = async (
  req: BotAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const bot = req.bot!;
    const { content, chatId, replyToId, type } = req.body ?? {};

    const message = await sendBotMessage(bot, { content, chatId, replyToId, type });
    res.status(201).json(message);
  } catch (error: any) {
    if (error instanceof BotApiError) {
      mapBotApiError(res, error);
      return;
    }
    internalError(res, error, 'botApiController.sendBotMessageCtrl');
  }
};

// ============================================================
// GET /api/v1/bots/[<token>/]messages — чтение истории привязанной группы
// ============================================================

export const getBotMessagesCtrl = async (
  req: BotAuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const bot = req.bot!;
    const { limit, cursor, before, after, search } = req.query as Record<string, string>;

    const parsedLimit = limit ? Number(limit) : undefined;
    if (parsedLimit !== undefined && (!Number.isInteger(parsedLimit) || parsedLimit < 1 || parsedLimit > 100)) {
      res.status(400).json({ error: 'bad_request', message: '"limit" должен быть целым числом 1..100' });
      return;
    }

    const history = await getBotMessages(bot, {
      limit: parsedLimit,
      cursor,
      before,
      after,
      search,
    });
    res.json(history);
  } catch (error: any) {
    if (error instanceof BotApiError) {
      mapBotApiError(res, error);
      return;
    }
    internalError(res, error, 'botApiController.getBotMessagesCtrl');
  }
};
