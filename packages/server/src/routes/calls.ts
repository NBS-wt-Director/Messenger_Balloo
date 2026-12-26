import { Router } from 'express';

const router = Router() as import('express').Router;
import {
  getCallHistoryCtrl,
  createCallCtrl,
  endCallCtrl,
  cancelCallCtrl,
} from '../controllers/callController';
import {
  startGroupCallCtrl,
  getActiveGroupCallCtrl,
  getGroupCallCtrl,
  joinGroupCallCtrl,
  leaveGroupCallCtrl,
  muteParticipantCtrl,
  endGroupCallCtrl,
} from '../controllers/groupCallController';
import {
  getGroupCallMediaCtrl,
  createTransportCtrl,
  connectTransportCtrl,
  produceCtrl,
  consumeCtrl,
  resumeConsumerCtrl,
  closeProducerCtrl,
} from '../controllers/groupCallMediaController';
import { authRequired } from '../middleware/auth';

// ============================================================
// GET /api/calls — история звонков пользователя
// ============================================================
router.get('/', authRequired, getCallHistoryCtrl);

// ============================================================
// POST /api/calls — инициация звонка
// ============================================================
router.post('/', authRequired, createCallCtrl);

// ============================================================
// POST /api/calls/:id/end — завершение звонка
// ============================================================
router.post('/:id/end', authRequired, endCallCtrl);

// ============================================================
// POST /api/calls/:id/cancel — отмена звонка инициатором до ответа
// (тик. 1797603501 п.5, ответ 39)
// ============================================================
router.post('/:id/cancel', authRequired, cancelCallCtrl);

// ============================================================
// Групповые звонки (тик. 1797603508, решения 37.1–37.6 от 19.12.2026).
// Статические пути объявлены до параметрического /:id — иначе Express
// матчит /group как /:id.
// ============================================================

// POST /api/calls/group — начать групповой звонок в чате
router.post('/group', authRequired, startGroupCallCtrl);

// GET /api/calls/group/active/:chatId — активный звонок чата
router.get('/group/active/:chatId', authRequired, getActiveGroupCallCtrl);

// GET /api/calls/group/:id — состояние звонка
router.get('/group/:id', authRequired, getGroupCallCtrl);

// POST /api/calls/group/:id/join — войти в звонок
router.post('/group/:id/join', authRequired, joinGroupCallCtrl);

// POST /api/calls/group/:id/leave — выйти из звонка
router.post('/group/:id/leave', authRequired, leaveGroupCallCtrl);

// POST /api/calls/group/:id/participants/:userId/mute — отключить микрофон
router.post('/group/:id/participants/:userId/mute', authRequired, muteParticipantCtrl);

// POST /api/calls/group/:id/end — завершить звонок
router.post('/group/:id/end', authRequired, endGroupCallCtrl);

// ============================================================
// Медиастек группового звонка (SFU mediasoup, тик. 1798282000).
// REST-сигнализация: возможности роутера, WebRTC-транспорты, публикация
// (produce) и подписка (consume) на потоки участников.
// ============================================================

// GET /api/calls/group/:id/media — rtpCapabilities роутера + активные producers
router.get('/group/:id/media', authRequired, getGroupCallMediaCtrl);

// POST /api/calls/group/:id/transports — создать транспорт (send/recv)
router.post('/group/:id/transports', authRequired, createTransportCtrl);

// POST /api/calls/group/:id/transports/:transportId/connect — DTLS-рукопожатие
router.post('/group/:id/transports/:transportId/connect', authRequired, connectTransportCtrl);

// POST /api/calls/group/:id/transports/:transportId/produce — опубликовать поток
router.post('/group/:id/transports/:transportId/produce', authRequired, produceCtrl);

// POST /api/calls/group/:id/transports/:transportId/consume — подписаться на поток
router.post('/group/:id/transports/:transportId/consume', authRequired, consumeCtrl);

// POST /api/calls/group/:id/consumers/:consumerId/resume — возобновить потребление
router.post('/group/:id/consumers/:consumerId/resume', authRequired, resumeConsumerCtrl);

// POST /api/calls/group/:id/producers/:producerId/close — закрыть свой поток
router.post('/group/:id/producers/:producerId/close', authRequired, closeProducerCtrl);

export { router };
