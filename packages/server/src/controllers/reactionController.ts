// reactionController — админские и чатовые эндпоинты наборов реакций.
// Тик. 1797324754 (решения владельца 15.12.2026).
import { Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { AuthenticatedRequest } from '../middleware/auth';
import {
  ADMIN_MODULES,
  CHAT_ADMIN_MODULES,
} from '@balloo/shared';
import {
  ReactionError,
  getReactionStats,
  listGlobalReactions,
  addGlobalReaction,
  deleteGlobalReaction,
  listChatsWithCustomReactions,
  listChatReactions,
  addChatReaction,
  deleteChatReaction,
  listAdminPermissions,
  setAdminPermissions,
  getChatAdminPermissions,
  setChatAdminPermissions,
  listChatAdmins,
  getAdminPermissions,
} from '../services/reactionService';

const prisma = new PrismaClient();

const nowSec = (): bigint => BigInt(Math.floor(Date.now() / 1000));

const audit = async (
  req: AuthenticatedRequest,
  action: string,
  target: string,
  details?: Record<string, unknown>
): Promise<void> => {
  try {
    const adminId = req.user?.id;
    if (!adminId) return;
    await prisma.auditLog.create({
      data: {
        adminId,
        action,
        target,
        details: details ? JSON.stringify(details) : null,
        ip: req.ip || 'unknown',
        createdAt: nowSec(),
      },
    });
  } catch (err) {
    console.error('[reactions] audit failed:', err);
  }
};

const handleError = (res: Response, error: any, fallback: string): void => {
  if (error instanceof ReactionError) {
    res.status(error.status).json({
      error: error.status === 404 ? 'Not Found' : error.status === 409 ? 'Conflict' : 'Bad Request',
      code: error.code,
      message: error.message,
    });
    return;
  }
  console.error(`[reactions] ${fallback}:`, error);
  res.status(500).json({ error: 'Internal Server Error', message: 'Внутренняя ошибка сервера' });
};

// ============================================================
// Глобальный набор (админка)
// ============================================================

// GET /api/admin/reactions
export const adminListReactions = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    res.json({ emojis: await listGlobalReactions() });
  } catch (error: any) {
    handleError(res, error, 'adminListReactions');
  }
};

// POST /api/admin/reactions { emoji }
export const adminAddReaction = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const dto = await addGlobalReaction(req.body?.emoji);
    await audit(req, 'REACTION_ADD', dto.id, { emoji: dto.emoji, scope: 'global' });
    res.status(201).json(dto);
  } catch (error: any) {
    handleError(res, error, 'adminAddReaction');
  }
};

// DELETE /api/admin/reactions/:reactionId
export const adminDeleteReaction = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { reactionId } = req.params;
    const removed = await deleteGlobalReaction(reactionId);
    await audit(req, 'REACTION_DELETE', reactionId, { emoji: removed.emoji, scope: 'global' });
    res.json(removed);
  } catch (error: any) {
    handleError(res, error, 'adminDeleteReaction');
  }
};

// GET /api/admin/reactions/stats?period=day|week|month|year|all
export const adminReactionStats = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const period = typeof req.query.period === 'string' ? req.query.period : 'day';
    res.json(await getReactionStats({ period }));
  } catch (error: any) {
    handleError(res, error, 'adminReactionStats');
  }
};

// GET /api/admin/reactions/chats — чаты с переопределённым набором (только список)
export const adminReactionChats = async (
  _req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    res.json({ chats: await listChatsWithCustomReactions() });
  } catch (error: any) {
    handleError(res, error, 'adminReactionChats');
  }
};

// ============================================================
// Права администраторов узла «Админ» (выдаёт superadmin)
// ============================================================

// Список кодов модулей для UI: каталог admin_permission_modules (сид миграции
// 20261219000000, тик. 1797603512); если каталог пуст или таблицы ещё нет —
// фолбэк на константу ADMIN_MODULES (источник прав для рантайма).
const listModuleCodes = async (): Promise<string[]> => {
  try {
    const rows = await prisma.adminPermissionModule.findMany({
      orderBy: { position: 'asc' },
      select: { code: true },
    });
    return rows.length > 0 ? rows.map((r) => r.code) : [...ADMIN_MODULES];
  } catch {
    return [...ADMIN_MODULES];
  }
};

// GET /api/admin/permissions
export const adminListPermissions = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // superadmin видит всё; admin — только свои коды (для UI-гейтов).
    const me = req.user!;
    const modules = await listModuleCodes();
    if (me.role === 'superadmin') {
      res.json({ admins: await listAdminPermissions(), modules });
    } else {
      res.json({
        admins: [],
        modules,
        myPermissions: await getAdminPermissions(me.id),
      });
    }
  } catch (error: any) {
    handleError(res, error, 'adminListPermissions');
  }
};

