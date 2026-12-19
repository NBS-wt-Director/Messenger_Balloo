// chatStatsController.ts — HTTP-слой раздела «Чаты и сообщения» (тик. 1797603515).
//
// Два сценария (ответы 17.3/17.4, `ОТВЕТЫ_ВЛАДЕЛЬЦА_И_УТОЧНЕНИЯ.md` §8):
//   • GET /api/admin/chats/stats — агрегаты без текста сообщений (право chats.read);
//   • GET /api/admin/chats/reports/:id/context — окно ±15 вокруг жалобы,
//     профиль заявителя/нарушителя и история жалоб на него (право chats.moderate).
//     Каждый просмотр пишется в audit_logs (17.5).
import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  CHAT_STATS_PERIODS,
  CONTEXT_WINDOW_SIZE,
  ChatStatsError,
  getChatStats,
  getReportContext,
} from '../services/chatStatsService';

const handleError = (res: Response, error: unknown, where: string): void => {
  if (error instanceof ChatStatsError) {
    res.status(error.status).json({
      error: error.status === 404 ? 'Not Found' : 'Error',
      code: error.code,
      message: error.message,
    });
    return;
  }
  internalError(res, error, where);
};

/** GET /api/admin/chats/stats — метрики чатов без текста сообщений (17.4). */
export const chatStatsCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const period = typeof req.query.period === 'string' ? req.query.period : 'all';
    const stats = await getChatStats(period);
    res.json({ ...stats, periods: CHAT_STATS_PERIODS, contextWindowSize: CONTEXT_WINDOW_SIZE });
  } catch (error: unknown) {
    handleError(res, error, 'chatStatsController.chatStatsCtrl');
  }
};

/**
 * GET /api/admin/chats/reports/:id/context — контекст жалобы (17.1–17.3, 17.5).
 *
 * Право `chats.moderate` проверяет middleware в routes/admin.ts.
 */
export const reportContextCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id } = req.params;
    const context = await getReportContext(id, {
      id: req.user!.id,
      ip: (req as any).ip ?? null,
    });
    res.json(context);
  } catch (error: unknown) {
    handleError(res, error, 'chatStatsController.reportContextCtrl');
  }
};