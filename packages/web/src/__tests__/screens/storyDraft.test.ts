// Unit-тесты хелперов создания сторис (тикет 1797663655, B-7):
// лимит 10 МБ, срок жизни (24 ч / 48 ч / 7 дней), черновик в localStorage.

import { describe, it, expect } from 'vitest';
import {
  MAX_STORY_MEDIA_BYTES,
  STORY_TTL_OPTIONS,
  DEFAULT_STORY_TTL_ID,
  STORY_DRAFT_STORAGE_KEY,
  computeStoryExpiresAt,
  validateStoryMediaFile,
  saveStoryDraft,
  loadStoryDraft,
  clearStoryDraft,
} from '../../screens/stories/storyDraft';

type StorageStub = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function fakeStorage(initial?: Record<string, string>): StorageStub {
  const map = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe('validateStoryMediaFile — лимит 10 МБ (B-7)', () => {
  it('принимает файл размером ровно 10 МБ', () => {
    expect(
      validateStoryMediaFile({ type: 'image/jpeg', size: MAX_STORY_MEDIA_BYTES })
    ).toEqual({ ok: true });
  });

  it('отклоняет файл больше 10 МБ с указанием лимита', () => {
    const res = validateStoryMediaFile({
      type: 'video/mp4',
      size: MAX_STORY_MEDIA_BYTES + 1,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toContain('10 МБ');
  });

  it('отклоняет неподдерживаемый тип файла', () => {
    const res = validateStoryMediaFile({ type: 'application/pdf', size: 1024 });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.message).toBe('Неподдерживаемый тип файла');
  });
});

describe('computeStoryExpiresAt — срок жизни истории', () => {
  const now = 1_000_000;

  it('24 ч / 48 ч / 7 дней дают корректный expiresAt', () => {
    expect(computeStoryExpiresAt('24h', now)).toBe(now + 24 * 3600);
    expect(computeStoryExpiresAt('48h', now)).toBe(now + 48 * 3600);
    expect(computeStoryExpiresAt('7d', now)).toBe(now + 7 * 24 * 3600);
  });

  it('неизвестный id → фолбэк 24 ч; по умолчанию 24 ч; опций ровно три', () => {
    expect(computeStoryExpiresAt('nope', now)).toBe(now + 24 * 3600);
    expect(DEFAULT_STORY_TTL_ID).toBe('24h');
    expect(STORY_TTL_OPTIONS.map((o) => o.id)).toEqual(['24h', '48h', '7d']);
  });
});

describe('черновик сторис — save/load/clear (B-7)', () => {
  const draft = {
    frames: [{ text: 'Привет', textPair: 0, linkUrl: 'https://x', hasMedia: true }],
    visibility: 'all',
    ttlId: '48h',
    audienceUserIds: ['u1'],
    audienceGroupIds: [],
  };

  it('round-trip: сохранённый черновик читается обратно', () => {
    const store = fakeStorage();
    expect(saveStoryDraft(draft, store)).toBe(true);
    const loaded = loadStoryDraft(store);
    expect(loaded).not.toBeNull();
    expect(loaded!.frames).toEqual(draft.frames);
    expect(loaded!.ttlId).toBe('48h');
    expect(loaded!.audienceUserIds).toEqual(['u1']);
    expect(loaded!.savedAt).toBeGreaterThan(0);
  });

  it('clear удаляет черновик', () => {
    const store = fakeStorage();
    saveStoryDraft(draft, store);
    clearStoryDraft(store);
    expect(loadStoryDraft(store)).toBeNull();
  });

  it('битый JSON → null (экран не падает)', () => {
    const store = fakeStorage({ [STORY_DRAFT_STORAGE_KEY]: '{oops' });
    expect(loadStoryDraft(store)).toBeNull();
  });

  it('черновик без кадров → null', () => {
    const store = fakeStorage({
      [STORY_DRAFT_STORAGE_KEY]: JSON.stringify({ frames: [], ttlId: '24h' }),
    });
    expect(loadStoryDraft(store)).toBeNull();
  });
});