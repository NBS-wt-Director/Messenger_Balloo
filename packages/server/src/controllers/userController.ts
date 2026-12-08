import { Request, Response, NextFunction } from 'express';
import {
  getMe as getMeService,
  updateMe as updateMeService,
  deleteMe as deleteMeService,
  exportUserData as exportUserService,
  getPublicProfile as getPublicProfileService,
  searchUsers as searchUsersService,
  blockUser as blockUserService,
  unblockUser as unblockUserService,
  getBlockedUsers as getBlockedUsersService,
  getContacts as getContactsService,
  addContact as addContactService,
  removeContact as removeContactService,
} from '../services/userService';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';

// ============================================================
// Получить текущего пользователя (/api/users/me)
// ============================================================

export const getMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const data = await getMeService(userId);
    res.json(data);
  } catch (error: any) {
    if (error.message === 'Пользователь не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'Аккаунт удалён') {
      // 152-ФЗ: удалённый аккаунт не должен возвращать данные
      res.status(401).json({ error: 'Unauthorized', message: 'Аккаунт удалён' });
    } else {
      internalError(res, error, 'userController.getMe');
    }
  }
};

// ============================================================
// Обновить профиль текущего пользователя (PUT /api/users/me)
// ============================================================

export const updateMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { username, displayName, bio, website, socialLinks, avatarUrl, language, isPrivate, statusText, birthDate } = req.body;

    const data = await updateMeService(userId, {
      username,
      displayName,
      bio,
      website,
      socialLinks,
      avatarUrl,
      language,
      isPrivate,
      statusText,
      birthDate,
    });

    res.json(data);
  } catch (error: any) {
    if (error.message.includes('уже занят')) {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else if (error.message.includes('Статус:') || error.message.includes('Дата рождения:')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'userController.updateMe');
    }
  }
};

// ============================================================
// Получить публичный профиль по username (GET /api/users/:username)
// ============================================================

export const getPublicProfile = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { username } = req.params;
    const viewerId = req.user?.id; // может быть undefined для неавторизованных

    const profile = await getPublicProfileService(username, viewerId);
    res.json(profile);
  } catch (error: any) {
    if (error.message === 'Пользователь не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'userController.getPublicProfile');
    }
  }
};

// ============================================================
// Поиск пользователей (GET /api/users/search?q=)
// ============================================================

export const searchUsers = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { q, page, limit } = req.query;

    if (!q || typeof q !== 'string' || q.trim().length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'Параметр "q" обязателен' });
      return;
    }

    const viewerId = (req as AuthenticatedRequest).user?.id;
    const query = q.trim();
    const pageNum = parseInt(String(page), 10) || 1;
    const limitNum = Math.min(parseInt(String(limit), 10) || 20, 50); // max 50

    const result = await searchUsersService({
      query: query,
      page: pageNum,
      limit: limitNum,
      viewerId,
    });

    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'userController.searchUsers');
  }
};

// ============================================================
// Заблокировать пользователя (POST /api/users/:id/block)
// ============================================================

export const blockUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const blockerId = req.user!.id;
    const { id: blockedId } = req.params;

    if (!blockedId) {
      res.status(400).json({ error: 'Bad Request', message: 'User ID обязателен' });
      return;
    }

    const result = await blockUserService(blockerId, blockedId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'Пользователь не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'Нельзя заблокировать себя') {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else if (error.message.includes('уже заблокирован')) {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else {
      internalError(res, error, 'userController.blockUser');
    }
  }
};

// ============================================================
// Разблокировать пользователя (DELETE /api/users/:id/block)
// ============================================================

export const unblockUser = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const blockerId = req.user!.id;
    const { id: blockedId } = req.params;

    if (!blockedId) {
      res.status(400).json({ error: 'Bad Request', message: 'User ID обязателен' });
      return;
    }

    const result = await unblockUserService(blockerId, blockedId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'Пользователь не в списке заблокированных') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'userController.unblockUser');
    }
  }
};

// ============================================================
// Получить список заблокированных (GET /api/users/me/blocked)
// ============================================================

export const getBlockedUsers = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const blockerId = req.user!.id;
    const blocked = await getBlockedUsersService(blockerId);
    res.json({ blocked });
  } catch (error: any) {
    internalError(res, error, 'userController.getBlockedUsers');
  }
};

// ============================================================
// DELETE /api/users/me — мягкое удаление аккаунта (self-service, 152-ФЗ)
// ============================================================

export const deleteMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const data = await deleteMeService(userId);
    res.json(data);
  } catch (error: any) {
    if (error.message === 'Пользователь не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'Аккаунт уже удалён') {
      res.status(410).json({ error: 'Gone', message: error.message });
    } else {
      internalError(res, error, 'userController.deleteMe');
    }
  }
};

// ============================================================
// GET /api/users/me/export — выгрузка своих данных (152-ФЗ)
// ============================================================

export const exportMe = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const data = await exportUserService(userId);

    // Отдаём файлом, чтобы браузер сохранял выгрузку, а не открывал её
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="balloo-data-export.json"');
    res.json(data);
  } catch (error: any) {
    if (error.message === 'Пользователь не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'userController.exportMe');
    }
  }
};

// ============================================================
// Список контактов (GET /api/users/contacts)
// ============================================================

export const getContacts = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const contacts = await getContactsService(userId);
    res.json(contacts);
  } catch (error: any) {
    internalError(res, error, 'userController.getContacts');
  }
};

// ============================================================
// Добавить контакт (POST /api/users/contacts/:userId)
// ============================================================

export const addContact = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { userId: contactId } = req.params;

    if (!contactId) {
      res.status(400).json({ error: 'Bad Request', message: 'userId обязателен' });
      return;
    }

    const result = await addContactService(userId, contactId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'Пользователь не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'Нельзя добавить себя в контакты') {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else if (error.message === 'Пользователь уже в контактах') {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else {
      internalError(res, error, 'userController.addContact');
    }
  }
};

// ============================================================
// Удалить контакт (DELETE /api/users/contacts/:userId)
// ============================================================

export const removeContact = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { userId: contactId } = req.params;

    if (!contactId) {
      res.status(400).json({ error: 'Bad Request', message: 'userId обязателен' });
      return;
    }

    const result = await removeContactService(userId, contactId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'Пользователь не в контактах') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'userController.removeContact');
    }
  }
};
