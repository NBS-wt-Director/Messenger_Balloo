// LanguagePickerGrid — выбор языка сеткой 4×4 (тик. 1797273600, решение
// владельца 14.12.2026). Раскладка задана владельцем дословно:
//
//   1  2  3  4    строки 1–3: 12 языковых ячеек — окно из 20 контрактных
//   5  6  7  8    языков (SUPPORTED_LANGUAGES), прокрутка ЗАКОЛЬЦОВАННАЯ
//   9  а  б  в    (г — назад, ё — вперёд, шаг — один язык)
//   г  [д-е]  ё   строка 4: г — прокрутка назад; д+е — ОДНА сплошная кнопка
//                 «Что это?» (окно описания + предупреждение, что переводы
//                 пока не полные); ё — прокрутка вперёд
//
// Окно при открытии начинается с текущего языка (текущий язык — ячейка 1).
// API переключения не меняется: клик по ячейке зовёт setLanguage из общего
// стора @balloo/ui (Zustand + cookie .balloo.su). Компонент отвечает только
// за UI, поэтому его можно ставить и в правом меню, и в дропдауне шапки, и
// в настройках, и в профиле — выбор языка одинаков во всех местах.
//
// По образцу ThemePickerGrid (тик. 1796969460): позиции ячеек задаются
// инлайновым grid-column/grid-row, внешний вид — в chrome.css (.lang-picker).

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../providers/I18nProvider';
import { useUIStore, SUPPORTED_LANGUAGES, type Language } from '../store/uiStore';
import { DonateHint } from './DonateHint';

/** Ячейка в строке — позиция 1…12 (нумерация владельца: 1…8, 9, а, б, в). */
const LANG_WINDOW = 12;

/** Шаг прокрутки «г»/«ё» — один язык (кольцевая прокрутка всех 20). */
const STEP = 1;

const TOTAL = SUPPORTED_LANGUAGES.length;

function startIndexFor(language: Language): number {
  const idx = SUPPORTED_LANGUAGES.findIndex((l) => l.code === language);
  return idx >= 0 ? idx : 0;
}

export interface LanguagePickerGridProps {
  /** Вызывается после переключения языка — чтобы закрыть подменю/модалку. */
  onSelect?: (language: Language) => void;
  /** Компактный вид для шапки: меньше паддинги и шрифт. */
  compact?: boolean;
  /** Дополнительный класс на корне сетки. */
  className?: string;
}

/** Окно «Что это?» (ячейки д/е). Портал в body — как у багрепорта и «Больше
 *  тем»: у `.topbar` backdrop-filter делает шапку containing block для fixed.
 *  Примитивы модалки переиспользуются из .theme-picker__backdrop/__modal. */
function LangWhatIsModal({ onClose }: { onClose: () => void }) {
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
      data-testid="lang-picker-backdrop"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="theme-picker__modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lang-what-is-title"
        data-testid="lang-what-is-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="theme-picker__modal-icon" aria-hidden="true">
          🌐
        </div>
        <h3 className="theme-picker__modal-title" id="lang-what-is-title">
          {t('menu.langWhatIs')}
        </h3>
        {/* Предупреждение владельца: переводы пока не полные. */}
        <span className="theme-picker__badge">{t('menu.langPartial')}</span>
        <p className="theme-picker__modal-text">{t('menu.langWhatIsText')}</p>
        {/* Призыв поддержать разработку донатом — как в окне тем (тик. 1797273700). */}
        <DonateHint onNavigate={onClose} />
        <button type="button" className="btn btn--primary btn--block" onClick={onClose}>
          {t('common.done')}
        </button>
      </div>
    </div>,
    document.body
  );
}

export function LanguagePickerGrid({ onSelect, compact = false, className }: LanguagePickerGridProps) {
  const { t } = useI18n();
  const language = useUIStore((s) => s.language);
  const setLanguage = useUIStore((s) => s.setLanguage);
  // Индекс первого языка окна; «г»/«ё» сдвигают его на STEP по кольцу.
  const [start, setStart] = useState(() => startIndexFor(language));
  const [helpOpen, setHelpOpen] = useState(false);

  const scroll = (dir: 1 | -1) =>
    setStart((s) => (((s + dir * STEP) % TOTAL) + TOTAL) % TOTAL);

  const select = (next: Language) => {
    setLanguage(next);
    onSelect?.(next);
  };

  // Ячейки 1…12: языки окна (start…start+11 по модулю TOTAL).
  const cells = Array.from({ length: LANG_WINDOW }, (_, i) => {
    const lang = SUPPORTED_LANGUAGES[(start + i) % TOTAL];
    const cell = i + 1;
    return { lang, cell };
  });

  return (
    <div
      className={`lang-picker${compact ? ' lang-picker--compact' : ''}${className ? ` ${className}` : ''}`}
      role="radiogroup"
      aria-label={t('settings.language')}
      data-testid="lang-picker-grid"
    >
      {cells.map(({ lang, cell }) => (
        <button
          key={lang.code}
          type="button"
          role="radio"
          aria-checked={language === lang.code}
          className={`lang-picker__cell${language === lang.code ? ' lang-picker__cell--active' : ''}`}
          style={{ gridColumn: ((cell - 1) % 4) + 1, gridRow: Math.ceil(cell / 4) }}
          title={`${lang.name} · ${lang.code.toUpperCase()}`}
          onClick={() => select(lang.code)}
          data-testid={`lang-cell-${cell}`}
          data-lang={lang.code}
        >
          <span className="lang-picker__cell-label">{lang.nativeName}</span>
          <span className="lang-picker__cell-code">{lang.code.toUpperCase()}</span>
        </button>
      ))}

      {/* Ячейка г — прокрутка списка назад (кольцевая). Символы «←»/«→», а не
          «◀»/«▶»: ◀ занята кнопкой сворачивания сайдбара (MainLayout). */}
      <button
        type="button"
        className="lang-picker__nav"
        style={{ gridColumn: 1, gridRow: 4 }}
        onClick={() => scroll(-1)}
        aria-label={t('menu.langBack')}
        title={t('menu.langBack')}
        data-testid="lang-back-btn"
      >
        <span aria-hidden="true">←</span>
      </button>

      {/* Ячейки д+е — ОДНА сплошная кнопка «Что это?». */}
      <button
        type="button"
        className="lang-picker__info"
        style={{ gridColumn: '2 / span 2', gridRow: 4 }}
        onClick={() => setHelpOpen(true)}
        data-testid="lang-what-is-btn"
      >
        <span aria-hidden="true">ℹ️</span>
        <span>{t('menu.langWhatIs')}</span>
      </button>

      {/* Ячейка ё — прокрутка списка вперёд (кольцевая). */}
      <button
        type="button"
        className="lang-picker__nav"
        style={{ gridColumn: 4, gridRow: 4 }}
        onClick={() => scroll(1)}
        aria-label={t('menu.langForward')}
        title={t('menu.langForward')}
        data-testid="lang-forward-btn"
      >
        <span aria-hidden="true">→</span>
      </button>

      {helpOpen && <LangWhatIsModal onClose={() => setHelpOpen(false)} />}
    </div>
  );
}