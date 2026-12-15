// permissions — проверка прав по кодам модулей (тик. 1797324754).
// Два независимых пространства:
//   • requireAdminPermission(code) — узел «Админ»: superadmin проходит всегда,
//     admin — только если superadmin выдал ему этот код (admin_permissions);
//   • requireChatAdminPermission(code) — чат/канал: owner проходит всегда,
//     остальные — если owner выдал им право в chat_admin_permissions.
import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from './auth';
import { hasAdminPermission, hasChatPermission } from '../services/reactionService';

export const requireAdminPermission = (code: string) => {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized', message: 'Требуется авторизация' });
      return;
    }
    try {
      const allowed = await hasAdminPermission(req.user, code);
      if (!allowed) {
        res.status(403).json({
          error: 'Forbidden',
          code: 'permission_required',
          module: code,
          message: 'Недостаточно прав для этого раздела',
        });
        return;
      }
      next();
    } catch (err) {
      console.error('[permissions] requireAdminPermission failed:', err);
      res.status(500).json({ error: 'Internal Server Error', message: 'Ошибка проверки прав' });
    }
  };
};

export const requireChatAdminPermission = (code: string) => {
  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized', message: 'Требуется авторизация' });
      return;
    }
    const chatId = req.params.chatId || req.params.id;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    try {
      const allowed = await hasChatPermission(chatId, req.user.id, code);
      if (!allowed) {
        res.status(403).json({
          error: 'Forbidden',
          code: 'permission_required',
          module: code,
          message: 'Недостаточно прав в этом чате',
        });
        return;
      }
      next();
    } catch (err) {
      console.error('[permissions] requireChatAdminPermission failed:', err);
      res.status(500).json({ error: 'Internal Server Error', message: 'Ошибка проверки прав' });
    }
  };
};
