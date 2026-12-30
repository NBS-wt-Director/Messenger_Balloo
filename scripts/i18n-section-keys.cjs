#!/usr/bin/env node
// Одноразовый: ключи section.* в словарь (тик. 1798401130 Ф1, заголовки разделов).
const LOCALES = ['ru','en','tt','ba','ce','cv','av','dar','udm','lez','kbd','chm','os','sah','bua','uk','zh','hi','be','fr'];
const ru = {
  chats: 'Чаты', archive: 'Архив', profile: 'Профиль', accounts: 'Аккаунты',
  contacts: 'Контакты', contactGroups: 'Группы контактов', settings: 'Настройки',
  notifications: 'Уведомления', privacy: 'Приватность', blocked: 'Заблокированные',
  search: 'Поиск', stories: 'Истории', newStory: 'Новая история', polls: 'Опросы',
  calls: 'Звонки', knowledge: 'База знаний', newPage: 'Новая страница',
  newGroup: 'Новая группа', newChannel: 'Новый канал', poll: 'Опрос',
  groupSettings: 'Настройки группы', channelSettings: 'Настройки канала',
  channel: 'Канал', balloo: 'Balloo',
};
const en = {
  chats: 'Chats', archive: 'Archive', profile: 'Profile', accounts: 'Accounts',
  contacts: 'Contacts', contactGroups: 'Contact groups', settings: 'Settings',
  notifications: 'Notifications', privacy: 'Privacy', blocked: 'Blocked',
  search: 'Search', stories: 'Stories', newStory: 'New story', polls: 'Polls',
  calls: 'Calls', knowledge: 'Knowledge base', newPage: 'New page',
  newGroup: 'New group', newChannel: 'New channel', poll: 'Poll',
  groupSettings: 'Group settings', channelSettings: 'Channel settings',
  channel: 'Channel', balloo: 'Balloo',
};

const f = 'packages/shared/src/i18n/translations.ts';
const fs = require('fs');
let s = fs.readFileSync(f, 'utf8');

if (s.includes("'section.chats'")) { console.log('уже добавлено'); process.exit(0); }

const union = Object.keys(ru).map((k) => `  | 'section.${k}'`).join('\n');
s = s.replace("  | 'learning.help.understood'", `  | 'learning.help.understood'\n${union}`);

const anchor = s.lastIndexOf('\n};');
const block = Object.keys(ru).map((k) => {
  const lines = LOCALES.map((l) => `    ${l}: ${JSON.stringify(l === 'ru' ? ru[k] : en[k])},`).join('\n');
  return `  '${k}': {\n${lines}\n  },`.replace(`'${k}'`, `'section.${k}'`);
}).join('\n');
s = s.slice(0, anchor) + '\n' + block + s.slice(anchor);
fs.writeFileSync(f, s);
console.log('ok');
