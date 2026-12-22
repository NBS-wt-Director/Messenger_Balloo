// AdminGroupsMgmtScreen — заявки СМИ в группы (тик. 1797932025).
// Реальные данные из GET /api/admin/groups/media-requests; мок-список удалён.
// Модерация (PUT) не включена: по правилу владельца «по изменяемости — спросить».

import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { SectionHeader, TableBlock, TableTitle, formatDate } from './adminSectionsShared';
import { ApiErrorState } from '../components/ApiErrorState';

interface MediaRequestRow {
  id: string;
  status: string;
  reviewComment?: string | null;
  createdAt: number | string;
}

export function AdminGroupsMgmtScreen() {
  const [requests, setRequests] = useState<MediaRequestRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<any>('/api/admin/groups/media-requests');
      setRequests(Array.isArray(res) ? res : res?.requests || []);
      setTotal(res?.total ?? 0);
    } catch (e: any) {
      setRequests([]);
      setError(e?.message || 'Не удалось загрузить заявки.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (error) return <ApiErrorState message={error} onRetry={load} />;

  return (
    <div className="admin-page">
      <SectionHeader
        title="👥 Группы: заявки СМИ"
        description="Очередь заявок на медиа-размещение в группах."
        loading={loading}
        onRefresh={load}
      />
      <TableBlock loading={loading} empty={requests.length === 0} emptyText="Заявок нет">
        <TableTitle label="Заявки" total={total} />
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Статус</th>
              <th>Комментарий</th>
              <th>Создана</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td>
                <td>{r.status}</td>
                <td>{r.reviewComment || '—'}</td>
                <td>{formatDate(r.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBlock>
    </div>
  );
}
