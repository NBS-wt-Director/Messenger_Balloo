// PR-заявки СМИ — контроллеры (тик. 1798055800).
import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  createPrRequest,
  listPrRequests,
  respondPrRequest,
} from '../services/mediaPrService';

const handleError = (res: Response, error: any, tag: string): void => {
  const message: string = error?.message ?? '';
  if (message.includes('Доступ запрещён')) {
    res.status(403).json({ error: 'Forbidden', message });
  } else if (message.includes('не найден')) {
    res.status(404).json({ error: 'Not Found', message });
  } else if (message.includes('обязател') || message.includes('длиннее') || message.includes('уже обработана')) {
    res.status(400).json({ error: 'Bad Request', message });
  } else {
    internalError(res, error, `mediaPrController.${tag}`);
  }
};

// Публичная подача заявки (СМИ не авторизовано).
export const postPublicPrRequest = async (req: Request, res: Response): Promise<void> => {
  try {
    const { fromName, fromContact, subject, message } = req.body ?? {};
    res.status(201).json(await createPrRequest(req.params.id, { fromName, fromContact, subject, message }));
  } catch (error) {
    handleError(res, error, 'postPublicPrRequest');
  }
};

export const getPrRequests = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    res.json(await listPrRequests(req.params.id, req.user!.id));
  } catch (error) {
    handleError(res, error, 'getPrRequests');
  }
};

export const acceptPrRequest = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { responseText } = req.body ?? {};
    res.json(
      await respondPrRequest(req.params.id, req.params.requestId, req.user!.id, 'accept', responseText)
    );
  } catch (error) {
    handleError(res, error, 'acceptPrRequest');
  }
};

export const rejectPrRequest = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { responseText } = req.body ?? {};
    res.json(
      await respondPrRequest(req.params.id, req.params.requestId, req.user!.id, 'reject', responseText)
    );
  } catch (error) {
    handleError(res, error, 'rejectPrRequest');
  }
};
