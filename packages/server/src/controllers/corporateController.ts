// Корпоративные настройки группы — контроллеры (тик. 1798055700).
import { Request, Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  listOffices,
  createOffice,
  updateOffice,
  deleteOffice,
  listShowcase,
  createShowcaseItem,
  updateShowcaseItem,
  deleteShowcaseItem,
  listAdditionalChats,
  setChatAdmin,
  createAdvertisingOrder,
  listAdvertisingOrders,
} from '../services/corporateService';

const needIds = (req: Request, res: Response, keys: string[]): boolean => {
  const missing = keys.filter((k) => !(req.params as Record<string, string>)[k]);
  if (missing.length) {
    res.status(400).json({ error: 'Bad Request', message: `${missing.join(', ')} обязателен` });
    return false;
  }
  return true;
};

const handleError = (res: Response, error: any, tag: string): void => {
  const message: string = error?.message ?? '';
  if (message.includes('Доступ запрещён')) {
    res.status(403).json({ error: 'Forbidden', message });
  } else if (message.includes('не найден')) {
    res.status(404).json({ error: 'Not Found', message });
  } else if (message.includes('обязател') || message.includes('длиннее')) {
    res.status(400).json({ error: 'Bad Request', message });
  } else {
    internalError(res, error, `corporateController.${tag}`);
  }
};

// ── Офисы / расписание ───────────────────────────────────────────────

export const getOffices = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    res.json(await listOffices(req.params.id, req.user!.id));
  } catch (error) {
    handleError(res, error, 'getOffices');
  }
};

export const postOffice = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    const { name, address, scheduleWeekdays, scheduleWeekend } = req.body ?? {};
    res.status(201).json(
      await createOffice(req.params.id, req.user!.id, {
        name,
        address,
        scheduleWeekdays,
        scheduleWeekend,
      })
    );
  } catch (error) {
    handleError(res, error, 'postOffice');
  }
};

export const patchOffice = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id', 'officeId'])) return;
    const { name, address, scheduleWeekdays, scheduleWeekend } = req.body ?? {};
    res.json(
      await updateOffice(req.params.id, req.params.officeId, req.user!.id, {
        name,
        address,
        scheduleWeekdays,
        scheduleWeekend,
      })
    );
  } catch (error) {
    handleError(res, error, 'patchOffice');
  }
};

export const removeOffice = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id', 'officeId'])) return;
    res.json(await deleteOffice(req.params.id, req.params.officeId, req.user!.id));
  } catch (error) {
    handleError(res, error, 'removeOffice');
  }
};

// ── Витрина ──────────────────────────────────────────────────────────

export const getShowcase = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    res.json(await listShowcase(req.params.id, req.user!.id));
  } catch (error) {
    handleError(res, error, 'getShowcase');
  }
};

export const postShowcaseItem = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    const { title, description, type, fileUrl, isActive } = req.body ?? {};
    res.status(201).json(
      await createShowcaseItem(req.params.id, req.user!.id, {
        title,
        description,
        type,
        fileUrl,
        isActive,
      })
    );
  } catch (error) {
    handleError(res, error, 'postShowcaseItem');
  }
};

export const patchShowcaseItem = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id', 'itemId'])) return;
    const { title, description, type, fileUrl, isActive } = req.body ?? {};
    res.json(
      await updateShowcaseItem(req.params.id, req.params.itemId, req.user!.id, {
        title,
        description,
        type,
        fileUrl,
        isActive,
      })
    );
  } catch (error) {
    handleError(res, error, 'patchShowcaseItem');
  }
};

export const removeShowcaseItem = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id', 'itemId'])) return;
    res.json(await deleteShowcaseItem(req.params.id, req.params.itemId, req.user!.id));
  } catch (error) {
    handleError(res, error, 'removeShowcaseItem');
  }
};

// ── Чаты клиентов/сотрудников ────────────────────────────────────────

export const getAdditionalChats = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    res.json(await listAdditionalChats(req.params.id, req.user!.id));
  } catch (error) {
    handleError(res, error, 'getAdditionalChats');
  }
};

export const patchClientChatAdmins = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    const { targetChatId, adminUserId, action } = req.body ?? {};
    res.json(
      await setChatAdmin(req.params.id, req.user!.id, {
        kind: 'client',
        targetChatId,
        adminUserId,
        action,
      })
    );
  } catch (error) {
    handleError(res, error, 'patchClientChatAdmins');
  }
};

export const patchEmployeeChatAdmins = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    const { targetChatId, adminUserId, action } = req.body ?? {};
    res.json(
      await setChatAdmin(req.params.id, req.user!.id, {
        kind: 'employee',
        targetChatId,
        adminUserId,
        action,
      })
    );
  } catch (error) {
    handleError(res, error, 'patchEmployeeChatAdmins');
  }
};

// ── Реклама ──────────────────────────────────────────────────────────

export const postAdvertising = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    const { advertiserContact, message } = req.body ?? {};
    res.status(201).json(
      await createAdvertisingOrder(req.params.id, req.user!.id, { advertiserContact, message })
    );
  } catch (error) {
    handleError(res, error, 'postAdvertising');
  }
};

export const getAdvertising = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    if (!needIds(req, res, ['id'])) return;
    res.json(await listAdvertisingOrders(req.params.id, req.user!.id));
  } catch (error) {
    handleError(res, error, 'getAdvertising');
  }
};