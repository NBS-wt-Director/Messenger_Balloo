// callEngine.ts — WebRTC-движок звонков 1-на-1 (тик. 1797603501 п.4)
//
// RTCPeerConnection + getUserMedia + обмен SDP/ICE через WS-сигнализацию
// (`call.signal`, ретранслирует сервер — packages/server/src/ws/handlers.ts).
//
// ICE-серверы (тик. 1797603502): STUN по умолчанию; TURN подключается из
// env-переменных сборки VITE_TURN_URL / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL
// (coturn на 188.73.176.34 — решение 74; учётки вписываются при деплое).

import { useCallStore } from '@/store/callStore';
import { ensurePermissionsOrForm, type WebPermissionName } from '@/services/permissions';

let pc: RTCPeerConnection | null = null;
let currentCallId: string | null = null;
let ws: WebSocket | null = null;
/** ICE-кандидаты, пришедшие до remote description (буфер до setRemoteDescription). */
let pendingCandidates: RTCIceCandidateInit[] = [];
/**
 * Тик. 1798281147: отложенные сигналы звонящего (SDP-offer / ICE), пришедшие
 * до того, как наш PC готов их применить: вызываемый ещё не нажал «Ответить»
 * (currentCallId === null) или `acceptIncomingCall` поднимает медиа (pc === null).
 * Раньше такие кадры молча отбрасывались → после «Ответить» нечего было
 * соединять («дозвон идёт, соединения нет»).
 */
let pendingRemoteSdp: RTCSessionDescriptionInit | null = null;
/** callId, к которому относится `pendingRemoteSdp`/`pendingCandidates`. */
let pendingSignalCallId: string | null = null;
/** Тик. 1797603504: счётчик попыток переподключения (максимум 3). */
let retryAttempts = 0;
const MAX_RETRY_ATTEMPTS = 3;
/** Тик. 1797603504: heartbeat активного звонка (серверный watchdog). */
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
/** Таймер первичного соединения: нет `connected` за CONNECT_TIMEOUT — сбой. */
let connectTimer: ReturnType<typeof setTimeout> | null = null;
const CONNECT_TIMEOUT_MS = 20_000;
// ── Тик. 1797603505: дополнения MVP1 ──
/** Сендеры для replaceTrack (скриншаринг, hold). */
let audioSender: RTCRtpSender | null = null;
let videoSender: RTCRtpSender | null = null;
/** Исходная дорожка камеры — чтобы вернуть её после демонстрации экрана. */
let cameraVideoTrack: MediaStreamTrack | null = null;
let screenStream: MediaStream | null = null;
/** Индикатор говорящего (п.2): AudioContext + анализ audio level. */
let speakingCtx: AudioContext | null = null;
let speakingRaf: number | null = null;
/** Адаптивное качество (п.3): монитор packet loss. */
let qualityTimer: ReturnType<typeof setInterval> | null = null;
let lastVideoLost = 0;
let lastVideoReceived = 0;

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
  // Тик. 1798197418: НЕ вызываем ensurePermission('microphone'/'camera') перед
  // getUserMedia. ensurePermission сам открывает устройство и тут же закрывает
  // трек, а следом getUserMedia открывает камеру ещё раз — на Android второе
  // открытие не успевшего освободиться устройства даёт NotReadableError
  // («камера занята другим устройством»). getUserMedia сам показывает запрос
  // разрешения — это и есть запрос права при запуске функции (§35 п.2).
  if (callType === 'video') {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch {
      // Камеры/видео нет или занята — падаем в аудио, звонок не роняем.
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
  }
  return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
}

