// NotificationsScreen — раздел «Уведомления» в админке (тик. 1797603520 п.7).
//
// Журнал системных уведомлений: кому, какой тип, прочитано ли, когда.
// Отдельного модуля права в каталоге нет — используется settings.manage
// (системный блок; см. routes/admin.ts).

import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminNotificationsResponse } from '../api';
import {
  errorMessage,
  formatDate,
  userLabel,
  Pagination,
  SectionHeader,
  TableBlock,
} from './adminSectionsShared';

export function NotificationsScreen() {
  const [data, setData] = useState<AdminNotificationsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState('');
  const [appliedUserId, setAppliedUserId] = useState('');
  const [type, setType] = useState('');
  const [appliedType, setAppliedType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await adminApi.listNotifications({
        userId: appliedUserId || undefined,
        type: appliedType || undefined,
        page,
        limit: 25,
      });
      setData(res);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить журнал уведомлений'));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [appliedUserId, appliedType, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyFilters = () => {
    setAppliedUserId(userId.trim());
    setAppliedType(type.trim());
    setPage(1);
  };

  return (
    <div>
      <SectionHeader
        title="🔔 Уведомления"
        loading={loading}
        onRefresh={() => void load()}
        description="Журнал системных уведомлений Balloo: какие уведомления и кому отправлены."
      />

      {error && (
        <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>⚠ {error}</div>
      )}

      <div
        className="card"
        style={{
          padding: 16,
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-input"
            value={userId}
            placeholder="ID пользователя"
            onChange={(e) => setUserId(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyFilters();
            }}
            style={{ minWidth: 200 }}
          />
          <input
            className="form-input"
            value={type}
            placeholder="Тип уведомления"
            onChange={(e) => setType(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') applyFilters();
            }}
            style={{ minWidth: 180 }}
          />
          <button className="btn btn--secondary btn--sm" onClick={applyFilters}>
            Показать
          </button>
          {(appliedUserId || appliedType) && (
            <button
              className="btn btn--tertiary btn--sm"
              onClick={() => {
                setUserId('');
                setType('');
                setAppliedUserId('');
                setAppliedType('');
                setPage(1);
              }}
            >
              Сбросить
            </button>
          )}
        </div>
      </div>

      <TableBlock
        loading={loading}
        empty={!data || data.notifications.length === 0}
        emptyText="Уведомлений нет"
      >
        <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
          Журнал {data && data.pagination.total > 0 && (
            <span style={{ color: 'var(--text-muted)' }}>— {data.pagination.total}</span>
          )}
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Пользователь</th>
              <th>Тип</th>
              <th>Текст</th>
              <th>Прочитано</th>
              <th>Когда</th>
            </tr>
          </thead>
          <tbody>
            {data?.notifications.map((n) => (
              <tr key={n.id}>
                <td>{userLabel(n.user)}</td>
                <td style={{ color: 'var(--text-muted)' }}>{n.type}</td>
                <td style={{ maxWidth: 420, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {n.preview}
                </td>
                <td>{n.isRead ? '✓' : '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(n.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && (
          <Pagination
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            loading={loading}
            onChange={setPage}
          />
        )}
      </TableBlock>
    </div>
  );
}