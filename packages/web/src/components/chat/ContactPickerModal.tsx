// ContactPickerModal — выбор контакта для шаринга в чат (тик. 1796458062 E).
//
// Показывает список контактов текущего пользователя с поиском, даёт выбрать
// один и вернуть ContactData. Контакт отправляется как не-файловое вложение
// type='contact' с данными в data.

import { useEffect, useMemo, useState } from 'react';
import { api } from '@/services/api';
import { type ContactData } from './attachmentTypes';

interface ContactPickerModalProps {
  onClose: () => void;
  onPick: (data: ContactData) => void;
  /** Optional dialog title override (invite/admin pickers reuse this modal). */
  title?: string;
}

export function ContactPickerModal({ onClose, onPick, title }: ContactPickerModalProps) {
  const [contacts, setContacts] = useState<ContactData[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getContacts()
      .then((res) => {
        // api.getContacts возвращает массив напрямую (routes/users.ts → getContactsService)
        const list = Array.isArray(res) ? res : (res as any)?.profiles ?? [];
        setContacts(
          list.map((p: any) => ({
            userId: p.id,
            username: p.username ?? null,
            displayName: p.displayName || p.username || 'Контакт',
            avatarUrl: p.avatarUrl ?? null,
          })),
        );
      })
      .catch(() => setError('Не удалось загрузить контакты'))
      .finally(() => setLoading(false));
  }, []);

  // Esc закрывает модалку
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter(
      (c) =>
        !q ||
        c.displayName.toLowerCase().includes(q) ||
        (c.username && c.username.toLowerCase().includes(q)),
    );
  }, [contacts, search]);

  const pick = (c: ContactData) => {
    onPick(c);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Выберите контакт"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        // Тик. 1798268485: 1300 — поверх оверлея настроек-модалки (.gs-overlay,
        // z-index 1200): ContactPickerModal открывается из настроек группы.
        zIndex: 1300,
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
            <h2 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>{title ?? 'Поделиться контактом'}</h2>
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
            placeholder="Поиск по контактам…"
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

        {error && (
          <div
            style={{
              margin: '0 16px 8px',
              padding: '8px 10px',
              fontSize: 13,
              color: 'var(--danger, #e5484d)',
            }}
          >
            {error}
          </div>
        )}

        {loading && (
          <div className="text-sm text-muted" style={{ padding: 16, textAlign: 'center' }}>
            Загрузка контактов…
          </div>
        )}

        {!loading && filtered.length === 0 && (
          <div className="text-sm text-muted" style={{ padding: 16, textAlign: 'center' }}>
            {contacts.length === 0 ? 'Нет сохранённых контактов.' : 'Ничего не найдено.'}
          </div>
        )}

        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 8px' }}>
          {filtered.map((c) => (
            <div
              key={c.userId}
              role="button"
              tabIndex={0}
              onClick={() => pick(c)}
              onKeyDown={(e) => e.key === 'Enter' && pick(c)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 8px',
                borderRadius: 6,
                cursor: 'pointer',
              }}
            >
              <span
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
                {c.displayName
                  .split(' ')
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase())
                  .join('')
                  .slice(0, 2) || '?'}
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
                  {c.displayName}
                </span>
                {c.username && (
                  <span className="text-xs text-muted">@{c.username}</span>
                )}
              </span>
            </div>
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            padding: 12,
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <button className="btn btn--secondary btn--sm" onClick={onClose}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );
}
