// GroupCallScreen — экран активного группового звонка (тик. 1797603508)
//
// Сигнализация (решения владельца 37.1–37.6 от 19.12.2026):
//  - список участников и их состояние (микрофон);
//  - «Покинуть звонок» (leave), «Завершить звонок» (end) — инициатор/админ;
//  - отключение микрофона участника (mute) — инициатор/админ (37.6).
//
// Медиа-транспорт (mediasoup + coturn) поднимается отдельным батчем после
// шага владельца R3 (тикет 1797603502): до этого экран работает на REST/WS
// сигнализации и не показывает видеопотоки.

import { useCallback, useEffect, useState } from 'react';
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

function formatTime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const mmss = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return hrs > 0 ? `${hrs}:${mmss}` : mmss;
}

export default function GroupCallScreen() {
  const navigate = useNavigate();
  const active = useGroupCallStore((s) => s.active);
  const me = useAuthStore((s) => s.user);

  const [seconds, setSeconds] = useState(0);
  const [chatName, setChatName] = useState('');
  const [myRole, setMyRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEnded = active?.status === 'ended';

  // Синхронизация с сервером при входе на экран.
  useEffect(() => {
    if (!active?.callId || active.status === 'ended') return;
    void refreshGroupCall(active.callId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.callId]);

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
          </div>
        </div>

        <div className="call-main-speaker">
          <div className="group-call__grid">
            {active.participants.map((p) => {
              const isMe = p.userId === me?.id;
              const isInitiator = p.userId === active.initiatorId;
              return (
                <div key={p.userId} className="group-call__member">
                  <div className="call-participant__video group-call__video">
                    <div className="avatar avatar--lg avatar--bordered avatar--ctx-contact">
                      <div className="avatar__inner">
                        <span>{p.displayName[0]?.toUpperCase() ?? '?'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="call-participant__info">
                    <span className="call-participant__name">
                      {p.displayName}
                      {isMe ? ' (вы)' : ''}
                    </span>
                    <span className="call-participant__speaking">
                      {isInitiator ? 'инициатор · ' : ''}
                      {p.isMuted ? '🔇 микрофон выключен' : '🎤 микрофон включён'}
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

        {error && (
          <p className="text-sm text-danger text-center" role="alert">
            {error}
          </p>
        )}

        <div className="call-overlay__controls">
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
