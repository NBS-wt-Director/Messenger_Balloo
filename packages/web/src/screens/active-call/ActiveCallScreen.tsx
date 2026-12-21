// ActiveCall Screen — экран звонка 1-на-1 (тик. 1797603501 п.4)
// Макет: mockups/balloo-su/active-call.html — классы дизайн-системы звонков
// (.call-overlay__header, .call-main-speaker, .call-participant__video[--speaking],
// .call-overlay__controls, .call-control--mute/--video/--screen/--hold/--hangup)
// описаны в packages/web/src/styles/design-system.css (тик. 1797841140: раньше
// разметка использовала классы, которых в CSS не было вовсе).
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
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mmss = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    return hrs > 0 ? `${hrs}:${mmss}` : mmss;
  };

  const isOngoing = active?.status === 'ongoing';
  const isTerminal = active ? TERMINAL_STATUSES.has(active.status) : false;
  const peerName = active?.peerName ?? navState.peerName ?? 'Абонент';
  const statusText = active
    ? active.statusMessage || callStatusText(active.status)
    : 'Соединение…';
  const callTitle = `${active?.callType === 'video' ? 'Видеозвонок' : 'Звонок'} — ${peerName}`;

  return (
    <PageChrome title={callTitle}>
      <div className="call-overlay">
        {/* Header: аватар-октагон, имя, таймер/статус, чипы, «Завершить» */}
        <div className="call-overlay__header">
          <div className="call-overlay__peer">
            <div className="avatar avatar--sm avatar--bordered avatar--status-busy avatar--ctx-contact">
              <div className="avatar__inner">
                <span>{peerName[0]?.toUpperCase() ?? '?'}</span>
              </div>
            </div>
            <div>
              <div className="call-overlay__peer-name">{peerName}</div>
              {isOngoing ? (
                <span className="call-overlay__timer">{formatTime(seconds)}</span>
              ) : (
                <span className="call-participant__speaking">{statusText}</span>
              )}
            </div>
          </div>
          <div className="call-overlay__actions">
            {isOngoing && active?.statusMessage && (
              <span className="chip chip--warning">⚠ {active.statusMessage}</span>
            )}
            <span className="chip">
              {active?.callType === 'video' ? '📹 Видео' : '📞 Аудио'}
            </span>
            {!isTerminal && (
              <button type="button" className="btn btn--tertiary" onClick={endCall}>
                {active?.direction === 'outgoing' && active.status === 'ringing'
                  ? 'Отменить'
                  : 'Завершить'}
              </button>
            )}
          </div>
        </div>

        {/* Говорящий: удалённый поток крупно (flex:1), локальный — PiP-окном */}
        <div className="call-main-speaker">
          <div className="call-participant">
            <div
              className={`call-participant__video ${
                isOngoing && peerSpeaking ? 'call-participant__video--speaking' : ''
              }`}
            >
              {remoteStream || active?.callType === 'video' ? (
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="call-participant__video-el"
                />
              ) : (
                <div className="avatar avatar--xl avatar--bordered avatar--ctx-contact">
                  <div className="avatar__inner">
                    <span>{peerName[0]?.toUpperCase() ?? '?'}</span>
                  </div>
                </div>
              )}
            </div>
            <div className="call-participant__info">
              <span className="call-participant__name">{peerName}</span>
              {isOngoing && peerSpeaking && (
                <span className="call-participant__speaking">говорит 🎤</span>
              )}
              {isOngoing && peerHold && (
                <span className="call-participant__speaking">⏸ Абонент на паузе</span>
              )}
              {!isOngoing && (
                <span className="call-participant__speaking">{statusText}</span>
              )}
            </div>
          </div>

          {/* Локальное видео (picture-in-picture) */}
          {active?.callType === 'video' && localStream && (
            <div className="call-pip">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="call-pip__video"
              />
            </div>
          )}
        </div>

        {/* Controls: октагон-кнопки внизу (mute/video/screen/hold/hangup) */}
        <div className="call-overlay__controls">
          <button
            type="button"
            className={`call-control call-control--mute ${muted ? 'call-control--active' : ''}`}
            onClick={toggleMute}
            title={muted ? 'Включить микрофон' : 'Выключить микрофон'}
            aria-pressed={muted}
          >
            {muted ? '🔇' : '🎤'}
          </button>
          {active?.callType === 'video' && (
            <button
              type="button"
              className={`call-control call-control--video ${
                !videoOn ? 'call-control--active' : ''
              }`}
              onClick={toggleVideo}
              title={videoOn ? 'Выключить камеру' : 'Включить камеру'}
              aria-pressed={!videoOn}
            >
              {videoOn ? '📹' : '📷'}
            </button>
          )}
          {/* Тик. 1797603505 п.1: демонстрация экрана */}
          <button
            type="button"
            className={`call-control call-control--screen ${
              screenSharing ? 'call-control--active' : ''
            }`}
            onClick={onToggleScreenShare}
            title={screenSharing ? 'Остановить демонстрацию' : 'Демонстрация экрана'}
            aria-pressed={screenSharing}
          >
            🖥
          </button>
          {/* Тик. 1797603505 п.5: пауза звонка */}
          <button
            type="button"
            className={`call-control call-control--hold ${hold ? 'call-control--active' : ''}`}
            onClick={onToggleHold}
            title={hold ? 'Снять с паузы' : 'Пауза (вторая сторона не слышит/не видит)'}
            aria-pressed={hold}
          >
            {hold ? '▶️' : '⏸'}
          </button>
          <button
            type="button"
            className="call-control call-control--hangup"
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