// GroupCallStartModal — начало группового звонка из экрана «Звонки»
// (тик. 1797603508, точка входа 37.1 «/calls — выбор группы»).
//
// Список групп и каналов берётся из api.getChats(); по подтверждению
// вызывается POST /api/calls/group. Если в группе уже идёт звонок —
// сервер отвечает 409 GROUP_CALL_ACTIVE, а startGroupCall предлагает
// заменить текущий (решение 37.6).

import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { startGroupCall } from '@/services/groupCallService';

export interface GroupCallStartModalProps {
  open: boolean;
  onClose: () => void;
  /** Вызывается после успешного старта — для навигации на экран звонка. */
  onStarted?: (callId: string) => void;
}

interface GroupOption {
  id: string;
  name: string;
  type: 'group' | 'channel';
}

export function GroupCallStartModal({ open, onClose, onStarted }: GroupCallStartModalProps) {
  const [groups, setGroups] = useState<GroupOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [type, setType] = useState<'audio' | 'video'>('audio');
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelectedId(null);
    api
      .getChats()
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.chats) ? data.chats : [];
        const options: GroupOption[] = list
          .filter((c: any) => c?.type === 'group' || c?.type === 'channel')
          .map((c: any) => ({
            id: String(c.id),
            name: c.name || 'Без названия',
            type: c.type as 'group' | 'channel',
          }));
        setGroups(options);
      })
      .catch(() => {
        if (!cancelled) setError('Не удалось загрузить список групп. Проверьте соединение.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleStart = async () => {
    if (!selectedId) return;
    setStarting(true);
    setError(null);
    const res = await startGroupCall(selectedId, type);
    setStarting(false);
    if (res.ok && res.callId) {
      onStarted?.(res.callId);
      onClose();
    } else if (res.error && res.error !== 'Звонок не начат') {
      setError(res.error);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="group-call-start-title"
      onClick={onClose}
      className="call-start-modal-backdrop"
    >
      <div className="call-start-modal" onClick={(e) => e.stopPropagation()}>
        <div className="call-start-modal__header">
          <h2 id="group-call-start-title" className="call-start-modal__title">
            👥 Групповой звонок
          </h2>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onClose}
            aria-label="Закрыть"
          >
            ✕
          </button>
        </div>

        {/* Тип звонка */}
        <div className="call-start-modal__types">
          <button
            type="button"
            className={`btn btn--sm ${type === 'audio' ? 'btn--primary' : 'btn--secondary'}`}
            onClick={() => setType('audio')}
            aria-pressed={type === 'audio'}
          >
            🎧 Аудио
          </button>
          <button
            type="button"
            className={`btn btn--sm ${type === 'video' ? 'btn--primary' : 'btn--secondary'}`}
            onClick={() => setType('video')}
            aria-pressed={type === 'video'}
          >
            📹 Видео
          </button>
        </div>

        {/* Список групп и каналов */}
        <div className="call-start-modal__list">
          {loading && <p className="muted">Загрузка групп…</p>}

          {!loading && groups.length === 0 && !error && (
            <p className="muted">
              У вас пока нет групп и каналов. Создайте группу — и она появится здесь.
            </p>
          )}

          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedId(g.id)}
              aria-pressed={selectedId === g.id}
              className={`call-start-modal__item${
                selectedId === g.id ? ' call-start-modal__item--selected' : ''
              }`}
            >
              <span className="call-start-modal__item-icon" aria-hidden="true">
                {g.type === 'channel' ? '📢' : '👥'}
              </span>
              <span className="call-start-modal__item-name">{g.name}</span>
            </button>
          ))}
        </div>

        {error && (
          <p className="text-sm text-danger mb-3" role="alert">
            {error}
          </p>
        )}

        <div className="call-start-modal__footer">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            Отмена
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!selectedId || starting}
            onClick={handleStart}
          >
            {starting ? 'Создаём…' : 'Начать звонок'}
          </button>
        </div>
      </div>
    </div>
  );
}
