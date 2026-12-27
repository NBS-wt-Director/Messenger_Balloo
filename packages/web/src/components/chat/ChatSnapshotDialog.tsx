// ChatSnapshotDialog — тик. 1798401127 (вопросы 28–29).
// «📸 Снимок чата» в меню чата: скачивание PNG-снимка с сервера
// (GET /api/chats/:id/export?format=png, та же вёрстка, что и PDF).
// Анонимизация по умолчанию ВКЛЮЧЕНА; при отключении — предупреждение
// о юридических рисках и подтверждение перед запросом.
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/services/api';

// Текст предупреждения (решение 29): юридические риски несёт пользователь.
const DEANON_WARNING =
  'Вы отключили анонимизацию: персональные данные третьих лиц попадут в снимок — юридические риски несёте вы.';

interface ChatSnapshotDialogProps {
  chatId: string;
  onClose: () => void;
}

export const ChatSnapshotDialog: React.FC<ChatSnapshotDialogProps> = ({ chatId, onClose }) => {
  // Анонимизация по умолчанию включена (вопрос 29).
  const [anonymize, setAnonymize] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleDownload = async () => {
    // Выключенная анонимизация — только с явным подтверждением рисков.
    if (!anonymize) {
      const confirmed = window.confirm(`${DEANON_WARNING}\n\nПродолжить без анонимизации?`);
      if (!confirmed) return;
    }
    setBusy(true);
    try {
      const url = api.exportChatUrl(chatId, 'png', { anonymize });
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as any).message || `Ошибка снимка (${res.status})`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `chat-${chatId}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
      onClose();
    } catch (err: any) {
      alert(err.message || 'Ошибка снимка чата');
    } finally {
      setBusy(false);
    }
  };

  const dialog = (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Снимок чата"
        data-testid="chat-snapshot-dialog"
        style={{
          background: 'var(--bg-secondary, #16213e)',
          color: 'var(--text-primary, #e0e0e0)',
          border: '1px solid var(--border, #2db84d)',
          padding: '20px',
          maxWidth: '420px',
          width: '90%',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ margin: '0 0 10px' }}>📸 Снимок чата</h3>
        <p style={{ fontSize: '0.85em', color: 'var(--text-secondary, #9aa4b2)' }}>
          PNG-снимок переписки в вёрстке экспорта (как PDF).
        </p>

        <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={anonymize}
            onChange={(e) => setAnonymize(e.target.checked)}
          />
          Анонимизировать имена и контакты (по умолчанию включено)
        </label>

        {!anonymize && (
          <p
            data-testid="chat-snapshot-warning"
            style={{
              color: '#e6b800',
              border: '1px solid #e6b800',
              padding: '8px',
              fontSize: '0.85em',
            }}
          >
            ⚠️ {DEANON_WARNING}
          </p>
        )}

        <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
          <button
            className="btn btn--primary btn--sm"
            disabled={busy}
            onClick={handleDownload}
          >
            {busy ? 'Готовим снимок…' : 'Скачать PNG'}
          </button>
          <button className="btn btn--secondary btn--sm" onClick={onClose}>
            Отмена
          </button>
        </div>
      </div>
    </div>
  );

  // Портал в body: фиксированные слои не должны зависеть от контейнера чата.
  return typeof document !== 'undefined' ? createPortal(dialog, document.body) : null;
};
