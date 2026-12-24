import { Router } from 'express';

const router = Router() as import('express').Router;
import {
  createChat,
  getChats,
  getNotesChat,
  getChatInfo,
  updateChat,
  deleteChat,
  addMember,
  removeMember,
  joinByInvite,
  createInviteLink,
  leaveChat,
  setChatMuted,
  getChatSettings,
  updateChatSettings,
  getChatAttachments,
  updateMemberRole,
  removeAdmin,
  updateAdminRole,
  exportChat,
  exportChatMembers,
  importChatMembers,
  createJoinRequest,
  listJoinRequests,
  approveJoinRequest,
  rejectJoinRequest,
  acceptRules,
  listRulesAcceptances,
  listTemplates,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  useTemplate,
} from '../controllers/chatController';
import {
  createScheduled,
  getScheduled,
  cancelScheduled,
} from '../controllers/scheduledController';
import { authRequired } from '../middleware/auth';
import {
  chatListReactions,
  chatAddReaction,
  chatDeleteReaction,
  chatReactionStats,
  chatListAdmins,
  chatSetAdminPermissions,
} from '../controllers/reactionController';
import { requireChatAdminPermission } from '../middleware/permissions';
import { issueChatMemberWarningCtrl } from '../controllers/warningController';
import {
  muteChatMemberCtrl,
  unmuteChatMemberCtrl,
  banChatMemberCtrl,
  unbanChatMemberCtrl,
  getMemberRestrictionsCtrl,
  listChatRestrictionsCtrl,
  getMyChatBansCtrl,
  submitChatBanAppealCtrl,
  getChatBanAppealStatusCtrl,
} from '../controllers/restrictionController';

// ============================================================
// POST /api/chats — создание чата (group/channel)
// ============================================================
router.post('/', authRequired, createChat);

// ============================================================
// GET /api/chats — список чатов пользователя
// ============================================================
router.get('/', authRequired, getChats);

// ============================================================
// GET /api/chats/notes — чат «Заметки» (self-chat)
// ============================================================
router.get('/notes', authRequired, getNotesChat);

// ============================================================
// GET /api/chats/:id — информация о чате
// ============================================================
router.get('/:id', authRequired, getChatInfo);

// ============================================================
// PUT /api/chats/:id — обновление чата
// ============================================================
router.put('/:id', authRequired, updateChat);

// ============================================================
// DELETE /api/chats/:id — удаление чата
// ============================================================
router.delete('/:id', authRequired, deleteChat);

// ============================================================
// POST /api/chats/:id/members — добавить участника
// ============================================================
router.post('/:id/members', authRequired, addMember);

// ============================================================
// DELETE /api/chats/:id/members/:userId — удалить участника
// ============================================================
router.delete('/:id/members/:userId', authRequired, removeMember);

// ============================================================
// POST /api/chats/:id/invite — создать invite link
// ============================================================
router.post('/:id/invite', authRequired, createInviteLink);

// ============================================================
// POST /api/chats/invite/:code — присоединиться по invite link
// ============================================================
router.post('/invite/:code', authRequired, joinByInvite);

// ============================================================
// POST /api/chats/:id/leave — выйти из чата
// ============================================================
router.post('/:id/leave', authRequired, leaveChat);

// ============================================================
// PATCH /api/chats/:id/mute — заглушить чат (тик. 1796458062 C4)
// ============================================================
router.patch('/:id/mute', authRequired, setChatMuted);

// ============================================================
// Настройки чата/канала (тик. 1796458062 G2)
// ============================================================
router.get('/:id/settings', authRequired, getChatSettings);
router.patch('/:id/settings', authRequired, updateChatSettings);

// ============================================================
// GET /api/chats/:id/attachments — вложения чата (тик. 1792335000)
// ============================================================
router.get('/:id/attachments', authRequired, getChatAttachments);

// ============================================================
// PUT /api/chats/:id/members/:userId/role — изменить роль участника
// ============================================================
router.put('/:id/members/:userId/role', authRequired, updateMemberRole);

// ============================================================
// DELETE /api/chats/:id/admins/:adminId — удалить админа
// ============================================================
router.delete('/:id/admins/:adminId', authRequired, removeAdmin);

// ============================================================
// PUT /api/chats/:id/admins/:adminId/role — изменить роль админа
// ============================================================
router.put('/:id/admins/:adminId/role', authRequired, updateAdminRole);

// ============================================================
// GET /api/chats/:id/export — экспорт чата (html | json | csv)
// ============================================================
router.get('/:id/export', authRequired, exportChat);

// ============================================================
// Экспорт/импорт участников (решение владельца 23.12.2026,
// тик. 1798026591, ответ 7):
// GET  /api/chats/:id/export/members?format=json|csv
// POST /api/chats/:id/import/members  { format, data }
// ============================================================
router.get('/:id/export/members', authRequired, exportChatMembers);
router.post('/:id/import/members', authRequired, importChatMembers);

// ============================================================
// Заявки на вступление и правила группы (решение владельца
// 23.12.2026, тик. 1798026591, ответы 5 и 14):
// POST /api/chats/:id/join-request
// GET  /api/chats/:id/join-requests
// POST /api/chats/:id/join-requests/:requestId/approve
// POST /api/chats/:id/join-requests/:requestId/reject
// POST /api/chats/:id/rules/accept
// GET  /api/chats/:id/rules/acceptances
// ============================================================
router.post('/:id/join-request', authRequired, createJoinRequest);
router.get('/:id/join-requests', authRequired, listJoinRequests);
router.post('/:id/join-requests/:requestId/approve', authRequired, approveJoinRequest);
router.post('/:id/join-requests/:requestId/reject', authRequired, rejectJoinRequest);
router.post('/:id/rules/accept', authRequired, acceptRules);
router.get('/:id/rules/acceptances', authRequired, listRulesAcceptances);

