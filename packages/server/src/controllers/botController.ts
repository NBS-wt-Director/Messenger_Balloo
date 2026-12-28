// botController.ts — Контроллер для управления ботами

import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  createBot,
  getBots,
  getBot,
  deleteBot,
  BotError,
} from '../services/botService';

// Маппинг BotError → HTTP-статус (тик. 1798401132: права админов группы,
// конфликт 1:1-привязки)
const mapBotError = (res: Response, error: BotError): void => {
  const status =
    error.code === 'not_found'
      ? 404
      : error.code === 'forbidden'
        ? 403
        : error.code === 'conflict'
          ? 409
          : 400;
  res.status(status).json({ error: error.code, message: error.message });
};

// ============================================================
// GET /api/bots — список ботов
// ============================================================

export const getBotsCtrl = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const bots = await getBots();
    res.json(bots);
  } catch (error: any) {
    internalError(res, error, 'botController.getBotsCtrl');
  }
};

// ============================================================
// POST /api/bots — создание бота (тик. 1798401132: только админ группы,
// бот привязывается к группе 1:1 при создании)
// ============================================================

export const createBotCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { name, description, webhookUrl, groupId } = req.body;

    if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'Поле "name" обязательно' });
      return;
    }

    const bot = await createBot(userId, { name, description, webhookUrl, groupId });
    res.status(201).json(bot);
  } catch (error: any) {
    if (error instanceof BotError) {
      mapBotError(res, error);
      return;
    }
    internalError(res, error, 'botController.createBotCtrl');
  }
};

// ============================================================
// DELETE /api/bots/:id — удаление бота
// ============================================================

export const deleteBotCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: botId } = req.params;

    if (!botId) {
      res.status(400).json({ error: 'Bad Request', message: 'Bot ID обязателен' });
      return;
    }

    await deleteBot(botId, userId);
    res.json({ message: 'Бот удалён' });
  } catch (error: any) {
    if (error instanceof BotError) {
      mapBotError(res, error);
    } else {
      internalError(res, error, 'botController.deleteBotCtrl');
    }
  }
};
