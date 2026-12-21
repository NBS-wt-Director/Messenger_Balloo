// AnalyticsScreen — экран «Метрики» (D-1, тик. 1797603518).
//
// Форма (решение записано в тикет): собственный экран с ключевыми метриками
// из реального GET /api/admin/metrics + плитки-ссылки на Prometheus/Grafana
// (URL из переменных сборки VITE_PROMETHEUS_URL / VITE_GRAFANA_URL).
// iframe Grafana отклонён: требует собственной авторизации и на MVP1 хрупок;
// «голые» ссылки без реальных метрик — неинформативны.
//
// Право: только superadmin (меню скрыто, экран показывает состояние отказа).
// Моки/фейковые данные удалены (тик. 1797603519 — правило «моки скрыты»).

import { useCallback, useEffect, useState } from 'react';
import { adminApi, AdminApiError, type AdminMetricsResponse } from '../api';
import { useSessionStore } from '../sessionStore';
import {
  ErrorBanner,
  MetricCard,
  MetricsGrid,
  SectionHeader,
  TableBlock,
  TableTitle,
  formatDate,
} from './adminSectionsShared';

/** Плитки мониторинга: URL задаются на сборке (docker/prod .env → VITE_*). */
const MONITORING_LINKS = [
  {
    key: 'prometheus',
    label: 'Prometheus',
    hint: 'сырые метрики и запросы PromQL',
    url: import.meta.env.VITE_PROMETHEUS_URL as string | undefined,
  },
  {
    key: 'grafana',
    label: 'Grafana',
    hint: 'дашборды и алерты',
    url: import.meta.env.VITE_GRAFANA_URL as string | undefined,
  },
] as const;

function fmt(n: number | undefined | null): string {
  return typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('ru-RU') : '—';
}

export function AnalyticsScreen() {
  const user = useSessionStore((s) => s.user);
  const [metrics, setMetrics] = useState<AdminMetricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isSuperadmin = user?.role === 'superadmin';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.getMetrics();
      setMetrics(data);
    } catch (e) {
      setError(
        e instanceof AdminApiError && e.status === 403
          ? 'Нет доступа к метрикам (требуется superadmin).'
          : 'Не удалось загрузить метрики. Попробуйте ещё раз.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isSuperadmin) load();
    else setLoading(false);
  }, [isSuperadmin, load]);

  // Право: только superadmin (подзадача 2 тикета).
  if (!isSuperadmin) {
    return (
      <div>
        <SectionHeader
          title="📈 Метрики"
          loading={false}
          onRefresh={() => {}}
          description="Экран доступен только суперадминистратору."
        />
        <ErrorBanner block message="Нет доступа к метрикам (требуется superadmin)." />
      </div>
    );
  }

  const s = metrics?.summary;

  return (
    <div>
      <SectionHeader
        title="📈 Метрики"
        loading={loading}
        onRefresh={() => void load()}
        description="Ключевые метрики Balloo из GET /api/admin/metrics и переходы в Prometheus/Grafana."
      />

      <ErrorBanner message={error} />

      {loading && !metrics && (
        <TableBlock loading empty={false} emptyText="">
          <span />
        </TableBlock>
      )}

      {s && (
        <>
          {/* Ключевые метрики из GET /api/admin/metrics */}
          <MetricsGrid>
            <MetricCard
              value={fmt(s.totalUsers)}
              label="Пользователей всего"
              hint={s ? `активных: ${fmt(s.activeUsers)}` : undefined}
            />
            <MetricCard value={fmt(s.totalChats)} label="Чатов всего" />
            <MetricCard value={fmt(s.totalMessages)} label="Сообщений всего" />
            <MetricCard
              value={fmt(s.totalReports)}
              label="Жалоб всего"
              color={s.openReports > 0 ? 'var(--warning)' : undefined}
              hint={s ? `открытых: ${fmt(s.openReports)}` : undefined}
            />
            <MetricCard
              value={fmt(s.totalBans)}
              label="Банов всего"
              hint={s ? `активных: ${fmt(s.activeBans)}` : undefined}
            />
          </MetricsGrid>

          {/* Плитки мониторинга (Prometheus / Grafana) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16, marginBottom: 20 }}>
            {MONITORING_LINKS.map((m) => (
              <div key={m.key} className="admin-card">
                <div className="card__title" style={{ marginBottom: 6 }}>{m.label}</div>
                <div className="admin-metric-label" style={{ marginBottom: 12 }}>{m.hint}</div>
                {m.url ? (
                  <a className="btn btn--secondary btn--sm" href={m.url} target="_blank" rel="noreferrer">
                    Открыть {m.label} ↗
                  </a>
                ) : (
                  <span className="admin-metric-label">
                    Не настроен — задайте <code>VITE_{m.label.toUpperCase()}_URL</code> на сборке.
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Последние записи ServiceMetric (сырые метрики сервиса) */}
          <TableBlock
            loading={loading}
            empty={metrics.recentMetrics.length === 0}
            emptyText="Метрик сервиса пока нет"
          >
            <TableTitle label="Последние метрики сервиса" />
            <table className="table">
              <thead>
                <tr>
                  <th>Метрика</th>
                  <th>Значение</th>
                  <th>Время</th>
                </tr>
              </thead>
              <tbody>
                {metrics.recentMetrics.slice(0, 10).map((m) => (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>{fmt(m.value)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {Number(m.timestamp) > 0 ? formatDate(Number(m.timestamp)) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableBlock>
        </>
      )}
    </div>
  );
}