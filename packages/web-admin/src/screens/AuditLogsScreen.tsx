// AuditLogsScreen — таблица логов действий администраторов.
// Тик. 1797932025: переписан под реальный ответ listAuditLogs — admin
// { id, email, username }, details nullable, дата — createdAt (unix seconds).
// Прежние поля admin.name/avatar, timestamp, несуществующий details.toLowerCase
// падали на реальных данных (TypeError → белый экран).

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { ApiErrorState } from '../components/ApiErrorState';
import {
  SectionHeader,
  TableBlock,
  TableTitle,
  Pagination,
  formatDate,
  StatusChip,
  type ChipTone,
} from './adminSectionsShared';

interface AuditLogRow {
  id: string;
  adminId?: string;
  admin?: { id?: string; email?: string | null; username?: string | null } | null;
  action: string;
  target?: string | null;
  details?: string | null;
  ip?: string | null;
  createdAt?: number | string;
}

const ACTION_LABELS: Record<string, string> = {
  ban_user: '🚫 Бан пользователя',
  unban_user: '✅ Снятие бана',
  delete_user: '🗑 Удаление пользователя',
  update_user: '✏️ Обновление пользователя',
  delete_post: '🗑 Удаление поста',
  approve_post: '✅ Одобрение поста',
  create_announcement: '📢 Создание объявления',
  toggle_feature_flag: '🏁 Feature flag',
  resolve_report: '📋 Решение жалобы',
  publish_version: '🚀 Публикация версии',
  upload_file: '📎 Загрузка файла',
  suspend_user: '⏸ Временная блокировка',
  promote_user: '⭐ Повышение роли',
};

const ACTION_TONES: Record<string, ChipTone> = {
  ban_user: 'danger',
  unban_user: 'accent',
  delete_user: 'danger',
  update_user: 'info',
  delete_post: 'danger',
  approve_post: 'accent',
  create_announcement: 'warning',
  toggle_feature_flag: 'info',
  resolve_report: 'accent',
  publish_version: 'accent',
  upload_file: 'info',
  suspend_user: 'warning',
  promote_user: 'accent',
};

const adminName = (log: AuditLogRow): string =>
  log.admin?.username || log.admin?.email || log.adminId || '—';

export function AuditLogsScreen() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterAction, setFilterAction] = useState<string>('all');
  const [filterAdmin, setFilterAdmin] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Тик. 1797932025: сервер отдаёт { logs, pagination } (listAuditLogs).
      const res: any = await api.getAuditLogs({ limit: 100 });
      setLogs(Array.isArray(res) ? res : res?.logs || []);
    } catch (e: any) {
      setLogs([]);
      setError(e?.message || 'Не удалось загрузить журнал действий.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Extract unique admins
  const admins = Array.from(new Set(logs.map(adminName)));

  // Filter
  const filtered = logs.filter((log) => {
    if (filterAction !== 'all' && log.action !== filterAction) return false;
    if (filterAdmin !== 'all' && adminName(log) !== filterAdmin) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return (
        adminName(log).toLowerCase().includes(q) ||
        (log.target || '').toLowerCase().includes(q) ||
        (log.details || '').toLowerCase().includes(q) ||
        (log.ip || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filtered.length / itemsPerPage));
  const paginated = filtered.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  if (error) return <ApiErrorState message={error} onRetry={load} />;

  return (
    <div className="admin-page">
      <SectionHeader
        title="📋 Логи действий"
        description="Журнал всех действий администраторов системы"
        loading={loading}
        onRefresh={load}
      />

      <div className="admin-filter-bar">
        <div className="admin-filter-row">
          <input
            type="text"
            placeholder="🔍 Поиск по логу..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              flex: '1 1 220px',
              padding: '8px 12px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 6,
              color: 'var(--text-primary)',
              fontSize: 13,
            }}
          />
          <select
            value={filterAction}
            onChange={(e) => {
              setFilterAction(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '8px 12px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 6,
              color: 'var(--text-primary)',
              fontSize: 13,
            }}
          >
            <option value="all">Все действия</option>
            {Array.from(new Set(logs.map((l) => l.action))).map((key) => (
              <option key={key} value={key}>
                {ACTION_LABELS[key] || key}
              </option>
            ))}
          </select>
          <select
            value={filterAdmin}
            onChange={(e) => {
              setFilterAdmin(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              padding: '8px 12px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 6,
              color: 'var(--text-primary)',
              fontSize: 13,
            }}
          >
            <option value="all">Все администраторы</option>
            {admins.map((admin) => (
              <option key={admin} value={admin}>
                {admin}
              </option>
            ))}
          </select>
        </div>
      </div>

      <TableBlock loading={loading} empty={filtered.length === 0} emptyText="Записей нет">
        <TableTitle label="Журнал" total={filtered.length} />
        <table className="table">
          <thead>
            <tr>
              <th>Администратор</th>
              <th>Действие</th>
              <th>Цель</th>
              <th>Детали</th>
              <th>IP</th>
              <th>Время</th>
            </tr>
          </thead>
          <tbody>
            {paginated.map((log) => (
              <tr key={log.id}>
                <td>{adminName(log)}</td>
                <td>
                  <StatusChip tone={ACTION_TONES[log.action] ?? 'muted'}>
                    {ACTION_LABELS[log.action] || log.action}
                  </StatusChip>
                </td>
                <td>{log.target || '—'}</td>
                <td style={{ maxWidth: 320, wordBreak: 'break-word' }}>{log.details || '—'}</td>
                <td>{log.ip || '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(log.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBlock>

      <Pagination
        page={currentPage}
        totalPages={totalPages}
        loading={loading}
        onChange={setCurrentPage}
      />
    </div>
  );
}
