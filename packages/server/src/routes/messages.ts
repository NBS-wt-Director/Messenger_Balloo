import { Router } from 'express';

const router = Router() as import('express').Router;
import {
  sendMessage,
  getMessages,
  updateMessage,
  deleteMessage,
  restoreMessage,
  addReaction,
  removeReaction,
  getReactions,
  markAsRead,
  getReadStatus,
  pinMessage,
  searchMessages,
  getMessageHistory,
  respondToAttachment,
  getAttachmentDetails,
  forwardMessage,
  forwardMessages,
} from '../controllers/messageController';
import { authRequired } from '../middleware/auth';

// ============================================================
// POST /api/chats/:chatId/messages — отправка сообщения
// ============================================================
router.post('/chats/:chatId/messages', authRequired, sendMessage);

// ============================================================
// GET /api/chats/:chatId/messages — история сообщений
// ============================================================
router.get('/chats/:chatId/messages', authRequired, getMessages);

// ============================================================
// GET /api/chats/:chatId/messages/search — поиск по сообщениям
// ============================================================
router.get('/chats/:chatId/messages/search', authRequired, searchMessages);

// ============================================================
// PUT /api/messages/:id — редактирование сообщения
// ============================================================
router.put('/messages/:id', authRequired, updateMessage);

// ============================================================
// DELETE /api/messages/:id — удаление сообщения (soft-delete, тик. 1798401124)
// ============================================================
router.delete('/messages/:id', authRequired, deleteMessage);

// ============================================================
// POST /api/messages/:id/restore — восстановление удалённого сообщения
// (тик. 1798401124: автор / owner чата / admin)
// ============================================================
router.post('/messages/:id/restore', authRequired, restoreMessage);

// ============================================================
// POST /api/messages/:id/reactions — реакция на сообщение
// ============================================================
router.post('/messages/:id/reactions', authRequired, addReaction);

// ============================================================
// DELETE /api/messages/:id/reactions — удаление реакции
// ============================================================
router.delete('/messages/:id/reactions', authRequired, removeReaction);

// ============================================================
// GET /api/messages/:id/reactions — список реакций
// ============================================================
router.get('/messages/:id/reactions', authRequired, getReactions);

// ============================================================
// POST /api/messages/:id/read — отметить как прочитанное
// ============================================================
router.post('/messages/:id/read', authRequired, markAsRead);

// ============================================================
// GET /api/messages/:id/read — статус прочтения
// ============================================================
router.get('/messages/:id/read', authRequired, getReadStatus);

// ============================================================
// POST /api/messages/:id/pin — закрепление сообщения
// ============================================================
router.post('/messages/:id/pin', authRequired, pinMessage);

// ============================================================
// GET /api/messages/:id/history — история редактирования (тик. 1792335000)
// ============================================================
router.get('/messages/:id/history', authRequired, getMessageHistory);

// ============================================================
// POST /api/attachments/:id/respond — ответ на не-файловое вложение
// (активный список / опрос / квиз / персонали, тик. 1795894524)
// ============================================================
router.post('/attachments/:id/respond', authRequired, respondToAttachment);
// GET /api/attachments/:id/details — подробности (тик. 1796027870 A)
router.get('/attachments/:id/details', authRequired, getAttachmentDetails);

// ============================================================
// Пересылка сообщений (тик. 1796458062 B).
// /messages/forward идёт ДО /messages/:id/forward — иначе «forward»
// был бы принят за :id.
// ============================================================
router.post('/messages/forward', authRequired, forwardMessages);
router.post('/messages/:id/forward', authRequired, forwardMessage);

export { router };
