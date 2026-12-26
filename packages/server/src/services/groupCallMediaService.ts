// groupCallMediaService.ts — медиастек групповых звонков (SFU mediasoup)
// (тик. 1798282000, остаток 1797603508 / 1797603502).
//
// Архитектура: один роутер mediasoup на групповой звонок; каждый участник
// имеет свой send-транспорт (публикует микрофон/камеру/экран) и recv-транспорт
// (подписывается на producers остальных). Транспорты и сигнализация
// ходят через REST (`/api/calls/group/:id/*`), уведомления о новых/закрытых
// потоках — WS-кадры `call.group.producer.new` / `call.group.producer.closed`
// (комнаты WS-соединений — roomManager, один сокет на пользователя).
//
// coturn (1797603502) ретранслирует медиа за NAT: в ICE-кандидатах
// анонсируется MEDIASOUP_ANNOUNCED_IP (публичный адрес сервера), слушает
// транспорт — MEDIASOUP_LISTEN_IP из диапазона MEDIASOUP_MIN_PORT..MAX_PORT.
//
// Права: любое медиа-действие доступно только активному участнику звонка
// (CallParticipant.leftAt IS NULL, Call.status = ongoing, Call.isGroup).

import * as mediasoup from 'mediasoup';
import { PrismaClient } from '@prisma/client';
import { roomManager } from '../ws/room-manager';
import { WsOutgoingMessage, serializeWsMessage } from '../ws/types';
import { env } from '../config/env';

const prisma = new PrismaClient();

// ============================================================
// Ошибки и настройки
// ============================================================

export interface GroupCallMediaError extends Error {
  code?: string;
  status?: number;
}

const mediaError = (message: string, code: string, status = 400): GroupCallMediaError => {
  const err = new Error(message) as GroupCallMediaError;
  err.code = code;
  err.status = status;
  return err;
};

/** Медиастек включён? (MEDIASOUP_ENABLED=0 — только сигнализация). */
export const isGroupCallMediaEnabled = (): boolean => env.MEDIASOUP_ENABLED !== '0';

const portRange = (): { min: number; max: number } => ({
  min: Number(env.MEDIASOUP_MIN_PORT) || 40000,
  max: Number(env.MEDIASOUP_MAX_PORT) || 40099,
});

/** Кодеки роутера: opus + VP8/VP9/H264 (совместимость Safari/iOS/Android). */
const MEDIA_CODECS: mediasoup.types.RouterRtpCodecCapability[] = [
  { kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 },
  {
    kind: 'video',
    mimeType: 'video/VP8',
    clockRate: 90000,
    parameters: { 'x-google-start-bitrate': 1000 },
  },
  {
    kind: 'video',
    mimeType: 'video/VP9',
    clockRate: 90000,
    parameters: { 'profile-id': 2, 'x-google-start-bitrate': 1000 },
  },
  {
    kind: 'video',
    mimeType: 'video/H264',
    clockRate: 90000,
    parameters: {
      'packetization-mode': 1,
      'profile-level-id': '4d0032',
      'level-asymmetry-allowed': 1,
    },
  },
  {
    kind: 'video',
    mimeType: 'video/H264',
    clockRate: 90000,
    parameters: {
      'packetization-mode': 1,
      'profile-level-id': '42e01f',
      'level-asymmetry-allowed': 1,
    },
  },
];

// ============================================================
// Состояние звонка
// ============================================================

interface TransportEntry {
  transport: mediasoup.types.WebRtcTransport;
  userId: string;
  direction: 'send' | 'recv';
}

interface ProducerEntry {
  producer: mediasoup.types.Producer;
  userId: string;
  kind: 'audio' | 'video';
  displayName?: string;
  /** appData клиента: { source: 'camera' | 'screen' }. */
  source?: string;
}

interface ConsumerEntry {
  consumer: mediasoup.types.Consumer;
  userId: string;
  producerId: string;
}

interface CallMediaState {
  callId: string;
  worker: mediasoup.types.Worker;
  router: mediasoup.types.Router;
  transports: Map<string, TransportEntry>;
  /** userId → transportId send/recv. */
  userTransports: Map<string, { send?: string; recv?: string }>;
  producers: Map<string, ProducerEntry>;
  consumers: Map<string, ConsumerEntry>;
}

const calls = new Map<string, CallMediaState>();

// ============================================================
// Воркеры
// ============================================================

