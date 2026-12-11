// ThemePickerGrid — выбор темы сеткой 3×3 (тик. 1796969460, решение владельца
// 11.12.2026). Раскладка задана владельцем дословно:
//
//   1 ☀️ Светлая    2 🌙 Тёмная     3 🕐 (неактивна, mvp2)
//   4 🇷🇺 Наша       5 ⋯             6 ⋯
//   7 ⛰️ Уральская   8 ⋯             9 ⋯
//
// Ячейки 5/6/8/9 — ОДНА большая кнопка «Больше тем» (иконка «три точки»).
// До mvp2 она открывает заглушку «Скоро»: платных/кастомных тем ещё нет.
//
// API переключения не меняется: клик по ячейке зовёт setTheme из общего стора
// @balloo/ui (Zustand + cookie balloo-theme). Компонент отвечает только за UI,
// поэтому его можно ставить и в правом меню, и в настройках, и в профиле.

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../providers/I18nProvider';
import { useUIStore, type Theme } from '../store/uiStore';

/** Ячейка с реальной темой — номер по раскладке владельца. */
export interface ThemeCell {
  /** Номер ячейки 1…9 (для позиции в сетке и тестов). */
  cell: number;
  theme: Theme;
  icon: string;
  labelKey: 'menu.themeLight' | 'menu.themeDark' | 'menu.themeRussian' | 'menu.themeUral';
}

/** Порядок DOM: 1, 2, 4, 7 — сетка сама разложит по колонкам/строкам. */
export const THEME_CELLS: ThemeCell[] = [
  { cell: 1, theme: 'light', icon: '☀️', labelKey: 'menu.themeLight' },
  { cell: 2, theme: 'dark', icon: '🌙', labelKey: 'menu.themeDark' },
  { cell: 4, theme: 'russian', icon: '🇷🇺', labelKey: 'menu.themeRussian' },
  { cell: 7, theme: 'ural', icon: '⛰️', labelKey: 'menu.themeUral' },
];

export interface ThemePickerGridProps {
  /** Вызывается после переключения темы — чтобы закрыть подменю/модалку. */
  onSelect?: (theme: Theme) => void;
  /** Компактный вид для шапки: меньше паддинги и шрифт. */
  compact?: boolean;
  /** Дополнительный класс на корне сетки. */
  className?: string;
}

/** Заглушка модалки «Больше тем» (mvp2). Портал в body — как у багрепорта:
 *  у `.topbar` backdrop-filter делает шапку containing block для fixed. */
function MoreThemesPlaceholder({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="theme-picker__backdrop"
      data-testid="theme-picker-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="theme-picker__modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-picker-soon-title"
        data-testid="theme-picker-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="theme-picker__modal-icon" aria-hidden="true">
          ⋯
        </div>
        <h3 className="theme-picker__modal-title" id="theme-picker-soon-title">
          {t('menu.moreThemes')}
        </h3>
        <span className="theme-picker__badge">{t('menu.themeSoon')}</span>
        <p className="theme-picker__modal-text">{t('menu.themeSoonHint')}</p>
        <button type="button" className="btn btn--primary btn--block" onClick={onClose}>
          {t('common.done')}
        </button>
      </div>
    </div>,
    document.body
  );
}

export function ThemePickerGrid({ onSelect, compact = false, className }: ThemePickerGridProps) {
  const { t } = useI18n();
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const [moreOpen, setMoreOpen] = useState(false);

  const select = (next: Theme) => {
    setTheme(next);
    onSelect?.(next);
  };

  return (
    <div
      className={`theme-picker${compact ? ' theme-picker--compact' : ''}${className ? ` ${className}` : ''}`}
      role="radiogroup"
      aria-label={t('settings.theme')}
      data-testid="theme-picker-grid"
    >
      {THEME_CELLS.map((cell) => (
        <button
          key={cell.theme}
          type="button"
          role="radio"
          aria-checked={theme === cell.theme}
          className={`theme-picker__cell${theme === cell.theme ? ' theme-picker__cell--active' : ''}`}
          style={{ gridColumn: ((cell.cell - 1) % 3) + 1, gridRow: Math.ceil(cell.cell / 3) }}
          onClick={() => select(cell.theme)}
          data-testid={`theme-cell-${cell.cell}`}
        >
          <span className="theme-picker__cell-icon" aria-hidden="true">
            {cell.icon}
          </span>
          <span className="theme-picker__cell-label">{t(cell.labelKey)}</span>
        </button>
      ))}

      {/* Ячейка 3 — неактивна: темы «время суток / время года» зарезервированы
          под mvp2, поэтому кнопка disabled, но остаётся видимой. */}
      <button
        type="button"
        className="theme-picker__cell theme-picker__cell--disabled"
        style={{ gridColumn: 3, gridRow: 1 }}
        disabled
        aria-disabled="true"
        title={t('menu.themeSoon')}
        data-testid="theme-cell-3"
      >
        <span className="theme-picker__cell-icon" aria-hidden="true">
          🕐
        </span>
        <span className="theme-picker__cell-label">{t('menu.themeSoon')}</span>
      </button>

      {/* Ячейки 5/6/8/9 — одна большая кнопка «Больше тем». */}
      <button
        type="button"
        className="theme-picker__more"
        style={{ gridColumn: '2 / span 2', gridRow: '2 / span 2' }}
        onClick={() => setMoreOpen(true)}
        data-testid="theme-more-btn"
      >
        <span className="theme-picker__more-icon" aria-hidden="true">
          ⋯
        </span>
        <span className="theme-picker__more-label">{t('menu.moreThemes')}</span>
      </button>

      {moreOpen && <MoreThemesPlaceholder onClose={() => setMoreOpen(false)} />}
    </div>
  );
}
