// AdminBugReportsScreen — раздел «Баги» в дашборде админки (тик. 1796805236).
//
// Список отчётов из формы «Сообщить о баге»: номер, тип, серьёзность, маршрут,
// статус доставки в почту/бот, статус разбора. Открытие — техснимок целиком.
// Автор здесь НЕ показывается: отчёт обезличен по построению, а userId в
// ответе API для списка отсутствует.

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';

interface BugReportEntry {
  id: string;
  publicId: string;
  kind: string;
  severity: string;
  summary: string;
  route: string;
  appVersion: string | null;
  status: string;
  isAuthenticated: boolean;
  emailStatus: string;
  botStatus: string;
  createdAt: number;
}

interface BugReportDetail extends BugReportEntry {
  expected: string | null;
  steps: string | null;
  clientMeta: unknown;
  techInfo: unknown;
}

const KIND_LABELS: Record<string, string> = {
  bug: 'Баг',
  ux: 'Неудобство',
  idea: 'Идея',
};

const SEVERITY_LABELS: Record<string, string> = {
  blocker: 'Блокирует',
  major: 'Мешает',
  minor: 'Мелочь',
};

const STATUS_LABELS: Record<string, string> = {
  new: 'Новый',
  triaged: 'В разборе',
  duplicate: 'Дубль',
  fixed: 'Исправлен',
  wontfix: 'Не будем чинить',
};

const DELIVERY_LABELS: Record<string, string> = {
  pending: '—',
  sent: '✓',
  failed: '✕',
  skipped: '·',
};

const STATUS_TABS: { key: string; label: string }[] = [
  { key: '', label: 'Все' },
  { key: 'new', label: 'Новые' },
  { key: 'triaged', label: 'В разборе' },
  { key: 'fixed', label: 'Исправленные' },
];

