// VoiceMessageModal — окно записи голосового/видеосообщения
// Тик. 1797059089: пересборка по требованиям владельца 12.12.2026:
//   - ДВЕ ВКЛАДКИ: Аудио / Видео (отдельные сценарии в одном окне);
//   - лимит длины — 15 секунд (и аудио, и видео);
//   - видео: камеры front / back / both, переключение камеры возможно на
//     лету без остановки записи (запись идёт с canvas-потока, меняется
//     только то, что в него рисуется);
//   - дизайн Balloo: восьмиугольные кнопки (clip-path var(--octagon-clip)),
//     круглых элементов в окне нет;
//   - читаемость в теме ural обеспечена CSS (.modal — мраморная панель,
//     design-system.css + themes.css, тик. 1797059089).
// Тик. 1797082600 (дизайн видео, требование владельца 12.12.2026):
//   - КАДР ЗАПИСИ — КВАДРАТ 1×1 (canvas 720×720 вместо 640×360);
//   - сплит-режим both — две квадрантные половины 360×720;
//   - просмотр видео (превью и bubble в чате) — восьмиугольный контейнер
//     с квадратным кадром внутри, вписан в дизайн-контракт проекта.
// Макет-источник рамки окна: mockups/assets/common.css (.modal).
//
// Пайплайн видео: скрытые <video> ← MediaStream камеры → rAF-цикл рисует
// кадр в <canvas> 720×720 → canvas.captureStream(30) + аудиодорожка микрофона
// → MediaRecorder(video/webm). Переключение камеры меняет только источник
// отрисовки, рекордер не прерывается.

import React, { useState, useRef, useCallback, useEffect } from 'react';
import { api } from '@/services/api';
import { ensurePermissionsOrForm } from '@/services/permissions';

type VoiceState = 'idle' | 'recording' | 'preview' | 'sending';
type Tab = 'audio' | 'video';
type CamMode = 'front' | 'back' | 'both';

interface VoiceMessageModalProps {
  open: boolean;
  chatId: string;
  /** Стартовая вкладка (🎤 → audio, 🎥 → video). */
  initialTab?: Tab;
  onClose: () => void;
  onSent: () => void;
}

const MAX_DURATION = 15; // секунд — решение владельца 12.12.2026
const WAVEFORM_BARS = 40;
// Тик. 1797082600: квадратный кадр 1×1 (решение владельца 12.12.2026).
// 720×720 — квадрат 360p с запасом; сплит-режим both делит его на две
// половины 360×720.
const CANVAS_W = 720;
const CANVAS_H = 720;

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60).toString().padStart(2, '0');
  const s = (seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

const OCTAGON = 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)';

/** Рисует кадр видео в заданную область canvas с cover-обрезкой. */
function drawVideoCover(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const scale = Math.max(w / vw, h / vh);
  const dw = vw * scale;
  const dh = vh * scale;
  ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

// Тик. 1797072657: раньше все отказы сводились к одной фразе про «политику
// организации» — из-за этого настоящий дефект (заголовок Permissions-Policy,
// запрещающий camera/microphone) выглядел как проблема браузера пользователя
// и уводил приёмку. Теперь причина называется по имени + дословный message.
function describeMediaError(err: any): string {
  const name: string = err?.name || '';
  const detail = err?.message ? ` (${String(err.message).slice(0, 160)})` : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return (
      'Доступ запрещён политикой страницы: браузер не показал запрос разрешения. ' +
      'Проверьте заголовок Permissions-Policy на домене — camera/microphone должны ' +
      'быть разрешены для self.' + detail
    );
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Устройство не найдено: микрофон/камера не подключены или отключены в системе.' + detail;
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Устройство занято другим приложением. Закройте его и повторите.' + detail;
  }
  if (name === 'OverconstrainedError') {
    return 'Устройство не соответствует запрошенным параметрам.' + detail;
  }
  return `${name || 'Ошибка'}: ${err?.message || 'нет доступа к устройству'}`;
}

