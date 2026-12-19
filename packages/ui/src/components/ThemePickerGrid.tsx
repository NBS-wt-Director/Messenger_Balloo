// ThemePickerGrid — выбор темы сеткой 4×4 (тик. 1797273700, решение владельца
// 14.12.2026). Раскладка задана владельцем дословно:
//
//   1 🇷🇺 Наша    2 🌙 Тёмная   3 ⋯ скоро    4 ⋯ повременная (скоро)
//   5 ☀️ Светлая  6 ⛰️ Урал     7 ⋯ скоро    8 ⋯ скоро
//   9 ⋯ скоро     а ⋯ скоро    [ б-в-е-ё: «Больше тем» (окно тем) ]
//   г ⋯ скоро     д ⋯ скоро    [ окно тем ]
//
// 1/2/5/6 — стандартные бесплатные темы (активны). 3/4/7/8 — популярные
// динамические (неактивны до mvp3; ячейка 4 — «повременная»). 9/а/г/д —
// персональные рекомендации (mvp3, неактивны). Неактивные ячейки: серый фон,
// при наведении — «⋯ Скоро». Ячейки б/в/е/ё — ОДНА большая кнопка «Больше
// тем» 2×2: открывает окно тем (описание того, что появится, + призыв
// поддержать разработку донатом, DonateHint).
//
// API переключения не меняется: клик по активной ячейке зовёт setTheme из
// общего стора @balloo/ui (Zustand + cookie balloo-theme). Компонент отвечает
// только за UI, поэтому его можно ставить и в правом меню, и в настройках,
// и в профиле.

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../providers/I18nProvider';
import { useUIStore, type Theme } from '../store/uiStore';
import { DonateHint } from './DonateHint';

/** Активная (бесплатная) тема — номер по раскладке владельца. */
export interface ThemeCell {
  /** Номер ячейки 1…16 (для позиции в сетке и тестов). */
  cell: number;
  theme: Theme;
  icon: string;
  labelKey: 'menu.themeLight' | 'menu.themeDark' | 'menu.themeRussian' | 'menu.themeUral';
}

/**
 * Активные темы — ячейки 1/2/5/6. Порядок DOM не важен: позицию задаёт
 * grid-column/grid-row инлайном.
 */
export const THEME_CELLS: ThemeCell[] = [
  { cell: 1, theme: 'russian', icon: '🇷🇺', labelKey: 'menu.themeRussian' },
  { cell: 2, theme: 'dark', icon: '🌙', labelKey: 'menu.themeDark' },
  { cell: 5, theme: 'light', icon: '☀️', labelKey: 'menu.themeLight' },
  { cell: 6, theme: 'ural', icon: '⛰️', labelKey: 'menu.themeUral' },
];

/**
 * Неактивные ячейки «⋯ Скоро» (mvp3): 3/4/7/8 — популярные динамические
 * (4 — повременная), 9/а/г/д — персональные рекомендации.
 * Нумерация владельца: 9, а=10, б=11, в=12, г=13, д=14, е=15, ё=16.
 */
/* Ячейка 10 исключена: её место занимает кнопка «Больше тем» (11/12/15/16).
   Было [3,4,7,8,9,10,13,14] — «скоро»-ячейка 10 лежала ПОД кнопкой (тик. 1797314243). */
export const THEME_SOON_CELLS: number[] = [3, 4, 7, 8, 9, 13, 14];

export interface ThemePickerGridProps {
  /** Вызывается после переключения темы — чтобы закрыть подменю/модалку. */
  onSelect?: (theme: Theme) => void;
  /** Компактный вид для шапки: меньше паддинги и шрифт. */
  compact?: boolean;
  /** Дополнительный класс на корне сетки. */
  className?: string;
}

/** Окно «Больше тем» (кнопка б/в/е/ё): что появится + призыв поддержать
 *  донатом. Портал в body — как у багрепорта и селектора языка: у `.topbar`
 *  backdrop-filter делает шапку containing block для fixed. */
function MoreThemesModal({ onClose }: { onClose: () => void }) {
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
          🎨
        </div>
        <h3 className="theme-picker__modal-title" id="theme-picker-soon-title">
          {t('menu.moreThemes')}
        </h3>
        <span className="theme-picker__badge">{t('menu.themeSoon')}</span>
        <p className="theme-picker__modal-text">{t('menu.themesSoonText')}</p>
        {/* Призыв поддержать разработку донатом — тот же блок, что в окне языка. */}
        <DonateHint onNavigate={onClose} />
        <button type="button" className="btn btn--primary btn--block" onClick={onClose}>
          {t('common.done')}
        </button>
      </div>
    </div>,
    document.body
  );
}

/** Ячейка «⋯ Скоро»: серая, при наведении показывает три точки и подпись. */
function SoonCell({ cell }: { cell: number }) {
  const { t } = useI18n();

  return (
    <button
      type="button"
      className="theme-picker__cell theme-picker__cell--soon"
      style={{ gridColumn: ((cell - 1) % 4) + 1, gridRow: Math.ceil(cell / 4) }}
      disabled
      aria-disabled="true"
      title={t('menu.themeSoon')}
      data-testid={`theme-cell-${cell}`}
    >
      <span className="theme-picker__soon-dots" aria-hidden="true">
        ⋯
      </span>
      <span className="theme-picker__soon-label">{t('menu.themeSoon')}</span>
    </button>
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
          style={{ gridColumn: ((cell.cell - 1) % 4) + 1, gridRow: Math.ceil(cell.cell / 4) }}
          onClick={() => select(cell.theme)}
          data-testid={`theme-cell-${cell.cell}`}
        >
          <span className="theme-picker__cell-icon" aria-hidden="true">
            {cell.icon}
          </span>
          <span className="theme-picker__cell-label">{t(cell.labelKey)}</span>
        </button>
      ))}

      {/* Неактивные ячейки «⋯ Скоро» (mvp3). */}
      {THEME_SOON_CELLS.map((cell) => (
        <SoonCell key={cell} cell={cell} />
      ))}

      {/* Ячейки б/в/е/ё — одна большая кнопка «Больше тем» 2×2. */}
      <button
        type="button"
        className="theme-picker__more"
        /* Ячейки б/в/е/ё = 11/12/15/16 → колонки 3–4, строки 3–4.
           Было «2 / span 2»: кнопка накрывала «скоро»-ячейку 10 (тик. 1797314243). */
        style={{ gridColumn: '3 / span 2', gridRow: '3 / span 2' }}
        onClick={() => setMoreOpen(true)}
        data-testid="theme-more-btn"
      >
        <span className="theme-picker__more-icon" aria-hidden="true">
          ⋯
        </span>
        <span className="theme-picker__more-label">{t('menu.moreThemes')}</span>
      </button>

      {moreOpen && <MoreThemesModal onClose={() => setMoreOpen(false)} />}
    </div>
  );
}