// PUT /api/admin/permissions/:userId { permissions: string[] } — только superadmin
export const adminSetPermissions = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    if (req.user?.role !== 'superadmin') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Права администраторам выдаёт только суперадминистратор',
      });
      return;
    }
    const { userId } = req.params;
    const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions : null;
    if (!permissions) {
      res.status(400).json({ error: 'Bad Request', message: 'Поле permissions обязательно' });
      return;
    }
    const result = await setAdminPermissions(userId, permissions.map(String), ADMIN_MODULES);
    await audit(req, 'SET_ADMIN_PERMISSIONS', userId, { permissions: result.permissions });
    res.json(result);
  } catch (error: any) {
    handleError(res, error, 'adminSetPermissions');
  }
};

// ============================================================
// Набор реакций чата/канала
// ============================================================

// GET /api/chats/:id/reactions — набор чата для пикера (доступно участнику)
export const chatListReactions = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const chatId = req.params.id;
    const userId = req.user!.id;
    const member = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId, chatId } },
      select: { role: true },
    });
    if (!member) {
      res.status(403).json({ error: 'Forbidden', message: 'Вы не участник этого чата' });
      return;
    }
    const set = await listChatReactions(chatId);
    const permissions = await getChatAdminPermissions(chatId, userId);
    const canManage =
      member.role === 'owner' || permissions.includes('reactions.manage');
    res.json({ ...set, canManage, myPermissions: permissions, myRole: member.role });
  } catch (error: any) {
    handleError(res, error, 'chatListReactions');
  }
};

// POST /api/chats/:id/reactions { emoji } — право reactions.manage
export const chatAddReaction = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const chatId = req.params.id;
    const dto = await addChatReaction(chatId, req.body?.emoji);
    await audit(req, 'CHAT_REACTION_ADD', chatId, { emoji: dto.emoji, scope: 'chat' });
    res.status(201).json(dto);
  } catch (error: any) {
    handleError(res, error, 'chatAddReaction');
  }
};

// DELETE /api/chats/:id/reactions/:reactionId — право reactions.manage
export const chatDeleteReaction = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const chatId = req.params.id;
    const { reactionId } = req.params;
    const removed = await deleteChatReaction(chatId, reactionId);
    await audit(req, 'CHAT_REACTION_DELETE', chatId, { emoji: removed.emoji, scope: 'chat' });
    res.json(removed);
  } catch (error: any) {
    handleError(res, error, 'chatDeleteReaction');
  }
};

// GET /api/chats/:id/reactions/stats?period= — только админ чата (своя группа/канал)
export const chatReactionStats = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const chatId = req.params.id;
    const period = typeof req.query.period === 'string' ? req.query.period : 'day';
    res.json(await getReactionStats({ chatId, period }));
  } catch (error: any) {
    handleError(res, error, 'chatReactionStats');
  }
};

// ============================================================
// Права администраторов чата/канала (выдаёт owner)
// ============================================================

// GET /api/chats/:id/reactions/admins — кто есть кто в чате (для секции настроек)
export const chatListAdmins = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const chatId = req.params.id;
    const members = await prisma.userChat.findMany({
      where: { chatId, role: { in: ['owner', 'admin', 'moderator'] } },
      select: {
        role: true,
        user: { select: { id: true, username: true, displayName: true, avatarUrl: true } },
      },
      orderBy: { role: 'asc' },
    });
    const rows = await listChatAdmins(chatId);
    const byUser = new Map(rows.map((r) => [r.userId, r.permissions]));
    res.json({
      admins: members.map((m) => ({
        userId: m.user.id,
        username: m.user.username,
        displayName: m.user.displayName,
        avatarUrl: m.user.avatarUrl,
        role: m.role,
        permissions: m.role === 'owner' ? [...CHAT_ADMIN_MODULES] : byUser.get(m.user.id) ?? [],
      })),
      modules: CHAT_ADMIN_MODULES,
    });
  } catch (error: any) {
    handleError(res, error, 'chatListAdmins');
  }
};

// PUT /api/chats/:id/reactions/admins/:userId { permissions: string[] } — только owner
export const chatSetAdminPermissions = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const chatId = req.params.id;
    const { userId } = req.params;
    const me = req.user!;
    const myMember = await prisma.userChat.findUnique({
      where: { userId_chatId: { userId: me.id, chatId } },
      select: { role: true },
    });
    if (!myMember || myMember.role !== 'owner') {
      res.status(403).json({
        error: 'Forbidden',
        message: 'Права администраторам чата выдаёт только владелец чата',
      });
      return;
    }
    const permissions = Array.isArray(req.body?.permissions) ? req.body.permissions : null;
    if (!permissions) {
      res.status(400).json({ error: 'Bad Request', message: 'Поле permissions обязательно' });
      return;
    }
    const result = await setChatAdminPermissions(
      chatId,
      userId,
      permissions.map(String),
      CHAT_ADMIN_MODULES
    );
    await audit(req, 'CHAT_SET_ADMIN_PERMISSIONS', chatId, {
      userId,
      permissions: result.permissions,
    });
    res.json(result);
  } catch (error: any) {
    handleError(res, error, 'chatSetAdminPermissions');
  }
};
