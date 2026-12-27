import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  createChat as createChatService,
  getChats as getChatsService,
  getChatInfo as getChatInfoService,
  updateChat as updateChatService,
  deleteChat as deleteChatService,
  addMember as addMemberService,
  removeMember as removeMemberService,
  joinByInvite as joinByInviteService,
  createInviteLink as createInviteLinkService,
  leaveChat as leaveChatService,
  setChatMuted as setChatMutedService,
  getChatSettings as getChatSettingsService,
  updateChatSettings as updateChatSettingsService,
  getOrCreateNotesChat,
  emitGroupEvent,
  createJoinRequest as createJoinRequestService,
  listJoinRequests as listJoinRequestsService,
  approveJoinRequest as approveJoinRequestService,
  rejectJoinRequest as rejectJoinRequestService,
  acceptChatRules as acceptChatRulesService,
  listRulesAcceptances as listRulesAcceptancesService,
  listChatTemplates as listChatTemplatesService,
  createChatTemplate as createChatTemplateService,
  updateChatTemplate as updateChatTemplateService,
  deleteChatTemplate as deleteChatTemplateService,
  useChatTemplate as useChatTemplateService,
} from '../services/chatService';
import { getChatAttachments as getChatAttachmentsService } from '../services/messageService';
import { renderHtmlToPdf, renderHtmlToPng } from '../services/pdfExportService';
import { ensureMutualContacts } from '../services/userService';
import { notifyInviteAccepted } from '../services/notificationService';
import { AuthenticatedRequest } from '../middleware/auth';
import { internalError } from '../middleware/errorHandler';
import { syncChatAdminRole, hasChatPermission } from '../services/reactionService';

const prisma = new PrismaClient();

export const createChat = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { type, name, description, avatarUrl, memberIds, groupType, settings, mediaCert } = req.body;
    if (!type || !['group', 'channel', 'direct'].includes(type)) {
      res.status(400).json({ error: 'Bad Request', message: 'Поле type обязательно' });
      return;
    }
    // Личный чат (тик. 1795369072): имя не требуется, нужен ровно один
    // собеседник в memberIds. memberIds[0] === userId — self-chat → «Заметки»
    // (обрабатывается в service).
    if (type === 'direct') {
      if (!Array.isArray(memberIds) || memberIds.length !== 1) {
        res.status(400).json({ error: 'Bad Request', message: 'Для личного чата нужен ровно один собеседник' });
        return;
      }
    } else if (!name || typeof name !== 'string' || name.trim().length === 0) {
      res.status(400).json({ error: 'Bad Request', message: 'Поле name обязательно' });
      return;
    }

    // Validate media group: media type requires media certificate
    if (groupType === 'media' && !mediaCert) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'Для группы типа «СМИ» обязательна заявка с свидетельством о регистрации (ст. 9 Закона РФ «О СМИ»)',
      });
      return;
    }

    const data = await createChatService(userId, {
      type: type as 'group' | 'channel' | 'direct',
      name: typeof name === 'string' ? name.trim() : undefined,
      description: description || undefined,
      avatarUrl: avatarUrl || undefined,
      memberIds: memberIds || undefined,
    });

    // Update chat with groupType if provided
    if (groupType) {
      await prisma.chat.update({
        where: { id: data.id },
        data: { groupType },
      });
    }

    // Update settings with rules if provided
    if (settings?.requireRules || settings?.rules) {
      await prisma.chatSettings.upsert({
        where: { chatId: data.id },
        update: {
          requireRules: !!settings.requireRules,
          rulesText: settings.rules || null,
        },
        create: {
          chatId: data.id,
          requireRules: !!settings.requireRules,
          rulesText: settings.rules || null,
        },
      });
    }

    // Create GroupMediaRequest for media groups
    if (groupType === 'media' && mediaCert) {
      await prisma.groupMediaRequest.create({
        data: {
          groupId: data.id,
          submittedById: userId,
          certNumber: mediaCert.certNumber || null,
          certIssuedAt: mediaCert.certIssuedAt ? BigInt(mediaCert.certIssuedAt) : null,
          certIssuer: mediaCert.certIssuer || null,
          certMediaName: mediaCert.certMediaName || null,
          certFounder: mediaCert.certFounder || null,
          certInn: mediaCert.certInn || null,
          certOgrn: mediaCert.certOgrn || null,
          documents: mediaCert.documents || [],
          status: 'pending',
          createdAt: BigInt(Math.floor(Date.now() / 1000)),
          updatedAt: BigInt(Math.floor(Date.now() / 1000)),
        },
      });
    }

    // Решение владельца 23.12.2026 (тик. 1798026591, ответ 6 и 32.1): срок
    // ссылки-приглашения настраивается и при создании группы. Создаём ссылку
    // сразу; ошибка создания ссылки не роняет создание группы.
    let inviteLink: { code: string; url: string } | null = null;
    const expiry = settings?.inviteLinkExpiry;
    if (expiry && typeof expiry === 'string') {
      const expiryMap: Record<string, { ttlType: string; durationDays?: number }> = {
        permanent: { ttlType: 'permanent' },
        forever: { ttlType: 'permanent' },
        timed: { ttlType: 'timed', durationDays: Number(settings?.inviteLinkDurationDays) || 7 },
        '7d': { ttlType: 'timed', durationDays: 7 },
        '24h': { ttlType: 'timed', durationDays: 1 },
        onetime: { ttlType: 'onetime' },
        single: { ttlType: 'onetime' },
      };
      const cfg = expiryMap[expiry];
      if (cfg) {
        try {
          const link = await createInviteLinkService(data.id, userId, {
            ttlType: cfg.ttlType,
            durationDays: cfg.durationDays,
          });
          inviteLink = { code: link.code, url: link.url };
        } catch {
          inviteLink = null;
        }
      }
    }

    res.status(201).json({ ...data, inviteLink });
  } catch (error: any) {
    internalError(res, error, 'chatController.createChat');
  }
};

