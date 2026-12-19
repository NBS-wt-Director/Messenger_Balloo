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
// GET /api/chats/:id/export — экспорт чата
// ============================================================
router.get('/:id/export', authRequired, exportChat);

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

export { router };