export const VoiceMessageModal: React.FC<VoiceMessageModalProps> = ({
  open,
  chatId,
  initialTab = 'audio',
  onClose,
  onSent,
}) => {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [state, setState] = useState<VoiceState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [volume, setVolume] = useState(0);
  const [waveformHeights, setWaveformHeights] = useState<number[]>([]);
  const [previewWaveform, setPreviewWaveform] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(0);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [camMode, setCamMode] = useState<CamMode>('front');
  const [camModeBusy, setCamModeBusy] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Аудио (вкладка «Аудио»)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Общие для обеих вкладок
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const animFrameRef = useRef<number>(0);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const playIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Видео
  const camStreamsRef = useRef<Partial<Record<'front' | 'back', MediaStream>>>({});
  const videoARef = useRef<HTMLVideoElement | null>(null);
  const videoBRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const camModeRef = useRef<CamMode>('front');

  // Синхронизация стартовой вкладки при каждом открытии окна
  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setState('idle');
      setError(null);
    }
  }, [open, initialTab]);

  const stopAllTracks = useCallback(() => {
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    (['front', 'back'] as const).forEach((k) => {
      camStreamsRef.current[k]?.getTracks().forEach((t) => t.stop());
      delete camStreamsRef.current[k];
    });
    if (videoARef.current) videoARef.current.srcObject = null;
    if (videoBRef.current) videoBRef.current.srcObject = null;
  }, []);

  const cleanup = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (playIntervalRef.current) clearInterval(playIntervalRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    audioCtxRef.current?.close().catch(() => undefined);
    audioCtxRef.current = null;
    stopAllTracks();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    setState('idle');
    setElapsed(0);
    setVolume(0);
    setWaveformHeights([]);
    setPreviewWaveform([]);
    setIsPlaying(false);
    setPlayProgress(0);
    setError(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    audioChunksRef.current = [];
    blobRef.current = null;
  }, [stopAllTracks]);

  const handleClose = useCallback(() => {
    cleanup();
    onClose();
  }, [cleanup, onClose]);

  const generatePreviewWaveform = useCallback(() => {
    const bars = Array.from({ length: WAVEFORM_BARS }, () => Math.random() * 56 + 8);
    setPreviewWaveform(bars);
  }, []);

  // ─── Останов записи (общий для вкладок) ───────────────────────────
  const stopRecording = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }, []);

  // Авто-стоп на 15 секундах (решение владельца)
  useEffect(() => {
    if (elapsed >= MAX_DURATION && state === 'recording') {
      stopRecording();
    }
  }, [elapsed, state, stopRecording]);

  // ─── Вкладка «Аудио» ──────────────────────────────────────────────
  const startAudioRecording = useCallback(async () => {
    setError(null);
    // Тик. 1798208484: если права на микрофон нет — показываем общую форму
    // с выделенным правом; запись не запускаем до выдачи.
    if (!(await ensurePermissionsOrForm(['microphone']))) return;
    try {
      // Тик. 1798197418: убран ensurePermission('microphone') перед
      // getUserMedia — он открывал микрофон и сразу закрывал трек, а следом
      // getUserMedia открывал его ещё раз; на Android это давало
      // NotReadableError («устройство занято»). getUserMedia сам показывает
      // запрос разрешения (§35 п.2).
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;

      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const mimeType = MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
        ? 'audio/ogg;codecs=opus'
        : 'audio/webm;codecs=opus';
      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        blobRef.current = blob;
        generatePreviewWaveform();
        setState('preview');
        stream.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        audioCtx.close().catch(() => undefined);
        audioCtxRef.current = null;
      };

      recorder.start(250);
      setState('recording');
      setElapsed(0);
      setWaveformHeights(Array.from({ length: WAVEFORM_BARS }, () => 8));

      timerRef.current = setInterval(() => setElapsed((p) => p + 1), 1000);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const animate = () => {
        analyser.getByteFrequencyData(dataArray);
        const avg = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setVolume(Math.min((avg / 255) * 100, 100));
        setWaveformHeights((prev) => [...prev.slice(1), Math.max(8, (avg / 255) * 64 + 4)]);
        animFrameRef.current = requestAnimationFrame(animate);
      };
      animate();
    } catch (err) {
      setError(describeMediaError(err));
      stopAllTracks();
    }
  }, [generatePreviewWaveform, stopAllTracks]);

  // ─── Вкладка «Видео» ──────────────────────────────────────────────
  const getCamStream = useCallback(async (which: 'front' | 'back'): Promise<MediaStream> => {
    const existing = camStreamsRef.current[which];
    if (existing && existing.getVideoTracks().some((t) => t.readyState === 'live')) {
      return existing;
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: which === 'front' ? 'user' : 'environment',
        width: { ideal: CANVAS_W },
        height: { ideal: CANVAS_H },
      },
      audio: false,
    });
    camStreamsRef.current[which] = stream;
    return stream;
  }, []);

  /** Рисует текущий camMode в canvas (вызывается из rAF-цикла). */
  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    const mode = camModeRef.current;
    const a = videoARef.current;
    const b = videoBRef.current;
    const front = camStreamsRef.current.front;
    const back = camStreamsRef.current.back;

    if (mode === 'both' && front && back && a && b) {
      // Сплит-скрин: front слева, back справа (каждая половина 360×720,
      // тик. 1797082600 — квадратный кадр 1×1)
      if (a.srcObject !== front) { a.srcObject = front; a.play().catch(() => undefined); }
      if (b.srcObject !== back) { b.srcObject = back; b.play().catch(() => undefined); }
      drawVideoCover(ctx, a, 0, 0, CANVAS_W / 2, CANVAS_H);
      drawVideoCover(ctx, b, CANVAS_W / 2, 0, CANVAS_W / 2, CANVAS_H);
    } else if (mode === 'back' && back && b) {
      if (b.srcObject !== back) { b.srcObject = back; b.play().catch(() => undefined); }
      drawVideoCover(ctx, b, 0, 0, CANVAS_W, CANVAS_H);
    } else if (front && a) {
      if (a.srcObject !== front) { a.srcObject = front; a.play().catch(() => undefined); }
      drawVideoCover(ctx, a, 0, 0, CANVAS_W, CANVAS_H);
    }
  }, []);

  const startVideoLoop = useCallback(() => {
    const animate = () => {
      drawFrame();
      animFrameRef.current = requestAnimationFrame(animate);
    };
    animFrameRef.current = requestAnimationFrame(animate);
  }, [drawFrame]);

  /**
   * Canvas монтируется только в состоянии 'recording' — ждём его появления
   * в DOM после setState (до ~1.5 c, опрос каждые 50 мс).
   */
  const waitForCanvas = async (): Promise<HTMLCanvasElement | null> => {
    for (let i = 0; i < 30; i++) {
      if (canvasRef.current) return canvasRef.current;
      await new Promise((r) => setTimeout(r, 50));
    }
    return null;
  };

  const startVideoRecording = useCallback(async () => {
    setError(null);
    // Тик. 1798208484: видео требует и микрофон, и камеру.
    if (!(await ensurePermissionsOrForm(['microphone', 'camera']))) return;
    setCamModeBusy(true);
    try {
      // Микрофон (отдельно от камер — переключение камер его не трогает)
      const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = mic;

      // Камеры по выбранному режиму
      const streamA = await getCamStream('front');
      if (videoARef.current) {
        videoARef.current.srcObject = streamA;
        await videoARef.current.play().catch(() => undefined);
      }
      if (camMode === 'both') {
        try {
          const streamB = await getCamStream('back');
          if (videoBRef.current) {
            videoBRef.current.srcObject = streamB;
            await videoBRef.current.play().catch(() => undefined);
          }
        } catch {
          // Второй камеры нет — продолжаем с одной, предупреждаем
          setError('Вторая камера недоступна — пишется с одной.');
        }
      }

      // Переход в recording монтирует canvas; ждём его в DOM
      setState('recording');
      setElapsed(0);
      const canvas = await waitForCanvas();
      if (!canvas) throw new Error('canvas недоступен');

      // canvas-пайплайн: квадрат 1×1 (720×720), 30 fps
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      startVideoLoop();

      const canvasStream = canvas.captureStream(30);
      mic.getAudioTracks().forEach((t) => canvasStream.addTrack(t));

      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
      const recorder = new MediaRecorder(canvasStream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        blobRef.current = blob;
        setPreviewUrl(URL.createObjectURL(blob));
        setState('preview');
        stopAllTracks();
      };

      recorder.start(250);

      timerRef.current = setInterval(() => setElapsed((p) => p + 1), 1000);
    } catch (err) {
      setError(describeMediaError(err));
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      setState('idle');
      stopAllTracks();
    } finally {
      setCamModeBusy(false);
    }
  }, [camMode, getCamStream, startVideoLoop, stopAllTracks]);

  /**
   * Переключение камеры. Возможно НА ЛЕТУ: рекордер записан на canvas-поток,
   * поэтому меняем только источники <video> — запись не прерывается.
   */
  const switchCamMode = useCallback(
    async (mode: CamMode) => {
      if (mode === camModeRef.current) return;
      setCamModeBusy(true);
      try {
        if (mode === 'both') {
          await getCamStream('back');
        } else {
          // Останавливаем неиспользуемый поток
          const unused: 'front' | 'back' = mode === 'front' ? 'back' : 'front';
          camStreamsRef.current[unused]?.getTracks().forEach((t) => t.stop());
          delete camStreamsRef.current[unused];
          if (unused === 'back' && videoBRef.current) videoBRef.current.srcObject = null;
          if (unused === 'front' && videoARef.current) videoARef.current.srcObject = null;
          await getCamStream(mode);
        }
        camModeRef.current = mode;
        setCamMode(mode);
        setError(null);
      } catch (err) {
        setError(describeMediaError(err));
      } finally {
        setCamModeBusy(false);
      }
    },
    [getCamStream]
  );

  const cancelRecording = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.onstop = null;
      mediaRecorderRef.current.stop();
    }
    mediaRecorderRef.current = null;
    stopAllTracks();
    setState('idle');
    setElapsed(0);
    setVolume(0);
    setWaveformHeights([]);
  }, [stopAllTracks]);

  // ─── Прослушивание превью (аудио) ─────────────────────────────────
  const togglePlayback = useCallback(() => {
    if (!blobRef.current) return;
    if (isPlaying) {
      audioElRef.current?.pause();
      setIsPlaying(false);
      if (playIntervalRef.current) clearInterval(playIntervalRef.current);
      return;
    }
    const url = URL.createObjectURL(blobRef.current);
    const audio = new Audio(url);
    audio.playbackRate = playbackSpeed;
    audioElRef.current = audio;
    audio.onended = () => {
      setIsPlaying(false);
      setPlayProgress(0);
      if (playIntervalRef.current) clearInterval(playIntervalRef.current);
      URL.revokeObjectURL(url);
    };
    audio.play().then(() => {
      setIsPlaying(true);
      playIntervalRef.current = setInterval(() => {
        setPlayProgress((prev) => {
          if (audio.duration && !isNaN(audio.duration)) {
            const pct = (audio.currentTime / audio.duration) * 100;
            if (pct >= 100) return 0;
            return pct;
          }
          return prev + 2;
        });
      }, 200);
    });
    // Для видео превью рендерится <video controls> — без отдельной логики
  }, [isPlaying, playbackSpeed]);

  // ─── Отправка ─────────────────────────────────────────────────────
  const sendRecorded = useCallback(async () => {
    if (!blobRef.current) return;
    setState('sending');
    const isVideo = tab === 'video';
    const blob = blobRef.current;
    const fileName = isVideo ? 'video.webm' : 'voice.ogg';

    try {
      const file = new File([blob], fileName, { type: blob.type });
      const res = await api.uploadFile(file, chatId);
      const d = res?.data ?? res;

      await api.sendMessage(chatId, {
        type: isVideo ? 'video' : 'voice',
        content: '',
        attachments: [
          {
            type: isVideo ? 'video' : 'audio',
            url: d.url,
            size: blob.size,
            duration: elapsed,
            name: fileName,
          },
        ],
      });

      onSent();
      handleClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Ошибка отправки';
      setError(message);
      setState('preview');
    }
  }, [tab, chatId, elapsed, onSent, handleClose]);

  if (!open) return null;

  const octagonBtn = (active: boolean): React.CSSProperties => ({
    clipPath: OCTAGON,
    border: 'none',
    cursor: 'pointer',
    background: active ? 'var(--accent)' : 'var(--bg-tertiary)',
    color: active ? 'var(--accent-text)' : 'var(--text-primary)',
    fontWeight: 700,
    fontSize: 14,
    padding: '10px 18px',
  });

  return (
    <>
      {/* Overlay */}
      <div className="modal-overlay" onClick={handleClose} />

      {/* Modal */}
      <div className="modal modal--status-info" style={{ width: '90vw', maxWidth: 480 }}>
        <div className="modal__header">
          <span className="modal__title">
            {tab === 'audio' ? '🎤 Запись голосового' : '🎥 Запись видео'}
          </span>
          <div className="modal__close" onClick={handleClose}>✕</div>
        </div>

        <div className="modal__body">
          {/* Вкладки: Аудио / Видео (решение владельца — две отдельные вкладки) */}
          {state !== 'recording' && state !== 'sending' && (
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }} data-testid="record-tabs">
              <button
                style={octagonBtn(tab === 'audio')}
                data-testid="tab-audio"
                onClick={() => { if (tab !== 'audio') { cleanup(); setTab('audio'); } }}
              >
                🎤 Аудио
              </button>
              <button
                style={octagonBtn(tab === 'video')}
                data-testid="tab-video"
                onClick={() => { if (tab !== 'video') { cleanup(); setTab('video'); } }}
              >
                🎥 Видео
              </button>
            </div>
          )}

          {error && (
            <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>
              ⚠ {error}
            </div>
          )}

          {/* ─── Idle ─── */}
          {state === 'idle' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              {tab === 'video' && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 8 }}>
                    Камера (переключается и во время записи):
                  </div>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }} data-testid="cam-switch">
                    <button style={octagonBtn(camMode === 'front')} disabled={camModeBusy} onClick={() => switchCamMode('front')}>
                      Front
                    </button>
                    <button style={octagonBtn(camMode === 'back')} disabled={camModeBusy} onClick={() => switchCamMode('back')}>
                      Back
                    </button>
                    <button style={octagonBtn(camMode === 'both')} disabled={camModeBusy} onClick={() => switchCamMode('both')}>
                      Both
                    </button>
                  </div>
                </div>
              )}

              {/* Кнопка записи — восьмиугольник (круглых элементов в окне нет) */}
              <div
                data-testid="record-start"
                style={{
                  width: 120,
                  height: 120,
                  margin: '0 auto 20px',
                  clipPath: OCTAGON,
                  background: 'linear-gradient(135deg, var(--accent), var(--accent-hover))',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontSize: 48,
                }}
                onClick={tab === 'audio' ? startAudioRecording : startVideoRecording}
              >
                {tab === 'audio' ? '🎤' : '🎥'}
              </div>
              <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8 }}>
                Нажмите для записи
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
                Максимум: {MAX_DURATION} секунд ·{' '}
                {tab === 'audio' ? 'OGG формат' : 'WebM · квадрат 1:1'} ·
                доступно 30 дней
              </div>
            </div>
          )}

          {/* ─── Recording ─── */}
          {state === 'recording' && (
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <div
                style={{
                  fontSize: 48,
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--danger)',
                }}
                data-testid="record-timer"
              >
                {formatTime(elapsed)} / {formatTime(MAX_DURATION)}
              </div>

              {tab === 'audio' ? (
                <>
                  <div
                    style={{
                      height: 80,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 2,
                      margin: '20px 0',
                    }}
                  >
                    {waveformHeights.map((h, i) => (
                      <div
                        key={i}
                        style={{
                          width: 3,
                          height: h,
                          background: 'var(--accent)',
                          transition: 'height 0.1s',
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
                      Громкость
                    </div>
                    <div
                      style={{
                        height: 8,
                        background: 'var(--bg-tertiary)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${volume}%`,
                          background: 'var(--accent)',
                          transition: 'width 0.1s',
                        }}
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div style={{ margin: '20px 0' }}>
                  {/* Превью камеры + переключение на лету.
                      Тик. 1797082600: квадратный кадр 1×1 в восьмиугольной
                      рамке — canvas 720×720, отображается квадратом. */}
                  <canvas
                    ref={canvasRef}
                    width={CANVAS_W}
                    height={CANVAS_H}
                    data-testid="record-canvas"
                    style={{
                      width: '100%',
                      maxWidth: 360,
                      aspectRatio: '1 / 1',
                      clipPath: OCTAGON,
                      display: 'block',
                      margin: '0 auto',
                    }}
                  />
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 12 }} data-testid="cam-switch-live">
                    <button style={octagonBtn(camMode === 'front')} disabled={camModeBusy} onClick={() => switchCamMode('front')}>
                      Front
                    </button>
                    <button style={octagonBtn(camMode === 'back')} disabled={camModeBusy} onClick={() => switchCamMode('back')}>
                      Back
                    </button>
                    <button style={octagonBtn(camMode === 'both')} disabled={camModeBusy} onClick={() => switchCamMode('both')}>
                      Both
                    </button>
                  </div>
                </div>
              )}

              {/* Управление — восьмиугольные кнопки */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 20 }}>
                <button className="btn btn--tertiary" onClick={cancelRecording}>
                  🗑 Отмена
                </button>
                <button
                  data-testid="record-stop"
                  style={{
                    width: 72,
                    height: 72,
                    clipPath: OCTAGON,
                    border: 'none',
                    background: 'var(--danger)',
                    color: '#fff',
                    fontSize: 24,
                    cursor: 'pointer',
                    animation: 'voice-pulse 1.5s infinite',
                  }}
                  onClick={stopRecording}
                >
                  ⏹
                </button>
              </div>
            </div>
          )}

          {/* ─── Preview ─── */}
          {state === 'preview' && blobRef.current && (
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 16 }}>
                {tab === 'audio' ? '🎧 Прослушать' : '🎬 Просмотреть'}
              </div>

              {tab === 'audio' ? (
                <>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                    <button className="btn btn--primary btn--icon" onClick={togglePlayback}>
                      {isPlaying ? '⏸' : '▶'}
                    </button>
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          height: 32,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 2,
                          background: 'var(--bg-tertiary)',
                          padding: 4,
                        }}
                      >
                        {previewWaveform.map((h, i) => {
                          const barProgress = (i / WAVEFORM_BARS) * 100;
                          const played = barProgress <= playProgress;
                          return (
                            <div
                              key={i}
                              style={{
                                width: 3,
                                height: h,
                                background: played ? 'var(--accent)' : 'var(--border-strong)',
                              }}
                            />
                          );
                        })}
                      </div>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {formatTime(elapsed)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 4, marginBottom: 16 }}>
                    {[0.5, 1, 1.5, 2].map((speed) => (
                      <button
                        key={speed}
                        className={`btn btn--sm ${playbackSpeed === speed ? 'btn--primary' : 'btn--tertiary'}`}
                        onClick={() => setPlaybackSpeed(speed)}
                      >
                        {speed}x
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                previewUrl && (
                  // Тик. 1797082600: просмотр видео — восьмиугольный контейнер
                  // с квадратным кадром 1×1 (вписан в дизайн-контракт проекта).
                  <div
                    data-testid="preview-video-wrap"
                    style={{
                      width: '100%',
                      maxWidth: 320,
                      aspectRatio: '1 / 1',
                      margin: '0 auto 16px',
                      clipPath: OCTAGON,
                      background: 'var(--bg-tertiary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <video
                      src={previewUrl}
                      controls
                      data-testid="preview-video"
                      style={{
                        display: 'block',
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                      }}
                    />
                  </div>
                )
              )}

              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {tab === 'audio' ? 'OGG · 128 kbps' : 'WebM · квадрат 1:1'} · доступно 30 дней
              </div>
            </div>
          )}

          {/* ─── Sending ─── */}
          {state === 'sending' && (
            <div style={{ textAlign: 'center', padding: '40px 0' }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>📤</div>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text-primary)' }}>
                Отправка...
              </div>
              <div
                style={{
                  height: 8,
                  background: 'var(--bg-tertiary)',
                  overflow: 'hidden',
                  marginTop: 12,
                }}
              >
                <div
                  style={{
                    height: '100%',
                    width: '60%',
                    background: 'var(--accent)',
                    animation: 'voice-pulse 1.5s infinite',
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="modal__footer">
          <button className="btn btn--tertiary" onClick={handleClose}>
            {state === 'recording' ? '🗑 Отмена' : 'Отмена'}
          </button>
          {state === 'preview' && (
            <button className="btn btn--primary" onClick={sendRecorded} data-testid="record-send">
              ➤ Отправить
            </button>
          )}
        </div>
      </div>

      {/* Скрытые видео-элементы — источники кадров для canvas (только в видео-режиме) */}
      {tab === 'video' && (
        <div style={{ display: 'none' }} aria-hidden>
          <video ref={videoARef} muted playsInline />
          <video ref={videoBRef} muted playsInline />
        </div>
      )}

      <style>{`
        @keyframes voice-pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.05); opacity: 0.9; }
        }
      `}</style>
    </>
  );
};

export default VoiceMessageModal;