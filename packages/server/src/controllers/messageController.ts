import { Request, Response, NextFunction } from 'express';
import {
  sendMessage as sendMessageService,
  getMessages as getMessagesService,
  updateMessage as updateMessageService,
  deleteMessage as deleteMessageService,
  restoreMessage as restoreMessageService,
  addReaction as addReactionService,
  removeReaction as removeReactionService,
  getReactions as getReactionsService,
  markAsRead as markAsReadService,
  getReadStatus as getReadStatusService,
  pinMessage as pinMessageService,
  searchMessages as searchMessagesService,
  getMessageHistory as getMessageHistoryService,
  forwardMessages as forwardMessagesService,
  ForwardingDisabledError,
} from '../services/messageService';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import {
  respondToAttachment as respondToAttachmentService,
  getAttachmentDetails as getAttachmentDetailsService,
} from '../services/attachmentResponseService';

// ============================================================
// POST /api/chats/:chatId/messages — отправка сообщения
// ============================================================

export const sendMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { chatId } = req.params;
    const { type, content, replyToId, attachments } = req.body;

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    // Типы сообщений (тик. 1795677071): не-файловые вложения задают тип
    // сообщения (poll/quiz/list_active/list_passive/personali).
    const MESSAGE_TYPES = [
      'text',
      'image',
      'file',
      'voice',
      'video',
      'poll',
      'quiz',
      'list_active',
      'list_passive',
      'personali',
      'contact',
      'system',
    ];

    if (!type || !MESSAGE_TYPES.includes(type)) {
      res.status(400).json({
        error: 'Bad Request',
        message: `Поле type обязательно (${MESSAGE_TYPES.join(', ')})`,
      });
      return;
    }

    const data = await sendMessageService(userId, {
      chatId,
      type: type as any,
      content: content || undefined,
      replyToId: replyToId || undefined,
      attachments: attachments || undefined,
    });

    res.status(201).json(data);
  } catch (error: any) {
    // Тик. 1797749000: мут/бан участника — 403 с кодом и mutedUntil в теле.
    if (error?.code === 'CHAT_BANNED' || error?.code === 'CHAT_MUTED') {
      res.status(403).json({
        error: 'Forbidden',
        code: error.code,
        message: error.message,
        chatId: error.extra?.chatId,
        mutedUntil: error.extra?.mutedUntil ?? null,
        reason: error.extra?.reason ?? null,
      });
      return;
    }
    if (error.message.includes('не являетесь участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('Писать в этот чат могут только')) {
      // whoCanWrite (тик. 1796458062 G2/G3)
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не позволяет отправлять сообщения')) {
      // Решение владельца 23.12.2026 (тик. 1798026591, ответ 3): роль «Читатель».
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('заблокировали уведомления')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не указан id контакта')) {
      // Тик. 1796458062 E: контакт-вложение без userId — ошибка клиента.
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'messageController.sendMessage');
    }
  }
};

// ============================================================
// GET /api/chats/:chatId/messages — история сообщений
// ============================================================

export const getMessages = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { chatId } = req.params;
    const { cursor, limit, before, after, search } = req.query;

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    const data = await getMessagesService({
      chatId,
      userId: req.user!.id,
      cursor: cursor as string | undefined,
      limit: parseInt(String(limit), 10) || 50,
      before: before ? BigInt(parseInt(String(before), 10)) : undefined,
      after: after ? BigInt(parseInt(String(after), 10)) : undefined,
      search: search as string | undefined,
    });

    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.getMessages');
    }
  }
};

// ============================================================
// PUT /api/messages/:id — редактирование сообщения
// ============================================================

export const updateMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: messageId } = req.params;
    const { content } = req.body;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'Поле content обязательно' });
      return;
    }

    const data = await updateMessageService(userId, messageId, { content: content.trim() });
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.updateMessage');
    }
  }
};

// ============================================================
// DELETE /api/messages/:id — удаление сообщения (soft-delete, тик. 1798401124)
// ============================================================

export const deleteMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: messageId } = req.params;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    const data = await deleteMessageService(userId, messageId);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.deleteMessage');
    }
  }
};

// ============================================================
// POST /api/messages/:id/restore — восстановление удалённого сообщения
// (тик. 1798401124: автор / owner чата / admin — модель А, вопрос 24)
// ============================================================

export const restoreMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: messageId } = req.params;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    const data = await restoreMessageService(userId, messageId);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не удалено')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'messageController.restoreMessage');
    }
  }
};

// ============================================================
// POST /api/messages/:id/reactions — реакция на сообщение
// ============================================================

export const addReaction = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: messageId } = req.params;
    const { emoji } = req.body;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    if (!emoji || typeof emoji !== 'string' || emoji.trim().length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'Поле emoji обязательно' });
      return;
    }

    const data = await addReactionService(userId, messageId, emoji.trim());
    res.status(201).json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'messageController.addReaction');
    }
  }
};

