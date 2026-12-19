// Search Screen — глобальный поиск по чатам, людям, файлам, медиа и ссылкам
// Табы-фильтры, недавние поиски, debounced input
// Тик. 1796458062 H3: реальные результаты из GET /api/search
// Тик. 1797663654 (B-5): все табы работают — маппинг и фильтрация вынесены
// в @/utils/searchResults, добавлены счётчики табов, переходы по файлам/медиа/
// ссылкам, подсветка совпадений и защита от гонок ответов.

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchStore } from '@/store/searchStore';
import { SearchTabs, SearchResultItem, EmptyState } from '@/components/search';
import { api } from '@/services/api';
import {
  MIN_QUERY_LENGTH,
  countByTab,
  filterByTab,
  mapServerResults,
  resolveSearchTarget,
  tabEmoji,
} from '@/utils/searchResults';

// Сколько результатов просим у сервера за раз. Сервер пагинирует уже
// смёрженный список (люди + чаты + файлы + медиа + ссылки), поэтому дефолтные
// 20 заполнялись людьми и остальные табы оставались пустыми.
const SEARCH_PAGE_LIMIT = 100;

function SearchScreen() {
  const {
    query,
    activeTab,
    results,
    recentSearches,
    isLoading,
    setQuery,
    setActiveTab,
    setResults,
    setLoading,
    setHasSearched,
    addRecentSearch,
  } = useSearchStore();

  const [debouncedQuery, setDebouncedQuery] = useState(query);
  // Id последнего отправленного запроса — поздний ответ старого запроса
  // не должен перезаписывать результаты свежего.
  const requestSeq = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const trimmedQuery = debouncedQuery.trim();
  const queryTooShort = trimmedQuery.length > 0 && trimmedQuery.length < MIN_QUERY_LENGTH;

  // Ticket 1796458062 H3: реальный поиск через GET /api/search
  useEffect(() => {
    const q = debouncedQuery.trim();
    if (!q || q.length < MIN_QUERY_LENGTH) {
      requestSeq.current += 1;
      setResults([]);
      setLoading(false);
      setHasSearched(false);
      return;
    }

    const seq = ++requestSeq.current;
    setLoading(true);
    api
      .searchGlobal(q, { limit: SEARCH_PAGE_LIMIT })
      .then((res) => {
        if (seq !== requestSeq.current) return;
        setResults(mapServerResults(res?.results, q));
        setHasSearched(true);
        setLoading(false);
      })
      .catch(() => {
        if (seq !== requestSeq.current) return;
        setResults([]);
        setHasSearched(true);
        setLoading(false);
      });
  }, [debouncedQuery, setResults, setLoading, setHasSearched]);

  const filteredResults = useMemo(() => {
    if (!trimmedQuery) return [];
    return filterByTab(results, activeTab);
  }, [trimmedQuery, results, activeTab]);

  const tabCounts = useMemo(() => countByTab(results), [results]);

  const handleResultClick = useCallback(
    (id: string) => {
      const result = results.find((r) => r.id === id);
      const target = resolveSearchTarget(result);
      if (!target) return;
      if (target.kind === 'route') {
        window.location.hash = target.hash;
        return;
      }
      // Файл / медиа / ссылка — открываем вложение в новой вкладке.
      window.open(target.url, '_blank', 'noopener,noreferrer');
    },
    [results]
  );

  const handleSubmit = useCallback(() => {
    if (trimmedQuery.length >= MIN_QUERY_LENGTH) {
      addRecentSearch(trimmedQuery);
    }
  }, [trimmedQuery, addRecentSearch]);

  const showRecent = !trimmedQuery && activeTab === 'all';
  const showEmpty =
    !!trimmedQuery && !queryTooShort && !isLoading && filteredResults.length === 0;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: 'var(--bg-primary)',
      }}
    >
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          maxWidth: '800px',
          width: '100%',
          margin: '0 auto',
          padding: '24px 20px',
          overflow: 'hidden',
        }}
      >
        <div style={{ marginBottom: '20px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '14px 16px',
              background: 'var(--bg-secondary)',
              border: '1px solid var(--border-color)',
              borderRadius: '0',
            }}
          >
            <span style={{ fontSize: '18px', flexShrink: 0 }}>🔍</span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmit();
              }}
              placeholder="Поиск по чатам, людям, файлам, медиа..."
              style={{
                flex: 1,
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                fontSize: '16px',
                padding: '0',
              }}
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: '18px',
                  padding: '0',
                  lineHeight: 1,
                }}
              >
                ✕
              </button>
            )}
          </div>
        </div>

        <SearchTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          counts={trimmedQuery ? tabCounts : undefined}
        />

        <div style={{ flex: 1, overflowY: 'auto', marginTop: '8px' }}>
          {isLoading && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px' }}>
              <div className="spinner" />
            </div>
          )}

          {queryTooShort && !isLoading && (
            <div
              style={{
                padding: '24px 4px',
                fontSize: '14px',
                color: 'var(--text-muted)',
                textAlign: 'center',
              }}
            >
              Введите минимум {MIN_QUERY_LENGTH} символа
            </div>
          )}

          {showRecent && !isLoading && (
            <div>
              <div
                style={{
                  fontSize: '13px',
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  marginBottom: '8px',
                  marginTop: '8px',
                  paddingLeft: '4px',
                }}
              >
                Недавние
              </div>
              {recentSearches.length > 0 && (
                <div style={{ marginBottom: '12px', borderBottom: '1px solid var(--border-color)' }}>
                  {recentSearches.slice(0, 5).map((rs) => (
                    <div
                      key={rs.id}
                      onClick={() => setQuery(rs.query)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        padding: '10px 12px',
                        cursor: 'pointer',
                        borderBottom: '1px solid var(--border-color)',
                        transition: 'background 0.15s',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-secondary)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <span style={{ fontSize: '16px', opacity: 0.5 }}>🕐</span>
                      <span style={{ flex: 1, fontSize: '14px', color: 'var(--text-primary)' }}>{rs.query}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {!!trimmedQuery && !queryTooShort && !isLoading && filteredResults.length > 0 && (
            <div>
              <div style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '8px', paddingLeft: '4px' }}>
                Найдено: {filteredResults.length}
              </div>
              {filteredResults.map((result) => (
                <SearchResultItem key={result.id} result={result} onClick={handleResultClick} />
              ))}
            </div>
          )}

          {showEmpty && <EmptyState tab={activeTab} emoji={tabEmoji(activeTab)} />}
        </div>
      </div>
    </div>
  );
}

export default SearchScreen;
