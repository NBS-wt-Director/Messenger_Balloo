// adminSectionsController — эндпоинты разделов админки по порядку ответа 19
// (тик. 1797603520): истории → платежи и баллы → приглашения → устройства →
// уведомления. Права навешиваются в routes/admin.ts через
// requireAdminPermission (модули stories.moderate / payments.read /
// invites.read / devices.read; уведомления — settings.manage, системный блок).
//
// Образец — adminListCallsCtrl (callController, тик. 1797603516): списки с
// пагинацией, BigInt сериализуется глобальным replacer'ом (app.ts §10).

import { Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { internalError } from '../middleware/errorHandler';

const prisma = new PrismaClient();

const parsePage = (req: Request): { page: number; limit: number; skip: number } => {
  const page = Math.max(1, parseInt(String(req.query.page), 10) || 1);
  const limit = Math.min(Math.max(1, parseInt(String(req.query.limit), 10) || 50), 100);
  return { page, limit, skip: (page - 1) * limit };
};

const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;

// ============================================================
// Истории (п.2): модерация историй — список и удаление
// ============================================================

/**
 * GET /api/admin/stories?userId=&page=&limit=
 * Список историй: автор, тип, кадры, просмотры, срок жизни.
 */
export const adminListStoriesCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePage(req);
    const userId = str(req.query.userId);
    const where = userId ? { userId } : {};

    const [stories, total] = await Promise.all([
      prisma.story.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          user: { select: { id: true, username: true, displayName: true } },
          _count: { select: { views: true, frames: true } },
        },
      }),
      prisma.story.count({ where }),
    ]);

    res.json({
      stories: stories.map((s) => ({
        id: s.id,
        userId: s.userId,
        author: s.user,
        type: s.type,
        mediaUrl: s.mediaUrl,
        visibility: s.visibility,
        viewCount: s.viewCount,
        viewsCount: s._count.views,
        framesCount: s._count.frames,
        expiresAt: s.expiresAt,
        createdAt: s.createdAt,
        expired: Number(s.expiresAt) * 1000 < Date.now(),
      })),
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error: any) {
    internalError(res, error, 'adminSectionsController.adminListStoriesCtrl');
  }
};

/**
 * DELETE /api/admin/stories/:id — модерация: удалить историю.
 * Каскады (views/reactions/audience/frames) уносит onDelete: Cascade.
 */
export const adminDeleteStoryCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { id } = req.params;
    const story = await prisma.story.findUnique({ where: { id } });
    if (!story) {
      res.status(404).json({ error: 'Not Found', message: 'История не найдена' });
      return;
    }
    await prisma.story.delete({ where: { id } });
    res.json({ success: true, id });
  } catch (error: any) {
    internalError(res, error, 'adminSectionsController.adminDeleteStoryCtrl');
  }
};

// ============================================================
// Платежи и баллы (п.4): донаты + балансы пользователей
// ============================================================

/**
 * GET /api/admin/payments?status=&page=&limit=
 * Список донатов (таблица donations) + агрегаты по статусам + топ балансов.
 * Отдельной таблицы транзакций баллов в MVP1 нет — «баллы» = user.balancePoints.
 */
