// callEngine.ts — WebRTC-движок звонков 1-на-1 (тик. 1797603501 п.4)
//
// RTCPeerConnection + getUserMedia + обмен SDP/ICE через WS-сигнализацию
// (`call.signal`, ретранслирует сервер — packages/server/src/ws/handlers.ts).
//
// ICE-серверы (тик. 1797603502): STUN по умолчанию; TURN подключается из
// env-переменных сборки VITE_TURN_URL / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL
// (coturn на 188.73.176.34 — решение 74; учётки вписываются при деплое).

import { useCallStore } from '@/store/callStore';

let pc: RTCPeerConnection | null = null;
let currentCallId: string | null = null;
let ws: WebSocket | null = null;
/** ICE-кандидаты, пришедшие до remote description (буфер до setRemoteDescription). */
let pendingCandidates: RTCIceCandidateInit[] = [];
/** Тик. 1797603504: счётчик попыток переподключения (максимум 3). */
let retryAttempts = 0;
const MAX_RETRY_ATTEMPTS = 3;
/** Тик. 1797603504: heartbeat активного звонка (серверный watchdog). */
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
/** Таймер первичного соединения: нет `connected` за CONNECT_TIMEOUT — сбой. */
let connectTimer: ReturnType<typeof setTimeout> | null = null;
const CONNECT_TIMEOUT_MS = 20_000;

// ============================================================
// Сокет сигнализации (единый WS приложения — PresenceProvider)
// ============================================================

export function attachCallSocket(socket: WebSocket | null): void {
  ws = socket;
}

export function sendCallMessage(msg: Record<string, unknown>): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

// ============================================================
// ICE-серверы
// ============================================================

function iceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [];

  const stunUrl =
    (import.meta.env.VITE_STUN_URL as string | undefined) ||
    'stun:stun.l.google.com:19302';
  servers.push({ urls: stunUrl });

  // TURN (тик. 1797603502): coturn на том же сервере, решение 74 владельца.
  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  const turnUsername = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;
  if (turnUrl && turnUsername && turnCredential) {
    servers.push({
      urls: turnUrl,
      username: turnUsername,
      credential: turnCredential,
    });
  }

  return servers;
}

// ============================================================
// Локальные медиа
// ============================================================