export const getChats = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { page, limit, sortBy, search } = req.query;
    const pageNum = parseInt(String(page), 10) || 1;
    const limitNum = Math.min(parseInt(String(limit), 10) || 20, 50);
    const validSortBy = ['lastMessage', 'name', 'unread', 'createdAt'].includes(String(sortBy)) ? String(sortBy) : 'lastMessage';
    const result = await getChatsService({ userId, page: pageNum, limit: limitNum, sortBy: validSortBy as any, search: search as string | undefined });
    res.json(result);
  } catch (error: any) {
    internalError(res, error, 'chatController.getChats');
  }
};

// ============================================================
// GET /api/chats/notes — чат «Заметки» (self-chat)
// ============================================================

export const getNotesChat = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const chat = await getOrCreateNotesChat(userId);
    res.json(chat);
  } catch (error: any) {
    internalError(res, error, 'chatController.getNotesChat');
  }
};

export const getChatInfo = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { id: chatId } = req.params;
    const userId = req.user!.id;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    // Тик. 1796379696 S1: пагинация участников для правой панели
    // (GET /api/chats/:id?membersLimit=20&membersOffset=20).
    const membersLimit = Number(req.query.membersLimit) || undefined;
    const membersOffset = Number(req.query.membersOffset) || undefined;
    const data = await getChatInfoService(chatId, userId, membersLimit, membersOffset);
    res.json(data);
  } catch (error: any) {
    // Тик. 1797749000 п.8: чатовый бан — 403 с причиной (клиент рисует экран
    // «Вы заблокированы в этом чате» + «Обжаловать»).
    if (error?.code === 'CHAT_BANNED') {
      res.status(403).json({
        error: 'Forbidden',
        code: 'CHAT_BANNED',
        message: error.message,
        reason: error.chatBan?.reason ?? null,
        createdAt: error.chatBan?.createdAt ?? null,
      });
      return;
    }
    if (error.message === 'Чат не найден') {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'chatController.getChatInfo');
    }
  }
};

export const updateChat = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const { name, description, avatarUrl } = req.body;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    if (!name && !avatarUrl) {
      res.status(400).json({ error: 'Bad Request', message: 'Передите хотя бы одно поле для обновления' });
      return;
    }
    const data = await updateChatService(chatId, userId, { name, description, avatarUrl });
    res.json(data);
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.updateChat');
    }
  }
};

export const deleteChat = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    const result = await deleteChatService(chatId, userId);
    res.json(result);
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('Нельзя удалить')) {
      // Решение владельца 23.12.2026 (тик. 1798026591, ответ 4).
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'chatController.deleteChat');
    }
  }
};

export const addMember = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const { memberId } = req.body;
    if (!chatId || !memberId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID и member ID обязательны' });
      return;
    }
    const result = await addMemberService(chatId, userId, memberId);
    res.json(result);
  } catch (error: any) {
    if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('уже является участником')) {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else if (error.message.includes('заблокирован')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.addMember');
    }
  }
};

export const removeMember = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, userId: memberId } = req.params;
    if (!chatId || !memberId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID и member ID обязательны' });
      return;
    }
    const result = await removeMemberService(chatId, userId, memberId);
    res.json(result);
  } catch (error: any) {
    if (error.message.includes('не найден') || error.message.includes('не является участником')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.removeMember');
    }
  }
};

