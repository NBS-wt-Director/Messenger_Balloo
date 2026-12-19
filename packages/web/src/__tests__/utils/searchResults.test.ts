// Тик. 1797663654 (B-5) — табы глобального поиска: Чаты / Люди / Файлы /
// Медиа / Ссылки. Проверяем чистую логику маппинга и фильтрации ответов
// GET /api/search (@/utils/searchResults).

import { describe, it, expect } from 'vitest';
import {
  MIN_QUERY_LENGTH,
  SEARCH_TABS,
  TAB_TYPES,
  countByTab,
  escapeRegExp,
  filterByTab,
  findHighlight,
  formatSearchSize,
  mapServerResult,
  mapServerResults,
  resolveSearchTarget,
} from '@/utils/searchResults';
import type { SearchResult } from '@/store/searchStore';

function result(partial: Partial<SearchResult> & { type: SearchResult['type'] }): SearchResult {
  return { id: partial.id || '1', title: partial.title || '', subtitle: '', ...partial };
}

describe('searchResults — состав табов', () => {
  it('табы идут в порядке макета search.md и подписаны по-русски', () => {
    expect(SEARCH_TABS.map((t) => t.value)).toEqual([
      'all',
      'chats',
      'people',
      'files',
      'media',
      'links',
    ]);
    expect(SEARCH_TABS.map((t) => t.label)).toEqual([
      'Все',
      'Чаты',
      'Люди',
      'Файлы',
      'Медиа',
      'Ссылки',
    ]);
  });

  it('каждый таб знает свои типы результатов, «Все» — все', () => {
    expect(TAB_TYPES.people).toEqual(['person']);
    expect(TAB_TYPES.chats).toEqual(['chat', 'channel']);
    expect(TAB_TYPES.files).toEqual(['file']);
    expect(TAB_TYPES.media).toEqual(['media']);
    expect(TAB_TYPES.links).toEqual(['link']);
    expect(TAB_TYPES.all).toHaveLength(6);
  });

  it('сервер требует минимум 2 символа — константа совпадает', () => {
    expect(MIN_QUERY_LENGTH).toBe(2);
  });
});

describe('searchResults — filterByTab', () => {
  const results: SearchResult[] = [
    result({ id: 'p1', type: 'person' }),
    result({ id: 'c1', type: 'chat' }),
    result({ id: 'ch1', type: 'channel' }),
    result({ id: 'f1', type: 'file' }),
    result({ id: 'm1', type: 'media' }),
    result({ id: 'l1', type: 'link' }),
  ];

  it('«Чаты» показывает чаты и каналы, но не людей и не файлы', () => {
    expect(filterByTab(results, 'chats').map((r) => r.id)).toEqual(['c1', 'ch1']);
  });

  it('«Люди», «Файлы», «Медиа», «Ссылки» отдают только свой тип', () => {
    expect(filterByTab(results, 'people').map((r) => r.id)).toEqual(['p1']);
    expect(filterByTab(results, 'files').map((r) => r.id)).toEqual(['f1']);
    expect(filterByTab(results, 'media').map((r) => r.id)).toEqual(['m1']);
    expect(filterByTab(results, 'links').map((r) => r.id)).toEqual(['l1']);
  });

  it('«Все» отдаёт всё и countByTab раскладывает по табам', () => {
    expect(filterByTab(results, 'all')).toHaveLength(6);
    expect(countByTab(results)).toEqual({
      all: 6,
      chats: 2,
      people: 1,
      files: 1,
      media: 1,
      links: 1,
    });
  });
});

describe('searchResults — маппинг ответа сервера', () => {
  it('person → имя, подзаголовок контакта/@username, инициалы и подсветка', () => {
    const r = mapServerResult(
      { id: 'u1', type: 'person', displayName: 'Иван Петров', username: 'ivan', isContact: true },
      'пет'
    );
    expect(r.type).toBe('person');
    expect(r.title).toBe('Иван Петров');
    expect(r.subtitle).toBe('📌 Контакт');
    expect(r.avatarInitials).toBe('ИП');
    expect(r.highlight).toBe('Пет');
  });

  it('chat и channel получают разные подписи', () => {
    expect(mapServerResult({ id: 'c1', type: 'chat', name: 'Команда' }).subtitle).toBe('Чат');
    expect(mapServerResult({ id: 'c2', type: 'channel', name: 'Баллог' }).subtitle).toBe('Канал');
  });

  it('file/media сохраняют url для перехода и размер в подзаголовке', () => {
    const file = mapServerResult({
      id: 'a1',
      type: 'file',
      title: 'Отчёт.pdf',
      subtitle: 'Вложение',
      size: 2048,
      url: 'https://cdn.balloo.su/a1',
    });
    expect(file.type).toBe('file');
    expect(file.url).toBe('https://cdn.balloo.su/a1');
    expect(file.subtitle).toBe('Вложение · 2.0 KB');

    const media = mapServerResult({ id: 'a2', type: 'media', name: 'Видео', url: 'https://x/v' });
    expect(media.type).toBe('media');
    expect(media.icon).toBe('🎬');
  });

  it('неизвестный тип не роняет экран и становится файлом', () => {
    expect(mapServerResult({ id: 'x', type: 'sticker', title: 'Стикер' }).type).toBe('file');
    expect(mapServerResults(null)).toEqual([]);
  });
});

describe('searchResults — переход по результату', () => {
  it('человек → публичный профиль, чат/канал → чат', () => {
    expect(resolveSearchTarget(result({ id: 'u1', type: 'person', username: 'ivan' }))).toEqual({
      kind: 'route',
      hash: '#/profile/ivan',
    });
    expect(resolveSearchTarget(result({ id: 'u2', type: 'person' }))).toEqual({
      kind: 'route',
      hash: '#/profile/u2',
    });
    expect(resolveSearchTarget(result({ id: 'c1', type: 'chat' }))).toEqual({
      kind: 'route',
      hash: '#/chat/c1',
    });
  });

  it('файл/медиа/ссылка → url, без url переходить некуда', () => {
    expect(
      resolveSearchTarget(result({ id: 'l1', type: 'link', url: 'https://balloo.su' }))
    ).toEqual({ kind: 'url', url: 'https://balloo.su' });
    expect(resolveSearchTarget(result({ id: 'f1', type: 'file' }))).toBeNull();
    expect(resolveSearchTarget(null)).toBeNull();
  });
});

describe('searchResults — форматирование', () => {
  it('formatSearchSize переводит байты и не падает на мусоре', () => {
    expect(formatSearchSize(0)).toBe('');
    expect(formatSearchSize(undefined)).toBe('');
    expect(formatSearchSize('2048')).toBe('2.0 KB');
    expect(formatSearchSize(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatSearchSize(Number.NaN)).toBe('');
  });

  it('findHighlight находит совпадение без учёта регистра, escapeRegExp экранирует запрос', () => {
    expect(findHighlight('Отчёт.pdf', 'ОТЧ')).toBe('Отч');
    expect(findHighlight('Отчёт.pdf', 'нет')).toBe('');
    // Запрос с метасимволами регулярки раньше ронял SearchResultItem.
    const tricky = 'c++ (итог)';
    expect(escapeRegExp(tricky)).toBe('c\\+\\+ \\(итог\\)');
    expect(() => new RegExp(`(${escapeRegExp(tricky)})`, 'gi')).not.toThrow();
  });
});