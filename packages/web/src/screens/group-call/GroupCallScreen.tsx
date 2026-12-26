// GroupCallScreen — экран активного группового звонка (тик. 1797603508)
//
// Сигнализация (решения владельца 37.1–37.6 от 19.12.2026):
//  - список участников и их состояние (микрофон);
//  - «Покинуть звонок» (leave), «Завершить звонок» (end) — инициатор/админ;
//  - отключение микрофона участника (mute) — инициатор/админ (37.6).
//
// Медиастек SFU mediasoup (тик. 1798282000): `groupCallEngine` поднимает
// send/recv транспорты, публикует мой микрофон/камеру и подписывается на
// потоки участников — экран показывает видео-плитки и кнопки
// микрофон/камера/демонстрация экрана.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageChrome } from '@/components/chrome/PageChrome';
import { useGroupCallStore } from '@/store/groupCallStore';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/services/api';
import {
  endGroupCall,
  leaveGroupCall,
  muteParticipant,
  refreshGroupCall,
} from '@/services/groupCallService';
import {
  joinGroupCallMedia,
  leaveGroupCallMedia,
  setAudioEnabled,
  setVideoEnabled,
  toggleScreenShare,
} from '@/services/groupCallEngine';

function formatTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mmss = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return hrs > 0 ? `${hrs}:${mmss}` : mmss;
}

/** Видео-плитка участника: srcObject = MediaStream с треком consumer. */
function VideoTile({
  stream,
  mirrored = false,
  title,
  testId,
}: {
  stream: MediaStream | null;
  mirrored?: boolean;
  title?: string;
  testId?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !stream) return;
    try {
      if (el.srcObject !== stream) el.srcObject = stream;
      // jsdom/старые браузеры: play() может отсутствовать или отклоняться.
      const playing = el.play?.();
      if (playing && typeof playing.catch === 'function') {
        playing.catch(() => {
          /* автозапуск будет повторён после первого жеста */
        });
      }
    } catch {
      /* srcObject не поддерживается — плитка остаётся с аватаром */
    }
  }, [stream]);

  if (!stream) return null;

  return (
    <video
      ref={ref}
      className="call-participant__video group-call__video"
      data-testid={testId}
      title={title}
      autoPlay
      playsInline
      muted={mirrored}
      style={mirrored ? { transform: 'scaleX(-1)' } : undefined}
    />
  );
}

