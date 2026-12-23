// IncomingGroupCallOverlay — входящее приглашение в групповой звонок
// (тик. 1797603508, решения 37.1/37.3 от 19.12.2026).
//
// Показывается поверх любого роута, когда в groupCallStore есть `invite`
// (WS-кадр `call.group.incoming`). Кнопки «Войти» / «Отклонить».
// Монтируется в App.tsx вне RouterProvider → навигация через hash.

import { useState } from 'react';
import { useGroupCallStore } from '@/store/groupCallStore';
import { joinGroupCall } from '@/services/groupCallService';

export function IncomingGroupCallOverlay() {
  const invite = useGroupCallStore((s) => s.invite);
  const setInvite = useGroupCallStore((s) => s.setInvite);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!invite) return null;

  const handleJoin = async () => {
    setJoining(true);
    setError(null);
    const res = await joinGroupCall(invite.callId);
    setJoining(false);
    if (res.ok) {
      window.location.hash = '#/group-call';
    } else {
      setError(res.error ?? 'Не удалось войти в звонок');
    }
  };

  const handleDecline = () => {
    setInvite(null);
    setError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Приглашение в групповой звонок"
      className="incoming-call"
    >
      <div className="incoming-call__dialog">
        <div
          aria-hidden="true"
          className="avatar avatar--lg avatar--bordered avatar--ctx-contact incoming-call__avatar"
        >
          <div className="avatar__inner">
            <span>{invite.initiatorName[0]?.toUpperCase() ?? '?'}</span>
          </div>
        </div>

        <h2 className="incoming-call__name">{invite.initiatorName}</h2>
        <p className="incoming-call__type">
          {invite.callType === 'video'
            ? '📹 Приглашает в групповой видеозвонок'
            : '📞 Приглашает в групповой звонок'}
        </p>
        <p className="incoming-call__timer">
          До {invite.participantLimit} участников
        </p>

        {error && (
          <p className="text-sm text-danger mb-3" role="alert">
            {error}
          </p>
        )}

        <div className="incoming-call__actions">
          <button
            type="button"
            className="btn btn--danger btn--lg"
            onClick={handleDecline}
            disabled={joining}
          >
            Отклонить
          </button>
          <button
            type="button"
            className="btn btn--primary btn--lg"
            onClick={handleJoin}
            disabled={joining}
          >
            {joining ? 'Входим…' : 'Войти'}
          </button>
        </div>
      </div>
    </div>
  );
}
