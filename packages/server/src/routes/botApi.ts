// botApi.ts — Bot API (тик. 1798401132, шаг 2)
//
// Контракт (внешний API бота):
//   POST /api/v1/bots/sendMessage          (Authorization: Bearer <bot token>)
//   POST /api/v1/bots/:token/sendMessage   (токен в пути — контракт UI-заглушки)
//   GET  /api/v1/bots/messages             (Authorization: Bearer <bot token>)
//   GET  /api/v1/bots/:token/messages      (токен в пути)
// Updates доставляются webhook'ом на bot.webhookUrl (botWebhookService),
// long polling не реализован (решение 30 → (А)).

import { Router, Request, Response, NextFunction } from 'express';
import { findBotByToken, type BotAccount } from '../services/botApiService';
import {
  sendBotMessageCtrl,
  getBotMessagesCtrl,
  type BotAuthenticatedRequest,
} from '../controllers/botApiController';

const router = Router() as import('express').Router;

// Авторизация бота по API-токену: токен из пути (:token) либо из
// Authorization: Bearer (стиль остального API). Неверный токен — 401.
const botAuth = async (req: BotAuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const pathToken = typeof req.params.token === 'string' ? req.params.token : undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const token = pathToken || bearerToken;

    const bot: BotAccount | null = token ? await findBotByToken(token) : null;
    if (!bot) {
      res.status(401).json({ error: 'unauthorized', message: 'Неверный токен бота' });
      return;
    }

    req.bot = bot;
    next();
  } catch (error) {
    res.status(500).json({ error: 'internal', message: 'Внутренняя ошибка сервера' });
  }
};

// Authorization: Bearer <bot token>
router.post('/sendMessage', botAuth, sendBotMessageCtrl);
router.get('/messages', botAuth, getBotMessagesCtrl);

// Токен в пути (UI-контракт: POST /api/v1/bots/{token}/sendMessage)
router.post('/:token/sendMessage', botAuth, sendBotMessageCtrl);
router.get('/:token/messages', botAuth, getBotMessagesCtrl);

export { router };
