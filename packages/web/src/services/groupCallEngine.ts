// groupCallEngine.ts — медиастек группового звонка на web-клиенте (SFU mediasoup)
// (тик. 1798282000; сигнализация — 1797603508).
//
// Схема: сервер держит роутер mediasoup на звонок, каждый участник имеет
// send-транспорт (публикует микрофон/камеру/демонстрацию экрана) и recv-
// транспорт (подписывается на producers остальных). Здесь:
//  1. `joinGroupCallMedia(callId, type)` — грузим Device (rtpCapabilities
//     роутера), создаём транспорты, поднимаем локальные медиа, публикуем свои
//     потоки и подписываемся на уже идущие;
//  2. WS-кадры `call.group.producer.new` / `call.group.producer.closed`
//     (callSignaling) → `handleProducerNew` / `handleProducerClosed`;
//  3. `leaveGroupCallMedia()` — закрываем producers/транспорты и треки.
//
// ICE: транспорты mediasoup уже приходят с ICE-кандидатами сервера (coturn
// 1797603502 анонсируется через MEDIASOUP_ANNOUNCED_IP), поэтому STUN/TURN
// в `iceServers` не нужны — в отличие от звонков 1-на-1 (callEngine.ts).
//
// Все публичные функции возвращают `{ ok, error }` и не бросают: экран
// показывает текст ошибки, а не падает.

import { Device } from 'mediasoup-client';
import { api } from './api';
import { useGroupCallStore } from '@/store/groupCallStore';
import { useAuthStore } from '@/store/authStore';

export interface GroupCallMediaResult {
  ok: boolean;
  error?: string;
}

/** Метаданные producer из снимка `GET /media` и из WS-кадра. */
export interface GroupCallProducerInfo {
  producerId: string;
  userId: string;
  kind: 'audio' | 'video';
  displayName?: string;
  source?: string | null;
}

type SendTransport = ReturnType<Device['createSendTransport']>;
type RecvTransport = ReturnType<Device['createRecvTransport']>;

let device: Device | null = null;
let callId: string | null = null;
let sendTransport: SendTransport | null = null;
let recvTransport: RecvTransport | null = null;
let localStream: MediaStream | null = null;
/** Исходная дорожка камеры — чтобы вернуть её после демонстрации экрана. */
let cameraVideoTrack: MediaStreamTrack | null = null;
let screenStream: MediaStream | null = null;
/** Мои producer'ы: аудио и текущее видео (камера или демонстрация). */
let audioProducerId: string | null = null;
let videoProducerId: string | null = null;
/** producerId → consumer на нашем recv-транспорте. */
const consumers = new Map<
  string,
  { consumerId: string; userId: string; track: MediaStreamTrack }
>();

// ============================================================
// Локальные медиа
// ============================================================

/** Понятная причина отказа браузера (та же формулировка, что у 1-на-1). */
export function mediaErrorMessage(err: unknown): string {
  const name = (err as { name?: string })?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Нет доступа к микрофону/камере — разрешите доступ в браузере';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Микрофон или камера не найдены';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Микрофон или камера заняты другим приложением — закройте его и повторите';
  }
  const message = (err as { message?: string })?.message;
  return message || 'Не удалось подключить медиа звонка';
}

