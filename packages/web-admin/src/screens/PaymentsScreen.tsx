// PaymentsScreen — раздел «Платежи и баллы» в админке (тик. 1797603520 п.4).
//
// Донаты (таблица donations) + агрегаты по статусам + топ-10 балансов баллов.
// Отдельной таблицы транзакций баллов в MVP1 нет — «баллы» = user.balancePoints.
// Право: payments.read (тик. 1797603512).

import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminPaymentsResponse } from '../api';
import {
  errorMessage,
  formatDate,
  formatMoney,
  userLabel,
  MetricCard,
  Pagination,
  SectionHeader,
  TableBlock,
} from './adminSectionsShared';

const STATUS_LABELS: Record<string, string> = {
  pending: 'Ожидает',
  manual_pending: 'Ожидает подтверждения',
  yookassa_pending: 'Ожидает (ЮKassa)',
  completed: 'Завершён',
  failed: 'Ошибка',
  refunded: 'Возврат',
};

const STATUS_FILTERS = [
  { value: '', label: 'Все статусы' },
  { value: 'completed', label: 'Завершённые' },
  { value: 'pending', label: 'Ожидающие' },
  { value: 'manual_pending', label: 'Ручные ожидания' },
  { value: 'yookassa_pending', label: 'ЮKassa ожидания' },
  { value: 'failed', label: 'С ошибкой' },
  { value: 'refunded', label: 'Возвраты' },
];

export function PaymentsScreen() {
  const [data, setData] = useState<AdminPaymentsResponse | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await adminApi.listPayments({
        status: status || undefined,
        page,
        limit: 25,
      });
      setData(res);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить платежи'));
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
        title="💳 Платежи и баллы"
        loading={loading}
        onRefresh={() => void load()}
        description="Донаты Balloo и балансы баллов пользователей. Суммы — в минимальных единицах валюты."
      />

      {error && (
        <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>⚠ {error}</div>
      )}

      {data && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 20 }}>
          <MetricCard value={data.summary.completedCount} label="Завершённых донатов" color="var(--accent)" />
          <MetricCard value={formatMoney(data.summary.completedAmount)} label="Сумма завершённых" />
          <MetricCard
            value={Object.entries(data.summary.byStatus)
              .map(([s, n]) => `${STATUS_LABELS[s] ?? s}: ${n}`)
              .join(' · ') || '—'}
            label="По статусам"
          />
        </div>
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

      <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div style={{ flex: '2 1 480px', minWidth: 0 }}>
          <TableBlock
            loading={loading}
            empty={!data || data.donations.length === 0}
            emptyText="Платежей за выбранный фильтр нет"
          >
            <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
              Донаты {data && data.pagination.total > 0 && (
                <span style={{ color: 'var(--text-muted)' }}>— {data.pagination.total}</span>
              )}
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Пользователь</th>
                  <th>Сумма</th>
                  <th>Статус</th>
                  <th>Провайдер</th>
                  <th>Уровень</th>
                  <th>Когда</th>
                </tr>
              </thead>
              <tbody>
                {data?.donations.map((d) => (
                  <tr key={d.id}>
                    <td>{userLabel(d.user)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatMoney(d.amount, d.currency)}</td>
                    <td>
                      <span
                        className="chip"
                        style={{
                          color: d.status === 'completed' ? 'var(--accent)' : d.status === 'failed' ? 'var(--danger)' : 'var(--text-muted)',
                        }}
                      >
                        {STATUS_LABELS[d.status] ?? d.status}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-muted)' }}>{d.provider}</td>
                    <td>{d.tier?.name ?? '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{formatDate(d.createdAt)}</td>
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

        <div style={{ flex: '1 1 260px', minWidth: 0 }}>
          <TableBlock loading={loading} empty={!data || data.topBalances.length === 0} emptyText="Баллов пока нет">
            <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
              Топ балансов баллов
            </div>
            <table className="table">
              <thead>
                <tr>
                  <th>Пользователь</th>
                  <th>Баллы</th>
                </tr>
              </thead>
              <tbody>
                {data?.topBalances.map((u) => (
                  <tr key={u.id}>
                    <td>{userLabel(u)}</td>
                    <td style={{ fontWeight: 700 }}>{u.balancePoints}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableBlock>
        </div>
      </div>
    </div>
  );
}