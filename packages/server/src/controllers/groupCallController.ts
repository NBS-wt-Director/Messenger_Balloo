// groupCallController.ts — HTTP-слой серверной сигнализации групповых звонков
// (тик. 1797603508, решения владельца 37.1–37.6 от 19.12.2026).
import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import { GroupCallError } from '../services/groupCallService';
import {
  createGroupCall,
  getActiveGroupCall,
  getGroupCall,
  joinGroupCall,
  leaveGroupCall,
  setParticipantMuted,
  endGroupCall,
  toGroupCallView,
} from '../services/groupCallService';

/** Приводит ошибку сервиса к HTTP-ответу (code/status из GroupCallError). */
const handle = (res: Response, error: any, where: string): void => {
  const err = error as GroupCallError;
  if (err.code) {
    res.status(err.status ?? 400).json({
      error: 'Conflict',
      code: err.code,
      message: err.message,
      ...(err.code === 'GROUP_CALL_ACTIVE' ? { callId: (err as any).callId } : {}),
    });
    return;
  }
  internalError(res, error, `groupCallController.${where}`);
};

// POST /api/calls/group — начать групповой звонок в чате (37.1/37.2)
export const startGroupCallCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { chatId, type, replaceActive } = req.body ?? {};
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'chatId обязателен' });
      return;
    }
    if (type && !['audio', 'video'].includes(type)) {
      res.status(400).json({ error: 'Bad Request', message: 'type должен быть audio или video' });
      return;
    }
    const call = await createGroupCall(
      String(chatId),
      (req as AuthenticatedRequest).user!.id,
      type === 'video' ? 'video' : 'audio',
      Boolean(replaceActive)
    );
    res.status(201).json({ success: true, call });
  } catch (error) {
    handle(res, error, 'startGroupCallCtrl');
  }
};

// GET /api/calls/group/active/:chatId — активный звонок чата (для UI шапки)
export const getActiveGroupCallCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const chatId = String(req.params.chatId);
    const call = await getActiveGroupCall(chatId);
    res.json({ call: call ? toGroupCallView(call) : null });
  } catch (error) {
    handle(res, error, 'getActiveGroupCallCtrl');
  }
};

// GET /api/calls/group/:id — состояние звонка
export const getGroupCallCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const call = await getGroupCall(String(req.params.id));
    if (!call) {
      res.status(404).json({ error: 'Not Found', message: 'Звонок не найден' });
      return;
    }
    res.json({ call: toGroupCallView(call) });
  } catch (error) {
    handle(res, error, 'getGroupCallCtrl');
  }
};

// POST /api/calls/group/:id/join — войти в звонок (37.3/37.5)
export const joinGroupCallCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const call = await joinGroupCall(String(req.params.id), (req as AuthenticatedRequest).user!.id);
    res.json({ success: true, call });
  } catch (error) {
    handle(res, error, 'joinGroupCallCtrl');
  }
};

// POST /api/calls/group/:id/leave — выйти из звонка
export const leaveGroupCallCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const call = await leaveGroupCall(String(req.params.id), (req as AuthenticatedRequest).user!.id);
    res.json({ success: true, call });
  } catch (error) {
    handle(res, error, 'leaveGroupCallCtrl');
  }
};

// POST /api/calls/group/:id/participants/:userId/mute — отключить микрофон (37.6)
export const muteParticipantCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const muted = req.body?.muted !== false;
    const call = await setParticipantMuted(
      String(req.params.id),
      (req as AuthenticatedRequest).user!.id,
      String(req.params.userId),
      muted
    );
    res.json({ success: true, call });
  } catch (error) {
    handle(res, error, 'muteParticipantCtrl');
  }
};

// POST /api/calls/group/:id/end — завершить звонок (37.6)
export const endGroupCallCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await endGroupCall(String(req.params.id), (req as AuthenticatedRequest).user!.id);
    res.json({ success: true });
  } catch (error) {
    handle(res, error, 'endGroupCallCtrl');
  }
};