export const joinByInvite = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { code } = req.params;
    if (!code) {
      res.status(400).json({ error: 'Bad Request', message: 'Invite code обязателен' });
      return;
    }
    const inviteLinkData = await prisma.inviteLink.findFirst({ where: { code } });
    if (!inviteLinkData) {
      res.status(404).json({ error: 'Not Found', message: 'Ссылка не найдена' });
      return;
    }
    const result = await joinByInviteService(inviteLinkData.chatId, userId);
    // Тик. 1796646000 J3: мобильный путь joinByInvite должен уважать addToContacts,
    // как это делает processAcceptance в inviteService.
    if (inviteLinkData.addToContacts) {
      ensureMutualContacts(inviteLinkData.creatorId, userId);
    }
    // Тик. 1796817226 B1: создатель ссылки узнаёт о вступлении (вкладка
    // «Приглашения» + колокольчик + морзе-тикер подвала).
    if (result.needsApproval !== true) {
      const chat = await prisma.chat.findUnique({
        where: { id: inviteLinkData.chatId },
        select: { name: true, type: true },
      });
      await notifyInviteAccepted(
        inviteLinkData.creatorId,
        userId,
        chat?.name || (chat?.type === 'channel' ? 'Канал' : 'Группа')
      ).catch((err) => console.warn('[chats] notifyInviteAccepted failed:', err));
    }
    res.json(result);
  } catch (error: any) {
    if (error.message.includes('не найден') || error.message.includes('Ссылка не найдена')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('уже являетесь участником')) {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else if (error.message.includes('заблокированы')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.joinByInvite');
    }
  }
};

export const createInviteLink = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const { maxUses, expiresAt, addToContacts, ttlType, durationDays, slug } = req.body;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    const result = await createInviteLinkService(chatId, userId, {
      maxUses: maxUses !== undefined ? parseInt(String(maxUses), 10) || null : null,
      expiresAt: expiresAt !== undefined ? parseInt(String(expiresAt), 10) || null : null,
      addToContacts: !!addToContacts,
      // Решение владельца 23.12.2026 (тик. 1798026591, ответ 6):
      // 3 типа срока (permanent | timed | onetime) и slug-ссылка.
      ttlType: ttlType !== undefined ? String(ttlType) : undefined,
      durationDays: durationDays !== undefined ? Number(durationDays) : undefined,
      slug: slug !== undefined ? String(slug) : undefined,
    });
    res.status(201).json(result);
  } catch (error: any) {
    if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (
      error.message.includes('должен быть') ||
      error.message.includes('должен быть целым') ||
      error.message.includes('уже существует')
    ) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'chatController.createInviteLink');
    }
  }
};

export const leaveChat = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    const result = await leaveChatService(chatId, userId);
    res.json(result);
  } catch (error: any) {
    if (error.message.includes('не являетесь участником')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('Владелец не может выйти')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'chatController.leaveChat');
    }
  }
};

// ============================================================
// PATCH /api/chats/:id/mute — заглушить/разоглушить чат (тик. 1796458062 C4)
// Тело: { muted: boolean }. Пишет UserChat.muted своему участнику.
// ============================================================

export const setChatMuted = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const { muted } = req.body;

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    if (typeof muted !== 'boolean') {
      res.status(400).json({ error: 'Bad Request', message: 'Поле muted обязательно (boolean)' });
      return;
    }

    const result = await setChatMutedService(chatId, userId, muted);
    res.json(result);
  } catch (error: any) {
    if (error.message.includes('не являетесь участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.setChatMuted');
    }
  }
};

// ============================================================
// Настройки чата/канала (тик. 1796458062 G2)
// GET   /api/chats/:id/settings — любой участник
// PATCH /api/chats/:id/settings — owner/admin (частичное обновление)
// ============================================================

export const getChatSettings = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    res.json(await getChatSettingsService(chatId, userId));
  } catch (error: any) {
    if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'chatController.getChatSettings');
    }
  }
};

export const updateChatSettings = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    const patch = req.body?.settings ?? req.body;
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      res.status(400).json({ error: 'Bad Request', message: 'Тело — объект с полями настроек' });
      return;
    }
    res.json(await updateChatSettingsService(chatId, userId, patch));
  } catch (error: any) {
    if (error.message.includes('Только владелец или админ')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('должен быть')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'chatController.updateChatSettings');
    }
  }
};

// ============================================================
// GET /api/chats/:id/attachments — вложения чата
// ============================================================

export const getChatAttachments = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const type = req.query.type as string;
    const query = req.query.q as string | undefined;

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    if (!type || typeof type !== 'string') {
      res.status(400).json({ error: 'Bad Request', message: 'Query параметр type обязателен' });
      return;
    }

    const attachments = await getChatAttachmentsService(chatId, userId, type, query);
    res.json(attachments);
  } catch (error: any) {
    if (error.message.includes('не являетесь участником') || error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'chatController.getChatAttachments');
    }
  }
};

// ============================================================
// PUT /api/chats/:id/members/:userId/role — изменить роль участника
// ============================================================