// ============================================================
// Шаблоны сообщений группы (тик. 1798055600, решение владельца §31 п.9):
// GET    /api/chats/:id/templates
// POST   /api/chats/:id/templates
// PATCH  /api/chats/:id/templates/:templateId
// DELETE /api/chats/:id/templates/:templateId
// POST   /api/chats/:id/templates/:templateId/use
// ============================================================
router.get('/:id/templates', authRequired, listTemplates);
router.post('/:id/templates', authRequired, createTemplate);
router.patch('/:id/templates/:templateId', authRequired, updateTemplate);
router.delete('/:id/templates/:templateId', authRequired, deleteTemplate);
router.post('/:id/templates/:templateId/use', authRequired, useTemplate);

// ============================================================
// Отложенные сообщения (тик. 1796027870 C7)
// POST   /api/chats/:id/scheduled — поставить в очередь
// GET    /api/chats/:id/scheduled — список отложенных автора
// DELETE /api/chats/:id/scheduled/:scheduledId — отменить
// ============================================================
router.post('/:id/scheduled', authRequired, createScheduled);
router.get('/:id/scheduled', authRequired, getScheduled);
router.delete('/:id/scheduled/:scheduledId', authRequired, cancelScheduled);

// ============================================================
// Реакции чата/канала (тик. 1797324754)
// GET    /api/chats/:id/reactions — набор чата для пикера (участнику)
// POST   /api/chats/:id/reactions — добавить эмодзи (reactions.manage)
// DELETE /api/chats/:id/reactions/:reactionId — удалить неиспользуемый (reactions.manage)
// GET    /api/chats/:id/reactions/stats — статистика чата (reactions.manage)
// GET    /api/chats/:id/reactions/admins — админы чата и их права
// PUT    /api/chats/:id/reactions/admins/:userId — выдать права (только owner)
// ============================================================
router.get('/:id/reactions', authRequired, chatListReactions);
router.get('/:id/reactions/stats', authRequired, requireChatAdminPermission('reactions.manage'), chatReactionStats);
router.get('/:id/reactions/admins', authRequired, chatListAdmins);
router.post('/:id/reactions', authRequired, requireChatAdminPermission('reactions.manage'), chatAddReaction);
router.delete('/:id/reactions/:reactionId', authRequired, requireChatAdminPermission('reactions.manage'), chatDeleteReaction);
router.put('/:id/reactions/admins/:userId', authRequired, chatSetAdminPermissions);

// ============================================================
// Предупреждения участника (тик. 1797603514, ответ 23.2 «б»):
// админ чата выдаёт предупреждение в рамках своего чата.
// Право: members.manage (owner проходит всегда).
// POST /api/chats/:id/members/:userId/warning
// ============================================================
router.post(
  '/:id/members/:userId/warning',
  authRequired,
  requireChatAdminPermission('members.manage'),
  issueChatMemberWarningCtrl
);

// ============================================================
// Мут и бан участника (тик. 1797749000, ответы владельца 20.12.2026
// 1.0–1.4). Право: members.moderate (owner проходит всегда).
// POST /api/chats/:id/members/:userId/mute    { duration?, reason? }
// POST /api/chats/:id/members/:userId/unmute
// POST /api/chats/:id/members/:userId/ban     { reason? }
// POST /api/chats/:id/members/:userId/unban
// GET  /api/chats/:id/members/:userId/restrictions — состояние участника
// GET  /api/chats/:id/restrictions — активные ограничения чата
// ============================================================
router.post(
  '/:id/members/:userId/mute',
  authRequired,
  requireChatAdminPermission('members.moderate'),
  muteChatMemberCtrl
);
router.post(
  '/:id/members/:userId/unmute',
  authRequired,
  requireChatAdminPermission('members.moderate'),
  unmuteChatMemberCtrl
);
router.post(
  '/:id/members/:userId/ban',
  authRequired,
  requireChatAdminPermission('members.moderate'),
  banChatMemberCtrl
);
router.post(
  '/:id/members/:userId/unban',
  authRequired,
  requireChatAdminPermission('members.moderate'),
  unbanChatMemberCtrl
);
router.get(
  '/:id/members/:userId/restrictions',
  authRequired,
  requireChatAdminPermission('members.moderate'),
  getMemberRestrictionsCtrl
);
router.get(
  '/:id/restrictions',
  authRequired,
  requireChatAdminPermission('members.moderate'),
  listChatRestrictionsCtrl
);

// ============================================================
// Чатовые баны и апелляции (тик. 1797749000 п.8, решение 1.3 «Обжаловать»).
// GET  /api/chats/bans/me — активные чатовые баны пользователя;
// POST /api/chats/:id/ban-appeal — подать обращение { text };
// GET  /api/chats/:id/ban-appeal — статус последней апелляции.
// ============================================================
router.get('/bans/me', authRequired, getMyChatBansCtrl);
router.post('/:id/ban-appeal', authRequired, submitChatBanAppealCtrl);
router.get('/:id/ban-appeal', authRequired, getChatBanAppealStatusCtrl);

export { router };
