// ScheduledMessagesModal — отложенные сообщения (тик. 1796027870 C7)
//
// Модалка по принятому макету mockups/balloo-su/chats.html:
//   • превью текста из поля ввода (что именно уйдёт по времени)
//   • выбор даты/времени + «Запланировать»
//   • divider и список отложенных (контент, время, кнопка отмены)
//   • пустое состояние
//
// Родитель держит open/draftContent; onClose — закрытие; onChanged — чтобы
// обновить бейдж ⏱ и список (после создания/отмены).

import React, { useEffect, useMemo, useState } from 'react';
import { api } from '@/services/api';
import { useI18n } from '@/components/providers/I18nProvider';
import type { ScheduledMessageDto } from '@balloo/shared';

interface ScheduledMessagesModalProps {
  chatId: string;
  /** Текст из поля ввода на момент открытия — что поставим в очередь. */
  draftContent: string;
  onClose: () => void;
  /** После создания/отмены — родитель перезапрашивает счётчик бейджа. */
  onChanged: () => void;
}

/** datetime-local value (local time) → unix seconds. */
const toUnixSeconds = (value: string): number => {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : Math.floor(t / 1000);
};

/** Значение datetime-local по умолчанию: сейчас + 1 час. */
const defaultSendAtValue = (): string => {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const formatSendAt = (unixSeconds: number, locale: string): string => {
  const d = new Date(unixSeconds * 1000);
  return d.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const STATUS_LABEL_KEYS: Record<string, 'scheduled.statusSent' | 'scheduled.statusCanceled' | 'scheduled.statusFailed'> = {
  sent: 'scheduled.statusSent',
  canceled: 'scheduled.statusCanceled',
  failed: 'scheduled.statusFailed',
};

export const ScheduledMessagesModal: React.FC<ScheduledMessagesModalProps> = ({
  chatId,
  draftContent,
  onClose,
  onChanged,
}) => {
  const { t, locale } = useI18n();
  const [items, setItems] = useState<ScheduledMessageDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sendAt, setSendAt] = useState(defaultSendAtValue);
  const [saving, setSaving] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .getScheduledMessages(chatId)
      .then(setItems)
      .catch((err: any) => setError(err?.message || 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [chatId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const sendAtSeconds = useMemo(() => toUnixSeconds(sendAt), [sendAt]);
  const canCreate =
    draftContent.trim().length > 0 && sendAtSeconds > Math.floor(Date.now() / 1000) - 60 && !saving;

  const handleCreate = async () => {
    if (!canCreate) return;
    setSaving(true);
    setError(null);
    try {
      await api.createScheduledMessage(chatId, {
        content: draftContent.trim(),
        type: 'text',
        sendAt: sendAtSeconds,
      });
      setSendAt(defaultSendAtValue());
      load();
      onChanged();
    } catch (err: any) {
      setError(err?.message || 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (scheduledId: string) => {
    setError(null);
    try {
      await api.cancelScheduledMessage(chatId, scheduledId);
      load();
      onChanged();
    } catch (err: any) {
      setError(err?.message || 'error');
    }
  };

  const pending = items.filter((i) => i.status === 'pending');

  return (
    <>
      <div className="modal-overlay" onClick={onClose} />
      <div
        className="modal scheduled-modal"
        data-testid="scheduled-modal"
        role="dialog"
        aria-label={t('scheduled.title')}
        style={{
          width: '520px',
          maxWidth: '92vw',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div className="modal__header">
          <span className="modal__title">⏰ {t('scheduled.title')}</span>
          <div className="modal__close" onClick={onClose}>✕</div>
        </div>

        <div className="modal__body" style={{ overflowY: 'auto', flex: 1 }}>
          {error && <div style={{ color: 'var(--danger)', marginBottom: 12 }}>⚠ {error}</div>}

          {/* Планирование нового сообщения из поля ввода */}
          <div className="scheduled-modal__create" style={{ marginBottom: 12 }}>
            <div
              data-testid="scheduled-draft-preview"
              style={{
                border: '1px solid var(--border-color)',
                background: 'var(--bg-tertiary)',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: 14,
                lineHeight: 1.5,
                wordBreak: 'break-word',
                marginBottom: 10,
              }}
            >
              {draftContent.trim() ? (
                draftContent.trim()
              ) : (
                <span style={{ color: 'var(--text-muted)' }}>{t('input.placeholder')}</span>
              )}
            </div>
            <label style={{ display: 'block', fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6 }}>
              {t('scheduled.pickTime')}
            </label>
            <input
              type="datetime-local"
              data-testid="scheduled-datetime"
              value={sendAt}
              min={new Date().toISOString().slice(0, 16)}
              onChange={(e) => setSendAt(e.target.value)}
              style={{
                background: 'var(--bg-tertiary)',
                border: '1px solid var(--border-color)',
                borderRadius: 8,
                color: 'var(--text-primary)',
                padding: '8px 12px',
                fontSize: 14,
                width: '100%',
                marginBottom: 6,
              }}
            />
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 10 }}>
              {t('scheduled.draftHint')}
            </div>
            <button
              className="btn btn--primary"
              data-testid="scheduled-create"
              onClick={handleCreate}
              disabled={!canCreate}
            >
              {t('scheduled.create')}
            </button>
          </div>

          <div style={{ borderTop: '1px solid var(--border-color)', margin: '12px 0' }} />

          {/* Список отложенных */}
          {loading && <div style={{ color: 'var(--text-muted)' }}>{t('common.loading')}</div>}
          {!loading && pending.length === 0 && (
            <div data-testid="scheduled-empty" style={{ textAlign: 'center', padding: '20px 8px' }}>
              <div style={{ fontSize: 32, marginBottom: 6 }}>⏱</div>
              <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>{t('scheduled.empty')}</div>
            </div>
          )}
          {!loading &&
            pending.map((item) => (
              <div
                key={item.id}
                data-testid="scheduled-item"
                style={{
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-tertiary)',
                  borderRadius: 8,
                  padding: '10px 12px',
                  marginBottom: 8,
                  display: 'flex',
                  gap: 10,
                  alignItems: 'flex-start',
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 14,
                      lineHeight: 1.45,
                      wordBreak: 'break-word',
                      display: '-webkit-box',
                      WebkitLineClamp: 3,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {item.content}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {formatSendAt(item.sendAt, locale)}
                    {STATUS_LABEL_KEYS[item.status] ? ` · ${t(STATUS_LABEL_KEYS[item.status])}` : ''}
                  </div>
                </div>
                <div
                  className="input-area__btn"
                  role="button"
                  data-testid={`scheduled-remove-${item.id}`}
                  aria-label={t('scheduled.remove')}
                  title={t('scheduled.remove')}
                  onClick={() => handleCancel(item.id)}
                  style={{ color: 'var(--danger)', cursor: 'pointer' }}
                >
                  ✕
                </div>
              </div>
            ))}
        </div>
      </div>
    </>
  );
};

export default ScheduledMessagesModal;
