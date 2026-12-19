// SearchTabs — табы фильтрации результатов поиска
// Ticket 1797663654: список табов и соответствие «таб → типы результатов»
// живут в @/utils/searchResults (единый источник для экрана и бейджей).

import React from 'react';
import type { SearchTab } from '@/store/searchStore';
import { SEARCH_TABS } from '@/utils/searchResults';

interface SearchTabsProps {
  activeTab: SearchTab;
  onTabChange: (tab: SearchTab) => void;
  // Количество результатов в табе; бейдж рисуется только если больше нуля.
  counts?: Partial<Record<SearchTab, number>>;
}

export function SearchTabs({ activeTab, onTabChange, counts }: SearchTabsProps) {
  return (
    <div
      style={{
        display: 'flex',
        gap: '0',
        borderBottom: '1px solid var(--border-color)',
        overflowX: 'auto',
        scrollbarWidth: 'none',
      }}
    >
      {SEARCH_TABS.map((tab) => {
        const isActive = activeTab === tab.value;
        const count = counts?.[tab.value] || 0;
        return (
          <button
            key={tab.value}
            type="button"
            data-testid={`search-tab-${tab.value}`}
            onClick={() => onTabChange(tab.value)}
            style={{
              background: 'none',
              border: 'none',
              borderBottom: isActive
                ? `2px solid var(--accent)`
                : '2px solid transparent',
              color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
              cursor: 'pointer',
              fontSize: '14px',
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              whiteSpace: 'nowrap',
              transition: 'color 0.2s, border-color 0.2s',
              fontWeight: isActive ? 600 : 400,
            }}
          >
            {tab.emoji && <span>{tab.emoji}</span>}
            {tab.label}
            {count > 0 && (
              <span
                style={{
                  fontSize: '11px',
                  color: isActive ? 'var(--accent)' : 'var(--text-muted)',
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-color)',
                  padding: '0 5px',
                  lineHeight: '16px',
                  minWidth: '16px',
                  textAlign: 'center',
                }}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
