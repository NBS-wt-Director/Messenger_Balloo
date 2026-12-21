// IncomingCallOverlay — экран входящего звонка (тик. 1797603503)
//
// Показывается поверх любого роута, когда в callStore есть `incoming`
// (WS-кадр `call.incoming` от сервера, тик. 1797603501 п.3). Кнопки
// «Ответить» / «Отклонить», таймер ожидания, звуковой сигнал ringing.
// Push НЕ входит в поставку (решение 38 «в» — только экран входящего).
//
// Компонент монтируется в App.tsx ВНЕ RouterProvider (поверх всего),
// поэтому навигация — через window.location.hash (hash-роутер).

import { useEffect, useRef, useState } from 'react';
import { useCallStore } from '@/store/callStore';
import { acceptIncomingCall, sendCallMessage } from '@/services/callEngine';

/** Простой ringing-сигнал через WebAudio (без внешних ассетов). */
function useRingtone(active: boolean): void {
  const ctxRef = useRef<AudioContext | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!active) return;

    const beep = () => {
      try {
        if (!ctxRef.current) {
          ctxRef.current = new AudioContext();
        }
        const ctx = ctxRef.current;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = 880;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
        osc.stop(ctx.currentTime + 0.45);
      } catch {
        /* autoplay-политика браузера — звук не обязателен для MVP */
      }
    };

    beep();
    intervalRef.current = setInterval(beep, 2000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
      // AudioContext оставляем переиспользуемым между звонками.
    };
  }, [active]);

  useEffect(() => {
    return () => {
      ctxRef.current?.close().catch(() => undefined);
      ctxRef.current = null;
    };
  }, []);
}

export function IncomingCallOverlay() {
  const incoming = useCallStore((s) => s.incoming);
  const setIncoming = useCallStore((s) => s.setIncoming);
  const [seconds, setSeconds] = useState(0);

  useRingtone(Boolean(incoming));

  useEffect(() => {
    if (!incoming) {
      setSeconds(0);
      return;
    }
    const interval = setInterval(() => setSeconds((prev) => prev + 1), 1000);
    return () => clearInterval(interval);
  }, [incoming]);

  if (!incoming) return null;

  const handleAnswer = async () => {
    await acceptIncomingCall();
    // Экран активного звонка — там PeerConnection и медиа.
    window.location.hash = '#/active-call';
  };

  const handleDecline = () => {
    sendCallMessage({ type: 'call.decline', callId: incoming.callId });
    setIncoming(null);
  };

  const formatTime = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Входящий звонок"
      className="incoming-call"
    >
      <div className="incoming-call__dialog">
        <div
          aria-hidden="true"
          className="avatar avatar--lg avatar--bordered avatar--ctx-contact incoming-call__avatar"
        >
          <div className="avatar__inner">
            <span>{incoming.callerName[0]?.toUpperCase() ?? '?'}</span>
          </div>
        </div>

        <h2 className="incoming-call__name">{incoming.callerName}</h2>
        <p className="incoming-call__type">
          {incoming.callType === 'video' ? '📹 Входящий видеозвонок' : '📞 Входящий звонок'}
        </p>
        <p className="incoming-call__timer">{formatTime(seconds)}</p>

        <div className="incoming-call__actions">
          <button
            type="button"
            className="btn btn--danger btn--lg"
            onClick={handleDecline}
          >
            Отклонить
          </button>
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={handleAnswer}
          >
            Ответить
          </button>
        </div>
      </div>
    </div>
  );
}