export const updateMemberRole = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, userId: memberUserId } = req.params;
    const { role } = req.body;

    // writer (тик. 1796458062 G3, решение Q14): пишет всегда, даже когда
    // whoCanWrite ограничивает постинг, но не получает прав управления.
    // Решение владельца 23.12.2026 (тик. 1798026591, ответ 3): 6 ролей —
    // owner, admin, moderator, author, member, reader (writer — наследие author).
    const validRoles = ['owner', 'admin', 'moderator', 'author', 'writer', 'member', 'reader'];
    if (!role || !validRoles.includes(role)) {
      res.status(400).json({
        error: 'Bad Request',
        message: 'role должен быть: owner, admin, moderator, author, writer, member, reader',
      });
      return;
    }

    // Проверяем, что пользователь — участник чата
    const member = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId: memberUserId, chatId } },
    });

    if (!member) {
      res.status(404).json({ error: 'Not Found', message: 'Пользователь не является участником чата' });
      return;
    }

    // Проверяем права текущего пользователя (userId) в этом чате
    const currentMember = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
    });

    if (!currentMember) {
      res.status(404).json({ error: 'Not Found', message: 'Вы не являетесь участником этого чата' });
      return;
    }

    // Тик. 1797603513: единый guard — roles.manage по chat_admin_permissions.
    if (!(await hasChatPermission(chatId, userId, 'roles.manage'))) {
      res.status(403).json({ error: 'Forbidden', message: 'Только владелец или админ может менять роли' });
      return;
    }

    // Тик. 1798197418: владелец — особый. Создатель группы всегда owner, пока
    // сам не передаст владение: назначать owner и менять роль owner'а может
    // только owner (admin с roles.manage — нет).
    const actorIsOwner = currentMember.role === 'owner';
    if (memberUserId === req.user!.id && role !== 'owner') {
      res.status(400).json({ error: 'Bad Request', message: 'Нельзя снять роль owner с себя — передайте владение другому участнику' });
      return;
    }
    if (!actorIsOwner && (member.role === 'owner' || role === 'owner')) {
      res.status(403).json({ error: 'Forbidden', message: 'Только владелец может менять роль владельца и передавать владение' });
      return;
    }

    await prisma.userChat.update({
      where: { userId_chatId: { userId: memberUserId, chatId } },
      data: { role },
    });

    // Тик. 1798197418: передача владения — прежний owner становится admin,
    // owner в чате всегда один.
    if (role === 'owner') {
      const otherOwners = await prisma.userChat.findMany({
        where: { chatId, role: 'owner', userId: { not: memberUserId } },
        select: { userId: true },
      });
      for (const o of otherOwners) {
        await prisma.userChat.update({
          where: { userId_chatId: { userId: o.userId, chatId } },
          data: { role: 'admin' },
        });
        await syncChatAdminRole(chatId, o.userId, 'admin');
      }
    }

    // Тик. 1797324754 (решение п.9): owner выдаёт права администраторам чата —
    // роль admin/moderator получает дефолтный набор модулей, снятие роли
    // убирает запись прав.
    await syncChatAdminRole(chatId, memberUserId, role);

    // Решение владельца 23.12.2026 (тик. 1798026591, ответ 10).
    emitGroupEvent(chatId, {
      type: 'group:member_role_changed',
      chatId,
      userId: memberUserId,
      role,
      changedBy: userId,
      timestamp: Date.now(),
    });

    res.json({ message: `Роль участника изменена на ${role}` });
  } catch (error: any) {
    internalError(res, error, 'chatController.updateMemberRole');
  }
};

// ============================================================
// DELETE /api/chats/:id/admins/:adminId — удалить админа
// ============================================================

export const removeAdmin = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, adminId } = req.params;

    // Проверяем права
    const currentMember = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
    });

    // Тик. 1797603513: единый guard — roles.manage по chat_admin_permissions.
    if (!currentMember || !(await hasChatPermission(chatId, userId, 'roles.manage'))) {
      res.status(403).json({ error: 'Forbidden', message: 'Только владелец или админ может удалять админов' });
      return;
    }

    // Проверяем, что админ существует
    const admin = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId: adminId, chatId } },
    });

    if (!admin) {
      res.status(404).json({ error: 'Not Found', message: 'Админ не найден в этом чате' });
      return;
    }

    // Нельзя удалить себя
    if (adminId === userId) {
      res.status(400).json({ error: 'Bad Request', message: 'Нельзя удалить себя из админов через этот эндпоинт' });
      return;
    }

    // Тик. 1798197418: владельца нельзя снять или понизить через этот
    // эндпоинт — владение передаётся только самим владельцем (роль owner).
    if (admin.role === 'owner') {
      res.status(400).json({
        error: 'Bad Request',
        message: 'Нельзя снять владельца чата — передайте владение другому участнику',
      });
      return;
    }

    await prisma.userChat.delete({
      where: { userId_chatId: { userId: adminId, chatId } },
    });
    // Тик. 1797324754: удалённый из чата теряет права администратора.
    await syncChatAdminRole(chatId, adminId, 'member');
    res.json({ message: 'Админ удалён из чата' });
  } catch (error: any) {
    internalError(res, error, 'chatController.removeAdmin');
  }
};

// ============================================================
// PUT /api/chats/:id/admins/:adminId/role — изменить роль админа
// ============================================================

