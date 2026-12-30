// Тесты заголовка раздела для единой шапки (тик. 1795292000).
// i18n (тик. 1798401130 Ф1): t() — ключ словаря; проверяем маппинг ключей.
import { describe, it, expect } from 'vitest';
import { sectionTitleForPath } from '@/components/chrome/sectionTitles';

describe('sectionTitleForPath', () => {
  const t = (key: string) => key;

  const cases: [string, string][] = [
    ['/chat', 'section.chats'],
    ['/chat/abc', 'section.chats'],
    ['/chat/abc/poll', 'section.poll'],
    ['/contacts', 'section.contacts'],
    ['/stories', 'section.stories'],
    ['/stories/create', 'section.newStory'],
    ['/settings', 'section.settings'],
    ['/settings/privacy', 'section.privacy'],
    ['/profile/bob', 'section.profile'],
    ['/channel/abc', 'section.channel'],
    ['/channel/abc/settings', 'section.channelSettings'],
    ['/unknown-route', 'section.balloo'],
  ];

  for (const [path, title] of cases) {
    it(`${path} → ${title}`, () => {
      expect(sectionTitleForPath(path, t)).toBe(title);
    });
  }
});
