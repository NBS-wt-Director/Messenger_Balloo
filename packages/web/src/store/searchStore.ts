// Search Store — Zustand
// Query, activeTab, results, recent searches

import { create } from 'zustand';

export type SearchTab = 'all' | 'chats' | 'people' | 'files' | 'media' | 'links';
export type SearchResultType = 'chat' | 'person' | 'channel' | 'file' | 'media' | 'link';

export interface SearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  subtitle: string;
  avatarUrl?: string;
  avatarInitials?: string;
  icon?: string;
  size?: string;
  source?: string;
  messageCount?: number;
  highlight?: string;
  // Ticket 1797663654: file/media/link results open a direct url, person
  // results open the public profile by @username, chats keep their chat id.
  url?: string;
  username?: string;
  chatId?: string;
}

export interface RecentSearch {
  id: string;
  query: string;
  timestamp: number;
}

// Ticket 1797663654: «Недавние» must survive a reload (mockup search.md §3).
// localStorage can throw (private mode, quota) — every access is guarded.
const RECENT_SEARCHES_KEY = 'balloo.recentSearches';
const RECENT_SEARCHES_LIMIT = 10;

function loadRecentSearches(): RecentSearch[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r: any) => r && typeof r.query === 'string' && r.query.trim())
      .slice(0, RECENT_SEARCHES_LIMIT)
      .map((r: any) => ({
        id: typeof r.id === 'string' ? r.id : crypto.randomUUID(),
        query: r.query,
        timestamp: typeof r.timestamp === 'number' ? r.timestamp : 0,
      }));
  } catch {
    return [];
  }
}

function saveRecentSearches(list: RecentSearch[]): void {
  try {
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
  } catch {
    // Storage unavailable — recent searches stay in memory only.
  }
}

interface SearchState {
  // Query & tab
  query: string;
  activeTab: SearchTab;

  // Results
  results: SearchResult[];
  recentSearches: RecentSearch[];

  // Loading state
  isLoading: boolean;
  hasSearched: boolean;

  // Global search modal
  showGlobalSearch: boolean;

  // Actions
  setQuery: (query: string) => void;
  setActiveTab: (tab: SearchTab) => void;
  setResults: (results: SearchResult[]) => void;
  setLoading: (isLoading: boolean) => void;
  setHasSearched: (hasSearched: boolean) => void;
  setShowGlobalSearch: (show: boolean) => void;

  // Recent searches
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;

  // Reset
  reset: () => void;
}

export const useSearchStore = create<SearchState>()((set, get) => ({
  query: '',
  activeTab: 'all',
  results: [],
  recentSearches: loadRecentSearches(),
  isLoading: false,
  hasSearched: false,
  showGlobalSearch: false,

  setQuery: (query) => set({ query }),

  setActiveTab: (activeTab) => set({ activeTab }),

  setResults: (results) => set({ results }),

  setLoading: (isLoading) => set({ isLoading }),

  setHasSearched: (hasSearched) => set({ hasSearched }),

  setShowGlobalSearch: (showGlobalSearch) => set({ showGlobalSearch }),

  addRecentSearch: (query) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    // Remove if already exists
    const filtered = get().recentSearches.filter((r) => r.query !== trimmed);
    // Add to top, limit to 10
    const recentSearches = [
      { id: crypto.randomUUID(), query: trimmed, timestamp: Date.now() },
      ...filtered,
    ].slice(0, 10);
    saveRecentSearches(recentSearches);
    set({ recentSearches });
  },

  clearRecentSearches: () => {
    saveRecentSearches([]);
    set({ recentSearches: [] });
  },

  reset: () =>
    set({
      query: '',
      activeTab: 'all',
      results: [],
      hasSearched: false,
      isLoading: false,
      showGlobalSearch: false,
    }),
}));
