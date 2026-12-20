// InvitesScreen — раздел «Приглашения» в админке (тик. 1797603520 п.5).
//
// Invite-ссылки: чат, создатель, использования/принятия, срок, статус.
// Право: invites.read (тик. 1797603512).

import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminInvitesResponse } from '../api';
import {
  errorMessage,
  formatDate,
  userLabel,
  Pagination,
  SectionHeader,
  TableBlock,
} from './adminSectionsShared';

const STATUS_LABELS: Record<string, string> = {
  pending: 'Активна',
  accepted: 'Принята',
  expired: 'Истекла',
};

const STATUS_FILTERS = [
  { value: '', label: 'Все статусы' },
  { value: 'pending', label: 'Активные' },
  { value: 'accepted', label: 'Принятые' },
  { value: 'expired', label: 'Истёкшие' },
];

export function InvitesScreen() {
  const [data, setData] = useState<AdminInvitesResponse | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await adminApi.listInvites({
        status: status || undefined,
        page,
        limit: 25,
      });
      setData(res);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить приглашения'));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div>
      <SectionHeader
        title="🔗 Приглашения"
        loading={loading}
        onRefresh={() => void load()}
        description="Invite-ссылки в чаты и группы: кто создал, сколько раз использована, сколько принявших."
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
          <select
            className="form-input"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            {STATUS_FILTERS.map((s) => (
              <option key={s.value || 'all'} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <TableBlock
        loading={loading}
        empty={!data || data.invites.length === 0}
        emptyText="Приглашений нет"
      >
        <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
          Ссылки {data && data.pagination.total > 0 && (
            <span style={{ color: 'var(--text-muted)' }}>— {data.pagination.total}</span>
          )}
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Код</th>
              <th>Чат</th>
              <th>Создатель</th>
              <th>Использований</th>
              <th>Принявших</th>
              <th>Истекает</th>
              <th>Статус</th>
              <th>Создана</th>
            </tr>
          </thead>
          <tbody>
            {data?.invites.map((invite) => (
              <tr key={invite.id}>
                <td style={{ fontFamily: 'monospace' }}>{invite.code}</td>
                <td>{invite.chat?.name || invite.chat?.type || invite.chat?.id}</td>
                <td>{userLabel(invite.creator)}</td>
                <td>
                  {invite.usedCount}
                  {invite.maxUses !== null && ` / ${invite.maxUses}`}
                </td>
                <td>{invite.acceptancesCount}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  {invite.expiresAt ? formatDate(invite.expiresAt) : 'Бессрочная'}
                </td>
                <td>
                  <span
                    className="chip"
                    style={{
                      color:
                        invite.status === 'pending'
                          ? 'var(--accent)'
                          : invite.status === 'expired'
                            ? 'var(--text-muted)'
                            : 'var(--info)',
                    }}
                  >
                    {STATUS_LABELS[invite.status] ?? invite.status}
                  </span>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(invite.createdAt)}</td>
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