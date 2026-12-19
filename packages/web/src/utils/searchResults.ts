// Global search — mapping of GET /api/search results and tab filtering.
// Ticket 1797663654 (B-5): every tab «Чаты / Люди / Файлы / Медиа / Ссылки»
// must render its own slice of the server response. Logic is kept pure
// (no React, no network, no store access) so it can be unit-tested.
//
// Server contract (packages/server/src/routes/search.ts):
//   { results: [{ type, id, ... }], total, limit, offset }
//   type ∈ person | chat | channel | file | media | link

import { initialsOf } from '@/utils/display';
import type { SearchTab, SearchResult, SearchResultType } from '@/store/searchStore';

export interface SearchTabDef {
  value: SearchTab;
  label: string;
  emoji: string;
}

/** Tabs in the order required by the mockup (mockups/balloo-su/search.md). */
export const SEARCH_TABS: SearchTabDef[] = [
  { value: 'all', label: 'Все', emoji: '' },
  { value: 'chats', label: 'Чаты', emoji: '💬' },
  { value: 'people', label: 'Люди', emoji: '👤' },
  { value: 'files', label: 'Файлы', emoji: '📎' },
  { value: 'media', label: 'Медиа', emoji: '🎬' },
  { value: 'links', label: 'Ссылки', emoji: '🔗' },
];

/** Server result type → the tabs that must display it. */
export const TAB_TYPES: Record<SearchTab, SearchResultType[]> = {
  all: ['person', 'chat', 'channel', 'file', 'media', 'link'],
  chats: ['chat', 'channel'],
  people: ['person'],
  files: ['file'],
  media: ['media'],
  links: ['link'],
};

// Server rejects q shorter than 2 characters with 400 (routes/search.ts:24).
export const MIN_QUERY_LENGTH = 2;

export function tabDef(tab: SearchTab): SearchTabDef {
  return SEARCH_TABS.find((t) => t.value === tab) || SEARCH_TABS[0];
}

export function tabEmoji(tab: SearchTab): string {
  return tabDef(tab).emoji;
}

export function tabLabel(tab: SearchTab): string {
  return tabDef(tab).label;
}

/** Slice of results belonging to one tab. */
export function filterByTab(results: SearchResult[], tab: SearchTab): SearchResult[] {
  const allowed = TAB_TYPES[tab] || TAB_TYPES.all;
  return results.filter((r) => allowed.includes(r.type));
}

/** How many results each tab has — used for the tab badges. */
export function countByTab(results: SearchResult[]): Record<SearchTab, number> {
  const counts: Record<SearchTab, number> = {
    all: results.length,
    chats: 0,
    people: 0,
    files: 0,
    media: 0,
    links: 0,
  };
  for (const r of results) {
    switch (r.type) {
      case 'person':
        counts.people += 1;
        break;
      case 'chat':
      case 'channel':
        counts.chats += 1;
        break;
      case 'file':
        counts.files += 1;
        break;
      case 'media':
        counts.media += 1;
        break;
      case 'link':
        counts.links += 1;
        break;
    }
  }
  return counts;
}

