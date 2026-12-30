// sectionTitles — заголовок раздела для единой шапки (тик. 1795292000).
// MainLayout рендерит один и тот же AppTopbar на всех экранах приложения;
// заголовок в нём должен соответствовать текущему разделу, а не «Чаты» всегда.
//
// i18n (тик. 1798401130 Ф1): заголовки — ключи словаря `section.*`
// (@balloo/shared); переводчик передаётся вызывающей стороной (MainLayout
// из useI18n). Значения во всех локалях — ru-текст до вычитки (Ф6).

import type { TranslationKey } from '@balloo/shared';

type T = (key: TranslationKey, vars?: Record<string, string | number>) => string;

export const SECTION_TITLE_KEYS = {
  chats: 'section.chats',
  archive: 'section.archive',
  profile: 'section.profile',
  accounts: 'section.accounts',
  contacts: 'section.contacts',
  contactGroups: 'section.contactGroups',
  settings: 'section.settings',
  notifications: 'section.notifications',
  privacy: 'section.privacy',
  blocked: 'section.blocked',
  search: 'section.search',
  stories: 'section.stories',
  newStory: 'section.newStory',
  polls: 'section.polls',
  calls: 'section.calls',
  knowledge: 'section.knowledge',
  newPage: 'section.newPage',
  newGroup: 'section.newGroup',
  newChannel: 'section.newChannel',
  poll: 'section.poll',
  groupSettings: 'section.groupSettings',
  channelSettings: 'section.channelSettings',
  channel: 'section.channel',
  balloo: 'section.balloo',
} as const satisfies Record<string, TranslationKey>;

/** Заголовок раздела по пути (hash-роутер: pathname без '#' и query). */
export function sectionTitleForPath(pathname: string, t: T): string {
  const path = (pathname || '/').replace(/\/+$/, '') || '/';

  // Точные совпадения — раньше префиксных (иначе /chat/:id/poll попадёт в /chat)
  if (path === '/chat') return t('section.chats');
  if (path === '/archive') return t('section.archive');
  if (path === '/profile') return t('section.profile');
  if (path === '/accounts') return t('section.accounts');
  if (path === '/contacts') return t('section.contacts');
  if (path === '/contact-groups') return t('section.contactGroups');
  if (path === '/settings') return t('section.settings');
  if (path === '/settings/notifications') return t('section.notifications');
  if (path === '/settings/privacy') return t('section.privacy');
  if (path === '/settings/blocked') return t('section.blocked');
  if (path === '/search') return t('section.search');
  if (path === '/stories') return t('section.stories');
  if (path === '/stories/create') return t('section.newStory');
  if (path === '/polls') return t('section.polls');
  if (path === '/calls') return t('section.calls');
  if (path === '/knowledge') return t('section.knowledge');
  if (path === '/knowledge/create') return t('section.newPage');
  if (path === '/group/create') return t('section.newGroup');
  if (path === '/channel/create') return t('section.newChannel');
  // тик. 1798401122: /hiring/* скрыты до переноса на command.balloo.su (вопрос 35);
  // заголовки вакансий/откликов — при возврате (ключи section.*, см. историю тикета)

  // Префиксные правила
  if (path.startsWith('/chat/') && path.endsWith('/poll')) return t('section.poll');
  if (path.startsWith('/chat/')) return t('section.chats');
  if (path.startsWith('/profile/')) return t('section.profile');
  if (path.startsWith('/settings/')) return t('section.settings');
  if (path.startsWith('/group/') && path.endsWith('/settings')) return t('section.groupSettings');
  if (path.startsWith('/channel/') && path.endsWith('/settings')) return t('section.channelSettings');
  if (path.startsWith('/channel/')) return t('section.channel');
  if (path.startsWith('/stories/')) return t('section.stories');
  if (path.startsWith('/polls/')) return t('section.polls');
  if (path.startsWith('/knowledge/page/') || path.startsWith('/knowledge/edit/')) return t('section.knowledge');
  // тик. 1798401122: /hiring/* скрыты (вопрос 35); заголовки — при возврате
  // (ключи section.*, см. историю тикета)

  return t('section.balloo');
}