/** Понятная причина, почему не удалось получить медиапоток (тик. 1798197418). */
function callMediaErrorMessage(err: unknown): string {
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
  return 'Не удалось начать звонок';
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

/**
 * Тик. 1798281147: сохранить сигнал звонящего, который пришёл раньше нашего
 * offer/PC (вызываемый ещё не ответил). Позже `applyPendingSignals` применит
 * его, как только PeerConnection будет готов.
 */
function bufferIncomingSignal(
  callId: string,
  data: { sdp?: unknown; candidate?: unknown }
): void {
  if (pendingSignalCallId !== callId) {
    pendingSignalCallId = callId;
    pendingRemoteSdp = null;
    pendingCandidates = [];
  }
  if (data.sdp) {
    pendingRemoteSdp = data.sdp as RTCSessionDescriptionInit;
  } else if (data.candidate) {
    pendingCandidates.push(data.candidate as RTCIceCandidateInit);
  }
}

/**
 * Тик. 1798281147: применить отложенные сигналы к готовому PC. Для offer —
 * setRemoteDescription + ответ (иначе соединение не устанавливается);
 * ICE-кандидаты — в `addIceCandidate` после remote description.
 */
async function applyPendingSignals(callId: string): Promise<void> {
  if (!pc) return;
  const sdp = pendingSignalCallId === callId ? pendingRemoteSdp : null;
  pendingRemoteSdp = null;
  pendingSignalCallId = null;

  if (sdp) {
    await pc.setRemoteDescription(sdp);
    await flushPendingCandidates();
    if (sdp.type === 'offer') {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendCallMessage({
        type: 'call.signal',
        callId,
        data: { sdp: pc.localDescription?.toJSON() },
      });
    }
    return;
  }

  await flushPendingCandidates();
}

/** Добавить локальные дорожки в pc и запомнить сендеры (тик. 1797603505). */
function addLocalTracks(connection: RTCPeerConnection, stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    const sender = connection.addTrack(track, stream);
    if (track.kind === 'audio') audioSender = sender;
    if (track.kind === 'video') {
      videoSender = sender;
      cameraVideoTrack = track;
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
  // Тик. 1798208484: если прав нет — показываем форму с недостающим правом,
  // звонок не начинаем.
  const perms: WebPermissionName[] =
    opts.callType === 'video' ? ['microphone', 'camera'] : ['microphone'];
  if (!(await ensurePermissionsOrForm(perms))) return;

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
    addLocalTracks(pc, stream);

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
      statusMessage: callMediaErrorMessage(err),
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

  // Тик. 1798208484: если прав нет — показываем форму, звонок не принимаем.
  const perms: WebPermissionName[] =
    incoming.callType === 'video' ? ['microphone', 'camera'] : ['microphone'];
  if (!(await ensurePermissionsOrForm(perms))) return;

  // Тик. 1798281147: offer/ICE звонящего могли прийти до «Ответить» —
  // сохраняем их поверх resetEngine() ниже (снимок сразу перед сбросом,
  // чтобы не потерять кадры, пришедшие во время запроса прав).
  const early =
    pendingSignalCallId === incoming.callId
      ? { sdp: pendingRemoteSdp, candidates: [...pendingCandidates] }
      : { sdp: null as RTCSessionDescriptionInit | null, candidates: [] as RTCIceCandidateInit[] };

  resetEngine();
  currentCallId = incoming.callId;
  // Пока поднимаем медиа, могут прийти новые сигналы (pc ещё null) — их
  // дописываем к сохранённым ранним.
  pendingSignalCallId = incoming.callId;
  pendingRemoteSdp = early.sdp;
  pendingCandidates = early.candidates;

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
    addLocalTracks(pc, stream);

    // Сервер: ringing → ongoing, таймер missed снимается.
    sendCallMessage({ type: 'call.answer', callId: incoming.callId });

    // Тик. 1798281147: применить ранний offer → answer звонящему (иначе
    // соединение не установится) и отложенные ICE-кандидаты.
    await applyPendingSignals(incoming.callId).catch((err) =>
      console.warn('[callEngine] applyPendingSignals failed:', err)
    );

    // Тик. 1797603504: heartbeat + таймер первичного соединения.
    startHeartbeat(incoming.callId);
    startConnectTimeout();
  } catch (err) {
    console.warn('[callEngine] acceptIncomingCall failed:', err);
    useCallStore.getState().patchActive({
      status: 'failed',
      statusMessage: callMediaErrorMessage(err),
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
  data: { sdp?: unknown; candidate?: unknown; hold?: boolean }
): Promise<void> {
  // Тик. 1798281147: звонок ещё не принят (currentCallId null) — offer и
  // ICE-кандидаты звонящего НЕ отбрасываем, а копим до «Ответить»: иначе
  // после принятия нечего соединять («дозвон идёт, соединения нет»).
  if (!currentCallId) {
    const incoming = useCallStore.getState().incoming;
    if (incoming && incoming.callId === callId) {
      bufferIncomingSignal(callId, data);
    }
    return;
  }

  if (callId !== currentCallId) return;

  // Тик. 1797603505 п.5: вторая сторона взяла паузу (hold).
  if (typeof data.hold === 'boolean') {
    useCallStore.getState().setHold(false, data.hold);
    return;
  }

  try {
    if (data.sdp) {
      // Тик. 1798281147: PC ещё не готов (acceptIncomingCall поднимает медиа)
      // — откладываем сигнал, «пустой» PC без локальных дорожек не создаём.
      if (!pc) {
        bufferIncomingSignal(callId, data);
        return;
      }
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

// ============================================================
// Тик. 1797603505 — дополнения MVP1 (кроме записи, MVP2)
// ============================================================

/**
 * П.1: демонстрация экрана (`getDisplayMedia`), переключение камера↔скрин.
 * Если видео-сендер есть — replaceTrack (без ренегшиации); если звонок
 * аудио — addTrack + ренегшиация (offer через сигнализацию).
 */
export async function toggleScreenShare(): Promise<void> {
  const store = useCallStore.getState();
  if (!pc || !currentCallId) return;

  if (store.screenSharing) {
    // Вернуться к камере.
    if (videoSender && cameraVideoTrack) {
      await videoSender.replaceTrack(cameraVideoTrack).catch(() => undefined);
    }
    screenStream?.getTracks().forEach((t) => t.stop());
    screenStream = null;
    store.setScreenSharing(false);
    return;
  }

  try {
    const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
    const screenTrack = display.getVideoTracks()[0];
    if (!screenTrack) return;

    // Пользователь мог остановить демонстрацию кнопкой браузера.
    screenTrack.onended = () => {
      void toggleScreenShare();
    };

    if (videoSender) {
      await videoSender.replaceTrack(screenTrack);
    } else {
      // Аудиозвонок: добавляем видео и пересогласуемся.
      pc.addTrack(screenTrack, display);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendCallMessage({
        type: 'call.signal',
        callId: currentCallId,
        data: { sdp: pc.localDescription?.toJSON() },
      });
    }

    screenStream = display;
    store.setScreenSharing(true);
  } catch (err) {
    // Пользователь отменил выбор экрана — не ошибка звонка.
    console.warn('[callEngine] getDisplayMedia cancelled/failed:', err);
  }
}

/**
 * П.5: пауза звонка (hold/unhold). Локальные дорожки выключаются (вторая
 * сторона слышит тишину/видит стоп-кадр), на сервер идёт сигнальный кадр
 * `hold` — вторая сторона показывает «абонент на паузе».
 */
export function setHold(on: boolean): void {
  const store = useCallStore.getState();
  if (!store.active) return;

  store.setHold(on);
  store.localStream?.getTracks().forEach((t) => (t.enabled = !on));

  if (currentCallId) {
    sendCallMessage({ type: 'call.signal', callId: currentCallId, data: { hold: on } });
  }
}

/**
 * П.2: индикатор говорящего — анализ audio level локального и удалённого
 * потоков (AudioContext + AnalyserNode, RMS-порог с гистерезисом).
 */
export function startSpeakingDetection(): void {
  stopSpeakingDetection();
  const store = useCallStore.getState();
  const local = store.localStream;
  const remote = store.remoteStream;
  if (!local && !remote) return;

  try {
    speakingCtx = new AudioContext();
    const entries: Array<{
      who: 'self' | 'peer';
      analyser: AnalyserNode;
      loud: boolean;
    }> = [];

    const attach = (stream: MediaStream, who: 'self' | 'peer') => {
      if (stream.getAudioTracks().length === 0) return;
      const source = speakingCtx!.createMediaStreamSource(stream);
      const analyser = speakingCtx!.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      entries.push({ who, analyser, loud: false });
    };
    if (local) attach(local, 'self');
    if (remote) attach(remote, 'peer');
    if (entries.length === 0) return;

    const buffers = entries.map((e) => new Uint8Array(e.analyser.frequencyBinCount));
    const THRESHOLD = 18; // RMS-порог (0..255)
    const HYSTERESIS = 4;

    const tick = () => {
      entries.forEach((entry, i) => {
        entry.analyser.getByteTimeDomainData(buffers[i]);
        const buffer = buffers[i];
        let sum = 0;
        for (let j = 0; j < buffer.length; j++) {
          const v = (buffer[j] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buffer.length) * 255;
        const next = entry.loud
          ? rms > THRESHOLD - HYSTERESIS
          : rms > THRESHOLD;
        if (next !== entry.loud) {
          entry.loud = next;
          useCallStore.getState().setSpeaking(entry.who, next);
        }
      });
      speakingRaf = requestAnimationFrame(tick);
    };
    speakingRaf = requestAnimationFrame(tick);
  } catch (err) {
    console.warn('[callEngine] speaking detection failed:', err);
  }
}

export function stopSpeakingDetection(): void {
  if (speakingRaf !== null) {
    cancelAnimationFrame(speakingRaf);
    speakingRaf = null;
  }
  speakingCtx?.close().catch(() => undefined);
  speakingCtx = null;
}

/**
 * П.3: авто-переключение качества при плохой связи — упрощённая версия
 * (решение записано в тикет): монитор `getStats` каждые 5 с; при packet loss
 * видео > 10% видео-трек отключается (аудио сохраняется), при восстановлении
 * (< 3%) — включается обратно. Полный adaptive bitrate — вне MVP1.
 */
export function startQualityMonitor(): void {
  stopQualityMonitor();
  lastVideoLost = 0;
  lastVideoReceived = 0;

  qualityTimer = setInterval(async () => {
    if (!pc) return;
    try {
      const stats = await pc.getStats();
      let lost = 0;
      let received = 0;
      stats.forEach((report) => {
        if (report.type === 'inbound-rtp' && (report as any).kind === 'video') {
          lost = (report as any).packetsLost ?? 0;
          received = (report as any).packetsReceived ?? 0;
        }
      });
      if (received === 0 && lost === 0) return;

      const deltaLost = lost - lastVideoLost;
      const deltaReceived = received - lastVideoReceived;
      lastVideoLost = lost;
      lastVideoReceived = received;

      const total = deltaLost + deltaReceived;
      if (total < 20) return; // мало данных — не судим
      const lossRate = deltaLost / total;

      const videoTrack = pc.getSenders().find((s) => s.track?.kind === 'video')?.track;
      if (!videoTrack) return;

      const store = useCallStore.getState();
      if (lossRate > 0.1 && videoTrack.enabled) {
        // Плохая связь — выключаем видео, оставляем аудио.
        videoTrack.enabled = false;
        store.patchActive({ statusMessage: 'Плохая связь — видео отключено' });
      } else if (lossRate < 0.03 && !videoTrack.enabled && !store.hold) {
        videoTrack.enabled = true;
        store.patchActive({ statusMessage: null });
      }
    } catch {
      /* getStats недоступен — пропускаем итерацию */
    }
  }, 5000);
}

export function stopQualityMonitor(): void {
  if (qualityTimer) {
    clearInterval(qualityTimer);
    qualityTimer = null;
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
  stopSpeakingDetection();
  stopQualityMonitor();
  if (connectTimer) {
    clearTimeout(connectTimer);
    connectTimer = null;
  }
  retryAttempts = 0;

  // Тик. 1797603505: остановить демонстрацию экрана и вернуть камеру.
  screenStream?.getTracks().forEach((t) => t.stop());
  screenStream = null;
  audioSender = null;
  videoSender = null;
  cameraVideoTrack = null;

  if (pc) {
    pc.onicecandidate = null;
    pc.ontrack = null;
    pc.onconnectionstatechange = null;
    pc.close();
    pc = null;
  }
  currentCallId = null;
  pendingCandidates = [];
  // Тик. 1798281147: отложенные сигналы живут только до принятия звонка.
  pendingRemoteSdp = null;
  pendingSignalCallId = null;

  const store = useCallStore.getState();
  const local = store.localStream;
  local?.getTracks().forEach((track) => track.stop());
  store.setLocalStream(null);
  store.setRemoteStream(null);
  store.setScreenSharing(false);
  store.setHold(false, false);
}