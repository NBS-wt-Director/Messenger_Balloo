import type { TranslationKey } from '@balloo/shared';

export interface LearningGuide {
  id: string;
  version: number;
  titleKey: TranslationKey;
  hints: { icon: string; textKey: TranslationKey }[];
}

// Increment a guide's version when the screen gains user-facing capabilities; this triggers a one-time prompt on each device.
const GUIDES: { pattern: RegExp; guide: LearningGuide }[] = [
  {
    pattern: /^\/(?:polls(?:\/[^/]+)?|chat\/[^/]+\/poll)$/,
    guide: {
      id: 'polls', version: 1, titleKey: 'guide.polls.title', hints: [
        { icon: '📊', textKey: 'guide.polls.hint1' },
        { icon: '☑️', textKey: 'guide.polls.hint2' },
        { icon: '👁️', textKey: 'guide.polls.hint3' },
      ],
    },
  },
  {
    pattern: /^\/chat(?:\/[^/]+)?$/,
    guide: {
      id: 'chat',
      version: 2,
      titleKey: 'guide.chat.title',
      hints: [
        { icon: '💬', textKey: 'guide.chat.hint1' },
        { icon: '🔎', textKey: 'guide.chat.hint2' },
        { icon: '✍️', textKey: 'guide.chat.hint3' },
        { icon: '↩️', textKey: 'guide.chat.hint4' },
      ],
    },
  },
  {
    pattern: /^\/group\/[^/]+\/voice$/,
    guide: {
      id: 'voice-channels', version: 1, titleKey: 'guide.voice-channels.title', hints: [
        { icon: '🔊', textKey: 'guide.voice-channels.hint1' },
        { icon: '🎤', textKey: 'guide.voice-channels.hint2' },
        { icon: '🚪', textKey: 'guide.voice-channels.hint3' },
        { icon: '🛠️', textKey: 'guide.voice-channels.hint4' }
      ],
    },
  },
  {
    pattern: /^\/(?:group|channel)(?:\/.*)?$/,
    guide: {
      id: 'groups-channels', version: 1, titleKey: 'guide.groups-channels.title', hints: [
        { icon: '👥', textKey: 'guide.groups-channels.hint1' },
        { icon: '⚙️', textKey: 'guide.groups-channels.hint2' },
        { icon: '🔗', textKey: 'guide.groups-channels.hint3' },
      ],
    },
  },
  {
    pattern: /^\/(?:contacts|contact-groups)(?:\/.*)?$/,
    guide: {
      id: 'contacts', version: 1, titleKey: 'guide.contacts.title', hints: [
        { icon: '👥', textKey: 'guide.contacts.hint1' },
        { icon: '🔍', textKey: 'guide.contacts.hint2' },
        { icon: '💬', textKey: 'guide.contacts.hint3' },
      ],
    },
  },
  {
    pattern: /^\/(?:search|archive)$/,
    guide: {
      id: 'search-archive', version: 1, titleKey: 'guide.search-archive.title', hints: [
        { icon: '🔎', textKey: 'guide.search-archive.hint1' },
        { icon: '🗂️', textKey: 'guide.search-archive.hint2' },
        { icon: '↩️', textKey: 'guide.search-archive.hint3' },
      ],
    },
  },
  {
    pattern: /^\/(?:chats\/[^/]+\/attachments)$/,
    guide: {
      id: 'chat-attachments', version: 1, titleKey: 'guide.chat-attachments.title', hints: [
        { icon: '📎', textKey: 'guide.chat-attachments.hint1' },
        { icon: '🔍', textKey: 'guide.chat-attachments.hint2' },
        { icon: '↩️', textKey: 'guide.chat-attachments.hint3' },
      ],
    },
  },
  {
    pattern: /^\/messages\/[^/]+\/edit$/,
    guide: {
      id: 'message-edit', version: 1, titleKey: 'guide.message-edit.title', hints: [
        { icon: '✏️', textKey: 'guide.message-edit.hint1' },
        { icon: '💾', textKey: 'guide.message-edit.hint2' },
      ],
    },
  },
  {
    pattern: /^\/messages\/[^/]+\/report$/,
    guide: {
      id: 'message-report', version: 1, titleKey: 'guide.message-report.title', hints: [
        { icon: '🚩', textKey: 'guide.message-report.hint1' },
        { icon: '📨', textKey: 'guide.message-report.hint2' },
      ],
    },
  },
  {
    pattern: /^\/stories(?:\/.*)?$/,
    guide: {
      id: 'stories', version: 1, titleKey: 'guide.stories.title', hints: [
        { icon: '◉', textKey: 'guide.stories.hint1' },
        { icon: '➕', textKey: 'guide.stories.hint2' },
        { icon: '💡', textKey: 'guide.stories.hint3' },
      ],
    },
  },
  {
    pattern: /^\/story-view$/,
    guide: {
      id: 'story-view', version: 1, titleKey: 'guide.story-view.title', hints: [
        { icon: '◉', textKey: 'guide.story-view.hint1' },
        { icon: '◀️', textKey: 'guide.story-view.hint2' },
        { icon: '🔗', textKey: 'guide.story-view.hint3' },
        { icon: '✕', textKey: 'guide.story-view.hint4' },
      ],
    },
  },
  {
    pattern: /^\/calls$/,
    guide: {
      id: 'call-history', version: 1, titleKey: 'guide.call-history.title', hints: [
        { icon: '📞', textKey: 'guide.call-history.hint1' },
        { icon: '🎧', textKey: 'guide.call-history.hint2' },
        { icon: '➕', textKey: 'guide.call-history.hint3' },
        { icon: '⚙️', textKey: 'guide.call-history.hint4' },
      ],
    },
  },
  {
    pattern: /^\/active-call$/,
    guide: {
      id: 'active-call', version: 1, titleKey: 'guide.active-call.title', hints: [
        { icon: '🎤', textKey: 'guide.active-call.hint1' },
        { icon: '📹', textKey: 'guide.active-call.hint2' },
        { icon: '🖥️', textKey: 'guide.active-call.hint3' },
        { icon: '☎️', textKey: 'guide.active-call.hint4' },
      ],
    },
  },
  {
    pattern: /^\/group-call$/,
    guide: {
      id: 'group-call', version: 1, titleKey: 'guide.group-call.title', hints: [
        { icon: '🎤', textKey: 'guide.active-call.hint1' },
        { icon: '📹', textKey: 'guide.active-call.hint2' },
        { icon: '🖥️', textKey: 'guide.group-call.hint3' },
        { icon: '🚪', textKey: 'guide.group-call.hint4' },
      ],
    },
  },
  {
    pattern: /^\/settings\/privacy$/,
    guide: {
      id: 'privacy-settings', version: 1, titleKey: 'guide.privacy-settings.title', hints: [
        { icon: '🔒', textKey: 'guide.privacy-settings.hint1' },
        { icon: '🛡️', textKey: 'guide.privacy-settings.hint2' },
        { icon: 'ℹ️', textKey: 'guide.privacy-settings.hint3' },
      ],
    },
  },
  {
    pattern: /^\/settings\/blocked$/,
    guide: {
      id: 'blocked-users', version: 1, titleKey: 'guide.blocked-users.title', hints: [
        { icon: '🔎', textKey: 'guide.blocked-users.hint1' },
        { icon: '➕', textKey: 'guide.blocked-users.hint2' },
        { icon: '↩️', textKey: 'guide.blocked-users.hint3' },
      ],
    },
  },
  {
    pattern: /^\/settings(?:\/.*)?$/,
    guide: {
      id: 'settings', version: 1, titleKey: 'guide.settings.title', hints: [
        { icon: '⚙️', textKey: 'guide.settings.hint1' },
        { icon: '🔐', textKey: 'guide.settings.hint2' },
        { icon: '🔔', textKey: 'guide.settings.hint3' },
        { icon: '✅', textKey: 'guide.settings.hint4' },
      ],
    },
  },
  {
    pattern: /^\/profile\/[^/]+$/,
    guide: {
      id: 'public-profile', version: 1, titleKey: 'guide.public-profile.title', hints: [
        { icon: '👤', textKey: 'guide.public-profile.hint1' },
        { icon: '💬', textKey: 'guide.public-profile.hint2' },
        { icon: '🛡️', textKey: 'guide.public-profile.hint3' },
      ],
    },
  },
  {
    pattern: /^\/(?:profile|accounts|my-devices)(?:\/.*)?$/,
    guide: {
      id: 'profile', version: 1, titleKey: 'guide.profile.title', hints: [
        { icon: '👤', textKey: 'guide.profile.hint1' },
        { icon: '🖼️', textKey: 'guide.profile.hint2' },
        { icon: '📱', textKey: 'guide.profile.hint3' },
      ],
    },
  },
  {
    pattern: /^\/invites(?:\/.*)?$/,
    guide: {
      id: 'invites', version: 1, titleKey: 'guide.invites.title', hints: [
        { icon: '🔗', textKey: 'guide.invites.hint1' },
        { icon: '📋', textKey: 'guide.invites.hint2' },
        { icon: '⏳', textKey: 'guide.invites.hint3' },
      ],
    },
  },
  {
    pattern: /^\/join\/[^/]+$/,
    guide: {
      id: 'join-invite', version: 1, titleKey: 'guide.join-invite.title', hints: [
        { icon: '👤', textKey: 'guide.join-invite.hint1' },
        { icon: '✉️', textKey: 'guide.join-invite.hint2' },
        { icon: '✅', textKey: 'guide.join-invite.hint3' },
        { icon: '📝', textKey: 'guide.join-invite.hint4' },
      ],
    },
  },
  {
    pattern: /^\/donat$/,
    guide: {
      id: 'donat', version: 1, titleKey: 'guide.donat.title', hints: [
        { icon: '📱', textKey: 'guide.donat.hint1' },
        { icon: '📞', textKey: 'guide.donat.hint2' },
        { icon: 'ℹ️', textKey: 'guide.donat.hint3' },
      ],
    },
  },
  {
    pattern: /^\/my-donates$/,
    guide: {
      id: 'my-donates', version: 1, titleKey: 'guide.my-donates.title', hints: [
        { icon: '📊', textKey: 'guide.my-donates.hint1' },
        { icon: '🔁', textKey: 'guide.my-donates.hint2' },
        { icon: '🧾', textKey: 'guide.my-donates.hint3' },
        { icon: '💝', textKey: 'guide.my-donates.hint4' },
      ],
    },
  },
  {
    pattern: /^\/balance$/,
    guide: {
      id: 'balance', version: 1, titleKey: 'guide.balance.title', hints: [
        { icon: '💰', textKey: 'guide.balance.hint1' },
        { icon: 'ℹ️', textKey: 'guide.balance.hint2' },
        { icon: '❤️', textKey: 'guide.balance.hint3' },
      ],
    },
  },
  {
    pattern: /^\/bots$/,
    guide: {
      id: 'bots', version: 1, titleKey: 'guide.bots.title', hints: [
        { icon: '➕', textKey: 'guide.bots.hint1' },
        { icon: '🔑', textKey: 'guide.bots.hint2' },
        { icon: '📚', textKey: 'guide.bots.hint3' },
      ],
    },
  },
  {
    pattern: /^\/login$/,
    guide: {
      id: 'login', version: 1, titleKey: 'guide.login.title', hints: [
        { icon: '✉️', textKey: 'guide.login.hint1' },
        { icon: '🔑', textKey: 'guide.login.hint2' },
        { icon: '📱', textKey: 'guide.login.hint3' },
        { icon: '📘', textKey: 'guide.login.hint4' },
      ],
    },
  },
  {
    pattern: /^\/reset-password$/,
    guide: {
      id: 'password-reset', version: 1, titleKey: 'guide.password-reset.title', hints: [
        { icon: '✉️', textKey: 'guide.password-reset.hint1' },
        { icon: '📨', textKey: 'guide.password-reset.hint2' },
        { icon: '🔑', textKey: 'guide.password-reset.hint3' },
      ],
    },
  },
  {
    pattern: /^\/two-factor$/,
    guide: {
      id: 'two-factor', version: 1, titleKey: 'guide.two-factor.title', hints: [
        { icon: '📨', textKey: 'guide.two-factor.hint1' },
        { icon: '⏱️', textKey: 'guide.two-factor.hint2' },
        { icon: '🔐', textKey: 'guide.two-factor.hint3' },
      ],
    },
  },
  {
    pattern: /^\/(?:add-device|pair-scan)$/,
    guide: {
      id: 'device-pairing', version: 1, titleKey: 'guide.device-pairing.title', hints: [
        { icon: '📱', textKey: 'guide.device-pairing.hint1' },
        { icon: '🔓', textKey: 'guide.device-pairing.hint2' },
        { icon: '⌛', textKey: 'guide.device-pairing.hint3' },
      ],
    },
  },
  {
    pattern: /^\/support$/,
    guide: {
      id: 'support', version: 1, titleKey: 'guide.support.title', hints: [
        { icon: '❔', textKey: 'guide.support.hint1' },
        { icon: '📝', textKey: 'guide.support.hint2' },
        { icon: '🔒', textKey: 'guide.support.hint3' },
      ],
    },
  },
  {
    pattern: /^\/onboarding$/,
    guide: {
      id: 'onboarding', version: 1, titleKey: 'guide.onboarding.title', hints: [
        { icon: '👋', textKey: 'guide.onboarding.hint1' },
        { icon: '●', textKey: 'guide.onboarding.hint2' },
        { icon: '⏭️', textKey: 'guide.onboarding.hint3' },
      ],
    },
  },
  {
    pattern: /^\/register$/,
    guide: {
      id: 'register', version: 1, titleKey: 'guide.register.title', hints: [
        { icon: '📝', textKey: 'guide.register.hint1' },
        { icon: '📨', textKey: 'guide.register.hint2' },
        { icon: '📘', textKey: 'guide.register.hint3' },
      ],
    },
  },
];

