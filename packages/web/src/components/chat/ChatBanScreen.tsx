// ChatBanScreen — «Вы заблокированы в этом чате» (тик. 1797749000 п.8,
// решение владельца 20.12.2026, ответ 1.3).
//
// Показывается, когда GET /api/chats/:id вернул 403 CHAT_BANNED. Даёт причину
// и кнопку «Обжаловать»: форма текста → POST /api/chats/:id/ban-appeal,
// статус последней апелляции → GET /api/chats/:id/ban-appeal.
import React, { useEffect, useState } from 'react';
import { api } from '@/services/api';

interface ChatBanScreenProps {
  chatId: string;
  reason?: string | null;
  /** Вернуться к списку чатов. */
  onBack?: () => void;
}

export const ChatBanScreen: React.FC<ChatBanScreenProps> = ({ chatId, reason, onBack }) => {
  const [appealOpen, setAppealOpen] = useState(false);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ decision: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (typeof api.getChatBanAppealStatus !== 'function') return;
    api
      .getChatBanAppealStatus(chatId)
      .then((res) => {
        if (!cancelled) setStatus(res?.appeal ?? null);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  const submit = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Опишите ситуацию: текст обращения обязателен');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.submitChatBanAppeal(chatId, trimmed);
      setStatus(res?.appeal ?? { decision: null });
      setAppealOpen(false);
      setText('');
    } catch (e: any) {
      setError(e?.message || 'Не удалось отправить обращение');
    } finally {
      setSubmitting(false);
    }
  };

  const decisionLabel =
    status?.decision === 'approved'
      ? '✅ Обращение одобрено — блокировка снята'
      : status?.decision === 'rejected'
        ? '❌ Обращение отклонено'
        : status
          ? '⏳ Обращение на рассмотрении у администрации чата'
          : null;

  return (
    <div
      className="content content--chat"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        padding: '24px',
      }}
    >
      <div
        className="card"
        style={{
          maxWidth: '440px',
          width: '100%',
          padding: '24px',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: '40px', marginBottom: '8px' }}>⛔</div>
        <div style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px' }}>
          Вы заблокированы в этом чате
        </div>
        <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '16px' }}>
          {reason ? `Причина: ${reason}` : 'Причина не указана'}
        </div>

        {decisionLabel && (
          <div
            style={{
              fontSize: '13px',
              padding: '8px 12px',
              borderRadius: '8px',
              background: 'var(--bg-tertiary)',
              marginBottom: '16px',
            }}
          >
            {decisionLabel}
          </div>
        )}

        {appealOpen ? (
          <div style={{ textAlign: 'left' }}>
            <textarea
              className="input"
              style={{ width: '100%', minHeight: '96px', resize: 'vertical' }}
              value={text}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              placeholder="Опишите ситуацию: почему блокировку стоит снять"
            />
            {error && (
              <div style={{ fontSize: '12px', color: 'var(--danger, #e53e3e)', marginTop: '6px' }}>
                {error}
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
              <button
                className="btn btn--secondary"
                style={{ flex: 1, fontSize: '13px' }}
                disabled={submitting}
                onClick={() => setAppealOpen(false)}
              >
                Отмена
              </button>
              <button
                className="btn btn--primary"
                style={{ flex: 1, fontSize: '13px' }}
                disabled={submitting}
                onClick={submit}
              >
                Отправить
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {!status && (
              <button
                className="btn btn--primary btn--block"
                style={{ fontSize: '13px' }}
                onClick={() => setAppealOpen(true)}
              >
                Обжаловать
              </button>
            )}
            {onBack && (
              <button
                className="btn btn--secondary btn--block"
                style={{ fontSize: '13px' }}
                onClick={onBack}
              >
                ← К списку чатов
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
