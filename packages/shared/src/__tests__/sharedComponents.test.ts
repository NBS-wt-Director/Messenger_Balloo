// Shared-screens catalog (тик. 1797663657, C-4): contracts and helpers for
// the ban/appeal screens 1_00_07 and 1_00_08.
import { describe, it, expect } from 'vitest';
import {
  normalizeBanStatus,
  normalizeBanAppealStatus,
  appealSecondsLeft,
  formatCountdown,
  banTypeLabel,
  APPEAL_CONFIRMATIONS_TOTAL,
  APPEAL_TEXT_MAX_LENGTH,
  APPEAL_WINDOW_HOURS,
} from '../components/banAppeal';
import { SHARED_SCREENS, sharedScreenById } from '../components/sharedScreens';

describe('normalizeBanStatus', () => {
  it('returns null for empty/array/unknown payloads', () => {
    expect(normalizeBanStatus(null)).toBeNull();
    expect(normalizeBanStatus(undefined)).toBeNull();
    expect(normalizeBanStatus([])).toBeNull();
    expect(normalizeBanStatus({})).toBeNull();
    expect(normalizeBanStatus({ reason: 'spam' })).toBeNull();
  });

  it('unwraps { ban } and coerces timestamps to seconds', () => {
    const ban = normalizeBanStatus({
      ban: {
        id: 'ban1',
        reason: 'Спам',
        type: 'temporary',
        global: true,
        createdAt: '1750000000',
        expiresAt: '1750604800',
        appealDeadline: 1750000000 + APPEAL_WINDOW_HOURS * 3600,
        confirmations: '2',
      },
    });
    expect(ban).toEqual({
      id: 'ban1',
      reason: 'Спам',
      type: 'temporary',
      global: true,
      createdAt: 1750000000,
      expiresAt: 1750604800,
      appealDeadline: 1750000000 + APPEAL_WINDOW_HOURS * 3600,
      confirmations: 2,
    });
  });

  it('falls back to safe defaults for missing fields', () => {
    const ban = normalizeBanStatus({ id: 'ban2', reason: 'x' });
    expect(ban).toMatchObject({ id: 'ban2', type: 'temporary', global: false, createdAt: 0, expiresAt: null });
  });
});

describe('normalizeBanAppealStatus', () => {
  it('returns null without an id', () => {
    expect(normalizeBanAppealStatus(null)).toBeNull();
    expect(normalizeBanAppealStatus([])).toBeNull();
  });

  it('reads decision and defaults the confirmations total', () => {
    const appeal = normalizeBanAppealStatus({ appeal: { id: 'a1', banId: 'ban1', decision: 'approved' } });
    expect(appeal).toMatchObject({
      id: 'a1',
      banId: 'ban1',
      decision: 'approved',
      confirmations: 0,
      totalConfirmations: APPEAL_CONFIRMATIONS_TOTAL,
    });
  });

  it('maps an unknown decision to null (still under review)', () => {
    const appeal = normalizeBanAppealStatus({ id: 'a2', decision: 'whatever' });
    expect(appeal?.decision).toBeNull();
  });
});

describe('appealSecondsLeft / formatCountdown', () => {
  it('counts down to the deadline and clamps at zero', () => {
    const ban = { appealDeadline: 1000 };
    expect(appealSecondsLeft(ban, 970)).toBe(30);
    expect(appealSecondsLeft(ban, 1030)).toBe(0);
    expect(appealSecondsLeft(null, 0)).toBe(0);
    expect(appealSecondsLeft({ appealDeadline: null }, 0)).toBe(0);
  });

  it('formats HH:MM:SS without negative values', () => {
    expect(formatCountdown(71 * 3600 + 59 * 60 + 42)).toBe('71:59:42');
    expect(formatCountdown(3661)).toBe('01:01:01');
    expect(formatCountdown(-5)).toBe('00:00:00');
  });
});

describe('banTypeLabel', () => {
  it('labels permanent bans', () => {
    expect(banTypeLabel({ type: 'permanent', createdAt: 0, expiresAt: null })).toBe('Постоянный');
  });

  it('labels temporary bans with the duration in days', () => {
    const createdAt = 1750000000;
    expect(banTypeLabel({ type: 'temporary', createdAt, expiresAt: createdAt + 7 * 86400 })).toBe('Временный (7 дней)');
    expect(banTypeLabel({ type: 'temporary', createdAt, expiresAt: createdAt + 86400 })).toBe('Временный (1 день)');
    expect(banTypeLabel({ type: 'temporary', createdAt, expiresAt: createdAt + 2 * 86400 })).toBe('Временный (2 дня)');
    expect(banTypeLabel({ type: 'temporary', createdAt, expiresAt: createdAt + 21 * 86400 })).toBe('Временный (21 день)');
  });
});

describe('SHARED_SCREENS registry', () => {
  it('covers all 8 shared mockups with unique ids', () => {
    expect(SHARED_SCREENS).toHaveLength(8);
    expect(new Set(SHARED_SCREENS.map((s) => s.id)).size).toBe(8);
    expect(SHARED_SCREENS.every((s) => s.mockup.startsWith('mockups/shared/') && s.implementation.endsWith('.tsx'))).toBe(true);
  });

  it('looks a screen up by id', () => {
    expect(sharedScreenById('1_00_07')?.title).toBe('Аккаунт заблокирован');
    expect(sharedScreenById('1_00_08')?.route).toBe('/ban-appeal');
    expect(sharedScreenById('9_99_99')).toBeUndefined();
  });
});

describe('appeal constants', () => {
  it('match the mockup values', () => {
    expect(APPEAL_WINDOW_HOURS).toBe(72);
    expect(APPEAL_TEXT_MAX_LENGTH).toBe(2000);
    expect(APPEAL_CONFIRMATIONS_TOTAL).toBe(4);
  });
});