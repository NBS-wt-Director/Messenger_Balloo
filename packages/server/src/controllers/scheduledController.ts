// Отложенные сообщения (тик. 1796027870 C7)
//
// POST   /api/chats/:id/scheduled — поставить в очередь
// GET    /api/chats/:id/scheduled — список отложенных автора в этом чате
// DELETE /api/scheduled/:id       — отменить

import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  createScheduledMessage,
  listScheduledMessages,
  cancelScheduledMessage,
} from '../services/scheduledMessageService';

export const createScheduled = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const { content, type, attachments, replyToId, sendAt } = req.body ?? {};

    if (!Number.isInteger(sendAt) || sendAt <= 0) {
      res.status(400).json({ error: 'Bad Request', message: 'sendAt (unix seconds) обязателен' });
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (sendAt < nowSec) {
      res.status(400).json({ error: 'Bad Request', message: 'sendAt должен быть в будущем' });
      return;
    }
    if (typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ error: 'Bad Request', message: 'content обязателен' });
      return;
    }

    const data = await createScheduledMessage({
      chatId: id,
      authorId: req.user!.id,
      content: content.trim(),
      type: typeof type === 'string' ? type : 'text',
      attachments: Array.isArray(attachments) ? attachments : undefined,
      replyToId: typeof replyToId === 'string' ? replyToId : undefined,
      sendAt,
    });
    res.status(201).json(data);
  } catch (error: any) {
    if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не поддерживается')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'scheduledController.createScheduled');
    }
  }
};

export const getScheduled = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const data = await listScheduledMessages(id, req.user!.id);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'scheduledController.getScheduled');
    }
  }
};

export const cancelScheduled = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Маршрут: /api/chats/:id/scheduled/:scheduledId — id чата здесь не нужен,
    // отмена идёт по id записи очереди (автор проверяется в сервисе).
    const { scheduledId } = req.params;
    await cancelScheduledMessage(scheduledId, req.user!.id);
    res.json({ success: true });
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('только автор')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('Нельзя отменить')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'scheduledController.cancelScheduled');
    }
  }
};
