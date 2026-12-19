// Ban appeal contracts — screens 1_00_07 (555) and 1_00_08 (ban-appeal).
//
// Pure TypeScript on purpose: `packages/shared` is a CommonJS package without
// React (tsconfig.json: module=commonjs, lib=ES2022, no `react` dependency),
// so JSX sources cannot live here — see ./README.md.
//
// Contract source of truth: mockups/shared/ban-appeal.md §API and
// mockups/shared/error-555.md §API, Prisma models `UserBan` / `BanAppeal`
// (packages/shared/prisma/schema.prisma).
//
// All timestamps are Unix SECONDS (the same unit the API uses elsewhere).

import { pluralFormFor, type PluralForm } from '../i18n/plural';

export type BanType = 'temporary' | 'permanent';

export type BanAppealDecision = 'pending' | 'approved' | 'rejected';

/** Current ban of the authenticated user — `GET /api/bans/me`. */
export interface BanStatusDto {
  id: string;
  reason: string;
  /** `temporary` | `permanent` (server may add values — keep as string). */
  type: string;
  global: boolean;
  /** Ban issued at. */
  createdAt: number;
  /** Ban expiry, null = permanent. */
  expiresAt: number | null;
  /** End of the 72h appeal window. */
  appealDeadline: number | null;
  /** Admin confirmations collected for the ban (0..4). */
  confirmations: number;
}

/** Appeal review status — `GET /api/bans/appeal/status`. */
export interface BanAppealStatusDto {
  id: string;
  banId: string;
  text: string;
  confirmations: number;
  totalConfirmations: number;
  /** null = still under review, no decision yet. */
  decision: BanAppealDecision | null;
  createdAt: number;
}

// --- Constants from the mockups (mockups/shared/ban-appeal.md, error-555.md) ---

/** Window to file an appeal after the ban. */
export const APPEAL_WINDOW_HOURS = 72;
/** How long admins take to review an appeal. */
export const APPEAL_REVIEW_HOURS = 24;
/** Cooldown before a repeated appeal after a rejection. */
export const APPEAL_RETRY_AFTER_DAYS = 30;
/** Max length of the appeal text (textarea maxLength in the mockup). */
export const APPEAL_TEXT_MAX_LENGTH = 2000;
/** Admin confirmations required to resolve an appeal (0/4 → 4/4). */
export const APPEAL_CONFIRMATIONS_TOTAL = 4;

// --- Helpers ---

function toSeconds(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : null;
}

function toInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

/**
 * Normalize an unknown `GET /api/bans/me` payload into `BanStatusDto | null`.
 *
 * Returns null when there is no usable ban (empty body, `null`, an array, or a
 * payload without an id) — screens then render their static mockup content
 * instead of invented ban data.
 */
export function normalizeBanStatus(payload: unknown): BanStatusDto | null {
  const raw =
    payload && typeof payload === 'object' && !Array.isArray(payload) && 'ban' in (payload as Record<string, unknown>)
      ? (payload as Record<string, unknown>).ban
      : payload;

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id === '') return null;

  return {
    id: record.id,
    reason: typeof record.reason === 'string' ? record.reason : '',
    type: typeof record.type === 'string' ? record.type : 'temporary',
    global: record.global === true,
    createdAt: toSeconds(record.createdAt) ?? 0,
    expiresAt: toSeconds(record.expiresAt),
    appealDeadline: toSeconds(record.appealDeadline),
    confirmations: toInt(record.confirmations),
  };
}

/** Normalize an unknown `GET /api/bans/appeal/status` payload. */
export function normalizeBanAppealStatus(payload: unknown): BanAppealStatusDto | null {
  const raw =
    payload && typeof payload === 'object' && !Array.isArray(payload) && 'appeal' in (payload as Record<string, unknown>)
      ? (payload as Record<string, unknown>).appeal
      : payload;

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.id !== 'string' || record.id === '') return null;

  const decision =
    record.decision === 'approved' || record.decision === 'rejected' || record.decision === 'pending'
      ? (record.decision as BanAppealDecision)
      : null;

  return {
    id: record.id,
    banId: typeof record.banId === 'string' ? record.banId : '',
    text: typeof record.text === 'string' ? record.text : '',
    confirmations: toInt(record.confirmations),
    totalConfirmations: toInt(record.totalConfirmations, APPEAL_CONFIRMATIONS_TOTAL),
    decision,
    createdAt: toSeconds(record.createdAt) ?? 0,
  };
}

/**
 * Whole seconds left in the appeal window; 0 when the deadline passed or is
 * unknown. Never negative — callers render the expired state from that.
 */
export function appealSecondsLeft(
  ban: Pick<BanStatusDto, 'appealDeadline'> | null,
  nowSeconds: number
): number {
  if (!ban || ban.appealDeadline === null) return 0;
  return Math.max(0, ban.appealDeadline - nowSeconds);
}

/** Format a seconds remainder as `HH:MM:SS` (hours are not clamped to 24). */
export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

const DAY_NOUN: Record<PluralForm, string> = { one: 'день', few: 'дня', many: 'дней' };

/**
 * Human label for the ban type shown in the ban-info card
 * («Постоянный» / «Временный (7 дней)»). Duration is taken from the ban
 * itself (createdAt → expiresAt), not from the current time.
 */
export function banTypeLabel(ban: { type: string; createdAt: number; expiresAt: number | null }): string {
  if (ban.type === 'permanent' || ban.expiresAt === null) return 'Постоянный';
  const days = Math.max(1, Math.round((ban.expiresAt - ban.createdAt) / 86400));
  return `Временный (${days} ${DAY_NOUN[pluralFormFor(days, 'ru')]})`;
}