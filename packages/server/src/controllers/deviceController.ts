// deviceController.ts — Контроллер для управления устройствами
import { internalError } from '../middleware/errorHandler';
import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest, setAuthCookies } from '../middleware/auth';
import {
  getDevices,
  endSession,
  endAllSessions,
  renameDevice,
  createPairToken,
  getPairRecord,
  deletePairRecord,
  confirmPair,
  PairError,
} from '../services/deviceService';
import { registerPushToken, saveBrowserPushSubscription, removeBrowserPushSubscription } from '../services/pushService';
import type webpush from 'web-push';

export const getDevicesCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    // Тик. 1798490803: familyId текущей сессии — по нему помечается «это устройство»
    const result = await getDevices(userId, { familyId: req.user!.familyId });
    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'deviceController.getDevicesCtrl');
  }
};

export const endSessionCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: sessionId } = req.params;
    if (!sessionId) {
      res.status(400).json({ error: 'Bad Request', message: 'Session ID обязателен' });
      return;
    }
    const result = await endSession(sessionId, userId);
    res.json(result);
  } catch (error: any) {
    if (error.message === 'Сессия не найдена') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message === 'Доступ запрещён') {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'deviceController.endSessionCtrl');
    }
  }
};

export const endAllSessionsCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    // Тик. 1798490803: текущая сессия — familyId из access-токена (req.user),
    // раньше сюда читался всегда пустой (req as any).sessionId
    const result = await endAllSessions(userId, req.user!.familyId);
    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'deviceController.endAllSessionsCtrl');
  }
};

// ============================================================
// QR pair-token — вход/привязка устройства по QR-коду
// ============================================================

// POST /api/devices/pair-token — сгенерировать код (без авторизации)
export const createPairTokenCtrl = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const info = await createPairToken();
    res.status(201).json(info);
  } catch (error: any) {
    if (error instanceof PairError && error.code === 'PAIR_UNAVAILABLE') {
      res.status(503).json({ error: 'Service Unavailable', message: error.message });
      return;
    }
    next(error);
  }
};

// GET /api/devices/pair/:token/status — статус кода.
// При confirmed: сервер ставит httpOnly auth-cookie прямо в этом ответе
// (токены не отдаются в body) и удаляет код — он одноразовый.
export const getPairStatusCtrl = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { token } = req.params;
    if (!token || !/^[a-f0-9]{48}$/.test(token)) {
      res.status(400).json({ error: 'Bad Request', message: 'Некорректный код привязки' });
      return;
    }

    const record = await getPairRecord(token);
    if (!record) {
      res.json({ status: 'expired' });
      return;
    }
    if (record.status === 'pending') {
      res.json({ status: 'pending' });
      return;
    }

    // confirmed: выдаём cookie и погашаем код
    setAuthCookies(res, record.accessToken!, record.refreshToken!);
    await deletePairRecord(token);
    res.json({
      status: 'confirmed',
      user: { username: record.username ?? null, avatarUrl: record.avatarUrl ?? null },
    });
  } catch (error: any) {
    if (error instanceof PairError && error.code === 'PAIR_UNAVAILABLE') {
      res.status(503).json({ error: 'Service Unavailable', message: error.message });
      return;
    }
    next(error);
  }
};

// POST /api/devices/pair/confirm — подтверждение с авторизованного устройства
export const confirmPairCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const user = req.user!;
    const { token, deviceType, deviceName, platform } = req.body || {};

    if (!token || typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) {
      res.status(400).json({ error: 'Bad Request', message: 'Некорректный код привязки' });
      return;
    }

    const validTypes = ['web', 'desktop', 'android', 'ios'] as const;
    const type: (typeof validTypes)[number] = validTypes.includes(deviceType) ? deviceType : 'web';

    const result = await confirmPair(
      token,
      { id: user.id, email: user.email, username: user.username, role: user.role },
      { type, name: deviceName, platform, ip: req.ip }
    );

    res.json({ message: 'Вход подтверждён', deviceId: result.deviceId });
  } catch (error: any) {
    if (error instanceof PairError) {
      const status =
        error.code === 'PAIR_NOT_FOUND' ? 404 : error.code === 'PAIR_ALREADY_CONFIRMED' ? 409 : 503;
      const httpError =
        error.code === 'PAIR_NOT_FOUND' ? 'Not Found' :
        error.code === 'PAIR_ALREADY_CONFIRMED' ? 'Conflict' : 'Service Unavailable';
      res.status(status).json({ error: httpError, message: error.message });
      return;
    }
    next(error);
  }
};

// ============================================================
// POST /api/devices/push-token — регистрация mobile push-токена
// ============================================================
// Тело: { deviceId, platform: "android"|"ios", token: string }
export const registerPushTokenCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { deviceId, platform, token } = req.body || {};

    if (!deviceId || typeof deviceId !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'deviceId обязателен' });
      return;
    }
    if (!platform || !['android', 'ios'].includes(platform)) {
      res.status(400).json({ error: 'Bad Request', message: 'platform: android или ios' });
      return;
    }
    if (!token || typeof token !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'token обязателен' });
      return;
    }

    await registerPushToken(userId, deviceId, platform, token);
    res.json({ message: 'Push token registered' });
  } catch (error: any) {
    if (error.code === 'P2025') {
      res.status(404).json({ error: 'Not Found', message: 'Устройство не найдено' });
      return;
    }
    internalError(res, error, 'deviceController.registerPushTokenCtrl');
  }
};

// ============================================================
// PATCH /api/devices/:id — переименовать устройство
// ============================================================

export const renameDeviceCtrl = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: deviceId } = req.params;
    const { name } = req.body;

    if (!deviceId) {
      res.status(400).json({ error: 'Bad Request', message: 'Device ID обязателен' });
      return;
    }

    if (!name || typeof name !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'Поле name обязательно' });
      return;
    }

    const device = await renameDevice(deviceId, userId, name);
    res.json(device);
  } catch (error: any) {
    if (error.message === 'Устройство не найдено') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'deviceController.renameDeviceCtrl');
    }
  }
};

// ============================================================
// POST /api/devices/browser-push — сохранить browser-push подписку
// ============================================================

export const browserPushSubscribeCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { endpoint, keys } = req.body || {};

    if (!endpoint || typeof endpoint !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'endpoint обязателен' });
      return;
    }
    if (!keys?.p256dh || typeof keys.p256dh !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'keys.p256dh обязателен' });
      return;
    }
    if (!keys?.auth || typeof keys.auth !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'keys.auth обязателен' });
      return;
    }

    await saveBrowserPushSubscription(userId, { endpoint, keys } as webpush.PushSubscription);
    res.status(201).json({ message: 'Browser push subscription saved' });
  } catch (error: any) {
    if (error.code === 'P2002') {
      // @@unique violation — upsert уже обновил, не ошибка
      res.status(201).json({ message: 'Browser push subscription updated' });
      return;
    }
    internalError(res, error, 'deviceController.browserPushSubscribeCtrl');
  }
};

// ============================================================
// DELETE /api/devices/browser-push — удалить browser-push подписку
// ============================================================

export const browserPushUnsubscribeCtrl = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { endpoint } = req.body || {};
    if (endpoint) {
      await removeBrowserPushSubscription(userId, endpoint);
    }
    res.json({ message: 'Browser push subscription removed' });
  } catch (error: any) {
    internalError(res, error, 'deviceController.browserPushUnsubscribeCtrl');
  }
};
