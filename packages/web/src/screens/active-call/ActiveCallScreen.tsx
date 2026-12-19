// ActiveCall Screen — экран звонка 1-на-1 (тик. 1797603501 п.4)
// Макет: mockups/balloo-su/active-call.html (классы call-* сохранены)
//
// Реальный WebRTC-звонок: статусы по ответу 39 («Вызов…», «Идёт звонок»,
// «Нет ответа», «Абонент отклонил», «Звонящий отменил», «Абонент не в сети»,
// «Сбой соединения»), таймер разговора, управление микрофоном/камерой,
// завершение. Исходящий звонок стартует из state навигации
// ({ callId, peerId, peerName, callType }); входящий — принимается
// IncomingCallOverlay (store.active уже заполнен).

import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useCallStore, callStatusText } from '@/store/callStore';
import {
  startOutgoingCall,
  hangupCall,
  resetEngine,
  toggleScreenShare,
  setHold,
  startSpeakingDetection,
  stopSpeakingDetection,
  startQualityMonitor,
  stopQualityMonitor,
} from '@/services/callEngine';
import { PageChrome } from '@/components/chrome/PageChrome';

const TERMINAL_STATUSES = new Set(['ended', 'missed', 'declined', 'cancelled', 'failed', 'offline']);

interface CallLocationState {
  callId?: string;
  peerId?: string;
  peerName?: string;
  callType?: 'audio' | 'video';
}