export const updateAdminRole = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, adminId } = req.params;
    const { role } = req.body;

    const validRoles = ['owner', 'admin', 'moderator'];
    if (!role || !validRoles.includes(role)) {
      res.status(400).json({ error: 'Bad Request', message: 'role должен быть: owner, admin, moderator' });
      return;
    }

    // Проверяем права
    const currentMember = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
    });

    // Тик. 1797603513: единый guard — roles.manage по chat_admin_permissions.
    if (!currentMember || !(await hasChatPermission(chatId, userId, 'roles.manage'))) {
      res.status(403).json({ error: 'Forbidden', message: 'Только владелец или админ может менять роли админов' });
      return;
    }

    // Проверка, что админ существует
    const admin = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId: adminId, chatId } },
    });

    if (!admin) {
      res.status(404).json({ error: 'Not Found', message: 'Пользователь не найден в этом чате' });
      return;
    }

    // Тик. 1798197418: владелец — особый. Только owner может менять роль
    // owner'а и передавать владение; admin с roles.manage — нет.
    const actorIsOwner = currentMember.role === 'owner';
    if (adminId === userId && admin.role === 'owner' && role !== 'owner') {
      res.status(400).json({
        error: 'Bad Request',
        message: 'Нельзя снять роль owner с себя — передайте владение другому участнику',
      });
      return;
    }
    if (!actorIsOwner && (admin.role === 'owner' || role === 'owner')) {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Только владелец может менять роль владельца и передавать владение',
      });
      return;
    }

    await prisma.userChat.update({
      where: { userId_chatId: { userId: adminId, chatId } },
      data: { role },
    });
    await syncChatAdminRole(chatId, adminId, role);

    // Тик. 1798197418: передача владения — прежний owner становится admin,
    // owner в чате всегда один.
    if (role === 'owner') {
      const otherOwners = await prisma.userChat.findMany({
        where: { chatId, role: 'owner', userId: { not: adminId } },
        select: { userId: true },
      });
      for (const o of otherOwners) {
        await prisma.userChat.update({
          where: { userId_chatId: { userId: o.userId, chatId } },
          data: { role: 'admin' },
        });
        await syncChatAdminRole(chatId, o.userId, 'admin');
      }
    }

    res.json({ message: `Роль админа изменена на ${role}` });
  } catch (error: any) {
    internalError(res, error, 'chatController.updateAdminRole');
  }
};

// ============================================================
// GET /api/chats/:id/export — экспорт чата (HTML)
// ============================================================

export const exportChat = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    // Решение владельца 23.12.2026 (тик. 1798026591, ответ 7 и уточнение 32.2):
    // JSON/CSV + HTML по умолчанию; PDF — через puppeteer, по умолчанию всем
    // членам группы, настройкой exportAccess='mods' — только owner/admin/moderator.
    const format = String(req.query.format ?? 'html').toLowerCase();

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    // Получаем чат и сообщения
    const chat = await prisma.chat.findUnique({
      where: { id: chatId },
      include: {
        messages: {
          where: { deleted: false },
          orderBy: { createdAt: 'asc' },
          include: {
            sender: { select: { id: true, displayName: true, username: true } },
            attachments: { select: { url: true, type: true, name: true } },
          },
        },
      },
    });

    if (!chat) {
      res.status(404).json({ error: 'Not Found', message: 'Чат не найден' });
      return;
    }

    // Проверяем, что пользователь — участник чата
    const member = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
    });
    if (!member) {
      res.status(403).json({ error: 'Forbidden', message: 'Вы не являетесь участником этого чата' });
      return;
    }

    if (format === 'pdf' || format === 'png') {
      // Решение владельца 23.12.2026 (тик. 1798026591, уточнение 32.2):
      // по умолчанию PDF-экспорт доступен всем членам группы; настройкой
      // группы (exportAccess='mods') его можно ограничить модераторами.
      // Тик. 1798401127 (вопрос 28): PNG-снимок живёт в том же эндпоинте
      // (format=png) и наследует те же права доступа.
      const settings = await prisma.chatSettings.findUnique({
        where: { chatId },
        select: { exportAccess: true },
      });
      if ((settings?.exportAccess ?? 'all') === 'mods') {
        const moderators = ['owner', 'admin', 'moderator'];
        if (!moderators.includes(member.role)) {
          res.status(403).json({
            error: 'Forbidden',
            message: 'Экспорт доступен только owner, admin или moderator',
          });
          return;
        }
      }

      if (format === 'png') {
        // Тик. 1798401127 (вопрос 29): анонимизация по умолчанию ВКЛЮЧЕНА;
        // отключается только явно (anonymize=false|0) — клиент обязан
        // предупредить пользователя о юридических рисках.
        const anonymize = !['false', '0'].includes(String(req.query.anonymize ?? 'true').toLowerCase());
        const png = await renderHtmlToPng(generateChatHTML(chat, { anonymize }));
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Content-Disposition', `attachment; filename="chat-${chatId}.png"`);
        res.send(png);
        return;
      }

      const pdf = await renderHtmlToPdf(generateChatHTML(chat));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="chat-${chatId}.pdf"`);
      res.send(pdf);
      return;
    }

    if (format === 'json') {
      const payload = {
        chat: {
          id: chat.id,
          name: chat.name,
          description: chat.description,
          type: chat.type,
          createdAt: chat.createdAt,
        },
        messages: chat.messages.map((m) => ({
          id: m.id,
          senderId: m.senderId,
          senderName: m.sender?.displayName || m.sender?.username || null,
          content: m.content,
          type: m.type,
          createdAt: m.createdAt,
          attachments: m.attachments.map((a) => ({ type: a.type, url: a.url, name: a.name })),
        })),
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="chat-${chatId}.json"`);
      res.send(JSON.stringify(payload, bigIntReplacer, 2));
      return;
    }

    if (format === 'csv') {
      const rows = [
        ['id', 'senderId', 'senderName', 'content', 'type', 'createdAt', 'attachments'],
        ...chat.messages.map((m) => [
          m.id,
          m.senderId,
          m.sender?.displayName || m.sender?.username || '',
          m.content ?? '',
          m.type,
          String(m.createdAt),
          m.attachments.map((a) => a.url).join(' '),
        ]),
      ];
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="chat-${chatId}.csv"`);
      res.send(rows.map((r) => r.map(csvCell).join(',')).join('\n'));
      return;
    }

    // Генерируем HTML
    const html = generateChatHTML(chat);
    const size = Buffer.byteLength(html, 'utf-8');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="chat-${chatId}.html"`);
    res.send(html);
  } catch (error: any) {
    internalError(res, error, 'chatController.exportChat');
  }
};