// ============================================================
// DELETE /api/messages/:id/reactions — удаление реакции
// ============================================================

export const removeReaction = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: messageId } = req.params;
    const { emoji } = req.query;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    if (!emoji || typeof emoji !== 'string' || emoji.toString().trim().length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'Query параметр emoji обязателен' });
      return;
    }

    const data = await removeReactionService(userId, messageId, emoji.toString().trim());
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдена')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'messageController.removeReaction');
    }
  }
};

// ============================================================
// GET /api/messages/:id/reactions — список реакций
// ============================================================

export const getReactions = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id: messageId } = req.params;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    const data = await getReactionsService(messageId, req.user!.id);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.getReactions');
    }
  }
};

// ============================================================
// POST /api/messages/:id/read — отметить как прочитанное
// ============================================================

export const markAsRead = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: messageId } = req.params;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    const data = await markAsReadService(userId, messageId);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'messageController.markAsRead');
    }
  }
};

// ============================================================
// GET /api/messages/:id/read — статус прочтения
// ============================================================

export const getReadStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id: messageId } = req.params;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    const data = await getReadStatusService(messageId, req.user!.id);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.getReadStatus');
    }
  }
};

// ============================================================
// POST /api/messages/:id/pin — закрепление сообщения
// ============================================================

export const pinMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: messageId } = req.params;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    const data = await pinMessageService(userId, messageId);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.pinMessage');
    }
  }
};

// ============================================================
// GET /api/chats/:chatId/messages/search — поиск по сообщениям
// ============================================================

export const searchMessages = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { chatId } = req.params;
    const { q, limit } = req.query;

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    if (!q || typeof q !== 'string' || q.trim().length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'Query параметр q обязателен' });
      return;
    }

    const data = await searchMessagesService(chatId, q, req.user!.id, parseInt(String(limit), 10) || 20);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.searchMessages');
    }
  }
};

// ============================================================
// GET /api/messages/:id/history — история редактирования
// ============================================================

export const getMessageHistory = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id: messageId } = req.params;
    const userId = req.user!.id;

    if (!messageId) {
      res.status(400).json({ error: 'Bad Request', message: 'Message ID обязателен' });
      return;
    }

    const history = await getMessageHistoryService(messageId, userId);
    res.json(history);
  } catch (error: any) {
    if (error.message === 'Сообщение не найдено') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.getMessageHistory');
    }
  }
};

// ============================================================
// POST /api/attachments/:id/respond — ответ на не-файловое вложение
// (активный список / опрос / квиз / персонали, тик. 1795894524)
// ============================================================

export const respondToAttachment = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const { itemIndex } = req.body ?? {};

    if (!Number.isInteger(itemIndex)) {
      res.status(400).json({ error: 'Bad Request', message: 'itemIndex обязателен' });
      return;
    }

    const data = await respondToAttachmentService(id, req.user!.id, itemIndex);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (
      error.message.includes('не поддерживает') ||
      error.message.includes('Такого пункта')
    ) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'messageController.respondToAttachment');
    }
  }
};

// ============================================================
// GET /api/attachments/:id/details — подробности интерактивного вложения
// (тик. 1796027870 A)
// ============================================================

export const getAttachmentDetails = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const data = await getAttachmentDetailsService(id, req.user!.id);
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('не найдено')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не поддерживает')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'messageController.getAttachmentDetails');
    }
  }
};

// ============================================================
// POST /api/messages/:id/forward — пересылка одного сообщения
// POST /api/messages/forward — пересылка нескольких
// (тик. 1796458062 B)
// ============================================================

export const forwardMessage = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id } = req.params;
    const { toChatId } = req.body;

    if (!id || !toChatId) {
      res.status(400).json({ error: 'Bad Request', message: 'messageId и toChatId обязательны' });
      return;
    }

    const results = await forwardMessagesService(userId, [id], [toChatId]);
    res.status(200).json({ results });
  } catch (error: any) {
    if (error instanceof ForwardingDisabledError) {
      res.status(403).json({
        error: 'Forwarding disabled',
        message: error.message,
        chatId: error.chatId,
      });
    } else if (error.message.includes('участником') || error.message.includes('не найдено')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.forwardMessage');
    }
  }
};

export const forwardMessages = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { messageIds, chatIds } = req.body;

    if (!Array.isArray(messageIds) || messageIds.length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'messageIds — непустой массив' });
      return;
    }
    if (!Array.isArray(chatIds) || chatIds.length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'chatIds — непустой массив' });
      return;
    }

    const results = await forwardMessagesService(userId, messageIds, chatIds);
    res.status(200).json({ results });
  } catch (error: any) {
    if (error instanceof ForwardingDisabledError) {
      res.status(403).json({
        error: 'Forwarding disabled',
        message: error.message,
        chatId: error.chatId,
      });
    } else if (error.message.includes('участником') || error.message.includes('не найдено')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'messageController.forwardMessages');
    }
  }
};