export default function ActiveCallScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state ?? {}) as CallLocationState;

  const active = useCallStore((s) => s.active);
  const localStream = useCallStore((s) => s.localStream);
  const remoteStream = useCallStore((s) => s.remoteStream);
  // Тик. 1797603505: индикатор говорящего, пауза, демонстрация экрана.
  const peerSpeaking = useCallStore((s) => s.peerSpeaking);
  const hold = useCallStore((s) => s.hold);
  const peerHold = useCallStore((s) => s.peerHold);
  const screenSharing = useCallStore((s) => s.screenSharing);

  const [muted, setMuted] = useState(false);
  const [videoOn, setVideoOn] = useState(active?.callType === 'video');
  const [seconds, setSeconds] = useState(0);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const startedRef = useRef(false);

  // Стартовому исходящему звонку — запускаем WebRTC (один раз).
  useEffect(() => {
    if (startedRef.current) return;
    if (!navState.callId) return;
    if (active && active.callId === navState.callId) return;

    startedRef.current = true;
    void startOutgoingCall({
      callId: navState.callId,
      peerId: navState.peerId ?? '',
      peerName: navState.peerName ?? 'Абонент',
      callType: navState.callType === 'video' ? 'video' : 'audio',
    });
  }, [navState.callId, navState.peerId, navState.peerName, navState.callType, active]);

  // Таймер разговора (только пока ongoing).
  useEffect(() => {
    if (active?.status !== 'ongoing') return;
    const base = active.startedAt ? Math.floor((Date.now() - active.startedAt) / 1000) : 0;
    setSeconds(base);
    const interval = setInterval(() => setSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [active?.status, active?.startedAt]);

  // Привязка потоков к <video>.
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  // Тик. 1797603505 п.2: индикатор говорящего (audio level обеих сторон).
  useEffect(() => {
    if (localStream || remoteStream) {
      startSpeakingDetection();
      return () => stopSpeakingDetection();
    }
    return undefined;
  }, [localStream, remoteStream]);

  // Тик. 1797603505 п.3: монитор качества, пока звонок идёт.
  useEffect(() => {
    if (active?.status === 'ongoing') {
      startQualityMonitor();
      return () => stopQualityMonitor();
    }
    stopQualityMonitor();
    return undefined;
  }, [active?.status]);

  // Терминальный статус: показать его и вернуться к истории звонков.
  useEffect(() => {
    if (!active || !TERMINAL_STATUSES.has(active.status)) return;
    const timer = setTimeout(() => {
      resetEngine();
      navigate('/calls', { replace: true });
    }, 3000);
    return () => clearTimeout(timer);
  }, [active?.status, navigate, active]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      localStream?.getAudioTracks().forEach((t) => (t.enabled = !next));
      return next;
    });
  }, [localStream]);

  const toggleVideo = useCallback(() => {
    setVideoOn((prev) => {
      const next = !prev;
      localStream?.getVideoTracks().forEach((t) => (t.enabled = !next));
      return next;
    });
  }, [localStream]);

  // Тик. 1797603505 п.1: демонстрация экрана.
  const onToggleScreenShare = useCallback(() => {
    void toggleScreenShare();
  }, []);

  // Тик. 1797603505 п.5: пауза/перевод звонка.
  const onToggleHold = useCallback(() => {
    setHold(!hold);
  }, [hold]);

  const endCall = useCallback(() => {
    void hangupCall();
  }, []);

  const formatTime = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const isOngoing = active?.status === 'ongoing';
  const isTerminal = active ? TERMINAL_STATUSES.has(active.status) : false;
  const peerName = active?.peerName ?? navState.peerName ?? 'Абонент';
  const statusText = active
    ? active.statusMessage || callStatusText(active.status)
    : 'Соединение…';

  return (
    <PageChrome title="Звонок">
      <div className="call-overlay">
        {/* Header */}
        <div className="call-header">
          <div className="call-header__left">
            <div className="call-header__group-avatar">{peerName[0]?.toUpperCase() ?? '?'}</div>
            <span className="call-header__title">
              {active?.callType === 'video' ? 'Видеозвонок' : 'Звонок'} — {peerName}
            </span>
          </div>
          <div className="call-header__center">
            {isOngoing ? (
              <span className="call-header__timer">{formatTime(seconds)}</span>
            ) : (
              <span className="chip">{statusText}</span>
            )}
          </div>
          <div className="call-header__right">
            {!isTerminal && (
              <button className="btn btn--danger btn--sm" onClick={endCall}>
                {active?.direction === 'outgoing' && active.status === 'ringing'
                  ? 'Отменить'
                  : 'Завершить'}
              </button>
            )}
          </div>
        </div>

        {/* Видео: удалённый поток крупно, локальный — малым окном */}
        <div className="call-main-speaker">
          <div className="call-participant">
            {remoteStream || active?.callType === 'video' ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div className="call-participant__avatar-lg">
                <span>{peerName[0]?.toUpperCase() ?? '?'}</span>
              </div>
            )}
            <div className="call-participant__info">
              <span className="call-participant__name">{peerName}</span>
              {isOngoing && peerSpeaking && (
                <span className="call-participant__speaking">говорит 🎤</span>
              )}
              {isOngoing && peerHold && (
                <span className="call-participant__speaking">⏸ Абонент на паузе</span>
              )}
              {!isOngoing && !isTerminal && (
                <span className="call-participant__speaking">{statusText}</span>
              )}
              {isTerminal && (
                <span className="call-participant__speaking">{statusText}</span>
              )}
            </div>
          </div>

          {/* Локальное видео (picture-in-picture) */}
          {active?.callType === 'video' && localStream && (
            <div
              style={{
                position: 'absolute',
                right: 16,
                bottom: 96,
                width: 180,
                height: 135,
                border: '1px solid var(--border-color)',
                background: '#000',
                overflow: 'hidden',
              }}
            >
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
              />
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="call-controls">
          <button
            className={`call-control ${muted ? 'call-control--active' : ''}`}
            onClick={toggleMute}
            title={muted ? 'Включить микрофон' : 'Выключить микрофон'}
          >
            {muted ? '🔇' : '🎤'}
          </button>
          {active?.callType === 'video' && (
            <button
              className={`call-control ${!videoOn ? 'call-control--active' : ''}`}
              onClick={toggleVideo}
              title={videoOn ? 'Выключить камеру' : 'Включить камеру'}
            >
              {videoOn ? '📹' : '📷'}
            </button>
          )}
          {/* Тик. 1797603505 п.1: демонстрация экрана */}
          <button
            className={`call-control ${screenSharing ? 'call-control--active' : ''}`}
            onClick={onToggleScreenShare}
            title={screenSharing ? 'Остановить демонстрацию' : 'Демонстрация экрана'}
          >
            🖥
          </button>
          {/* Тик. 1797603505 п.5: пауза звонка */}
          <button
            className={`call-control ${hold ? 'call-control--active' : ''}`}
            onClick={onToggleHold}
            title={hold ? 'Снять с паузы' : 'Пауза (вторая сторона не слышит/не видит)'}
          >
            {hold ? '▶️' : '⏸'}
          </button>
          <button
            className="call-control call-control--danger"
            onClick={endCall}
            title="Завершить звонок"
          >
            📞
          </button>
        </div>
      </div>
    </PageChrome>
  );
}