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
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 3000,
        background: 'rgba(0,0,0,0.75)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          background: 'var(--bg-primary, #1c1c24)',
          border: '1px solid var(--border-strong, var(--border-color, #333))',
          boxShadow: 'var(--shadow, 0 8px 32px rgba(0,0,0,0.5))',
          padding: 32,
          textAlign: 'center',
          color: 'var(--text-primary, #fff)',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 88,
            height: 88,
            margin: '0 auto 16px',
            borderRadius: '50%',
            background: 'var(--bg-tertiary, #2a2a35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 36,
            fontWeight: 700,
          }}
        >
          {incoming.callerName[0]?.toUpperCase() ?? '?'}
        </div>

        <h2 style={{ fontSize: 20, fontWeight: 700, margin: '0 0 4px' }}>
          {incoming.callerName}
        </h2>
        <p style={{ margin: '0 0 4px', color: 'var(--text-secondary, #aaa)', fontSize: 14 }}>
          {incoming.callType === 'video' ? '📹 Входящий видеозвонок' : '📞 Входящий звонок'}
        </p>
        <p style={{ margin: '0 0 24px', color: 'var(--text-muted, #888)', fontSize: 13 }}>
          {formatTime(seconds)}
        </p>

        <div style={{ display: 'flex', gap: 16, justifyContent: 'center' }}>
          <button
            type="button"
            onClick={handleDecline}
            style={{
              width: 120,
              padding: '12px 0',
              background: '#e74c3c',
              color: '#fff',
              border: 'none',
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Отклонить
          </button>
          <button
            type="button"
            onClick={handleAnswer}
            style={{
              width: 120,
              padding: '12px 0',
              background: '#2db84d',
              color: '#fff',
              border: 'none',
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Ответить
          </button>
        </div>
      </div>
    </div>
  );
}