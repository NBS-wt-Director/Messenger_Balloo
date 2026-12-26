// groupCallMediaController.ts — HTTP-слой медиастека групповых звонков
// (тик. 1798282000, SFU mediasoup; сигнализация — 1797603508).
//
// Все маршруты — под /api/calls/group/:id/* и требуют авторизации; права
// участника звонка проверяет groupCallMediaService.assertParticipant
// (Call.isGroup, status ongoing, CallParticipant.leftAt IS NULL).
import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import { GroupCallMediaError } from '../services/groupCallMediaService';
import {
  getGroupCallMedia,
  createGroupCallTransport,
  connectGroupCallTransport,
  produceGroupCall,
  consumeGroupCall,
  resumeGroupCallConsumer,
  closeGroupCallProducer,
} from '../services/groupCallMediaService';

/** Приводит ошибку сервиса к HTTP-ответу (code/status из GroupCallMediaError). */
const handle = (res: Response, error: any, where: string): void => {
  const err = error as GroupCallMediaError;
  if (err.code) {
    res.status(err.status ?? 400).json({ error: 'Bad Request', code: err.code, message: err.message });
    return;
  }
  internalError(res, error, `groupCallMediaController.${where}`);
};

const badRequest = (res: Response, message: string): void => {
  res.status(400).json({ error: 'Bad Request', message });
};

// GET /api/calls/group/:id/media — возможности роутера + активные producers
export const getGroupCallMediaCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const media = await getGroupCallMedia(
      String(req.params.id),
      (req as AuthenticatedRequest).user!.id
    );
    res.json(media);
  } catch (error) {
    handle(res, error, 'getGroupCallMediaCtrl');
  }
};

// POST /api/calls/group/:id/transports — создать транспорт участника
export const createTransportCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { direction } = req.body ?? {};
    if (direction !== 'send' && direction !== 'recv') {
      badRequest(res, 'direction должен быть send или recv');
      return;
    }
    const transport = await createGroupCallTransport(
      String(req.params.id),
      (req as AuthenticatedRequest).user!.id,
      direction
    );
    res.status(201).json({ transport });
  } catch (error) {
    handle(res, error, 'createTransportCtrl');
  }
};

// POST /api/calls/group/:id/transports/:transportId/connect — DTLS-рукопожатие
export const connectTransportCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { dtlsParameters } = req.body ?? {};
    if (!dtlsParameters || !dtlsParameters.fingerprints) {
      badRequest(res, 'dtlsParameters.fingerprints обязательны');
      return;
    }
    await connectGroupCallTransport(
      String(req.params.id),
      String(req.params.transportId),
      (req as AuthenticatedRequest).user!.id,
      dtlsParameters
    );
    res.json({ success: true });
  } catch (error) {
    handle(res, error, 'connectTransportCtrl');
  }
};

// POST /api/calls/group/:id/transports/:transportId/produce — опубликовать поток
export const produceCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { kind, rtpParameters, appData } = req.body ?? {};
    if (kind !== 'audio' && kind !== 'video') {
      badRequest(res, 'kind должен быть audio или video');
      return;
    }
    if (!rtpParameters || !rtpParameters.codecs || !rtpParameters.encodings) {
      badRequest(res, 'rtpParameters.codecs и rtpParameters.encodings обязательны');
      return;
    }
    const result = await produceGroupCall(
      String(req.params.id),
      String(req.params.transportId),
      (req as AuthenticatedRequest).user!.id,
      { kind, rtpParameters, appData }
    );
    res.status(201).json(result);
  } catch (error) {
    handle(res, error, 'produceCtrl');
  }
};

// POST /api/calls/group/:id/transports/:transportId/consume — подписка на поток
export const consumeCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { producerId, rtpCapabilities } = req.body ?? {};
    if (!producerId) {
      badRequest(res, 'producerId обязателен');
      return;
    }
    if (!rtpCapabilities || !rtpCapabilities.codecs) {
      badRequest(res, 'rtpCapabilities.codecs обязательны');
      return;
    }
    const consumer = await consumeGroupCall(
      String(req.params.id),
      String(req.params.transportId),
      (req as AuthenticatedRequest).user!.id,
      { producerId, rtpCapabilities }
    );
    res.status(201).json({ consumer });
  } catch (error) {
    handle(res, error, 'consumeCtrl');
  }
};

// POST /api/calls/group/:id/consumers/:consumerId/resume — возобновить потребление
export const resumeConsumerCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await resumeGroupCallConsumer(
      String(req.params.id),
      String(req.params.consumerId),
      (req as AuthenticatedRequest).user!.id
    );
    res.json({ success: true });
  } catch (error) {
    handle(res, error, 'resumeConsumerCtrl');
  }
};

// POST /api/calls/group/:id/producers/:producerId/close — закрыть свой поток
export const closeProducerCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    await closeGroupCallProducer(
      String(req.params.id),
      String(req.params.producerId),
      (req as AuthenticatedRequest).user!.id
    );
    res.json({ success: true });
  } catch (error) {
    handle(res, error, 'closeProducerCtrl');
  }
};