// ============================================================
// Экспорт/импорт участников (решение владельца 23.12.2026,
// тик. 1798026591, ответ 7): GET /export/members, POST /import/members.
// ============================================================

const csvCell = (value: unknown): string => {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const bigIntReplacer = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? value.toString() : value;

export const exportChatMembers = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const format = String(req.query.format ?? 'json').toLowerCase();

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    const member = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
    });
    if (!member) {
      res.status(403).json({ error: 'Forbidden', message: 'Вы не являетесь участником этого чата' });
      return;
    }

    const rows = await prisma.userChat.findMany({
      where: { chatId },
      include: { user: { select: { id: true, username: true, displayName: true, avatarUrl: true } } },
      orderBy: { joinedAt: 'asc' },
    });

    const payload = rows.map((m) => ({
      userId: m.userId,
      username: m.user?.username ?? null,
      displayName: m.user?.displayName ?? null,
      role: m.role,
      joinedAt: m.joinedAt,
    }));

    if (format === 'csv') {
      const csv = [['userId', 'username', 'displayName', 'role', 'joinedAt'], ...payload.map((p) => [p.userId, p.username ?? '', p.displayName ?? '', p.role, String(p.joinedAt)])]
        .map((r) => r.map(csvCell).join(','))
        .join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="members-${chatId}.csv"`);
      res.send(csv);
      return;
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="members-${chatId}.json"`);
    res.send(JSON.stringify(payload, bigIntReplacer, 2));
  } catch (error: any) {
    internalError(res, error, 'chatController.exportChatMembers');
  }
};

export const importChatMembers = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    const member = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
    });
    if (!member) {
      res.status(403).json({ error: 'Forbidden', message: 'Вы не являетесь участником этого чата' });
      return;
    }
    if (!(await hasChatPermission(chatId, userId, 'members.manage'))) {
      res.status(403).json({ error: 'Forbidden', message: 'Импорт участников — только owner, admin или moderator' });
      return;
    }

    // Тело: { format: 'json'|'csv', data: ... } либо raw text/csv.
    const body = req.body;
    const rawFormat = typeof body === 'string' ? 'csv' : String(body?.format ?? 'json').toLowerCase();
    const rawData = typeof body === 'string' ? body : body?.data;

    let items: Array<Record<string, unknown>> = [];

    if (rawFormat === 'csv') {
      const text = typeof rawData === 'string' ? rawData : String(rawData ?? '');
      const lines = text.split(/\r?\n/).filter((l) => l.trim() !== '');
      if (lines.length === 0) {
        res.status(400).json({ error: 'Bad Request', message: 'CSV пуст' });
        return;
      }
      const splitLine = (line: string): string[] => {
        const out: string[] = [];
        let cur = '';
        let quoted = false;
        for (let i = 0; i < line.length; i += 1) {
          const ch = line[i];
          if (quoted) {
            if (ch === '"' && line[i + 1] === '"') {
              cur += '"';
              i += 1;
            } else if (ch === '"') {
              quoted = false;
            } else {
              cur += ch;
            }
          } else if (ch === '"') {
            quoted = true;
          } else if (ch === ',') {
            out.push(cur);
            cur = '';
          } else {
            cur += ch;
          }
        }
        out.push(cur);
        return out.map((s) => s.trim());
      };
      const header = splitLine(lines[0]).map((h) => h.toLowerCase());
      items = lines.slice(1).map((line) => {
        const cells = splitLine(line);
        return Object.fromEntries(header.map((h, idx) => [h, cells[idx] ?? '']));
      });
    } else if (Array.isArray(rawData)) {
      items = rawData as Array<Record<string, unknown>>;
    } else {
      res.status(400).json({ error: 'Bad Request', message: 'data должен быть массивом (json) или CSV-текстом' });
      return;
    }

    const now = BigInt(Math.floor(Date.now() / 1000));
    const validRoles = ['owner', 'admin', 'moderator', 'author', 'writer', 'member', 'reader'];
    let imported = 0;
    let skipped = 0;
    const errors: string[] = [];

    for (const item of items) {
      const identifier = String(
        item.userId ?? item.id ?? item.email ?? item.username ?? ''
      ).trim();
      const roleRaw = String(item.role ?? 'member').trim();
      const role = validRoles.includes(roleRaw) ? roleRaw : 'member';

      if (!identifier) {
        skipped += 1;
        continue;
      }

      const target = await prisma.user.findFirst({
        where: {
          OR: [
            { id: identifier },
            ...(item.email ? [{ email: String(item.email).trim() }] : []),
            ...(item.username ? [{ username: String(item.username).trim() }] : []),
          ],
        },
        select: { id: true },
      });

      if (!target) {
        skipped += 1;
        errors.push(`Пользователь не найден: ${identifier}`);
        continue;
      }

      const existing = await prisma.userChat.findUnique({
        where: { userId_chatId: { userId: target.id, chatId } },
      });
      if (existing) {
        skipped += 1;
        continue;
      }

      await prisma.userChat.create({
        data: {
          userId: target.id,
          chatId,
          role,
          joinedAt: now,
          lastRead: now,
          unread: 0,
          pinned: false,
          muted: false,
        },
      });
      imported += 1;
    }

    res.json({ imported, skipped, errors });
  } catch (error: any) {
    internalError(res, error, 'chatController.importChatMembers');
  }
};

