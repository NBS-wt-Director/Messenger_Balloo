// AnnouncementsScreen — управление объявлениями (админка).
// Тик. 1797932025: переписан под реальную модель Announcement (title, content,
// targetAudience, activeFrom, activeUntil — unix seconds). Сервер имеет только
// GET/POST /api/admin/announcements: создание работает, редактирование и
// удаление — «Позже» (API нет). Прежние поля audience/startDate/dismissible/
// status были выдуманы, а сохранение/удаление меняли только локальное состояние.

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { ApiErrorState } from '../components/ApiErrorState';
import {
  SectionHeader,
  TableBlock,
  TableTitle,
  formatDate,
  StatusChip,
  type ChipTone,
} from './adminSectionsShared';

interface AnnouncementRow {
  id: string;
  title: string;
  content: string;
  targetAudience: string;
  activeFrom: number | string;
  activeUntil?: number | string | null;
  createdAt?: number | string;
  updatedAt?: number | string;
}

const AUDIENCE_LABELS: Record<string, string> = {
  all: 'Все пользователи',
  users: 'Пользователи',
  employees: 'Сотрудники',
  admin: 'Администраторы',
  admins: 'Администраторы',
  moderators: 'Модераторы',
};

const AUDIENCE_OPTIONS = ['all', 'users', 'admin', 'moderators'];

const announcementStatus = (a: AnnouncementRow): { key: string; label: string; tone: ChipTone } => {
  const now = Math.floor(Date.now() / 1000);
  const from = Number(a.activeFrom) || 0;
  const until = a.activeUntil ? Number(a.activeUntil) : 0;
  if (from > now) return { key: 'scheduled', label: 'Запланировано', tone: 'info' };
  if (until && until < now) return { key: 'expired', label: 'Истекло', tone: 'muted' };
  return { key: 'active', label: 'Активно', tone: 'accent' };
};

/** `datetime-local` (локальное время) → unix seconds. */
const toUnix = (value: string): number | null => {
  if (!value) return null;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
};

function CreateAnnouncementModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [audience, setAudience] = useState('all');
  const [activeFrom, setActiveFrom] = useState('');
  const [activeUntil, setActiveUntil] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async () => {
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const fromUnix = toUnix(activeFrom);
      const untilUnix = toUnix(activeUntil);
      await api.createAnnouncement({
        title: title.trim(),
        content: content.trim(),
        targetAudience: audience,
        // API-клиент ждёт строки; сервер переводит в BigInt (unix seconds).
        activeFrom: String(fromUnix ?? Math.floor(Date.now() / 1000)),
        ...(untilUnix ? { activeUntil: String(untilUnix) } : {}),
      });
      setTitle('');
      setContent('');
      setAudience('all');
      setActiveFrom('');
      setActiveUntil('');
      onCreated();
      onClose();
    } catch (e: any) {
      setError(e?.message || 'Не удалось создать объявление.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
      }}
      onClick={() => !saving && onClose()}
    >
      <div
        className="card"
        style={{ padding: 24, minWidth: 480, maxWidth: 600 }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 20 }}>
          Новое объявление
        </h3>

        {error && (
          <div className="admin-error" role="alert" style={{ marginBottom: 12 }}>
            ⚠ {error}
          </div>
        )}

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, display: 'block', marginBottom: 6 }}>
            Заголовок
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Заголовок объявления"
            style={{
              width: '100%',
              padding: '8px 14px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 6,
              color: 'var(--text-primary)',
              fontSize: 14,
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, display: 'block', marginBottom: 6 }}>
            Текст
          </label>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Текст объявления..."
            rows={5}
            style={{
              width: '100%',
              padding: '8px 14px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 6,
              color: 'var(--text-primary)',
              fontSize: 13,
              lineHeight: 1.5,
              resize: 'vertical',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>

        <div style={{ marginBottom: 16 }}>
          <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, display: 'block', marginBottom: 6 }}>
            Аудитория
          </label>
          <select
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            style={{
              width: '100%',
              padding: '8px 14px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 6,
              color: 'var(--text-primary)',
              fontSize: 14,
              outline: 'none',
              boxSizing: 'border-box',
              cursor: 'pointer',
            }}
          >
            {AUDIENCE_OPTIONS.map((key) => (
              <option key={key} value={key}>
                {AUDIENCE_LABELS[key] || key}
              </option>
            ))}
          </select>
        </div>

        <div style={{ marginBottom: 20, display: 'flex', gap: 8 }}>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, display: 'block', marginBottom: 6 }}>
              Начало (необязательно)
            </label>
            <input
              type="datetime-local"
              value={activeFrom}
              onChange={(e) => setActiveFrom(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 14px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 6,
                color: 'var(--text-primary)',
                fontSize: 13,
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
          <div style={{ flex: 1 }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 500, display: 'block', marginBottom: 6 }}>
              Конец (необязательно)
            </label>
            <input
              type="datetime-local"
              value={activeUntil}
              onChange={(e) => setActiveUntil(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 14px',
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 6,
                color: 'var(--text-primary)',
                fontSize: 13,
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} disabled={saving} className="btn btn--tertiary btn--sm">
            Отмена
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || !title.trim() || !content.trim()}
            className="btn btn--primary btn--sm"
          >
            {saving ? 'Сохранение…' : 'Опубликовать'}
          </button>
        </div>
      </div>
    </div>
  );
}

