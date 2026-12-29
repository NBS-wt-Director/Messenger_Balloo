import { describe, expect, it } from 'vitest';
import { getCompletedGuideVersion, getLearningGuide, markGuideSeen, shouldPromptForGuide } from '@/components/chrome/learningGuides';

describe('learning guides', () => {
  it('returns an explanation tied to the current route', () => {
    const chat = getLearningGuide('/chat/abc');
    const settings = getLearningGuide('/settings/privacy');

    expect(chat?.id).toBe('chat');
    expect(chat?.hints.some(({ textKey }) => textKey.startsWith('guide.chat.'))).toBe(true);
    expect(settings?.id).toBe('privacy-settings');
    expect(settings?.hints.some(({ textKey }) => textKey.startsWith('guide.privacy-settings.'))).toBe(true);
  });

  it('covers the key user flows with dedicated guides instead of the generic fallback', () => {
    const routes: [string, string][] = [
      ['/polls/42', 'polls'],
      ['/chat/c1/poll', 'polls'],
      ['/group/g1/voice', 'voice-channels'],
      ['/messages/m1/edit', 'message-edit'],
      ['/messages/m1/report', 'message-report'],
      ['/chats/c1/attachments', 'chat-attachments'],
      ['/reset-password', 'password-reset'],
      ['/two-factor', 'two-factor'],
      ['/add-device', 'device-pairing'],
      ['/pair-scan', 'device-pairing'],
      ['/support', 'support'],
      ['/profile/alex', 'public-profile'],
      ['/onboarding', 'onboarding'],
      ['/calls', 'call-history'],
      ['/active-call', 'active-call'],
      ['/group-call', 'group-call'],
    ];

    routes.forEach(([pathname, expectedId]) => {
      expect(getLearningGuide(pathname)?.id, pathname).toBe(expectedId);
    });
  });

  it('stores the seen version per screen so a newer guide prompts again', () => {
    const storage = window.localStorage;
    storage.removeItem('balloo.learning-guides.v1');
    const guide = getLearningGuide('/group-call')!;

    expect(getCompletedGuideVersion(storage, guide.id)).toBe(0);
    markGuideSeen(storage, guide);
    expect(getCompletedGuideVersion(storage, guide.id)).toBe(guide.version);
    expect(shouldPromptForGuide(storage, { ...guide, version: guide.version + 1 })).toBe(true);
    expect(shouldPromptForGuide(storage, guide)).toBe(false);
  });

  it('не показывает дефолтный гайд на правовых и служебных страницах (тик. 1798401128)', () => {
    const suppressed = [
      '/privacy',
      '/rules',
      '/cookies',
      '/about',
      '/about-balloo',
      '/about-company',
      '/for_kassa',
    ];

    suppressed.forEach((pathname) => {
      expect(getLearningGuide(pathname), pathname).toBeNull();
    });

    // Подавление касается только дефолтного гайда: у настроек приватности свой гайд.
    expect(getLearningGuide('/settings/privacy')?.id).toBe('privacy-settings');
    // На обычных страницах без своего гайда дефолтный остаётся.
    expect(getLearningGuide('/some-page')?.id).toBe('general');
  });

  it('покрывает гайдами экраны вопроса 6 (тик. 1798401128)', () => {
    const routes: [string, string][] = [
      ['/story-view', 'story-view'],
      ['/balance', 'balance'],
      ['/bots', 'bots'],
      ['/donat', 'donat'],
      ['/my-donates', 'my-donates'],
      ['/join/ABC123', 'join-invite'],
    ];

    routes.forEach(([pathname, expectedId]) => {
      const guide = getLearningGuide(pathname);
      expect(guide?.id, pathname).toBe(expectedId);
      expect(guide?.hints.length, pathname).toBeGreaterThan(0);
    });
  });
});