// ============================================================
// Заявки на вступление (решение владельца 23.12.2026,
// тик. 1798026591, ответ 5) и правила группы (ответ 14).
// ============================================================

export const createJoinRequest = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const { comment } = req.body ?? {};

    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }

    const result = await createJoinRequestService(chatId, userId, comment !== undefined ? String(comment) : undefined);
    res.status(201).json(result);
  } catch (error: any) {
    if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('уже являетесь участником')) {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else if (error.message.includes('заблокированы')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.createJoinRequest');
    }
  }
};

export const listJoinRequests = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    res.json(await listJoinRequestsService(chatId, userId));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не участник')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'chatController.listJoinRequests');
    }
  }
};

export const approveJoinRequest = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, requestId } = req.params;
    if (!chatId || !requestId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID и requestId обязательны' });
      return;
    }
    res.json(await approveJoinRequestService(chatId, requestId, userId));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не найдена') || error.message.includes('не участник')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('уже рассмотрена')) {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else {
      internalError(res, error, 'chatController.approveJoinRequest');
    }
  }
};

export const rejectJoinRequest = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, requestId } = req.params;
    const { comment } = req.body ?? {};
    if (!chatId || !requestId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID и requestId обязательны' });
      return;
    }
    res.json(await rejectJoinRequestService(chatId, requestId, userId, comment !== undefined ? String(comment) : undefined));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не найдена') || error.message.includes('не участник')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('уже рассмотрена')) {
      res.status(409).json({ error: 'Conflict', message: error.message });
    } else {
      internalError(res, error, 'chatController.rejectJoinRequest');
    }
  }
};

export const acceptRules = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    res.json(await acceptChatRulesService(chatId, userId));
  } catch (error: any) {
    if (error.message.includes('не являетесь участником')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('нет правил')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'chatController.acceptRules');
    }
  }
};

export const listRulesAcceptances = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    res.json(await listRulesAcceptancesService(chatId, userId));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.listRulesAcceptances');
    }
  }
};

// Шаблоны сообщений группы (тик. 1798055600, решение владельца §31 п.9).
export const listTemplates = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    res.json(await listChatTemplatesService(chatId, userId));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else {
      internalError(res, error, 'chatController.listTemplates');
    }
  }
};

export const createTemplate = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId } = req.params;
    const { title, category, content } = req.body ?? {};
    if (!chatId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID обязателен' });
      return;
    }
    res.status(201).json(await createChatTemplateService(chatId, userId, { title, category, content }));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('обязател') || error.message.includes('длиннее')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'chatController.createTemplate');
    }
  }
};

export const updateTemplate = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, templateId } = req.params;
    const { title, category, content } = req.body ?? {};
    if (!chatId || !templateId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID и templateId обязательны' });
      return;
    }
    res.json(await updateChatTemplateService(chatId, templateId, userId, { title, category, content }));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else if (error.message.includes('обязател') || error.message.includes('длиннее')) {
      res.status(400).json({ error: 'Bad Request', message: error.message });
    } else {
      internalError(res, error, 'chatController.updateTemplate');
    }
  }
};

export const deleteTemplate = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, templateId } = req.params;
    if (!chatId || !templateId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID и templateId обязательны' });
      return;
    }
    res.json(await deleteChatTemplateService(chatId, templateId, userId));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'chatController.deleteTemplate');
    }
  }
};