export default function GroupCallScreen() {
  const navigate = useNavigate();
  const active = useGroupCallStore((s) => s.active);
  const mediaReady = useGroupCallStore((s) => s.mediaReady);
  const mediaError = useGroupCallStore((s) => s.mediaError);
  const localStream = useGroupCallStore((s) => s.localStream);
  const remoteStreams = useGroupCallStore((s) => s.remoteStreams);
  const remoteProducers = useGroupCallStore((s) => s.remoteProducers);
  const me = useAuthStore((s) => s.user);

  const [seconds, setSeconds] = useState(0);
  const [chatName, setChatName] = useState('');
  const [myRole, setMyRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [screenOn, setScreenOn] = useState(false);

  const isEnded = active?.status === 'ended';

  // Синхронизация с сервером при входе на экран.
  useEffect(() => {
    if (!active?.callId || active.status === 'ended') return;
    void refreshGroupCall(active.callId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.callId]);

  // Медиастек: подключаем транспорты и подписываемся на потоки (тик. 1798282000).
  const callId = active?.callId ?? null;
  useEffect(() => {
    if (!callId || active?.status === 'ended') return;
    let cancelled = false;
    setCamOn(active?.type === 'video');
    void joinGroupCallMedia(callId, active?.type ?? 'audio').then((res) => {
      if (cancelled) return;
      if (!res.ok && res.error) setError(res.error);
    });
    return () => {
      cancelled = true;
      void leaveGroupCallMedia();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callId]);

  // Название чата и моя роль (для права управления звонком).
  useEffect(() => {
    if (!active?.chatId) return;
    let cancelled = false;
    api
      .getChatInfo(active.chatId)
      .then((info: any) => {
        if (cancelled) return;
        setChatName(info?.name ?? '');
        setMyRole(info?.role ?? '');
      })
      .catch(() => {
        /* чат недоступен — экран всё равно работает */
      });
    return () => {
      cancelled = true;
    };
  }, [active?.chatId]);

  // Таймер разговора.
  useEffect(() => {
    if (!active || active.status === 'ended') return;
    const base = active.startedAt
      ? Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000))
      : 0;
    setSeconds(base);
    const interval = setInterval(() => setSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [active?.status, active?.startedAt]);

  // Звонок завершён — через пару секунд возвращаемся к истории звонков.
  useEffect(() => {
    if (!isEnded) return;
    const timer = setTimeout(() => {
      useGroupCallStore.getState().setActive(null);
      navigate('/calls', { replace: true });
    }, 2000);
    return () => clearTimeout(timer);
  }, [isEnded, navigate]);

  /** userId → его видеопоток (демонстрация экрана важнее камеры). */
  const videoByUser = useMemo(() => {
    const map = new Map<string, { producerId: string; source: string | null }>();
    for (const [producerId, info] of Object.entries(remoteProducers)) {
      if (info.kind !== 'video') continue;
      const current = map.get(info.userId);
      if (!current || (info.source === 'screen' && current.source !== 'screen')) {
        map.set(info.userId, { producerId, source: info.source ?? null });
      }
    }
    return map;
  }, [remoteProducers]);

  const handleLeave = useCallback(async () => {
    if (!active) return;
    setBusy(true);
    setError(null);
    const res = await leaveGroupCall(active.callId);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Не удалось выйти из звонка');
      return;
    }
    if (useGroupCallStore.getState().active === null) navigate('/calls', { replace: true });
  }, [active, navigate]);

  const handleEnd = useCallback(async () => {
    if (!active) return;
    setBusy(true);
    setError(null);
    const res = await endGroupCall(active.callId);
    setBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Не удалось завершить звонок');
      return;
    }
    navigate('/calls', { replace: true });
  }, [active, navigate]);

  const handleMute = useCallback(
    async (userId: string, muted: boolean) => {
      if (!active) return;
      setError(null);
      const res = await muteParticipant(active.callId, userId, muted);
      if (!res.ok) setError(res.error ?? 'Не удалось изменить микрофон участника');
    },
    [active]
  );

  const handleMic = useCallback(async () => {
    const next = !micOn;
    setAudioEnabled(next);
    setMicOn(next);
  }, [micOn]);

  const handleCam = useCallback(async () => {
    const next = !camOn;
    const res = await setVideoEnabled(next);
    if (!res.ok) {
      setError(res.error ?? 'Не удалось включить камеру');
      return;
    }
    setCamOn(next);
  }, [camOn]);

  const handleScreen = useCallback(async () => {
    const res = await toggleScreenShare();
    if (!res.ok) {
      setError(res.error ?? 'Не удалось показать экран');
      return;
    }
    setScreenOn(!screenOn);
  }, [screenOn]);

  if (!active) {
    return (
      <PageChrome title="Групповой звонок">
        <div className="page-container">
          <div className="empty-state empty-state--centered">
            <div className="empty-state__animation" aria-hidden="true">📞</div>
            <h2 className="empty-state__title">Активного группового звонка нет</h2>
            <p className="empty-state__subtitle">
              Начните звонок из группы или канала либо со страницы «Звонки».
            </p>
            <div className="empty-state__actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => navigate('/calls')}
              >
                К звонкам
              </button>
            </div>
          </div>
        </div>
      </PageChrome>
    );
  }

  const canManage = active.initiatorId === me?.id || myRole === 'owner' || myRole === 'admin';
  const title = `${active.type === 'video' ? 'Групповой видеозвонок' : 'Групповой звонок'}${
    chatName ? ` — ${chatName}` : ''
  }`;

  return (
    <PageChrome title={title}>
      <div className="call-overlay">
        <div className="call-overlay__header">
          <div className="call-overlay__peer">
            <div className="avatar avatar--sm avatar--bordered avatar--ctx-new">
              <div className="avatar__inner">
                <span>👥</span>
              </div>
            </div>
            <div>
              <div className="call-overlay__peer-name">{chatName || 'Групповой звонок'}</div>
              {isEnded ? (
                <span className="call-participant__speaking">Звонок завершён</span>
              ) : (
                <span className="call-overlay__timer">{formatTime(seconds)}</span>
              )}
            </div>
          </div>
          <div className="call-overlay__actions">
            <span className="chip">👥 {active.participants.length}</span>
            <span className="chip">
              {active.type === 'video' ? '📹 Видео' : '📞 Аудио'}
            </span>
            {!isEnded && (
              <span
                className="chip"
                title={mediaError ?? (mediaReady ? 'Медиа подключено' : 'Подключение медиа…')}
                data-testid="group-call-media-status"
              >
                {mediaError ? '⚠️ медиа' : mediaReady ? '🟢 медиа' : '⏳ медиа'}
              </span>
            )}
          </div>
        </div>

        <div className="call-main-speaker">
          <div className="group-call__grid">
            {active.participants.map((p) => {
              const isMe = p.userId === me?.id;
              const isInitiator = p.userId === active.initiatorId;
              const video = videoByUser.get(p.userId);
              // Моя плитка — локальный поток (микрофон/камера/демонстрация),
              // остальные — MediaStream с трека consumer (тик. 1798282000).
              const stream = isMe
                ? localStream
                : video
                ? remoteStreams[video.producerId] ?? null
                : null;
              return (
                <div key={p.userId} className="group-call__member">
                  {stream ? (
                    <VideoTile
                      stream={stream}
                      mirrored={isMe}
                      title={p.displayName}
                      testId={isMe ? 'group-call-local-video' : `group-call-video-${p.userId}`}
                    />
                  ) : (
                    <div className="call-participant__video group-call__video">
                      <div className="avatar avatar--lg avatar--bordered avatar--ctx-contact">
                        <div className="avatar__inner">
                          <span>{p.displayName[0]?.toUpperCase() ?? '?'}</span>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="call-participant__info">
                    <span className="call-participant__name">
                      {p.displayName}
                      {isMe ? ' (вы)' : ''}
                    </span>
                    <span className="call-participant__speaking">
                      {isInitiator ? 'инициатор · ' : ''}
                      {p.isMuted ? '🔇 микрофон выключен' : '🎤 микрофон включён'}
                      {video?.source === 'screen' ? ' · 🖥 демонстрация экрана' : ''}
                    </span>
                  </div>
                  {canManage && !isMe && !isEnded && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => handleMute(p.userId, !p.isMuted)}
                    >
                      {p.isMuted ? 'Включить микрофон' : 'Отключить микрофон'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {mediaError && (
          <p className="text-sm text-danger text-center" role="alert" data-testid="group-call-media-error">
            {mediaError}
          </p>
        )}

        {error && (
          <p className="text-sm text-danger text-center" role="alert">
            {error}
          </p>
        )}

        <div className="call-overlay__controls">
          <button
            type="button"
            className={`call-control call-control--mute${micOn ? '' : ' call-control--active'}`}
            onClick={handleMic}
            title={micOn ? 'Выключить микрофон' : 'Включить микрофон'}
            aria-label={micOn ? 'Выключить микрофон' : 'Включить микрофон'}
          >
            🎤
          </button>
          <button
            type="button"
            className={`call-control call-control--video${camOn ? '' : ' call-control--active'}`}
            onClick={handleCam}
            title={camOn ? 'Выключить камеру' : 'Включить камеру'}
            aria-label={camOn ? 'Выключить камеру' : 'Включить камеру'}
          >
            📹
          </button>
          <button
            type="button"
            className={`call-control call-control--screen${screenOn ? ' call-control--active' : ''}`}
            onClick={handleScreen}
            title={screenOn ? 'Остановить демонстрацию' : 'Демонстрация экрана'}
            aria-label={screenOn ? 'Остановить демонстрацию' : 'Демонстрация экрана'}
          >
            🖥
          </button>
          <button
            type="button"
            className="call-control call-control--hangup"
            onClick={handleLeave}
            disabled={busy || isEnded}
            title="Покинуть звонок"
          >
            📞
          </button>
          {canManage && (
            <button
              type="button"
              className="btn btn--danger"
              onClick={handleEnd}
              disabled={busy || isEnded}
            >
              Завершить звонок
            </button>
          )}
        </div>
      </div>
    </PageChrome>
  );
}
