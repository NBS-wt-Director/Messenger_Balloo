// adminSectionsShared — общие части экранов разделов по порядку ответа 19
// (тик. 1797603520): форматирование, пагинация, каретка метрик.
// Образец — CallsScreen (тик. 1797603516).

import type { ReactNode } from 'react';
import { AdminApiError } from '../api';

export const errorMessage = (e: unknown, fallback: string): string =>
  e instanceof AdminApiError ? e.message : fallback;

/** Unix seconds (BigInt → string на сервере) → «ДД.ММ.ГГ ЧЧ:ММ». */
export function formatDate(ts: string | number | null | undefined): string {
  if (!ts) return '—';
  const n = Number(ts);
  if (!Number.isFinite(n) || n === 0) return '—';
  return new Date(n * 1000).toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** «Иван» / «@ivan» / «—» из ссылки пользователя. */
export function userLabel(u?: { username?: string | null; displayName?: string | null } | null): string {
  if (!u) return '—';
  return u.displayName || (u.username ? `@${u.username}` : '—');
}

/** Копейки → «1 234,56 ₽». */
export function formatMoney(minorUnits: number, currency = 'RUB'): string {
  const value = minorUnits / 100;
  const symbol = currency === 'RUB' ? '₽' : currency;
  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: 2 })} ${symbol}`;
}

interface MetricCardProps {
  value: string | number;
  label: string;
  color?: string;
}

export function MetricCard({ value, label, color }: MetricCardProps) {
  return (
    <div
      className="card"
      style={{
        padding: 14,
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
        minWidth: 150,
        flex: '1 1 150px',
      }}
    >
      <div style={{ fontSize: 22, fontWeight: 700, color: color ?? 'var(--text-primary)' }}>
        {value}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>{label}</div>
    </div>
  );
}

interface PaginationProps {
  page: number;
  totalPages: number;
  loading: boolean;
  onChange: (page: number) => void;
}

export function Pagination({ page, totalPages, loading, onChange }: PaginationProps) {
  if (totalPages <= 1) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 16 }}>
      <button
        className="btn btn--secondary btn--sm"
        disabled={page <= 1 || loading}
        onClick={() => onChange(Math.max(1, page - 1))}
      >
        ← Назад
      </button>
      <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
        Страница {page} из {totalPages}
      </span>
      <button
        className="btn btn--secondary btn--sm"
        disabled={page >= totalPages || loading}
        onClick={() => onChange(Math.min(totalPages, page + 1))}
      >
        Вперёд →
      </button>
    </div>
  );
}

interface SectionHeaderProps {
  title: string;
  loading: boolean;
  onRefresh: () => void;
  description?: string;
}

export function SectionHeader({ title, loading, onRefresh, description }: SectionHeaderProps) {
  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <h1 style={{ fontSize: 20, margin: 0, color: 'var(--text-primary)' }}>{title}</h1>
        <button className="btn btn--tertiary btn--sm" onClick={onRefresh} disabled={loading}>
          ↻ Обновить
        </button>
      </div>
      {description && (
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>{description}</p>
      )}
    </div>
  );
}

interface EmptyStateProps {
  loading: boolean;
  empty: boolean;
  emptyText: string;
  children: ReactNode;
}

/** Таблица-обёртка: спиннер / пустота / контент. */
export function TableBlock({ loading, empty, emptyText, children }: EmptyStateProps) {
  return (
    <div
      className="card"
      style={{
        padding: 16,
        background: 'var(--bg-secondary)',
        border: '1px solid var(--border-color)',
      }}
    >
      {loading ? (
        <div style={{ padding: 24, textAlign: 'center' }}>
          <div className="spinner" />
        </div>
      ) : empty ? (
        <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>{emptyText}</div>
      ) : (
        children
      )}
    </div>
  );
}