async function getLocalStream(
  type: 'audio' | 'video'
): Promise<MediaStream> {
  // getUserMedia сам показывает запрос разрешения (см. комментарий в
  // callEngine.getLocalStream — предварительный ensurePermission открывает
  // устройство дважды и ловит NotReadableError на Android).
  if (type === 'video') {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch {
      // Камеры нет/занята — падаем в аудио, звонок не роняем.
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
  }
  return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
}

const myUserId = (): string => useAuthStore.getState().user?.id ?? '';

// ============================================================
// Транспорты
// ============================================================

async function createTransport(
  direction: 'send' | 'recv'
): Promise<{ id: string; iceParameters: unknown; iceCandidates: unknown; dtlsParameters: unknown }> {
  if (!callId) throw new Error('Звонок не подключён');
  const res = await api.createGroupCallTransport(callId, direction);
  const transport = res?.transport ?? res;
  if (!transport?.id) throw new Error('Сервер не вернул транспорт');
  return transport;
}

function wireSendTransport(transport: SendTransport): void {
  transport.on('connect', async ({ dtlsParameters }: any, callback: () => void, errback: (e: Error) => void) => {
    try {
      await api.connectGroupCallTransport(callId!, transport.id, dtlsParameters);
      callback();
    } catch (err) {
      errback(err as Error);
    }
  });
  transport.on(
    'produce',
    async (
      { kind, rtpParameters, appData }: any,
      callback: (r: { id: string }) => void,
      errback: (e: Error) => void
    ) => {
      try {
        const res = await api.produceGroupCall(callId!, transport.id, {
          kind,
          rtpParameters,
          appData,
        });
        callback({ id: res?.id ?? res?.producerId });
      } catch (err) {
        errback(err as Error);
      }
    }
  );
}

function wireRecvTransport(transport: RecvTransport): void {
  transport.on('connect', async ({ dtlsParameters }: any, callback: () => void, errback: (e: Error) => void) => {
    try {
      await api.connectGroupCallTransport(callId!, transport.id, dtlsParameters);
      callback();
    } catch (err) {
      errback(err as Error);
    }
  });
  transport.on('listenererror', (context: string, error: Error) => {
    console.warn('[group-call-engine] recv listener error:', context, error?.message ?? error);
  });
}

// ============================================================
// Публикация своих потоков
// ============================================================

async function produceLocalTrack(
  track: MediaStreamTrack,
  source: 'camera' | 'screen'
): Promise<string | null> {
  if (!sendTransport || !callId) return null;
  try {
    const producer = await sendTransport.produce({
      track,
      appData: { source },
    });
    return producer.id;
  } catch (err) {
    console.warn('[group-call-engine] produce failed:', err);
    useGroupCallStore.getState().setMediaError(mediaErrorMessage(err));
    return null;
  }
}

async function closeProducer(producerId: string | null, id: string | null): Promise<void> {
  if (!producerId || !id) return;
  try {
    await api.closeGroupCallProducer(id, producerId);
  } catch (err) {
    console.warn('[group-call-engine] close producer failed:', err);
  }
}

// ============================================================
// Подписка на чужие потоки
// ============================================================

async function consumeProducer(info: GroupCallProducerInfo): Promise<void> {
  if (!device || !recvTransport || !callId) return;
  if (info.userId === myUserId()) return; // свой поток не потребляем
  if (consumers.has(info.producerId)) return;

  try {
    const res = await api.consumeGroupCall(callId, recvTransport.id, {
      producerId: info.producerId,
      rtpCapabilities: device.rtpCapabilities,
    });
    const consumerData = res?.consumer ?? res;
    if (!consumerData?.id) throw new Error('Сервер не вернул consumer');

    const consumer = await recvTransport.consume({
      id: consumerData.id,
      producerId: consumerData.producerId ?? info.producerId,
      kind: consumerData.kind ?? info.kind,
      rtpParameters: consumerData.rtpParameters,
    });

    // Сервер создаёт consumer в состоянии paused — возобновляем после attach.
    await api.resumeGroupCallConsumer(callId, consumerData.id);

    const stream = new MediaStream([consumer.track]);
    consumers.set(info.producerId, {
      consumerId: consumerData.id,
      userId: info.userId,
      track: consumer.track,
    });
    useGroupCallStore.getState().addRemoteProducer(
      {
        producerId: info.producerId,
        userId: info.userId,
        kind: (info.kind ?? consumerData.kind) as 'audio' | 'video',
        displayName: info.displayName ?? info.userId,
        source: info.source ?? null,
      },
      stream
    );
  } catch (err) {
    console.warn('[group-call-engine] consume failed:', err);
  }
}

async function dropConsumer(producerId: string): Promise<void> {
  const entry = consumers.get(producerId);
  if (!entry) return;
  consumers.delete(producerId);
  try {
    entry.track.stop();
  } catch {
    /* трек уже закрыт */
  }
  useGroupCallStore.getState().removeRemoteProducer(producerId);
}

// ============================================================
// Публичное API
// ============================================================

/** Медиа-состояние текущего звонка (для тестов/диагностики). */
export const isGroupCallMediaActive = (): boolean => callId !== null;

/**
 * Подключить медиа звонка: Device + send/recv транспорты, локальные потоки,
 * публикация и подписка на producers. Идемпотентно по `callId`.
 */
export async function joinGroupCallMedia(
  id: string,
  type: 'audio' | 'video' = 'audio'
): Promise<GroupCallMediaResult> {
  if (callId === id && device) return { ok: true };
  await leaveGroupCallMedia();

  const store = useGroupCallStore.getState();
  store.setMediaError(null);
  store.setMediaReady(false);

  try {
    const media = await api.getGroupCallMedia(id);
    const rtpCapabilities = media?.rtpCapabilities;
    if (!rtpCapabilities) throw new Error('Сервер не вернул возможности роутера');

    const d = new Device();
    await d.load({ routerRtpCapabilities: rtpCapabilities });
    device = d;
    callId = id;

    // Транспорты (ICE-кандидаты сервера уже внутри — coturn анонсируется им).
    const sendInfo = await createTransport('send');
    const recvInfo = await createTransport('recv');
    sendTransport = d.createSendTransport(sendInfo as any);
    recvTransport = d.createRecvTransport(recvInfo as any);
    wireSendTransport(sendTransport);
    wireRecvTransport(recvTransport);

    // Локальные медиа: микрофон (видео — для видеозвонка).
    const stream = await getLocalStream(type);
    localStream = stream;
    cameraVideoTrack = stream.getVideoTracks()[0] ?? null;
    store.setLocalStream(stream);

    // Публикация своих потоков.
    const audioTrack = stream.getAudioTracks()[0];
    if (audioTrack) {
      audioProducerId = await produceLocalTrack(audioTrack, 'camera');
    }
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoProducerId = await produceLocalTrack(videoTrack, 'camera');
    }

    store.setMediaReady(true);

    // Подписка на уже идущие потоки участников.
    const producers: GroupCallProducerInfo[] = Array.isArray(media?.producers)
      ? media.producers
      : [];
    for (const producer of producers) {
      await consumeProducer(producer);
    }
    return { ok: true };
  } catch (err) {
    const error = mediaErrorMessage(err);
    // Выход сбрасывает медиа-состояние — текст ошибки выставляем поверх.
    await leaveGroupCallMedia();
    useGroupCallStore.getState().setMediaError(error);
    return { ok: false, error };
  }
}

