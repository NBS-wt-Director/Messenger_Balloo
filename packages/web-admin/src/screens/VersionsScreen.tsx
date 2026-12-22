// VersionsScreen — история версий сервиса (админка).
// Тик. 1797932025: переписан под реальный ответ /api/history/versions
// (items: id, version, title, icon, type, status 'released'|'planned',
// summary, publishedAt — unix seconds, 0 = не опубликована, isLatest).
// Прежние поля changelog/platform/downloadCount/status 'published'/'draft'
// были выдуманы, а «опубликовать»/«редактировать» меняли только локальное
// состояние — серверных POST/PUT для версий нет (заглушка «Позже»).

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { ApiErrorState } from '../components/ApiErrorState';
import {
  SectionHeader,
  TableBlock,
  TableTitle,
  formatDate,
  StatusChip,
} from './adminSectionsShared';

interface VersionRow {
  id: string;
  version: string;
  title?: string | null;
  icon?: string | null;
  type?: string | null;
  status?: string | null;
  summary?: string | null;
  expectedAt?: string | null;
  publishedAt?: number | string | null;
  createdAt?: number | string | null;
  isLatest?: boolean;
}

const STATUS_LABELS: Record<string, string> = {
  released: 'Опубликована',
  planned: 'Запланирована',
};

const TYPE_LABELS: Record<string, string> = {
  major: 'Major',
  minor: 'Minor',
  patch: 'Patch',
};

// --- Main Screen ---
export function VersionsScreen() {
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [filter, setFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Тик. 1797932025: /api/history/versions отдаёт { items, total, ... }.
      const res: any = await api.getHistoryVersions({ limit: 100 });
      setVersions(Array.isArray(res) ? res : res?.items || []);
    } catch (e: any) {
      setVersions([]);
      setError(e?.message || 'Не удалось загрузить версии.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = versions.filter((v) => {
    if (filter === 'all') return true;
    const st = v.status || (v.publishedAt ? 'released' : 'planned');
    return st === filter;
  });

  if (error) return <ApiErrorState message={error} onRetry={load} />;

  return (
    <div className="admin-page">
      <SectionHeader
        title="📜 Версии сервиса"
        description="История версий и changelog. Публикация и редактирование — позже (нет серверного API)."
        loading={loading}
        onRefresh={load}
      />

      <div className="admin-filter-bar">
        <div className="admin-filter-row">
          {[
            { key: 'all', label: 'Все' },
            { key: 'released', label: 'Опубликованы' },
            { key: 'planned', label: 'Запланированы' },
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
        emptyText="Нет версий в этой категории"
      >
        <TableTitle label="Версии" total={filtered.length} />
        <table className="table">
          <thead>
            <tr>
              <th>Версия</th>
              <th>Название</th>
              <th>Тип</th>
              <th>Статус</th>
              <th>Дата</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((v) => {
              const statusKey = v.status || (v.publishedAt ? 'released' : 'planned');
              return (
                <tr key={v.id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                    {v.icon || '📦'} v{v.version}
                    {v.isLatest && (
                      <span style={{ marginLeft: 8 }}>
                        <StatusChip tone="accent">LATEST</StatusChip>
                      </span>
                    )}
                  </td>
                  <td>
                    <div style={{ fontWeight: 500 }}>{v.title || '—'}</div>
                    {v.summary && (
                      <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{v.summary}</div>
                    )}
                  </td>
                  <td>{v.type ? TYPE_LABELS[v.type] || v.type : '—'}</td>
                  <td>
                    <StatusChip tone={statusKey === 'released' ? 'accent' : 'warning'}>
                      {STATUS_LABELS[statusKey] || statusKey}
                    </StatusChip>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {statusKey === 'released'
                      ? formatDate(v.publishedAt)
                      : v.expectedAt || '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableBlock>
    </div>
  );
}
