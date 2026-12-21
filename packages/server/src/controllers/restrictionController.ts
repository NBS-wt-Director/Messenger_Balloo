// restrictionController.ts — HTTP-слой мута и бана участника чата
// (тик. 1797749000, решения владельца 20.12.2026: ответы 1.0–1.4).
//
// Маршруты (packages/server/src/routes/chats.ts):
//   POST /api/chats/:id/members/:userId/mute      { duration?, reason? }
//   POST /api/chats/:id/members/:userId/unmute
//   POST /api/chats/:id/members/:userId/ban       { reason? }
//   POST /api/chats/:id/members/:userId/unban
//   GET  /api/chats/:id/restrictions
//
// Ответ mutating-операций — актуальное состояние участника (getChatRestrictionState).
import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  ChatRestrictionError,
  CHAT_MUTE_DURATIONS,
  CHAT_MUTE_DEFAULT_DURATION,
  banChatMember,
  getChatBanAppealStatus,
  getChatRestrictionState,
  getMyChatBans,
  listChatRestrictions,
  muteChatMember,
  submitChatBanAppeal,
  unbanChatMember,
  unmuteChatMember,
} from '../services/chatRestrictionService';

const handleError = (res: Response, error: any, where: string): void => {
  if (error instanceof ChatRestrictionError) {
    res.status(error.status).json({
      error:
        error.status === 404 ? 'Not Found' : error.status === 400 ? 'Bad Request' : 'Forbidden',
      code: error.code,
      message: error.message,
      ...(error.extra ?? {}),
    });
    return;
  }
  internalError(res, error, where);
};

/** POST /api/chats/:id/members/:userId/mute — выдать мут. */
export const muteChatMemberCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId, userId } = req.params;
    const { duration, reason } = req.body ?? {};

    const state = await muteChatMember({
      chatId,
      userId,
      adminId: req.user!.id,
      duration: typeof duration === 'string' ? duration : undefined,
      reason: typeof reason === 'string' ? reason : undefined,
    });

    res.status(201).json({
      success: true,
      restriction: state,
      durations: Object.keys(CHAT_MUTE_DURATIONS),
      defaultDuration: CHAT_MUTE_DEFAULT_DURATION,
    });
  } catch (error: any) {
    handleError(res, error, 'restrictionController.muteChatMemberCtrl');
  }
};

/** POST /api/chats/:id/members/:userId/unmute — снять мут. */
export const unmuteChatMemberCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId, userId } = req.params;
    const state = await unmuteChatMember({
      chatId,
      userId,
      adminId: req.user!.id,
    });
    res.json({ success: true, restriction: state });
  } catch (error: any) {
    handleError(res, error, 'restrictionController.unmuteChatMemberCtrl');
  }
};

/** POST /api/chats/:id/members/:userId/ban — заблокировать (постоянно). */
export const banChatMemberCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId, userId } = req.params;
    const { reason } = req.body ?? {};
    const state = await banChatMember({
      chatId,
      userId,
      adminId: req.user!.id,
      reason: typeof reason === 'string' ? reason : undefined,
    });
    res.status(201).json({ success: true, restriction: state });
  } catch (error: any) {
    handleError(res, error, 'restrictionController.banChatMemberCtrl');
  }
};

/** POST /api/chats/:id/members/:userId/unban — снять блокировку. */
export const unbanChatMemberCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId, userId } = req.params;
    const state = await unbanChatMember({
      chatId,
      userId,
      adminId: req.user!.id,
    });
    res.json({ success: true, restriction: state });
  } catch (error: any) {
    handleError(res, error, 'restrictionController.unbanChatMemberCtrl');
  }
};

/** GET /api/chats/:id/restrictions — активные ограничения чата. */
export const listChatRestrictionsCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId } = req.params;
    const restrictions = await listChatRestrictions(chatId);
    res.json(restrictions);
  } catch (error: any) {
    handleError(res, error, 'restrictionController.listChatRestrictionsCtrl');
  }
};

/** GET /api/chats/bans/me — активные чатовые баны пользователя (п.8). */
export const getMyChatBansCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const bans = await getMyChatBans(req.user!.id);
    res.json({ bans });
  } catch (error: any) {
    handleError(res, error, 'restrictionController.getMyChatBansCtrl');
  }
};

/** POST /api/chats/:id/ban-appeal — «Обжаловать» чатовый бан (п.8). */
export const submitChatBanAppealCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId } = req.params;
    const { text } = req.body ?? {};
    const appeal = await submitChatBanAppeal({
      chatId,
      userId: req.user!.id,
      text: typeof text === 'string' ? text : '',
    });
    res.status(201).json({ success: true, appeal });
  } catch (error: any) {
    handleError(res, error, 'restrictionController.submitChatBanAppealCtrl');
  }
};

/** GET /api/chats/:id/ban-appeal — статус последней апелляции. */
export const getChatBanAppealStatusCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId } = req.params;
    const appeal = await getChatBanAppealStatus(chatId, req.user!.id);
    res.json({ appeal });
  } catch (error: any) {
    handleError(res, error, 'restrictionController.getChatBanAppealStatusCtrl');
  }
};

/** GET /api/chats/:id/members/:userId/restrictions — состояние участника. */
export const getMemberRestrictionsCtrl = async (
  req: AuthenticatedRequest,
  res: Response
): Promise<void> => {
  try {
    const { id: chatId, userId } = req.params;
    const restriction = await getChatRestrictionState(chatId, userId);
    res.json(restriction);
  } catch (error: any) {
    handleError(res, error, 'restrictionController.getMemberRestrictionsCtrl');
  }
};
