// Действия пользователя с платформой — контроллер (тик. 1798105300).
import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import { logUserAction } from '../services/actionLogService';

export const postActionLog = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { action, platform } = req.body ?? {};
    res.status(201).json(await logUserAction(req.user!.id, { action, platform }));
  } catch (error: any) {
    const message: string = error?.message ?? '';
    if (message.includes('обязател') || message.includes('Неизвестное')) {
      res.status(400).json({ error: 'Bad Request', message });
    } else {
      internalError(res, error, 'actionLogController.postActionLog');
    }
  }
};
