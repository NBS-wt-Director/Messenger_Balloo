// warningController.ts — HTTP-слой предупреждений (тик. 1797603514).
//
// Три сценария (ответ 23.2 «б»):
//   • глобальный админ: список и выдача предупреждения (узел «Админ»);
//   • админ чата: выдача предупреждения участнику в рамках своего чата;
//   • глобальный админ: уведомление от лица поддержки администратору чата
//     (ответ 23.8 «в» — в чужой чат он не пишет, только передаёт сообщение).
import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  WarningError,
  WARNING_BAN_THRESHOLD,
  WARNING_TYPES,
  getWarningStats,
  issueWarning,
  listUserWarnings,
  notifyChatAdminsFromSupport,
} from '../services/warningService';

const handleError = (res: Response, error: any, where: string): void => {
  if (error instanceof WarningError) {
    res.status(error.status).json({
      error: error.status === 404 ? 'Not Found' : error.status === 400 ? 'Bad Request' : 'Error',
      code: error.code,
      message: error.message,
    });
    return;
  }
  internalError(res, error, where);
};

/** GET /api/admin/users/:id/warnings — история + счётчик «дороги к бану». */
export const listUserWarningsCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const limit = parseInt(String(req.query.limit ?? '50'), 10) || 50;

    const [warnings, stats, types] = await Promise.all([
      listUserWarnings(id, limit),
      getWarningStats(id),
      Promise.resolve(WARNING_TYPES),
    ]);

    res.json({ warnings, stats, threshold: WARNING_BAN_THRESHOLD, types });
  } catch (error: any) {
    handleError(res, error, 'warningController.listUserWarningsCtrl');
  }
};

/** POST /api/admin/users/:id/warnings — глобальное предупреждение. */
export const issueUserWarningCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const adminId = req.user!.id;
    const { id } = req.params;
    const { reason, type, expiresAt } = req.body ?? {};

    const result = await issueWarning({
      userId: id,
      adminId,
      reason: typeof reason === 'string' ? reason : '',
      type: typeof type === 'string' ? type : undefined,
      expiresAt: typeof expiresAt === 'number' && expiresAt > 0 ? expiresAt : null,
    });

    res.status(201).json({
      warning: result.warning,
      stats: result.stats,
      threshold: WARNING_BAN_THRESHOLD,
    });
  } catch (error: any) {
    handleError(res, error, 'warningController.issueUserWarningCtrl');
  }
};

/**
 * POST /api/chats/:id/members/:userId/warning — предупреждение админа чата
 * в рамках своего чата (право `members.manage`, owner проходит всегда).
 */
export const issueChatMemberWarningCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const adminId = req.user!.id;
    const { id: chatId, userId } = req.params;
    const { reason, type, expiresAt } = req.body ?? {};

    const result = await issueWarning({
      userId,
      adminId,
      reason: typeof reason === 'string' ? reason : '',
      type: typeof type === 'string' ? type : undefined,
      chatId,
      expiresAt: typeof expiresAt === 'number' && expiresAt > 0 ? expiresAt : null,
    });

    res.status(201).json({
      warning: result.warning,
      stats: result.stats,
      threshold: WARNING_BAN_THRESHOLD,
    });
  } catch (error: any) {
    handleError(res, error, 'warningController.issueChatMemberWarningCtrl');
  }
};

/**
 * POST /api/admin/chats/:chatId/support-notice — уведомление от лица
 * поддержки администраторам чата (ответ 23.8 «в»).
 */
export const sendSupportNoticeCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { chatId } = req.params;
    const { text } = req.body ?? {};

    const result = await notifyChatAdminsFromSupport(
      chatId,
      typeof text === 'string' ? text : '',
      req.user!.id
    );

    res.json(result);
  } catch (error: any) {
    handleError(res, error, 'warningController.sendSupportNoticeCtrl');
  }
};