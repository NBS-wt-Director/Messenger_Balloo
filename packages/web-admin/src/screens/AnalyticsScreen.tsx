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
      <div className="page-container fade-in">
        <div className="card" style={{ padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>📈 Метрики</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
            Экран доступен только суперадминистратору.
          </p>
        </div>
      </div>
    );
  }

  const s = metrics?.summary;

  const cards: { label: string; value: string; sub?: string }[] = [
    { label: 'Пользователей всего', value: fmt(s?.totalUsers), sub: s ? `активных: ${fmt(s.activeUsers)}` : undefined },
    { label: 'Чатов всего', value: fmt(s?.totalChats) },
    { label: 'Сообщений всего', value: fmt(s?.totalMessages) },
    { label: 'Жалоб всего', value: fmt(s?.totalReports), sub: s ? `открытых: ${fmt(s.openReports)}` : undefined },
    { label: 'Банов всего', value: fmt(s?.totalBans), sub: s ? `активных: ${fmt(s.activeBans)}` : undefined },
  ];

  return (
    <div className="page-container fade-in">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
        <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
          📈 Метрики
        </h1>
        <button className="btn btn--secondary btn--sm" onClick={load} disabled={loading}>
          {loading ? 'Загрузка…' : '↻ Обновить'}
        </button>
      </div>

      {error && (
        <div className="card" style={{ padding: 16, marginBottom: 16, color: 'var(--danger)', fontSize: 14 }}>
          {error}
        </div>
      )}

      {loading && !metrics && (
        <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
          Загрузка метрик…
        </div>
      )}

      {s && (
        <>
          {/* Ключевые метрики из GET /api/admin/metrics */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16, marginBottom: 24 }}>
            {cards.map((c) => (
              <div key={c.label} className="card" style={{ padding: 20 }}>
                <div style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 500, marginBottom: 8 }}>{c.label}</div>
                <div style={{ fontSize: 28, fontWeight: 700, color: 'var(--text-primary)' }}>{c.value}</div>
                {c.sub && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>{c.sub}</div>}
              </div>
            ))}
          </div>

          {/* Плитки мониторинга (Prometheus / Grafana) */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16, marginBottom: 24 }}>
            {MONITORING_LINKS.map((m) => (
              <div key={m.key} className="card" style={{ padding: 20 }}>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>{m.label}</div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>{m.hint}</div>
                {m.url ? (
                  <a className="btn btn--secondary btn--sm" href={m.url} target="_blank" rel="noreferrer">
                    Открыть {m.label} ↗
                  </a>
                ) : (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Не настроен — задайте <code>VITE_{m.label.toUpperCase()}_URL</code> на сборке.
                  </span>
                )}
              </div>
            ))}
          </div>

          {/* Последние записи ServiceMetric (сырые метрики сервиса) */}
          {metrics && metrics.recentMetrics.length > 0 && (
            <div className="card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: 14, fontWeight: 600, marginBottom: 12 }}>Последние метрики сервиса</h3>
              <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ color: 'var(--text-muted)', textAlign: 'left' }}>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)' }}>Метрика</th>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)' }}>Значение</th>
                    <th style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)' }}>Время</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.recentMetrics.slice(0, 10).map((m) => (
                    <tr key={m.id}>
                      <td style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)' }}>{m.name}</td>
                      <td style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)' }}>{fmt(m.value)}</td>
                      <td style={{ padding: '6px 8px', borderBottom: '1px solid var(--border-color)' }}>
                        {Number(m.timestamp) > 0
                          ? new Date(Number(m.timestamp) * 1000).toLocaleString('ru-RU')
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}