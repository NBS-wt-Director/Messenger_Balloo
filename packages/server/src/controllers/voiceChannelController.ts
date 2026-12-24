// voiceChannelController.ts — HTTP-слой голосовых каналов группы (MVP1)
// (тик. 1798055407, решения владельца 24.12.2026 — РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §33).
import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import { VoiceChannelError } from '../services/voiceChannelService';
import {
  listVoiceChannels,
  createVoiceChannel,
  renameVoiceChannel,
  deleteVoiceChannel,
  joinVoiceChannel,
  leaveVoiceChannel,
  setOwnMicState,
  muteVoiceUser,
  setPinned,
  kickVoiceUser,
} from '../services/voiceChannelService';

/** Ошибка сервиса → HTTP-ответ (code/status из VoiceChannelError). */
const handle = (res: Response, error: any, where: string): void => {
  const err = error as VoiceChannelError;
  if (err.code) {
    res.status(err.status ?? 400).json({
      error: err.status === 403 ? 'Forbidden' : err.status === 404 ? 'Not Found' : err.status === 409 ? 'Conflict' : 'Bad Request',
      code: err.code,
      message: err.message,
    });
    return;
  }
  internalError(res, error, `voiceChannelController.${where}`);
};

// GET /api/v1/groups/:id/voice-channels — список каналов + присутствие
export const listVoiceChannelsCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId } = req.params;
    res.json(await listVoiceChannels(chatId, req.user!.id));
  } catch (error) {
    handle(res, error, 'listVoiceChannelsCtrl');
  }
};

// POST /api/v1/groups/:id/voice-channels — создание (в MVP1 — 501, В-2)
export const createVoiceChannelCtrl = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await createVoiceChannel();
  } catch (error) {
    handle(res, error, 'createVoiceChannelCtrl');
  }
};

// PATCH /api/v1/groups/:id/voice-channels/:channelId — переименовать (owner/admin)
export const renameVoiceChannelCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId } = req.params;
    res.json(await renameVoiceChannel(chatId, channelId, req.user!.id, req.body?.name));
  } catch (error) {
    handle(res, error, 'renameVoiceChannelCtrl');
  }
};

// DELETE /api/v1/groups/:id/voice-channels/:channelId — удалить (owner/admin)
export const deleteVoiceChannelCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId } = req.params;
    res.json(await deleteVoiceChannel(chatId, channelId, req.user!.id));
  } catch (error) {
    handle(res, error, 'deleteVoiceChannelCtrl');
  }
};

// POST /api/v1/groups/:id/voice-channels/:channelId/join — войти в канал
export const joinVoiceChannelCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId } = req.params;
    res.json(await joinVoiceChannel(chatId, channelId, req.user!.id));
  } catch (error) {
    handle(res, error, 'joinVoiceChannelCtrl');
  }
};

// POST /api/v1/groups/:id/voice-channels/:channelId/leave — выйти из канала
export const leaveVoiceChannelCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId } = req.params;
    res.json(await leaveVoiceChannel(chatId, channelId, req.user!.id));
  } catch (error) {
    handle(res, error, 'leaveVoiceChannelCtrl');
  }
};

// POST /api/v1/groups/:id/voice-channels/:channelId/mic — свой микрофон (В-4)
export const micVoiceChannelCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId } = req.params;
    const micMuted = req.body?.micMuted;
    res.json(await setOwnMicState(chatId, channelId, req.user!.id, micMuted));
  } catch (error) {
    handle(res, error, 'micVoiceChannelCtrl');
  }
};

// POST /api/v1/groups/:id/voice-channels/:channelId/mute/:userId — модерация (В-3)
export const muteVoiceUserCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId, userId } = req.params;
    const micMuted = req.body?.micMuted !== undefined ? req.body.micMuted : true;
    res.json(await muteVoiceUser(chatId, channelId, req.user!.id, userId, micMuted));
  } catch (error) {
    handle(res, error, 'muteVoiceUserCtrl');
  }
};

// POST /api/v1/groups/:id/voice-channels/:channelId/pin/:userId — «трибуна» (В-5)
export const pinVoiceUserCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId, userId } = req.params;
    res.json(await setPinned(chatId, channelId, req.user!.id, userId, true));
  } catch (error) {
    handle(res, error, 'pinVoiceUserCtrl');
  }
};

// DELETE /api/v1/groups/:id/voice-channels/:channelId/pin/:userId — снять трибуну
export const unpinVoiceUserCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId, userId } = req.params;
    res.json(await setPinned(chatId, channelId, req.user!.id, userId, false));
  } catch (error) {
    handle(res, error, 'unpinVoiceUserCtrl');
  }
};

// POST /api/v1/groups/:id/voice-channels/:channelId/kick/:userId — выгнать (В-3)
export const kickVoiceUserCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id: chatId, channelId, userId } = req.params;
    res.json(await kickVoiceUser(chatId, channelId, req.user!.id, userId));
  } catch (error) {
    handle(res, error, 'kickVoiceUserCtrl');
  }
};
