// DevicesScreen — раздел «Устройства» в админке (тик. 1797603520 п.6).
//
// Устройства пользователей: тип, платформа, последний IP и активность.
// Право: devices.read (тик. 1797603512).

import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminDevicesResponse } from '../api';
import {
  errorMessage,
  formatDate,
  userLabel,
  Pagination,
  SectionHeader,
  TableBlock,
} from './adminSectionsShared';

const TYPE_LABELS: Record<string, string> = {
  web: '🌐 Web',
  desktop: '🖥 Десктоп',
  android: '📱 Android',
  ios: '📱 iOS',
};

export function DevicesScreen() {
  const [data, setData] = useState<AdminDevicesResponse | null>(null);
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState('');
  const [appliedUserId, setAppliedUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await adminApi.listDevices({
        userId: appliedUserId || undefined,
        page,
        limit: 25,
      });
      setData(res);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить устройства'));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [appliedUserId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <SectionHeader
        title="📱 Устройства"
        loading={loading}
        onRefresh={() => void load()}
        description="Устройства и сессии пользователей: платформа, последний IP и время активности."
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
              if (e.key === 'Enter') {
                setAppliedUserId(userId.trim());
                setPage(1);
              }
            }}
            style={{ minWidth: 220 }}
          />
          <button
            className="btn btn--secondary btn--sm"
            onClick={() => {
              setAppliedUserId(userId.trim());
              setPage(1);
            }}
          >
            Показать пользователя
          </button>
          {appliedUserId && (
            <button
              className="btn btn--tertiary btn--sm"
              onClick={() => {
                setUserId('');
                setAppliedUserId('');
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
        empty={!data || data.devices.length === 0}
        emptyText="Устройств нет"
      >
        <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
          Устройства {data && data.pagination.total > 0 && (
            <span style={{ color: 'var(--text-muted)' }}>— {data.pagination.total}</span>
          )}
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Пользователь</th>
              <th>Тип</th>
              <th>Название</th>
              <th>Платформа</th>
              <th>Последний IP</th>
              <th>Активность</th>
            </tr>
          </thead>
          <tbody>
            {data?.devices.map((device) => (
              <tr key={device.id}>
                <td>{userLabel(device.user)}</td>
                <td>{TYPE_LABELS[device.type] ?? device.type}</td>
                <td>{device.name ?? '—'}</td>
                <td style={{ color: 'var(--text-muted)' }}>{device.platform ?? '—'}</td>
                <td style={{ fontFamily: 'monospace' }}>{device.lastIp ?? '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(device.lastActive)}</td>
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