// --- Main Screen ---
export function AnnouncementsScreen() {
  const [announcements, setAnnouncements] = useState<AnnouncementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>('all');
  const [createOpen, setCreateOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Тик. 1797932025: сервер отдаёт { announcements: [...] } (listAnnouncements).
      const res: any = await api.getAnnouncements();
      setAnnouncements(Array.isArray(res) ? res : res?.announcements || []);
    } catch (e: any) {
      setAnnouncements([]);
      setError(e?.message || 'Не удалось загрузить объявления.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = announcements.filter(
    (a) => filter === 'all' || announcementStatus(a).key === filter
  );

  if (error) return <ApiErrorState message={error} onRetry={load} />;

  return (
    <div className="admin-page">
      <SectionHeader
        title="📢 Объявления"
        description="Управление объявлениями для пользователей. Редактирование и удаление — позже (нет серверного API)."
        loading={loading}
        onRefresh={load}
      />

      <div className="admin-filter-bar">
        <div className="admin-filter-row">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => setCreateOpen(true)}
          >
            + Создать
          </button>
          {[
            { key: 'all', label: 'Все' },
            { key: 'active', label: 'Активно' },
            { key: 'scheduled', label: 'Запланировано' },
            { key: 'expired', label: 'Истекло' },
          ].map((f) => (
            <button
              key={f.key}
              type="button"
              className={`btn btn--sm ${filter === f.key ? 'btn--primary' : 'btn--tertiary'}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <TableBlock
        loading={loading}
        empty={filtered.length === 0}
        emptyText="Нет объявлений в этой категории"
      >
        <TableTitle label="Объявления" total={filtered.length} />
        <table className="table">
          <thead>
            <tr>
              <th>Заголовок</th>
              <th>Аудитория</th>
              <th>Период</th>
              <th>Статус</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((a) => {
              const st = announcementStatus(a);
              return (
                <tr key={a.id}>
                  <td>
                    <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--text-primary)' }}>
                      {a.title}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                      {a.content}
                    </div>
                  </td>
                  <td>{AUDIENCE_LABELS[a.targetAudience] || a.targetAudience || '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {formatDate(a.activeFrom)} — {a.activeUntil ? formatDate(a.activeUntil) : 'бессрочно'}
                  </td>
                  <td>
                    <StatusChip tone={st.tone}>{st.label}</StatusChip>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableBlock>

      <CreateAnnouncementModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={load}
      />
    </div>
  );
}
