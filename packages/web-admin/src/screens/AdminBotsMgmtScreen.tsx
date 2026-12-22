// AdminBotsMgmtScreen — управление ботами (тик. 1797932025).
// Реальные данные из GET /api/bots (authRequired); мок-список удалён.
// Изменение (создание/удаление бота) не включено: по правилу владельца
// «по изменяемости — спросить», серверные POST/DELETE есть, но решение за
// владельцем (см. тикет).

import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { SectionHeader, TableBlock, TableTitle, formatDate } from './adminSectionsShared';
import { ApiErrorState } from '../components/ApiErrorState';

interface BotRow {
  id: string;
  name: string;
  description?: string | null;
  isPublic: boolean;
  createdAt: number | string;
}

export function AdminBotsMgmtScreen() {
  const [bots, setBots] = useState<BotRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get<any>('/api/bots');
      setBots(Array.isArray(res) ? res : res?.bots || []);
    } catch (e: any) {
      setBots([]);
      setError(e?.message || 'Не удалось загрузить ботов.');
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
        title="🤖 Боты"
        description="Зарегистрированные боты платформы."
        loading={loading}
        onRefresh={load}
      />
      <TableBlock loading={loading} empty={bots.length === 0} emptyText="Ботов пока нет">
        <TableTitle label="Боты" total={bots.length} />
        <table className="table">
          <thead>
            <tr>
              <th>Название</th>
              <th>Описание</th>
              <th>Публичный</th>
              <th>Создан</th>
            </tr>
          </thead>
          <tbody>
            {bots.map((bot) => (
              <tr key={bot.id}>
                <td>{bot.name}</td>
                <td>{bot.description || '—'}</td>
                <td>{bot.isPublic ? 'Да' : 'Нет'}</td>
                <td>{formatDate(bot.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBlock>
    </div>
  );
}
