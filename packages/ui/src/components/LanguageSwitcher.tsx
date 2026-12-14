// LanguageSwitcher — переключатель языков (20 языков, контракт data_schema.json)
// Вынесено из packages/web в @balloo/ui (тик. №1) — визуал тот же (инлайн-стили).
// Тик. 1797273600: внутри дропдауна — единая сетка языка 4×4 (LanguagePickerGrid)
// вместо списка строк: выбор языка одинаков во всех местах.

import React, { useState, useRef, useEffect } from 'react';
import { useUIStore, SUPPORTED_LANGUAGES } from '../store/uiStore';
import { LanguagePickerGrid } from './LanguagePickerGrid';

export function LanguageSwitcher() {
  const language = useUIStore((s) => s.language);
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const currentLang = SUPPORTED_LANGUAGES.find((l) => l.code === language);

  return (
    <div ref={ref} className="lang-switcher" style={{ position: 'relative' }}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: '0',
          padding: '6px 10px',
          cursor: 'pointer',
          fontSize: '13px',
          color: 'var(--text-primary)',
        }}
      >
        {/* Полное название на десктопе, короткий код на мобильных (chrome.css) */}
        <span className="lang-switcher__name">{currentLang?.nativeName || 'RU'}</span>
        <span className="lang-switcher__code">{(currentLang?.code || 'ru').toUpperCase()}</span>
        <span style={{ fontSize: '10px' }}>▼</span>
      </button>

      {isOpen && (
        <div className="lang-switcher__dropdown">
          {/* Единая сетка языка 4×4 (тик. 1797273600): выбор закрывает дропдаун. */}
          <LanguagePickerGrid compact onSelect={() => setIsOpen(false)} />
        </div>
      )}
    </div>
  );
}