let workers: mediasoup.types.Worker[] = [];
let workersPromise: Promise<mediasoup.types.Worker[]> | null = null;
let workerCursor = 0;

const numWorkers = (): number => {
  const configured = Number(env.MEDIASOUP_NUM_WORKERS);
  if (configured > 0) return configured;
  // По числу CPU, но не больше 4 (на проде сервер общий с БД/Redis/MinIO).
  const cpus = require('os').cpus().length || 1;
  return Math.min(cpus, 4);
};

const getWorkers = async (): Promise<mediasoup.types.Worker[]> => {
  if (workers.length) return workers;
  if (!workersPromise) {
    workersPromise = (async () => {
      const count = numWorkers();
      const created: mediasoup.types.Worker[] = [];
      for (let i = 0; i < count; i++) {
        created.push(
          await mediasoup.createWorker({
            logLevel: process.env.NODE_ENV === 'production' ? 'warn' : 'error',
          })
        );
      }
      workers = created;
      return created;
    })().catch((err) => {
      workersPromise = null;
      throw err;
    });
  }
  return workersPromise;
};

/** Нагрузка воркеров: число роутеров (у mediasoup Worker не экспортирует счётчик). */
const workerLoad = new Map<mediasoup.types.Worker, number>();

/** Воркер с наименьшим числом роутеров (round-robin при равной загрузке). */
const pickWorker = async (): Promise<mediasoup.types.Worker> => {
  const pool = await getWorkers();
  if (pool.length === 1) return pool[0];
  let best = pool[workerCursor % pool.length];
  let bestLoad = workerLoad.get(best) ?? 0;
  for (const worker of pool) {
    const load = workerLoad.get(worker) ?? 0;
    if (load < bestLoad) {
      best = worker;
      bestLoad = load;
    }
  }
  workerCursor = (workerCursor + 1) % pool.length;
  return best;
};

// ============================================================
// Права участника
// ============================================================

/** Активный участник звонка (CallParticipant.leftAt IS NULL, звонок ongoing). */
const assertParticipant = async (
  callId: string,
  userId: string
): Promise<{ call: any; state: CallMediaState }> => {
  if (!isGroupCallMediaEnabled()) {
    throw mediaError('Медиастек звонков отключён', 'MEDIASOUP_UNAVAILABLE', 503);
  }

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { where: { userId, leftAt: null }, select: { id: true } } },
  });
  if (!call) throw mediaError('Звонок не найден', 'CALL_NOT_FOUND', 404);
  if (!call.isGroup) throw mediaError('Это не групповой звонок', 'NOT_GROUP_CALL');
  if (call.status !== 'ongoing') {
    throw mediaError('Звонок уже завершён', 'CALL_ENDED', 409);
  }
  if (call.participants.length === 0) {
    throw mediaError('Вы не участник этого звонка', 'CALL_FORBIDDEN', 403);
  }

  return { call, state: await ensureCallMedia(callId) };
};

const ensureCallMedia = async (callId: string): Promise<CallMediaState> => {
  const existing = calls.get(callId);
  if (existing) return existing;

  const worker = await pickWorker();
  const router = await worker.createRouter({ mediaCodecs: MEDIA_CODECS });
  workerLoad.set(worker, (workerLoad.get(worker) ?? 0) + 1);

  const state: CallMediaState = {
    callId,
    worker,
    router,
    transports: new Map(),
    userTransports: new Map(),
    producers: new Map(),
    consumers: new Map(),
  };
  calls.set(callId, state);
  return state;
};

// ============================================================
// WS-уведомления
// ============================================================