function formatDate(ts: number): string {
  return new Date(ts * 1000).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AdminBugReportsScreen() {
  const [items, setItems] = useState<BugReportEntry[]>([]);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BugReportDetail | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getBugReports(status ? { status } : undefined);
      setItems(res.items ?? []);
      setError(null);
    } catch {
      setError('Не удалось загрузить отчёты о багах');
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = async (id: string) => {
    try {
      setSelected(await api.getBugReport(id));
    } catch {
      setError('Не удалось открыть отчёт');
    }
  };

  const changeStatus = async (next: string) => {
    if (!selected) return;
    try {
      await api.setBugReportStatus(selected.id, next);
      setSelected(await api.getBugReport(selected.id));
      await load();
    } catch {
      setError('Статус не изменён');
    }
  };

  return (
    <div style={{ padding: 24 }}>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 8 }}>🐞 Баги</h1>
      <p style={{ color: 'var(--text-secondary)', marginBottom: 20 }}>
        Отчёты из формы «Сообщить о баге». Данные обезличены: автора в отчёте нет.
      </p>

      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key || 'all'}
            type="button"
            className={`btn ${status === tab.key ? 'btn--primary' : 'btn--secondary'}`}
            onClick={() => setStatus(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="card" style={{ marginBottom: 16, color: 'var(--danger)' }}>
          {error}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: selected ? '1fr 1.2fr' : '1fr', gap: 16 }}>
        <div className="card" style={{ padding: 0 }}>
          {loading ? (
            <div style={{ padding: 20, color: 'var(--text-secondary)' }}>Загрузка…</div>
          ) : items.length === 0 ? (
            <div style={{ padding: 20, color: 'var(--text-secondary)' }}>Отчётов нет</div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border-color)' }}>
                  <th style={{ padding: '10px 12px' }}>Номер</th>
                  <th style={{ padding: '10px 12px' }}>Тип</th>
                  <th style={{ padding: '10px 12px' }}>Серьёзность</th>
                  <th style={{ padding: '10px 12px' }}>Маршрут</th>
                  <th style={{ padding: '10px 12px' }}>Почта/бот</th>
                  <th style={{ padding: '10px 12px' }}>Статус</th>
                  <th style={{ padding: '10px 12px' }}>Создан</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => void open(r.id)}
                    style={{
                      cursor: 'pointer',
                      borderBottom: '1px solid var(--border-color)',
                      background: selected?.id === r.id ? 'var(--bg-tertiary)' : undefined,
                    }}
                  >
                    <td style={{ padding: '10px 12px', whiteSpace: 'nowrap' }}>{r.publicId}</td>
                    <td style={{ padding: '10px 12px' }}>{KIND_LABELS[r.kind] ?? r.kind}</td>
                    <td style={{ padding: '10px 12px' }}>
                      <span
                        className={`chip${
                          r.severity === 'blocker' ? ' chip--accent' : ''
                        }`}
                      >
                        {SEVERITY_LABELS[r.severity] ?? r.severity}
                      </span>
                    </td>
                    <td style={{ padding: '10px 12px', color: 'var(--text-secondary)' }}>{r.route}</td>
                    <td style={{ padding: '10px 12px' }}>
                      {DELIVERY_LABELS[r.emailStatus] ?? r.emailStatus} /{' '}
                      {DELIVERY_LABELS[r.botStatus] ?? r.botStatus}
                    </td>
                    <td style={{ padding: '10px 12px' }}>
                      <span className="chip">{STATUS_LABELS[r.status] ?? r.status}</span>
                    </td>
                    <td style={{ padding: '10px 12px', color: 'var(--text-secondary)' }}>
                      {formatDate(r.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {selected && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <div>
                <div className="font-semibold">{selected.publicId}</div>
                <div className="text-xs text-muted">
                  {KIND_LABELS[selected.kind] ?? selected.kind} ·{' '}
                  {SEVERITY_LABELS[selected.severity] ?? selected.severity} ·{' '}
                  {selected.isAuthenticated ? 'авторизован' : 'гость'}
                </div>
              </div>
              <button type="button" className="btn btn--secondary" onClick={() => setSelected(null)}>
                Закрыть
              </button>
            </div>

            <div style={{ maxHeight: 260, overflowY: 'auto', marginBottom: 12 }}>
              <div className="text-xs text-muted">Маршрут: {selected.route}</div>
              <div className="text-xs text-muted">Клиент: {selected.appVersion ?? '—'}</div>
              <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Что случилось</h3>
              <div style={{ whiteSpace: 'pre-wrap' }}>{selected.summary}</div>
              {selected.expected && (
                <>
                  <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Ожидали</h3>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{selected.expected}</div>
                </>
              )}
              {selected.steps && (
                <>
                  <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Шаги</h3>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{selected.steps}</div>
                </>
              )}
              <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Окружение</h3>
              <pre style={{ margin: 0, padding: 8, background: 'var(--bg-tertiary)', borderRadius: 6, fontSize: 11, overflow: 'auto', maxHeight: 200 }}>
                {JSON.stringify(selected.clientMeta ?? {}, null, 2)}
              </pre>
              <h3 style={{ fontSize: 14, margin: '12px 0 4px' }}>Технический снимок</h3>
              <pre style={{ margin: 0, padding: 8, background: 'var(--bg-tertiary)', borderRadius: 6, fontSize: 11, overflow: 'auto', maxHeight: 240 }}>
                {JSON.stringify(selected.techInfo ?? {}, null, 2)}
              </pre>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn--secondary" onClick={() => void changeStatus('triaged')}>
                В разборе
              </button>
              <button type="button" className="btn btn--secondary" onClick={() => void changeStatus('duplicate')}>
                Дубль
              </button>
              <button type="button" className="btn btn--primary" onClick={() => void changeStatus('fixed')}>
                Исправлен
              </button>
              <button type="button" className="btn btn--secondary" onClick={() => void changeStatus('wontfix')}>
                Не чиним
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}