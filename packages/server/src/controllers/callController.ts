// callController.ts — Контроллер для истории и инициации звонков (тик. 1792160007)
import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import {
  getCallHistory,
  createCall,
  endCall,
  cancelCall,
  listAdminCalls,
} from '../services/callService';
import { internalError } from '../middleware/errorHandler';

export const getCallHistoryCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { filter, page, limit } = req.query;
    const validFilter = ['all', 'incoming', 'outgoing', 'missed'].includes(String(filter)) ? String(filter) : undefined;
    const pageNum = parseInt(String(page), 10) || 1;
    const limitNum = Math.min(parseInt(String(limit), 10) || 50, 100);
    const result = await getCallHistory(userId, validFilter as any, pageNum, limitNum);
    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'callController.getCallHistoryCtrl');
  }
};

// POST /api/calls — инициация звонка
export const createCallCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const callerId = req.user!.id;
    const { calleeId, type } = req.body;

    if (!calleeId) {
      res.status(400).json({ error: 'Bad Request', message: 'calleeId обязателен' });
      return;
    }

    if (type && !['audio', 'video'].includes(type)) {
      res.status(400).json({ error: 'Bad Request', message: 'type должен быть audio или video' });
      return;
    }

    const result = await createCall(callerId, calleeId, type === 'video' ? 'video' : 'audio');
    res.status(201).json(result);
  } catch (error: any) {
    if (error.message === 'Пользователь не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'Нельзя позвонить самому себе') {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else if (error.code === 'CALLEE_OFFLINE') {
      // Тик. 1797603501 п.5 (ответ 39): вызываемый не онлайн — показываем
      // звонящему конкретный статус.
      res.status(409).json({ error: 'Conflict', code: 'CALLEE_OFFLINE', message: error.message });
    } else {
      internalError(res, error, 'callController.createCallCtrl');
    }
  }
};

// POST /api/calls/:id/end — завершение звонка
export const endCallCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: callId } = req.params;

    if (!callId) {
      res.status(400).json({ error: 'Bad Request', message: 'id обязателен' });
      return;
    }

    const result = await endCall(userId, callId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'Звонок не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'callController.endCallCtrl');
    }
  }
};

// POST /api/calls/:id/cancel — отмена звонка инициатором до ответа
// (тик. 1797603501 п.5, ответ 39)
export const cancelCallCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: callId } = req.params;

    if (!callId) {
      res.status(400).json({ error: 'Bad Request', message: 'id обязателен' });
      return;
    }

    const result = await cancelCall(userId, callId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'Звонок не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message === 'Звонок уже нельзя отменить') {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else {
      internalError(res, error, 'callController.cancelCallCtrl');
    }
  }
};

/**
 * GET /api/admin/calls — админский раздел «Звонки» (тик. 1797603516):
 * список звонков (фильтры: период, статус, участник, тип) + агрегаты
 * (успех/неудача, средняя длительность). Право: calls.read.
 */
export const adminListCallsCtrl = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { period, status, type, participantId, page, limit } = _req.query;
    const result = await listAdminCalls({
      period: typeof period === 'string' ? period : undefined,
      status: typeof status === 'string' ? status : undefined,
      type: typeof type === 'string' ? type : undefined,
      participantId: typeof participantId === 'string' ? participantId : undefined,
      page: parseInt(String(page), 10) || 1,
      limit: parseInt(String(limit), 10) || 50,
    });
    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'callController.adminListCallsCtrl');
  }
};