/** Отключить медиа: закрыть producers/транспорты и локальные треки. */
export async function leaveGroupCallMedia(): Promise<void> {
  const currentCallId = callId;
  callId = null;
  device = null;

  for (const producerId of [...consumers.keys()]) {
    await dropConsumer(producerId);
  }
  consumers.clear();

  if (audioProducerId) await closeProducer(audioProducerId, currentCallId);
  if (videoProducerId) await closeProducer(videoProducerId, currentCallId);
  audioProducerId = null;
  videoProducerId = null;

  if (screenStream) {
    for (const track of screenStream.getTracks()) {
      try {
        track.stop();
      } catch {
        /* трек уже остановлен */
      }
    }
    screenStream = null;
  }
  if (localStream) {
    for (const track of localStream.getTracks()) {
      try {
        track.stop();
      } catch {
        /* трек уже остановлен */
      }
    }
    localStream = null;
  }
  cameraVideoTrack = null;

  try {
    sendTransport?.close();
  } catch {
    /* транспорт уже закрыт */
  }
  try {
    recvTransport?.close();
  } catch {
    /* транспорт уже закрыт */
  }
  sendTransport = null;
  recvTransport = null;

  useGroupCallStore.getState().resetMedia();
  // Серверу сообщать нечего: выход из звонка — отдельная сигнализация
  // (`groupCallService.leaveGroupCall`), а обрыв сокета сервер чинит сам.
  void currentCallId;
}

