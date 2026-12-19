// Story create helpers (ticket 1797663655, B-7):
// - story lifetime options (24h / 48h / 7d) -> expiresAt for POST /api/stories
//   (server validates "not in the past" only, so any future TTL works);
// - client-side media validation with the 10 MB limit from the mockup
//   (mockups/balloo-su/story-create.html: "Макс. размер файла: 10 МБ");
// - localStorage draft (mockup footer "💾 Черновик"): serializable settings
//   only; media files are NOT persisted (localStorage quota) and must be
//   re-attached after restore.
//
// Server-side parts (font / stickers / allow-replies fields, 10 MB multer
// limit) are out of scope here: they need server changes (marked "позже"
// in the ticket).

export const MAX_STORY_MEDIA_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_STORY_MEDIA_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'video/mp4',
  'video/webm',
];

export interface StoryTtlOption {
  id: string;
  label: string;
  seconds: number;
}

export const STORY_TTL_OPTIONS: StoryTtlOption[] = [
  { id: '24h', label: '24 часа (по умолчанию)', seconds: 24 * 3600 },
  { id: '48h', label: '48 часов', seconds: 48 * 3600 },
  { id: '7d', label: '7 дней', seconds: 7 * 24 * 3600 },
];

export const DEFAULT_STORY_TTL_ID = '24h';

/** expiresAt (unix seconds) for a story with the given TTL; unknown id -> 24h. */
export function computeStoryExpiresAt(ttlId: string, nowSec?: number): number {
  const opt =
    STORY_TTL_OPTIONS.find((o) => o.id === ttlId) ?? STORY_TTL_OPTIONS[0];
  return Math.floor(nowSec ?? Date.now() / 1000) + opt.seconds;
}

export type StoryMediaValidation =
  | { ok: true }
  | { ok: false; message: string };

/** Client-side check of a story frame media file (type + 10 MB limit). */
export function validateStoryMediaFile(
  file: { type: string; size: number }
): StoryMediaValidation {
  if (!ALLOWED_STORY_MEDIA_TYPES.includes(file.type)) {
    return { ok: false, message: 'Неподдерживаемый тип файла' };
  }
  if (file.size > MAX_STORY_MEDIA_BYTES) {
    return { ok: false, message: 'Файл слишком большой (макс. 10 МБ)' };
  }
  return { ok: true };
}

// --- Draft (localStorage) ---

export const STORY_DRAFT_STORAGE_KEY = 'balloo.story.draft.v1';

/** Serializable part of a draft frame; media files are not persisted. */
export interface StoryDraftFrame {
  text: string;
  textPair: number | null;
  linkUrl: string;
  hasMedia: boolean;
}

export interface StoryDraftData {
  frames: StoryDraftFrame[];
  visibility: string;
  ttlId: string;
  audienceUserIds: string[];
  audienceGroupIds: string[];
  savedAt: number;
}

type MaybeStorage =
  | Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  | undefined;

function resolveStorage(
  injected?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): MaybeStorage {
  if (injected !== undefined) return injected;
  return typeof localStorage !== 'undefined' ? localStorage : undefined;
}

/** Persist the draft; returns false when storage is unavailable/full. */
export function saveStoryDraft(
  data: Omit<StoryDraftData, 'savedAt'>,
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    const payload: StoryDraftData = { ...data, savedAt: Date.now() };
    store.setItem(STORY_DRAFT_STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false; // quota exceeded / private mode
  }
}

/** Load the draft; null when absent or corrupted. */
export function loadStoryDraft(
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): StoryDraftData | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  try {
    const raw = store.getItem(STORY_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !Array.isArray(parsed.frames) ||
      parsed.frames.length === 0 ||
      typeof parsed.ttlId !== 'string'
    ) {
      return null;
    }
    return parsed as StoryDraftData;
  } catch {
    return null; // corrupted JSON
  }
}

/** Remove the draft (called after a successful publish). */
export function clearStoryDraft(
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.removeItem(STORY_DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}