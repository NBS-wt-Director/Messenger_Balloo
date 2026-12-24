// «Инагент»: локализация группы — контроллеры (тик. 1798055900).
import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  listLocalizations,
  upsertLocalizations,
  createLocalizationRequest,
} from '../services/localizationService';

const handleError = (res: Response, error: any, tag: string): void => {
  const message: string = error?.message ?? '';
  if (message.includes('Доступ запрещён')) {
    res.status(403).json({ error: 'Forbidden', message });
  } else if (message.includes('не найден')) {
    res.status(404).json({ error: 'Not Found', message });
  } else if (message.includes('обязател') || message.includes('длиннее') || message.includes('Некорректная')) {
    res.status(400).json({ error: 'Bad Request', message });
  } else {
    internalError(res, error, `localizationController.${tag}`);
  }
};

export const getLocalizations = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    res.json(await listLocalizations(req.params.id, req.user!.id));
  } catch (error) {
    handleError(res, error, 'getLocalizations');
  }
};

export const putLocalizations = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { countries } = req.body ?? {};
    res.json(await upsertLocalizations(req.params.id, req.user!.id, { countries }));
  } catch (error) {
    handleError(res, error, 'putLocalizations');
  }
};

// Публичная заявка на локализацию (внешний заявитель не авторизован).
export const postPublicLocalizationRequest = async (
  req: Request,
  res: Response
): Promise<void> => {
  try {
    const { country, contact, message } = req.body ?? {};
    res.status(201).json(
      await createLocalizationRequest(req.params.id, { country, contact, message })
    );
  } catch (error) {
    handleError(res, error, 'postPublicLocalizationRequest');
  }
};
