// FeatureFlagsScreen — управление feature flags в админ-панели.
// Тик. 1797932025: переписан под реальную модель FeatureFlag (id, name,
// enabled, targetVersion?, description?, createdAt, updatedAt). Мок-категории
// (`category`) удалены — в БД такого поля нет; description/targetVersion
// nullable; даты — unix seconds. Ошибки API показываются (ApiErrorState).

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { ApiErrorState } from '../components/ApiErrorState';
import {
  SectionHeader,
  TableBlock,
  TableTitle,
  MetricCard,
  MetricsGrid,
  formatDate,
  StatusChip,
} from './adminSectionsShared';

interface FeatureFlagRow {
  id: string;
  name: string;
  description?: string | null;
  enabled: boolean;
  targetVersion?: string | null;
  createdAt?: number | string;
  updatedAt?: number | string;
}
export function FeatureFlagsScreen() {
  const [flags, setFlags] = useState<FeatureFlagRow[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<FeatureFlagRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Тик. 1797932025: сервер отдаёт { flags: [...] } (listFeatureFlags).
      const res: any = await api.getFeatureFlags();
      setFlags(Array.isArray(res) ? res : res?.flags || []);
    } catch (e: any) {
      setFlags([]);
      setError(e?.message || 'Не удалось загрузить feature flags.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const enabledCount = flags.filter((f) => f.enabled).length;
  const disabledCount = flags.length - enabledCount;

  const filtered = flags.filter((f) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      f.name.toLowerCase().includes(q) ||
      (f.description || '').toLowerCase().includes(q)
    );
  });

  const confirmToggle = async () => {
    if (!confirm) return;
    setProcessing(true);
    setActionError(null);
    try {
      await api.toggleFeatureFlag(confirm.id);
      setFlags((prev) =>
        prev.map((f) =>
          f.id === confirm.id ? { ...f, enabled: !f.enabled } : f
        )
      );
      setConfirm(null);
    } catch (e: any) {
      setActionError(e?.message || 'Не удалось переключить флаг.');
    } finally {
      setProcessing(false);
    }
  };

  if (error) return <ApiErrorState message={error} onRetry={load} />;

  return (
    <div className="admin-page">
      <SectionHeader
        title="🎛️ Feature Flags"
        description="Управление флагами функций. Включённые флаги активны для всех пользователей."
        loading={loading}
        onRefresh={load}
      />

      <MetricsGrid>
        <MetricCard value={enabledCount} label="Включено" color="var(--accent)" />
        <MetricCard value={disabledCount} label="Отключено" color="var(--text-muted)" />
        <MetricCard value={flags.length} label="Всего" color="var(--info)" />
      </MetricsGrid>

      <div className="admin-filter-bar">
        <div className="admin-filter-row">
          <input
            type="text"
            placeholder="Поиск по названию или описанию..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: '1 1 250px',
              padding: '8px 14px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: 6,
              color: 'var(--text-primary)',
              fontSize: 13,
              outline: 'none',
            }}
          />
        </div>
      </div>

      {actionError && (
        <div className="admin-error" role="alert" style={{ marginBottom: 12 }}>
          ⚠ {actionError}
        </div>
      )}

      <TableBlock loading={loading} empty={filtered.length === 0} emptyText="Флагов не найдено">
        <TableTitle label="Флаги" total={filtered.length} />
        <table className="table">
          <thead>
            <tr>
              <th>Название</th>
              <th>Описание</th>
              <th>Версия</th>
              <th>Обновлён</th>
              <th>Статус</th>
              <th>Переключить</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((flag) => (
              <tr key={flag.id}>
                <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{flag.name}</td>
                <td>{flag.description || '—'}</td>
                <td>{flag.targetVersion || 'все'}</td>
                <td>{formatDate(flag.updatedAt)}</td>
                <td>
                  <StatusChip tone={flag.enabled ? 'accent' : 'danger'}>
                    {flag.enabled ? 'ВКЛ' : 'ВЫКЛ'}
                  </StatusChip>
                </td>
                <td>
                  <button
                    type="button"
                    className={`btn btn--${flag.enabled ? 'danger' : 'primary'} btn--sm`}
                    onClick={() => {
                      setActionError(null);
                      setConfirm(flag);
                    }}
                  >
                    {flag.enabled ? 'Отключить' : 'Включить'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBlock>

      {confirm && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
          onClick={() => !processing && setConfirm(null)}
        >
          <div
            className="card"
            style={{ padding: 24, minWidth: 360, maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 12 }}>
              {confirm.enabled ? 'Отключить флаг?' : 'Включить флаг?'}
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 20 }}>
              {confirm.enabled
                ? 'Этот флаг будет отключён. Функция станет недоступна для пользователей.'
                : 'Этот флаг будет активен для всех пользователей. Убедитесь, что функция протестирована.'}
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn btn--tertiary btn--sm"
                disabled={processing}
                onClick={() => setConfirm(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className={`btn btn--${confirm.enabled ? 'danger' : 'primary'} btn--sm`}
                disabled={processing}
                onClick={confirmToggle}
              >
                {processing ? 'Сохранение…' : confirm.enabled ? 'Отключить' : 'Включить'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