/** userId активных участников звонка (для рассылки медиа-событий). */
const activeParticipantIds = async (callId: string): Promise<string[]> => {
  const rows = await prisma.callParticipant.findMany({
    where: { callId, leftAt: null },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
};

const broadcast = async (callId: string, payload: WsOutgoingMessage): Promise<void> => {
  try {
    const ids = await activeParticipantIds(callId);
    const serialized = serializeWsMessage(payload);
    for (const userId of ids) {
      roomManager.sendToUser(userId, serialized);
    }
  } catch (err) {
    console.warn('[group-call-media] broadcast failed:', err);
  }
};

const producerInfo = (entry: ProducerEntry) => ({
  producerId: entry.producer.id,
  userId: entry.userId,
  kind: entry.kind,
  displayName: entry.displayName ?? entry.userId,
  source: entry.source ?? null,
});

// ============================================================
// Публичное API
// ============================================================

/**
 * Возможности роутера + список активных producers звонка.
 * Клиент загружает этот снимок перед потреблением (join → «подписаться на всех»).
 */
export const getGroupCallMedia = async (
  callId: string,
  userId: string
): Promise<{ rtpCapabilities: mediasoup.types.RouterRtpCapabilities; producers: ReturnType<typeof producerInfo>[] }> => {
  const { state } = await assertParticipant(callId, userId);
  return {
    rtpCapabilities: state.router.rtpCapabilities,
    producers: [...state.producers.values()].map(producerInfo),
  };
};

/**
 * Создать WebRTC-транспорт участника (send — публикация, recv — потребление).
 * Предыдущий транспорт того же направления участника закрывается (переподключение).
 */
export const createGroupCallTransport = async (
  callId: string,
  userId: string,
  direction: 'send' | 'recv'
): Promise<{
  id: string;
  iceParameters: mediasoup.types.IceParameters;
  iceCandidates: mediasoup.types.IceCandidate[];
  dtlsParameters: mediasoup.types.DtlsParameters;
}> => {
  const { state } = await assertParticipant(callId, userId);

  const userTransports = state.userTransports.get(userId) ?? {};
  const previousId = direction === 'send' ? userTransports.send : userTransports.recv;
  if (previousId) {
    await closeTransport(state, previousId);
  }

  const range = portRange();
  // Пустые значения из .env.production не должны ломать listenInfos:
  // внутри контейнера слушаем 0.0.0.0, анонсируем то, что задано (или loopback).
  const listenIp = env.MEDIASOUP_LISTEN_IP || '0.0.0.0';
  const announcedIp = env.MEDIASOUP_ANNOUNCED_IP || '127.0.0.1';
  const listenInfos: mediasoup.types.TransportListenInfo[] = [
    {
      protocol: 'udp',
      ip: listenIp,
      announcedAddress: announcedIp,
      portRange: range,
    },
    {
      protocol: 'tcp',
      ip: listenIp,
      announcedAddress: announcedIp,
      portRange: range,
    },
  ];

  let transport: mediasoup.types.WebRtcTransport;
  try {
    transport = await state.router.createWebRtcTransport({
      listenInfos,
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
    });
  } catch (err: any) {
    throw mediaError(
      `Не удалось создать WebRTC-транспорт: ${err?.message ?? err}`,
      'TRANSPORT_CREATE_FAILED',
      500
    );
  }

  state.transports.set(transport.id, { transport, userId, direction });
  state.userTransports.set(userId, { ...userTransports, [direction]: transport.id });

  transport.on('icestatechange', (iceState: string) => {
    if (iceState === 'disconnected') {
      console.warn(
        `[group-call-media] transport ${transport.id} (${direction}, user ${userId}) ice=disconnected`
      );
    }
    if (iceState === 'closed') {
      // Соединение участника разорвано (закрыл вкладку/пропала сеть) —
      // закрываем его медиа, остальные перестанут ждать поток.
      void closeUserMedia(callId, userId).catch(() => undefined);
    }
  });

  return {
    id: transport.id,
    iceParameters: transport.iceParameters,
    iceCandidates: transport.iceCandidates,
    dtlsParameters: transport.dtlsParameters,
  };
};

/** DTLS-рукопожатие транспорта (клиент получил ICE-кандидаты и отвечает своим ключом). */
export const connectGroupCallTransport = async (
  callId: string,
  transportId: string,
  userId: string,
  dtlsParameters: mediasoup.types.DtlsParameters
): Promise<void> => {
  const { state } = await assertParticipant(callId, userId);
  const entry = state.transports.get(transportId);
  if (!entry) throw mediaError('Транспорт не найден', 'TRANSPORT_NOT_FOUND', 404);
  if (entry.userId !== userId) {
    throw mediaError('Транспорт принадлежит другому участнику', 'TRANSPORT_FORBIDDEN', 403);
  }
  try {
    await entry.transport.connect({ dtlsParameters });
  } catch (err: any) {
    throw mediaError(
      `Ошибка DTLS-рукопожатия: ${err?.message ?? err}`,
      'DTLS_CONNECT_FAILED',
      400
    );
  }
};

export interface ProduceParams {
  kind: 'audio' | 'video';
  rtpParameters: mediasoup.types.RtpParameters;
  appData?: { source?: string };
}

/**
 * Опубликовать поток участника (микрофон/камера/экран). Остальные участники
 * получают `call.group.producer.new` и подписываются на producer.
 */
export const produceGroupCall = async (
  callId: string,
  transportId: string,
  userId: string,
  params: ProduceParams
): Promise<{ id: string }> => {
  const { state } = await assertParticipant(callId, userId);
  const entry = state.transports.get(transportId);
  if (!entry) throw mediaError('Транспорт не найден', 'TRANSPORT_NOT_FOUND', 404);
  if (entry.userId !== userId) {
    throw mediaError('Транспорт принадлежит другому участнику', 'TRANSPORT_FORBIDDEN', 403);
  }
  if (entry.direction !== 'send') {
    throw mediaError('Публиковать можно только send-транспортом', 'TRANSPORT_DIRECTION');
  }

  let producer: mediasoup.types.Producer;
  try {
    producer = await entry.transport.produce({
      kind: params.kind,
      rtpParameters: params.rtpParameters,
      appData: params.appData ?? {},
    });
  } catch (err: any) {
    throw mediaError(
      `Не удалось опубликовать поток: ${err?.message ?? err}`,
      'PRODUCE_FAILED',
      400
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { username: true, displayName: true },
  });
  const displayName = user?.displayName || user?.username || userId;

  const producerEntry: ProducerEntry = {
    producer,
    userId,
    kind: params.kind,
    displayName,
    source: params.appData?.source,
  };
  state.producers.set(producer.id, producerEntry);

  await broadcast(callId, {
    type: 'call.group.producer.new',
    callId,
    ...producerInfo(producerEntry),
    timestamp: Date.now(),
  } as WsOutgoingMessage);

  return { id: producer.id };
};

export interface ConsumeParams {
  producerId: string;
  rtpCapabilities: mediasoup.types.RtpCapabilities;
}

/**
 * Подписаться на поток другого участника. Consumer создаётся в состоянии
 * paused — клиент после attach трека вызывает `resumeGroupCallConsumer`.
 */
export const consumeGroupCall = async (
  callId: string,
  transportId: string,
  userId: string,
  params: ConsumeParams
): Promise<{
  id: string;
  producerId: string;
  kind: 'audio' | 'video';
  type: mediasoup.types.ConsumerType;
  rtpParameters: mediasoup.types.RtpParameters;
  source: string | null;
}> => {
  const { state } = await assertParticipant(callId, userId);
  const entry = state.transports.get(transportId);
  if (!entry) throw mediaError('Транспорт не найден', 'TRANSPORT_NOT_FOUND', 404);
  if (entry.userId !== userId) {
    throw mediaError('Транспорт принадлежит другому участнику', 'TRANSPORT_FORBIDDEN', 403);
  }
  if (entry.direction !== 'recv') {
    throw mediaError('Потреблять можно только recv-транспортом', 'TRANSPORT_DIRECTION');
  }

  const producerEntry = state.producers.get(params.producerId);
  if (!producerEntry) {
    throw mediaError('Поток не найден или уже закрыт', 'PRODUCER_NOT_FOUND', 404);
  }
  if (!state.router.canConsume({ producerId: params.producerId, rtpCapabilities: params.rtpCapabilities })) {
    throw mediaError('Кодеки потока не поддерживаются клиентом', 'CODECS_NOT_SUPPORTED');
  }

  let consumer: mediasoup.types.Consumer;
  try {
    consumer = await entry.transport.consume({
      producerId: params.producerId,
      rtpCapabilities: params.rtpCapabilities,
      paused: true,
    });
  } catch (err: any) {
    throw mediaError(
      `Не удалось подписаться на поток: ${err?.message ?? err}`,
      'CONSUME_FAILED',
      400
    );
  }

  state.consumers.set(consumer.id, { consumer, userId, producerId: params.producerId });

  return {
    id: consumer.id,
    producerId: params.producerId,
    kind: consumer.kind as 'audio' | 'video',
    type: consumer.type,
    rtpParameters: consumer.rtpParameters,
    source: producerEntry.source ?? null,
  };
};

/** Возобновить потребление (клиент сделал attach трека в DOM). */
export const resumeGroupCallConsumer = async (
  callId: string,
  consumerId: string,
  userId: string
): Promise<void> => {
  const { state } = await assertParticipant(callId, userId);
  const entry = state.consumers.get(consumerId);
  if (!entry) throw mediaError('Потребитель не найден', 'CONSUMER_NOT_FOUND', 404);
  if (entry.userId !== userId) {
    throw mediaError('Потребитель принадлежит другому участнику', 'CONSUMER_FORBIDDEN', 403);
  }
  try {
    await entry.consumer.resume();
  } catch (err: any) {
    throw mediaError(
      `Не удалось возобновить потребление: ${err?.message ?? err}`,
      'RESUME_FAILED',
      400
    );
  }
};

/** Закрыть свой producer (стоп камеры/демонстрации/микрофона на сервере). */
export const closeGroupCallProducer = async (
  callId: string,
  producerId: string,
  userId: string
): Promise<void> => {
  const { state } = await assertParticipant(callId, userId);
  const entry = state.producers.get(producerId);
  if (!entry) throw mediaError('Поток не найден или уже закрыт', 'PRODUCER_NOT_FOUND', 404);
  if (entry.userId !== userId) {
    throw mediaError('Поток принадлежит другому участнику', 'PRODUCER_FORBIDDEN', 403);
  }
  await closeProducer(callId, producerId, userId);
};

// ============================================================
// Закрытие
// ============================================================

const closeTransport = async (state: CallMediaState, transportId: string): Promise<void> => {
  const entry = state.transports.get(transportId);
  if (!entry) return;

  // Транспорты закрывают producers/consumers, но записи чистим явно.
  for (const [producerId, producerEntry] of state.producers.entries()) {
    if (producerEntry.userId === entry.userId) state.producers.delete(producerId);
  }
  for (const [consumerId, consumerEntry] of state.consumers.entries()) {
    if (consumerEntry.userId === entry.userId) state.consumers.delete(consumerId);
  }

  try {
    entry.transport.close();
  } catch (err) {
    console.warn('[group-call-media] transport close failed:', err);
  }
  state.transports.delete(transportId);

  const userTransports = state.userTransports.get(entry.userId);
  if (userTransports) {
    if (userTransports.send === transportId) delete userTransports.send;
    if (userTransports.recv === transportId) delete userTransports.recv;
  }
};

const closeProducer = async (
  callId: string,
  producerId: string,
  userId: string
): Promise<void> => {
  const state = calls.get(callId);
  if (!state) return;
  const entry = state.producers.get(producerId);
  if (!entry) return;

  try {
    entry.producer.close();
  } catch (err) {
    console.warn('[group-call-media] producer close failed:', err);
  }
  state.producers.delete(producerId);

  await broadcast(callId, {
    type: 'call.group.producer.closed',
    callId,
    producerId,
    userId,
    timestamp: Date.now(),
  } as WsOutgoingMessage);
};

/** Закрыть все медиа участника (выход из звонка / обрыв соединения). */
export const closeUserMedia = async (callId: string, userId: string): Promise<void> => {
  const state = calls.get(callId);
  if (!state) return;

  const userTransports = state.userTransports.get(userId);
  if (userTransports?.send) await closeTransport(state, userTransports.send);
  if (userTransports?.recv) await closeTransport(state, userTransports.recv);
  state.userTransports.delete(userId);
};

/** Закрыть медиастек звонка (звонок завершён). */
export const closeCallMedia = async (callId: string): Promise<void> => {
  const state = calls.get(callId);
  if (!state) return;
  calls.delete(callId);

  for (const transportId of [...state.transports.keys()]) {
    await closeTransport(state, transportId);
  }
  try {
    await state.router.close();
  } catch (err) {
    console.warn('[group-call-media] router close failed:', err);
  }
  workerLoad.set(state.worker, Math.max(0, (workerLoad.get(state.worker) ?? 1) - 1));
};

/** Полный сброс (тесты / остановка процесса). */
export const closeAllGroupCallMedia = async (): Promise<void> => {
  for (const callId of [...calls.keys()]) {
    await closeCallMedia(callId).catch(() => undefined);
  }
  const pool = workers;
  workers = [];
  workersPromise = null;
  workerCursor = 0;
  for (const worker of pool) {
    try {
      worker.close();
    } catch (err) {
      console.warn('[group-call-media] worker close failed:', err);
    }
  }
};

/** Есть ли активный медиастек звонка (для тестов/диагностики). */
export const hasGroupCallMedia = (callId: string): boolean => calls.has(callId);

/** Активные producers звонка (диагностика). */
export const listGroupCallProducers = (callId: string): ReturnType<typeof producerInfo>[] => {
  const state = calls.get(callId);
  if (!state) return [];
  return [...state.producers.values()].map(producerInfo);
};
