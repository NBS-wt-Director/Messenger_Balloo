// Коды прав администраторов по модулям (тик. 1797324754, решение владельца
// 15.12.2026). Два независимых пространства:
//   - глобально (узел «Админ»): выдаёт superadmin, хранится в AdminPermission;
//   - в чате/канале: выдаёт owner чата, хранится в ChatAdminPermission.
// Право = код модуля в списке `permissions`; boolean-флаги не используются.

export const ADMIN_MODULES = [
  'reactions.manage',
  'users.manage',
  'chats.manage',
  'content.manage',
  'support.manage',
  'reports.manage',
  'audit.view',
  'settings.manage',
  // Тик. 1797603512 (решение владельца 16.12.2026, ответ 22 «а»):
  // новые модули разделов админки; выдаёт только superadmin.
  'chats.read',
  'chats.moderate',
  'stories.moderate',
  'calls.read',
  'payments.read',
  'invites.read',
  'devices.read',
] as const;

export type AdminModule = (typeof ADMIN_MODULES)[number];

export const CHAT_ADMIN_MODULES = [
  'reactions.manage',
  'members.manage',
  'roles.manage',
  'messages.moderate',
  'media.manage',
  'settings.manage',
  'bots.manage',
  'export.manage',
  // Тик. 1797749000 (решение владельца 20.12.2026, ответ 1.1): мут и бан
  // участника — отдельное модерационное право. `members.manage` — это состав
  // участников (добавить/исключить/роль), поэтому мут/бан не переиспользуют
  // его код: owner выдаёт «Модерацию участников» в «Права админов» чата.
  'members.moderate',
] as const;

export type ChatAdminModule = (typeof CHAT_ADMIN_MODULES)[number];

export const REACTIONS_MANAGE = 'reactions.manage';

/** Человекочитаемые подписи модулей для UI (админка и настройки чата). */
export const ADMIN_MODULE_LABELS: Record<AdminModule, string> = {
  'reactions.manage': 'Реакции (набор и статистика)',
  'users.manage': 'Пользователи',
  'chats.manage': 'Чаты',
  'content.manage': 'Контент (блог, фичи, объявления)',
  'support.manage': 'Поддержка',
  'reports.manage': 'Жалобы',
  'audit.view': 'Просмотр журнала действий',
  'settings.manage': 'Настройки системы',
  // Тик. 1797603512: подписи новых модулей (порядок разделов — ответ 19).
  'chats.read': 'Чаты и сообщения (просмотр)',
  'chats.moderate': 'Модерация чатов',
  'stories.moderate': 'Модерация историй',
  'calls.read': 'Звонки (просмотр)',
  'payments.read': 'Платежи и баллы (просмотр)',
  'invites.read': 'Приглашения (просмотр)',
  'devices.read': 'Устройства (просмотр)',
};

export const CHAT_ADMIN_MODULE_LABELS: Record<ChatAdminModule, string> = {
  'reactions.manage': 'Реакции (набор и статистика)',
  'members.manage': 'Участники',
  'roles.manage': 'Роли и права',
  'messages.moderate': 'Модерация сообщений',
  'media.manage': 'СМИ',
  'settings.manage': 'Настройки чата',
  'bots.manage': 'Боты',
  'export.manage': 'Экспорт/импорт',
  // Тик. 1797749000: мут/бан участника (ответ 1.1).
  'members.moderate': 'Модерация участников (мут и бан)',
};
