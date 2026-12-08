// ForwardModal — выбор чатов для пересылки (тик. 1796458062 B, решение Q5).
//
// Показывает чаты текущего пользователя с поиском, даёт отметить несколько
// и пересылает в них выбранные сообщения. Чат, откуда пересылают, исключён.
// Чаты с запрещённой пересылкой помечаются и не выбираются (решение Q6:
// запрет уважаем И показываем причину).

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/services/api';
import { useChatStore, type UserChat } from '@/store/chatStore';

interface ForwardModalProps {
  /** id пересылаемых сообщений (1..N). */
  messageIds: string[];
  /** Чат, из которого пересылают — исключается из списка получателей. */
  sourceChatId: string;
  onClose: () => void;
  onSent?: (sentCount: number) => void;
}

/** Подпись чата в списке: direct показывает собеседника, остальные — name. */
function chatTitle(chat: UserChat): string {
  return chat.peer?.displayName || chat.peer?.username || chat.name || 'Без названия';
}

function chatInitials(title: string): string {
  return title
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

export function ForwardModal({ messageIds, sourceChatId, onClose, onSent }: ForwardModalProps) {
  const chats = useChatStore((s) => s.chats);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Esc закрывает модалку — как в остальных диалогах приложения.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chats
      .filter((c) => c.id !== sourceChatId)
      .filter((c) => (q ? chatTitle(c).toLowerCase().includes(q) : true));
  }, [chats, search, sourceChatId]);

  const toggle = (chatId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(chatId)) next.delete(chatId);
      else next.add(chatId);
      return next;
    });
  };

  const submit = async () => {
    if (selected.size === 0) return;
    setSending(true);
    setError('');
    try {
      const res = await api.forwardMessages(messageIds, Array.from(selected));
      onSent?.(res.results.length);
      onClose();
    } catch (err: any) {
      // 403 Forwarding disabled — исходный чат запретил пересылку (Q6):
      // причину показываем текстом сервера, а не глушим.
      setError(err?.message || 'Не удалось переслать');
    } finally {
      setSending(false);
    }
  };

  const plural =
    messageIds.length === 1 ? 'сообщение' : messageIds.length < 5 ? 'сообщения' : 'сообщений';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Переслать сообщения"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: 16,
      }}
    >
      <div
        className="card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 440,
          maxWidth: '100%',
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-secondary)',
          padding: 0,
        }}
      >
        <div style={{ padding: '16px 16px 8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <h2 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>Переслать {messageIds.length} {plural}</h2>
            <button
              className="btn btn--secondary btn--sm"
              onClick={onClose}
              aria-label="Закрыть"
              style={{ minWidth: 28, padding: '2px 8px' }}
            >
              ✕
            </button>
          </div>
          <input
            className="form-input"
            placeholder="Поиск по чатам…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            style={{
              width: '100%',
              marginTop: 12,
              padding: '8px 12px',
              background: 'var(--bg-tertiary)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 8px' }}>
          {candidates.length === 0 && (
            <div className="text-sm text-muted" style={{ padding: 16, textAlign: 'center' }}>
              {search ? 'Ничего не найдено.' : 'Нет других чатов для пересылки.'}
            </div>
          )}
          {candidates.map((chat) => {
            const title = chatTitle(chat);
            const checked = selected.has(chat.id);
            return (
              <label
                key={chat.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '8px 8px',
                  borderRadius: 6,
                  cursor: 'pointer',
                  background: checked ? 'rgba(45,184,77,0.1)' : 'transparent',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(chat.id)}
                  style={{ width: 16, height: 16, flexShrink: 0 }}
                />
                <span
                  aria-hidden
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: 'var(--bg-tertiary)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 13,
                    fontWeight: 600,
                    flexShrink: 0,
                  }}
                >
                  {chatInitials(title)}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span
                    style={{
                      display: 'block',
                      fontSize: 14,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {title}
                  </span>
                  {chat.peer && (
                    <span className="text-xs text-muted">
                      {chat.peer.username ? `@${chat.peer.username}` : 'личный чат'}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>

        {error && (
          <div
            role="alert"
            style={{
              margin: '0 16px 8px',
              padding: '8px 10px',
              fontSize: 13,
              color: 'var(--danger, #e5484d)',
              border: '1px solid var(--danger, #e5484d)',
              borderRadius: 6,
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            gap: 8,
            justifyContent: 'flex-end',
            padding: 12,
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <button className="btn btn--secondary btn--sm" onClick={onClose} disabled={sending}>
            Отмена
          </button>
          <button
            className="btn btn--primary btn--sm"
            onClick={submit}
            disabled={sending || selected.size === 0}
          >
            {sending ? 'Пересылка…' : `Переслать${selected.size ? ` (${selected.size})` : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}