/** Byte size → «1.5 MB». Same units as components/chat/FileViewer. */
export function formatSearchSize(size?: number | string | null): string {
  const bytes = typeof size === 'string' ? Number(size) : size;
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

/** Substring of `title` matching `query` (case-insensitive), '' if none. */
export function findHighlight(title: string, query: string): string {
  const needle = (query || '').trim();
  const haystack = title || '';
  if (!needle) return '';
  const idx = haystack.toLowerCase().indexOf(needle.toLowerCase());
  return idx === -1 ? '' : haystack.slice(idx, idx + needle.length);
}

/** Escape a literal string for use inside a RegExp. */
export function escapeRegExp(value: string): string {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Server `type` → canonical SearchResultType. Unknown values fall back to 'file'. */
export function normalizeResultType(raw: unknown): SearchResultType {
  switch (raw) {
    case 'person':
    case 'user':
      return 'person';
    case 'chat':
    case 'group':
      return 'chat';
    case 'channel':
      return 'channel';
    case 'file':
    case 'document':
      return 'file';
    case 'media':
    case 'image':
    case 'video':
    case 'voice':
      return 'media';
    case 'link':
    case 'url':
      return 'link';
    default:
      return 'file';
  }
}

/** One server result → the shape consumed by SearchResultItem. */
export function mapServerResult(raw: any, query = ''): SearchResult {
  const source = raw || {};
  const type = normalizeResultType(source.type);
  const id = String(source.id ?? '');
  const url = typeof source.url === 'string' && source.url ? source.url : undefined;

  switch (type) {
    case 'person': {
      const name = source.displayName || source.username || '???';
      return {
        id,
        type: 'person',
        title: name,
        subtitle: source.isContact
          ? '📌 Контакт'
          : source.username
            ? `@${source.username}`
            : '',
        avatarUrl: source.avatarUrl || undefined,
        avatarInitials: initialsOf(name),
        username: source.username || undefined,
        highlight: findHighlight(name, query),
      };
    }

    case 'chat':
    case 'channel': {
      const name = source.name || (type === 'channel' ? 'Канал' : 'Чат');
      return {
        id,
        type,
        title: name,
        subtitle: type === 'channel' ? 'Канал' : 'Чат',
        avatarUrl: source.avatarUrl || undefined,
        avatarInitials: initialsOf(name),
        highlight: findHighlight(name, query),
      };
    }

    case 'media': {
      const title = source.title || source.name || 'Медиа';
      const size = formatSearchSize(source.size);
      const chatName = source.source || source.chatName || undefined;
      return {
        id,
        type: 'media',
        title,
        subtitle: ['Вложение', size, chatName].filter(Boolean).join(' · '),
        icon: '🎬',
        size: size || undefined,
        source: chatName,
        url,
        highlight: findHighlight(title, query),
      };
    }

    case 'link': {
      const title = source.title || source.url || 'Ссылка';
      return {
        id,
        type: 'link',
        title,
        subtitle: source.subtitle || chatNameOf(source),
        icon: '🔗',
        source: source.source || source.chatName || undefined,
        url,
        highlight: findHighlight(title, query),
      };
    }

    case 'file':
    default: {
      const title = source.title || source.name || 'Файл';
      const size = formatSearchSize(source.size);
      const chatName = source.source || source.chatName || undefined;
      return {
        id,
        type: 'file',
        title,
        subtitle: ['Вложение', size, chatName].filter(Boolean).join(' · '),
        icon: '📎',
        size: size || undefined,
        source: chatName,
        url,
        highlight: findHighlight(title, query),
      };
    }
  }
}

/** Small helper: chat name of a server result, if the server provided one. */
function chatNameOf(source: any): string {
  return source?.chatName || source?.source || '';
}

export function mapServerResults(list: any[] | null | undefined, query = ''): SearchResult[] {
  if (!Array.isArray(list)) return [];
  return list.map((raw) => mapServerResult(raw, query));
}

export type SearchTarget =
  | { kind: 'route'; hash: string }
  | { kind: 'url'; url: string }
  | null;

/**
 * Where a result leads: chat/channel/person → SPA route, file/media/link →
 * direct URL. Null means «nothing to open» (e.g. a file without a url).
 */
export function resolveSearchTarget(result: SearchResult | null | undefined): SearchTarget {
  if (!result) return null;
  switch (result.type) {
    case 'person':
      return { kind: 'route', hash: `#/profile/${result.username || result.id}` };
    case 'chat':
    case 'channel':
      return { kind: 'route', hash: `#/chat/${result.chatId || result.id}` };
    case 'file':
    case 'media':
    case 'link':
      return result.url ? { kind: 'url', url: result.url } : null;
    default:
      return null;
  }
}