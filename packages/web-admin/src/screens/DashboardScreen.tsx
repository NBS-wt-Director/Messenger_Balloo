// DashboardScreen — главная страница админ-панели
// Тик. 1797932025: только реальные данные (GET /api/admin/metrics + жалобы +
// аудит-лог). Мок-фолбэки (12345/1023/45678, фейковые алерты и жалобы) удалены
// по правилу владельца: выдуманные данные не показываем; при ошибке — сообщение
// и «Повторить». Графики роста/сообщений и «топ каналов» убраны — для них нет
// серверного API (заглушка «Позже» вынесена в разделы).

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { StatCard } from '@/components/admin/StatCard';
import { QuickActions } from '@/components/admin/QuickActions';
import { ApiErrorState } from '../components/ApiErrorState';

interface DashboardSummary {
  totalUsers: number;
  activeUsers: number;
  totalChats: number;
  totalMessages: number;
  totalReports: number;
  openReports: number;
  totalBans: number;
  activeBans: number;
}

interface DashboardReportRow {
  id: string;
  reason: string;
  status: string;
  targetId: string;
  createdAt: number | string;
}

interface DashboardLogRow {
  id: string;
  action: string;
  target: string;
  details: string;
  createdAt: number | string;
  admin?: { username?: string | null; email?: string | null };
}

const STATUS_LABELS: Record<string, string> = {
  open: 'Открыта',
  reviewing: 'В работе',
  resolved: 'Решена',
  dismissed: 'Отклонена',
};

const fmtDate = (ts: number | string): string => {
  const n = typeof ts === 'string' ? Number(ts) : ts;
  if (!Number.isFinite(n) || n <= 0) return '—';
  return new Date(n * 1000).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export function DashboardScreen() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [reports, setReports] = useState<DashboardReportRow[]>([]);
  const [logs, setLogs] = useState<DashboardLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Тик. 1797932025: сервер /api/admin/metrics отдаёт { summary, recentMetrics }.
      const metricsRes: any = await api.getMetrics();
      setSummary(metricsRes?.summary ?? null);

      const reportsRes: any = await api.getReports('open').catch(() => null);
      setReports(Array.isArray(reportsRes) ? reportsRes : reportsRes?.reports || []);

      const logsRes: any = await api.getAuditLogs({ limit: 8 }).catch(() => null);
      setLogs(Array.isArray(logsRes) ? logsRes : logsRes?.logs || []);
    } catch (err: any) {
      setSummary(null);
      setReports([]);
      setLogs([]);
      setError(err?.message || 'Не удалось загрузить данные дашборда.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const quickActions = [
    {
      id: 'view-users',
      label: 'Пользователи',
      icon: '👤',
      variant: 'primary' as const,
      onClick: () => navigate('/users'),
    },
    {
      id: 'view-reports',
      label: 'Жалобы',
      icon: '🚩',
      variant: 'warning' as const,
      onClick: () => navigate('/reports'),
    },
    {
      id: 'view-chats',
      label: 'Чаты и сообщения',
      icon: '💬',
      variant: 'info' as const,
      onClick: () => navigate('/chats'),
    },
    {
      id: 'view-metrics',
      label: 'Метрики',
      icon: '📈',
      variant: 'danger' as const,
      onClick: () => navigate('/analytics'),
    },
  ];

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '60vh' }}>
        <div className="spinner" />
      </div>
    );
  }

  if (error) {
    return <ApiErrorState message={error} onRetry={load} />;
  }

  return (
    <div className="page-container fade-in">
      <h1
        style={{
          fontSize: 28,
          fontWeight: 800,
          color: 'var(--text-primary)',
          marginBottom: 24,
        }}
      >
        Дашборд
      </h1>

      {/* KPI — только реальные значения из /api/admin/metrics */}
      <div
        style={{
          display: 'flex',
          gap: 16,
          flexWrap: 'wrap',
          marginBottom: 24,
        }}
      >
        <StatCard label="Пользователей" value={summary?.totalUsers ?? 0} color="var(--accent)" />
        <StatCard label="Активных" value={summary?.activeUsers ?? 0} color="var(--info)" />
        <StatCard label="Чатов" value={summary?.totalChats ?? 0} color="var(--info)" />
        <StatCard label="Сообщений" value={summary?.totalMessages ?? 0} color="var(--warning)" />
        <StatCard
          label="Открытых жалоб"
          value={summary?.openReports ?? 0}
          color="var(--danger)"
        />
        <StatCard label="Активных банов" value={summary?.activeBans ?? 0} color="var(--danger)" />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 16,
          marginBottom: 24,
        }}
      >
        {/* Быстрые действия */}
        <QuickActions actions={quickActions} />

        {/* Последние действия админов */}
        <div className="card" style={{ padding: 20 }}>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 16 }}>
            Последние действия
          </h3>
          {logs.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Действий пока нет</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {logs.map((log) => (
                <div
                  key={log.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    fontSize: 13,
                    paddingBottom: 6,
                    borderBottom: '1px solid var(--border-color)',
                  }}
                >
                  <span style={{ color: 'var(--text-primary)' }}>{log.action}</span>
                  <span style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {fmtDate(log.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Последние жалобы */}
      <div className="card" style={{ padding: 20 }}>
        <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 16 }}>
          Последние жалобы
        </h3>
        {reports.length === 0 ? (
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Открытых жалоб нет</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left', padding: '8px 12px', color: 'var(--text-muted)', fontWeight: 500, borderBottom: '1px solid var(--border-color)', fontSize: 12 }}>
                    Цель
                  </th>
                  <th style={{ textAlign: 'left', padding: '8px 12px', color: 'var(--text-muted)', fontWeight: 500, borderBottom: '1px solid var(--border-color)', fontSize: 12 }}>
                    Причина
                  </th>
                  <th style={{ textAlign: 'left', padding: '8px 12px', color: 'var(--text-muted)', fontWeight: 500, borderBottom: '1px solid var(--border-color)', fontSize: 12 }}>
                    Статус
                  </th>
                  <th style={{ textAlign: 'right', padding: '8px 12px', color: 'var(--text-muted)', fontWeight: 500, borderBottom: '1px solid var(--border-color)', fontSize: 12 }}>
                    Действия
                  </th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report.id}>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-color)', color: 'var(--text-primary)' }}>
                      {report.targetId || '—'}
                    </td>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                      {report.reason}
                    </td>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-color)' }}>
                      {STATUS_LABELS[report.status] || report.status}
                    </td>
                    <td style={{ padding: '10px 12px', borderBottom: '1px solid var(--border-color)', textAlign: 'right' }}>
                      <button
                        onClick={() => navigate('/reports')}
                        className="btn btn--tertiary btn--sm"
                      >
                        Рассмотреть
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