/** Микрофон: mute/unmute своей дорожки (producer не пересоздаём). */
export function setAudioEnabled(enabled: boolean): void {
  const track = localStream?.getAudioTracks()[0];
  if (track) track.enabled = enabled;
}

/**
 * Камера: mute/unmute дорожки; если звонка были только аудио-дорожки —
 * запрашиваем камеру и публикуем её отдельным producer.
 */
export async function setVideoEnabled(enabled: boolean): Promise<GroupCallMediaResult> {
  if (!sendTransport || !callId) {
    return { ok: false, error: 'Медиа звонка не подключено' };
  }
  const existing = localStream?.getVideoTracks()[0];
  if (existing) {
    existing.enabled = enabled;
    return { ok: true };
  }
  if (!enabled) return { ok: true };

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const track = stream.getVideoTracks()[0] ?? null;
    if (!track) return { ok: false, error: 'Камера не найдена' };
    localStream?.addTrack(track);
    cameraVideoTrack = track;
    videoProducerId = await produceLocalTrack(track, 'camera');
    useGroupCallStore.getState().setLocalStream(localStream);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: mediaErrorMessage(err) };
  }
}

/** Демонстрация экрана: свой видео-producer заменяется на поток экрана. */
export async function toggleScreenShare(): Promise<GroupCallMediaResult> {
  if (!sendTransport || !callId) {
    return { ok: false, error: 'Медиа звонка не подключено' };
  }
  if (screenStream) {
    await stopScreenShare();
    return { ok: true };
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    } as MediaStreamConstraints);
  } catch (err) {
    const name = (err as { name?: string })?.name;
    return {
      ok: false,
      error: name === 'NotAllowedError' ? 'Демонстрация экрана отклонена' : mediaErrorMessage(err),
    };
  }

  screenStream = stream;
  const track = stream.getVideoTracks()[0];
  if (!track) {
    screenStream = null;
    return { ok: false, error: 'Поток экрана не получен' };
  }
  // Пользователь нажал «Стоить демонстрацию» в браузере — возвращаем камеру.
  track.onended = () => {
    void stopScreenShare();
  };

  // Камеру на время демонстрации не публикуем (иначе два видео-потока).
  await closeProducer(videoProducerId, callId);
  videoProducerId = await produceLocalTrack(track, 'screen');
  return { ok: true };
}

/** Остановить демонстрацию экрана и вернуть камеру. */
export async function stopScreenShare(): Promise<void> {
  if (!screenStream) return;
  const stream = screenStream;
  screenStream = null;
  await closeProducer(videoProducerId, callId);
  videoProducerId = null;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      /* трек уже остановлен */
    }
  }
  // Возвращаем камеру, если она была включена.
  if (cameraVideoTrack && cameraVideoTrack.enabled && sendTransport && callId) {
    videoProducerId = await produceLocalTrack(cameraVideoTrack, 'camera');
  }
}

/** WS `call.group.producer.new`: подписаться на поток участника. */
export async function handleProducerNew(
  id: string,
  info: GroupCallProducerInfo
): Promise<void> {
  if (callId !== id) return;
  await consumeProducer(info);
}

/** WS `call.group.producer.closed`: снять поток участника. */
export async function handleProducerClosed(
  id: string,
  producerId: string
): Promise<void> {
  if (callId !== id) return;
  await dropConsumer(producerId);
}

/** Снимок моих producer'ов (для тестов/диагностики). */
export const getMyProducers = (): {
  audio: string | null;
  video: string | null;
  screen: boolean;
} => ({
  audio: audioProducerId,
  video: videoProducerId,
  screen: screenStream !== null,
});