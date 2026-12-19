// Контракт i18n инфо-узлов (тик. 1797603534, ответы 54, 58 «б»):
// для каждого из 20 языков есть все ключи статусов/волн/«скоро».
import { describe, it, expect } from 'vitest';
import { translations } from '../i18n/translations';
import { LANGUAGE_CODES } from '../constants/languages';

const INFO_KEYS = [
  'info.status.done',
  'info.status.in_progress',
  'info.status.planned',
  'info.wave',
  'info.comingSoon',
  // Хвост тик. 1797603534: статусы версий в истории (web)
  'info.version.released',
  'info.version.planned',
] as const;

describe('i18n инфо-узлов — 20 языков', () => {
  it('все ключи существуют и заполнены на всех 20 языках', () => {
    expect(LANGUAGE_CODES).toHaveLength(20);
    for (const key of INFO_KEYS) {
      const entry = translations[key];
      expect(entry, key).toBeDefined();
      for (const locale of LANGUAGE_CODES) {
        const value = entry?.[locale];
        expect(typeof value, `${key}.${locale}`).toBe('string');
        expect((value as string).length, `${key}.${locale}`).toBeGreaterThan(0);
      }
    }
  });

  it('key «info.wave» содержит плейсхолдер {n}', () => {
    for (const locale of LANGUAGE_CODES) {
      expect(translations['info.wave'][locale]).toContain('{n}');
    }
  });
});