export const adminListPaymentsCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePage(req);
    const status = str(req.query.status);
    // status — строка из query; допустимые значения задаёт enum DonationStatus.
    const where = status ? { status: status as any } : {};

    const [donations, total, byStatusRaw, topBalances, sumRaw] = await Promise.all([
      prisma.donation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          user: { select: { id: true, username: true, displayName: true } },
          tier: { select: { id: true, name: true, amount: true } },
        },
      }),
      prisma.donation.count({ where }),
      prisma.donation.groupBy({ by: ['status'], _count: { _all: true } }),
      prisma.user.findMany({
        orderBy: { balancePoints: 'desc' },
        take: 10,
        where: { balancePoints: { gt: 0 } },
        select: { id: true, username: true, displayName: true, balancePoints: true },
      }),
      prisma.donation.aggregate({
        where: { status: 'completed' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);

    const byStatus: Record<string, number> = {};
    for (const row of byStatusRaw) byStatus[row.status] = row._count._all;

    res.json({
      donations: donations.map((d) => ({
        id: d.id,
        userId: d.userId,
        user: d.user,
        amount: d.amount,
        currency: d.currency,
        status: d.status,
        provider: d.provider,
        paymentMethod: d.paymentMethod,
        tier: d.tier,
        createdAt: d.createdAt,
      })),
      summary: {
        completedCount: sumRaw._count._all,
        completedAmount: sumRaw._sum.amount ?? 0,
        byStatus,
      },
      topBalances,
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error: any) {
    internalError(res, error, 'adminSectionsController.adminListPaymentsCtrl');
  }
};

// ============================================================
// Приглашения (п.5): invite-ссылки и принятия
// ============================================================

/**
 * GET /api/admin/invites?status=&page=&limit=
 * Список invite-ссылок: чат, создатель, использования, срок, статус.
 */
export const adminListInvitesCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePage(req);
    const status = str(req.query.status);
    const where = status ? { status } : {};

    const [invites, total] = await Promise.all([
      prisma.inviteLink.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          chat: { select: { id: true, name: true, type: true } },
          creator: { select: { id: true, username: true, displayName: true } },
          _count: { select: { acceptances: true } },
        },
      }),
      prisma.inviteLink.count({ where }),
    ]);

    res.json({
      invites: invites.map((i) => ({
        id: i.id,
        code: i.code,
        chat: i.chat,
        creator: i.creator,
        maxUses: i.maxUses,
        usedCount: i.usedCount,
        acceptancesCount: i._count.acceptances,
        expiresAt: i.expiresAt,
        status: i.status,
        ttlType: i.ttlType,
        createdAt: i.createdAt,
      })),
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error: any) {
    internalError(res, error, 'adminSectionsController.adminListInvitesCtrl');
  }
};

// ============================================================
// Устройства (п.6): активные сессии/устройства пользователей
// ============================================================

/**
 * GET /api/admin/devices?userId=&page=&limit=
 * Список устройств: тип, платформа, последний IP и активность.
 */
export const adminListDevicesCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePage(req);
    const userId = str(req.query.userId);
    const where = userId ? { userId } : {};

    const [devices, total] = await Promise.all([
      prisma.device.findMany({
        where,
        orderBy: { lastActive: 'desc' },
        skip,
        take: limit,
        include: {
          user: { select: { id: true, username: true, displayName: true } },
        },
      }),
      prisma.device.count({ where }),
    ]);

    res.json({
      devices: devices.map((d) => ({
        id: d.id,
        userId: d.userId,
        user: d.user,
        type: d.type,
        name: d.name,
        platform: d.platform,
        lastIp: d.lastIp,
        lastActive: d.lastActive,
        createdAt: d.createdAt,
      })),
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error: any) {
    internalError(res, error, 'adminSectionsController.adminListDevicesCtrl');
  }
};

// ============================================================
// Уведомления (п.7): журнал системных уведомлений
// ============================================================

/**
 * GET /api/admin/notifications?userId=&type=&page=&limit=
 * Журнал уведомлений: кому, какой тип, прочитано ли, когда.
 */
export const adminListNotificationsCtrl = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const { page, limit, skip } = parsePage(req);
    const userId = str(req.query.userId);
    const type = str(req.query.type);
    const where = {
      ...(userId ? { userId } : {}),
      ...(type ? { type } : {}),
    };

    const [notifications, total] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          user: { select: { id: true, username: true, displayName: true } },
        },
      }),
      prisma.notification.count({ where }),
    ]);

    res.json({
      notifications: notifications.map((n) => ({
        id: n.id,
        userId: n.userId,
        user: n.user,
        type: n.type,
        preview: n.preview,
        isRead: n.isRead,
        createdAt: n.createdAt,
      })),
      pagination: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (error: any) {
    internalError(res, error, 'adminSectionsController.adminListNotificationsCtrl');
  }
};