const DEFAULT_GUIDE: LearningGuide = {
  id: 'general',
  version: 1,
  titleKey: 'guide.general.title',
  hints: [
    { icon: '🧭', textKey: 'guide.general.hint1' },
    { icon: '👤', textKey: 'guide.general.hint2' },
    { icon: '❔', textKey: 'guide.general.hint3' },
  ],
};

// тик. 1798401128 (вопрос 5а): правовая/служебная страница — не место для
// обучения, поэтому дефолтный гайд «Навигация по Balloo» на этих маршрутах
// не показывается. Свои (не дефолтные) гайды эти маршруты не получают.
const DEFAULT_GUIDE_SUPPRESSED_PATHS: RegExp[] = [
  /^\/privacy$/, // политика конфиденциальности
  /^\/rules$/, // правила пользования
  /^\/cookies$/, // политика cookie
  /^\/about(?:-[^/]+)?(?:\/.*)?$/, // все about-экраны: /about-balloo, /about-company, ...
  /^\/for_kassa$/, // страница для касс
];

export function getLearningGuide(pathname: string): LearningGuide | null {
  const matched = GUIDES.find(({ pattern }) => pattern.test(pathname))?.guide;
  if (matched) return matched;
  if (DEFAULT_GUIDE_SUPPRESSED_PATHS.some((pattern) => pattern.test(pathname))) return null;
  return DEFAULT_GUIDE;
}

const STORAGE_KEY = 'balloo.learning-guides.v1';

type GuideProgress = Record<string, number>;

export function getCompletedGuideVersion(storage: Pick<Storage, 'getItem'>, guideId: string): number {
  try {
    const progress = JSON.parse(storage.getItem(STORAGE_KEY) || '{}') as GuideProgress;
    return typeof progress[guideId] === 'number' ? progress[guideId] : 0;
  } catch {
    return 0;
  }
}

export function shouldPromptForGuide(storage: Pick<Storage, 'getItem'>, guide: LearningGuide): boolean {
  return getCompletedGuideVersion(storage, guide.id) < guide.version;
}

export function markGuideSeen(storage: Pick<Storage, 'getItem' | 'setItem'>, guide: LearningGuide): void {
  try {
    const progress = JSON.parse(storage.getItem(STORAGE_KEY) || '{}') as GuideProgress;
    progress[guide.id] = guide.version;
    storage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Learning remains available even when browser storage is disabled.
  }
}
