// Часовой пояс и город для правого морзе-тикера подвала (тикет 1795677854,
// остаток перенесён в 1796817226 B3).

import { describe, it, expect } from 'vitest';
import { detectTimeZone, tzOffsetHours, formatTimeZoneCity } from '@balloo/ui';

describe('detectTimeZone', () => {
  it('возвращает IANA-зону браузера (не пусто)', () => {
    expect(detectTimeZone()).toMatch(/\w+\/\w+|^UTC$/);
  });

  it('не бросает при недоступном Intl', () => {
    const original = Intl.DateTimeFormat;
    // @ts-expect-error — намеренная поломка ради fallback-ветки
    Intl.DateTimeFormat = () => {
      throw new Error('no Intl');
    };
    try {
      expect(detectTimeZone()).toBe('UTC');
    } finally {
      Intl.DateTimeFormat = original;
    }
  });
});

describe('tzOffsetHours', () => {
  it('UTC — ноль', () => {
    expect(tzOffsetHours('UTC')).toBe(0);
  });

  it('положительные пояса РФ', () => {
    expect(tzOffsetHours('Europe/Moscow')).toBe(3);
    expect(tzOffsetHours('Asia/Yekaterinburg')).toBe(5);
    expect(tzOffsetHours('Asia/Kamchatka')).toBe(12);
  });

  it('минутные пояса (Индия +5:30)', () => {
    expect(tzOffsetHours('Asia/Kolkata')).toBeCloseTo(5.5);
  });

  it('западные пояса — отрицательные', () => {
    expect(tzOffsetHours('America/New_York')).toBeLessThan(0);
  });

  it('неизвестная зона — 0 без исключения', () => {
    expect(tzOffsetHours('Nowhere/Nothing')).toBe(0);
  });
});

describe('formatTimeZoneCity', () => {
  it('формат «UTC+N Город» для известной зоны', () => {
    expect(formatTimeZoneCity('Asia/Yekaterinburg')).toBe('UTC+5 Екатеринбург');
    expect(formatTimeZoneCity('Europe/Moscow')).toBe('UTC+3 Москва');
  });

  it('минутный пояс попадает в строку', () => {
    expect(formatTimeZoneCity('Asia/Kolkata')).toBe('UTC+5:30 Дели');
  });

  it('отрицательное смещение — со знаком минус', () => {
    expect(formatTimeZoneCity('America/New_York')).toMatch(/^UTC-(4|5) Нью-Йорк$/);
  });

  it('неизвестная зона — смещение 0 и сама зона вместо города', () => {
    expect(formatTimeZoneCity('Nowhere/Nothing')).toBe('UTC+0 Nowhere/Nothing');
  });

  it('без аргумента — использует пояс браузера', () => {
    expect(formatTimeZoneCity()).toMatch(/^UTC[+-]?\d/);
  });
});