async function getLocalStream(callType: 'audio' | 'video'): Promise<MediaStream> {
  if (callType === 'video') {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch {
      // Камеры/видео нет — падаем в аудио, звонок не роняем.
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
  }
  return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
}

// ============================================================
// PeerConnection
// ============================================================

function createPeerConnection(): RTCPeerConnection {
  const connection = new RTCPeerConnection({ iceServers: iceServers() });

  connection.onicecandidate = (event) => {
    if (event.candidate && currentCallId) {
      sendCallMessage({
        type: 'call.signal',
        callId: currentCallId,
        data: { candidate: event.candidate.toJSON() },
      });
    }
  };

  connection.ontrack = (event) => {
    const [stream] = event.streams;
    if (stream) {
      useCallStore.getState().setRemoteStream(stream);
    }
  };

  connection.onconnectionstatechange = () => {
    // Тик. 1797603504: детект зависания/обрыва — 3 попытки переподключения
    // с backoff, затем полный сброс (статус failed + call.fail на сервер).
    const state = connection.connectionState;

    if (state === 'connected') {
      retryAttempts = 0;
      if (connectTimer) {
        clearTimeout(connectTimer);
        connectTimer = null;
      }
      return;
    }

    if (state === 'disconnected' || state === 'failed') {
      retryAttempts += 1;
      console.warn(
        `[callEngine] connection ${state}, попытка ${retryAttempts}/${MAX_RETRY_ATTEMPTS}`
      );

      if (retryAttempts >= MAX_RETRY_ATTEMPTS) {
        // Полный сброс (тик. 1797603504 п.2/п.4).
        useCallStore.getState().patchActive({
          status: 'failed',
          statusMessage: 'Соединение потеряно — звонок закрыт',
        });
        if (currentCallId) {
          sendCallMessage({
            type: 'call.fail',
            callId: currentCallId,
            reason: 'Соединение потеряно после 3 попыток',
          });
        }
        resetEngine();
        return;
      }

      // Попытка переподключения с backoff 2с/4с/8с.
      const delay = 2000 * retryAttempts;
      setTimeout(() => {
        try {
          if (connection.connectionState === 'failed' || connection.connectionState === 'disconnected') {
            connection.restartIce();
          }
        } catch (err) {
          console.warn('[callEngine] restartIce failed:', err);
        }
      }, delay);
    }
  };

  return connection;
}

/** Тик. 1797603504: heartbeat каждые 20 с, пока звонок активен. */
function startHeartbeat(callId: string): void {
  stopHeartbeat();
  heartbeatTimer = setInterval(() => {
    if (currentCallId === callId) {
      sendCallMessage({ type: 'call.heartbeat', callId });
    }
  }, 20_000);
}

function stopHeartbeat(): void {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

/** Таймер первичного соединения: нет `connected` за CONNECT_TIMEOUT — сбой. */
function startConnectTimeout(): void {
  if (connectTimer) clearTimeout(connectTimer);
  connectTimer = setTimeout(() => {
    const state = pc?.connectionState;
    if (state !== 'connected') {
      useCallStore.getState().patchActive({
        status: 'failed',
        statusMessage: 'Не удалось соединиться',
      });
      if (currentCallId) {
        sendCallMessage({
          type: 'call.fail',
          callId: currentCallId,
          reason: 'Соединение не установлено',
        });
      }
      resetEngine();
    }
  }, CONNECT_TIMEOUT_MS);
}

async function flushPendingCandidates(): Promise<void> {
  if (!pc || !pc.remoteDescription) return;
  const queued = pendingCandidates;
  pendingCandidates = [];
  for (const candidate of queued) {
    try {
      await pc.addIceCandidate(candidate);
    } catch {
      /* устаревший кандидат — игнорируем */
    }
  }
}

// ============================================================
// Публичное API
// ============================================================

/**
 * Исходящий звонок: медиопоток → offer → `call.signal` (сервер ретранслирует
 * вызываемому). Статус в сторе: connecting → ringing.
 */
export async function startOutgoingCall(opts: {
  callId: string;
  peerId: string;
  peerName: string;
  callType: 'audio' | 'video';
}): Promise<void> {
  resetEngine();
  currentCallId = opts.callId;

  const store = useCallStore.getState();
  store.setActive({
    callId: opts.callId,
    peerId: opts.peerId,
    peerName: opts.peerName,
    callType: opts.callType,
    direction: 'outgoing',
    status: 'connecting',
    startedAt: null,
    statusMessage: null,
  });

  try {
    const stream = await getLocalStream(opts.callType);
    useCallStore.getState().setLocalStream(stream);

    pc = createPeerConnection();
    stream.getTracks().forEach((track) => pc!.addTrack(track, stream));

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    sendCallMessage({
      type: 'call.signal',
      callId: opts.callId,
      data: { sdp: pc.localDescription?.toJSON() },
    });

    useCallStore.getState().patchActive({ status: 'ringing' });

    // Тик. 1797603504: heartbeat + таймер первичного соединения.
    startHeartbeat(opts.callId);
    startConnectTimeout();
  } catch (err) {
    console.warn('[callEngine] startOutgoingCall failed:', err);
    useCallStore.getState().patchActive({
      status: 'failed',
      statusMessage:
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Нет доступа к микрофону/камере'
          : 'Не удалось начать звонок',
    });
  }
}

/**
 * Принять входящий звонок: медиопоток → `call.answer` → ждём offer от
 * звонящего (он придёт как `call.signal` с sdp.type === 'offer').
 */
export async function acceptIncomingCall(): Promise<void> {
  const { incoming } = useCallStore.getState();
  if (!incoming) return;

  resetEngine();
  currentCallId = incoming.callId;

  useCallStore.getState().setIncoming(null);
  useCallStore.getState().setActive({
    callId: incoming.callId,
    peerId: incoming.callerId,
    peerName: incoming.callerName,
    callType: incoming.callType,
    direction: 'incoming',
    status: 'connecting',
    startedAt: null,
    statusMessage: null,
  });

  try {
    const stream = await getLocalStream(incoming.callType);
    useCallStore.getState().setLocalStream(stream);

    pc = createPeerConnection();
    stream.getTracks().forEach((track) => pc!.addTrack(track, stream));

    // Сервер: ringing → ongoing, таймер missed снимается.
    sendCallMessage({ type: 'call.answer', callId: incoming.callId });

    // Тик. 1797603504: heartbeat + таймер первичного соединения.
    startHeartbeat(incoming.callId);
    startConnectTimeout();
  } catch (err) {
    console.warn('[callEngine] acceptIncomingCall failed:', err);
    useCallStore.getState().patchActive({
      status: 'failed',
      statusMessage: 'Нет доступа к микрофону/камере',
    });
  }
}

/**
 * Входящий WebRTC-кадр (offer/answer/ICE) от участника `from`.
 * Вызывается из callSignaling.handleCallWsEvent.
 */
export async function handleCallSignal(
  callId: string,
  from: string,
  data: { sdp?: unknown; candidate?: unknown }
): Promise<void> {
  if (!currentCallId || callId !== currentCallId) return;

  try {
    if (data.sdp) {
      if (!pc) pc = createPeerConnection();
      const description = data.sdp as RTCSessionDescriptionInit;
      await pc.setRemoteDescription(description);
      await flushPendingCandidates();

      if (description.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendCallMessage({
          type: 'call.signal',
          callId,
          data: { sdp: pc.localDescription?.toJSON() },
        });
      }
    } else if (data.candidate) {
      const candidate = data.candidate as RTCIceCandidateInit;
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(candidate);
      } else {
        // Кандидат раньше offer — буферизуем.
        pendingCandidates.push(candidate);
      }
    }
  } catch (err) {
    console.warn('[callEngine] handleCallSignal failed:', err);
  }
}

/**
 * Завершение звонка. Если инициатор отменяет до ответа — REST cancel
 * (статус `cancelled`, ответ 39); иначе WS `call.end` (+ REST как страховка).
 */
export async function hangupCall(): Promise<void> {
  const { active } = useCallStore.getState();
  if (!active) {
    resetEngine();
    return;
  }

  const { callId, direction, status } = active;

  try {
    if (direction === 'outgoing' && status === 'ringing') {
      // Отмена до ответа (тик. 1797603501 п.5).
      const { api } = await import('./api');
      await api.cancelCall(callId);
    } else {
      sendCallMessage({ type: 'call.end', callId });
      const { api } = await import('./api');
      await api.endCall(callId).catch(() => undefined);
    }
  } catch (err) {
    console.warn('[callEngine] hangupCall failed:', err);
  }

  resetEngine();
}

/** Полный сброс движка (после завершения/сбоя звонка). */
export function resetEngine(): void {
  stopHeartbeat();
  if (connectTimer) {
    clearTimeout(connectTimer);
    connectTimer = null;
  }
  retryAttempts = 0;

  if (pc) {
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.close();
    pc = null;
  }
  currentCallId = null;
  pendingCandidates = [];

  const store = useCallStore.getState();
  const local = store.localStream;
  local?.getTracks().forEach((track) => track.stop());
  store.setLocalStream(null);
  store.setRemoteStream(null);
}