export const useTemplate = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const userId = req.user!.id;
    const { id: chatId, templateId } = req.params;
    if (!chatId || !templateId) {
      res.status(400).json({ error: 'Bad Request', message: 'Chat ID и templateId обязательны' });
      return;
    }
    res.json(await useChatTemplateService(chatId, templateId, userId));
  } catch (error: any) {
    if (error.message.includes('Доступ запрещён')) {
      res.status(403).json({ error: 'Forbidden', message: error.message });
    } else if (error.message.includes('не найден')) {
      res.status(404).json({ error: 'Not Found', message: error.message });
    } else {
      internalError(res, error, 'chatController.useTemplate');
    }
  }
};

// Генерация HTML-экспорта чата.
// Тик. 1798401127 (вопрос 29): anonymize — анонимизация имён/аватаров/контактов
// (по умолчанию для PNG-снимка включена на уровне exportChat).
function generateChatHTML(chat: any, opts: { anonymize?: boolean } = {}): string {
  const anonymize = opts.anonymize === true;
  // Имя личного чата часто содержит имя собеседника — при анонимизации скрываем.
  const chatName = anonymize && chat.type === 'direct'
    ? 'Личный чат'
    : (chat.name || 'Без названия');
  const messages = chat.messages || [];

  // Стабильные псевдонимы: «Участник N» по порядку первого появления.
  const aliasBySender = new Map<string, number>();
  const aliasNumber = (senderId: string | null): number => {
    if (!senderId) return 0;
    let n = aliasBySender.get(senderId);
    if (!n) {
      n = aliasBySender.size + 1;
      aliasBySender.set(senderId, n);
    }
    return n;
  };

  const htmlMessages = messages.map((msg: any) => {
    const senderId = msg.senderId ?? msg.sender?.id ?? null;
    const senderName = anonymize
      ? `Участник ${aliasNumber(senderId) || '?'}`
      : (msg.sender?.displayName || msg.sender?.username || 'Unknown');
    const date = new Date(Number(msg.createdAt) || 0).toLocaleString('ru-RU');
    const isOwn = false;
    const content = escapeHtml(anonymize ? maskContacts(msg.content || '') : (msg.content || ''));
    const attachments = (msg.attachments || []).map((a: any) => {
      const name = anonymize ? maskContacts(a.name || '') : (a.name || '');
      if (a.type === 'image') {
        return `<div class="attachment"><img src="${escapeHtml(a.url)}" alt="${escapeHtml(name)}"></div>`;
      }
      return `<div class="attachment"><a href="${escapeHtml(a.url)}" download>${escapeHtml(name || 'Файл')}</a></div>`;
    }).join('');

    // Заглушка-аватар вместо реального: в HTML-экспорте реальных аватаров нет,
    // при анонимизации участник идентифицируется только номером.
    const avatarStub = anonymize
      ? `<div class="avatar-stub">${aliasNumber(senderId) || '?'}</div>`
      : '';

    return `<div class="message ${isOwn ? 'sender' : 'receiver'}">
      ${avatarStub}
      <div class="message-body">
        <div class="sender-name">${escapeHtml(senderName)}</div>
        <div class="message-text">${content}</div>
        ${attachments}
        <div class="message-date">${escapeHtml(date)}</div>
      </div>
    </div>`;
  }).join('');

  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(chatName)} — Экспорт чата</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; background: #1a1a2e; color: #e0e0e0; }
    h1 { color: #2db84d; border-bottom: 2px solid #2db84d; padding-bottom: 10px; }
    .anonymize-note { color: #e6b800; font-size: 0.85em; }
    .message { display: flex; gap: 10px; align-items: flex-start; margin: 10px 0; padding: 10px; border-radius: 4px; }
    .message-body { flex: 1; min-width: 0; }
    .avatar-stub { flex: 0 0 36px; width: 36px; height: 36px; background: #2db84d33; border: 1px solid #2db84d; display: flex; align-items: center; justify-content: center; font-weight: bold; color: #2db84d; }
    .sender { background: #2db84d20; margin-left: 10%; }
    .receiver { background: #16213e; margin-right: 10%; }
    .sender-name { font-weight: bold; color: #2db84d; font-size: 0.85em; }
    .message-text { margin: 5px 0; word-wrap: break-word; }
    .message-date { font-size: 0.75em; color: #888; }
    .attachment img { max-width: 300px; border-radius: 4px; }
    .attachment a { color: #2db84d; }
  </style>
</head>
<body>
  <h1>${escapeHtml(chatName)}</h1>
  <p>Экспортировано: ${new Date().toLocaleString('ru-RU')}</p>
  <p>Сообщений: ${messages.length}</p>
  ${anonymize ? '<p class="anonymize-note">Данные анонимизированы: имена участников скрыты, контакты замаскированы.</p>' : ''}
  ${htmlMessages}
</body>
</html>`;
}

// Маскировка персональных контактов (телефоны, e-mail) в тексте сообщений.
function maskContacts(str: string): string {
  return str
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '***@***')
    .replace(/(?<![\w.])\+?\d[\d\s()\-]{6,14}\d(?![\w.])/g, '***');
}

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
