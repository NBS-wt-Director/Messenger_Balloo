// adminSectionsShared — общие части экранов разделов по порядку ответа 19
// (тик. 1797603520): форматирование, шапка раздела, панель фильтров,
// состояния (загрузка/пусто/ошибка), метрики, пагинация.
// Образец — CallsScreen (тик. 1797603516).
//
// Тик. 1797841120: единый layout разделов админки — все экраны (в т.ч. новые
// Чаты/Истории/Звонки/Платежи/Приглашения/Устройства/Уведомления/Метрики)
// используют ЭТИ компоненты, а не собственные копии; вёрстка — классы
// `admin.css`/`design-system.css` (инлайн-стилей и hex-палитры нет).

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

/** Тон чипа статуса — модификаторы `.chip--*` из admin.css. */
export type ChipTone = 'accent' | 'danger' | 'info' | 'warning' | 'muted';

interface StatusChipProps {
  tone?: ChipTone;
  children: ReactNode;
}

/** Чип статуса (макет: `.chip chip--danger|warning|info|accent`). */
export function StatusChip({ tone, children }: StatusChipProps) {
  const cls = tone ? `chip chip--${tone}` : 'chip';
  return <span className={cls}>{children}</span>;
}

interface MetricCardProps {
  value: string | number;
  label: string;
  /** Семантический цвет значения: CSS-переменная темы (`var(--accent)` …). */
  color?: string;
  hint?: string;
}

/** Плитка метрики (макет: `.stat-card` / карточки статистики дашборда). */
export function MetricCard({ value, label, color, hint }: MetricCardProps) {
  return (
    <div className="admin-metric-card">
      <div className="admin-metric-value" style={color ? { color } : undefined}>
        {value}
      </div>
      <div className="admin-metric-label">{label}</div>
      {hint && <div className="admin-metric-hint">{hint}</div>}
    </div>
  );
}

/** Сетка плиток метрик. */
export function MetricsGrid({ children }: { children: ReactNode }) {
  return <div className="admin-metrics">{children}</div>;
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
    <div className="admin-pagination">
      <button
        className="btn btn--secondary btn--sm"
        disabled={page <= 1 || loading}
        onClick={() => onChange(Math.max(1, page - 1))}
      >
        ← Назад
      </button>
      <span className="admin-pagination__info">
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

/** Шапка раздела: заголовок (`.admin-page__title`) + «Обновить» + описание. */
export function SectionHeader({ title, loading, onRefresh, description }: SectionHeaderProps) {
  return (
    <div>
      <div className="admin-page__header">
        <h1 className="admin-page__title">{title}</h1>
        <button className="btn btn--tertiary btn--sm" onClick={onRefresh} disabled={loading}>
          ↻ Обновить
        </button>
      </div>
      {description && <p className="admin-page__subtitle">{description}</p>}
    </div>
  );
}

interface FilterBarProps {
  children: ReactNode;
}

/** Панель фильтров раздела: `.admin-filter-bar` + строка `.admin-filter-row`. */
export function FilterBar({ children }: FilterBarProps) {
  return (
    <div className="admin-filter-bar">
      <div className="admin-filter-row">{children}</div>
    </div>
  );
}

interface ErrorBannerProps {
  message: string | null | undefined;
  /** `block` — отдельная карточка (отказ прав, ошибка всего экрана). */
  block?: boolean;
}

/** Сообщение об ошибке / отказе прав (без инлайн-стилей). */
export function ErrorBanner({ message, block }: ErrorBannerProps) {
  if (!message) return null;
  return (
    <div className={block ? 'admin-error admin-error--block' : 'admin-error'} role="alert">
      ⚠ {message}
    </div>
  );
}

interface TableTitleProps {
  label: string;
  total?: number;
}

/** Подпись над таблицей: «Журнал — 128». */
export function TableTitle({ label, total }: TableTitleProps) {
  return (
    <div className="admin-table-title">
      {label}
      {total !== undefined && total > 0 && <span className="admin-table-count"> — {total}</span>}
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
    <div className="admin-card">
      {loading ? (
        <div className="admin-loading">
          <div className="spinner" />
        </div>
      ) : empty ? (
        <div className="admin-empty">{emptyText}</div>
      ) : (
        children
      )}
    </div>
  );
}