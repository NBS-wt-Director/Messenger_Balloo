import { Router } from 'express';
import {
  listUsers,
  banUser,
  unbanUser,
  suspendUser,
  deleteUser,
  listReports,
  resolveReport,
  listBans,
  createAnnouncement,
  listAnnouncements,
  listFeatureFlags,
  toggleFeatureFlag,
  listVersions,
  publishVersion,
  getMetrics,
  getSystemInfo,
  listAuditLogs,
  listEmployees,
} from '../controllers/adminController';
import {
  listTicketsCtrl,
  getTicketCtrl,
  replyCtrl,
} from '../controllers/supportController';
import {
  bugReportListCtrl,
  bugReportGetCtrl,
  bugReportStatusCtrl,
} from '../controllers/bugReportController';
import {
  listTeamApplicationsCtrl,
  acceptTeamApplicationCtrl,
  rejectTeamApplicationCtrl,
  messageTeamApplicantCtrl,
  setUserRoleCtrl,
} from '../controllers/teamApplicationController';
import { adminListCallsCtrl } from '../controllers/callController';
import { chatStatsCtrl, reportContextCtrl } from '../controllers/chatStatsController';
import {
  adminListStoriesCtrl,
  adminDeleteStoryCtrl,
  adminListPaymentsCtrl,
  adminListInvitesCtrl,
  adminListDevicesCtrl,
  adminListNotificationsCtrl,
} from '../controllers/adminSectionsController';
import {
  listUserWarningsCtrl,
  issueUserWarningCtrl,
  sendSupportNoticeCtrl,
} from '../controllers/warningController';
import { authRequired, adminOnly, superadminOnly } from '../middleware/auth';
import { requireAdminPermission } from '../middleware/permissions';
import {
  adminListReactions,
  adminAddReaction,
  adminDeleteReaction,
  adminReactionStats,
  adminReactionChats,
  adminListPermissions,
  adminSetPermissions,
} from '../controllers/reactionController';

const router = Router() as import('express').Router;

// ============================================================
// Все маршруты админки требуют авторизации и роли admin
// ============================================================

// ----------------------------------------------------------
// Пользователи
// ----------------------------------------------------------

// GET /api/admin/users — список пользователей (filter, search, pagination)
router.get('/users', authRequired, adminOnly, listUsers);

// POST /api/admin/users/:id/ban — забанить пользователя
router.post('/users/:id/ban', authRequired, adminOnly, banUser);

// POST /api/admin/users/:id/unban — снять бан
router.post('/users/:id/unban', authRequired, adminOnly, unbanUser);

// POST /api/admin/users/:id/suspend — временная блокировка
router.post('/users/:id/suspend', authRequired, adminOnly, suspendUser);

// POST /api/admin/users/:id/delete — удаление аккаунта
router.post('/users/:id/delete', authRequired, adminOnly, deleteUser);

// ----------------------------------------------------------
// Предупреждения пользователя (тик. 1797603514)
// Доступ: superadmin и admin с правом users.manage. 7 предупреждений =
// «дорога к бану» (бан выдаёт админ вручную, автобана нет).
// ----------------------------------------------------------

// GET /api/admin/users/:id/warnings — история и счётчик предупреждений
router.get('/users/:id/warnings', authRequired, adminOnly, requireAdminPermission('users.manage'), listUserWarningsCtrl);

// POST /api/admin/users/:id/warnings — выдать предупреждение
router.post('/users/:id/warnings', authRequired, adminOnly, requireAdminPermission('users.manage'), issueUserWarningCtrl);

// POST /api/admin/chats/:chatId/support-notice — уведомление от лица поддержки
// администраторам чата (ответ 23.8 «в»: в чужой чат глобальный админ не пишет).
router.post('/chats/:chatId/support-notice', authRequired, adminOnly, requireAdminPermission('chats.moderate'), sendSupportNoticeCtrl);

// ----------------------------------------------------------
// Жалобы
// ----------------------------------------------------------

// GET /api/admin/reports — список жалоб
router.get('/reports', authRequired, adminOnly, listReports);

// POST /api/admin/reports/:id/resolve — решение по жалобе
router.post('/reports/:id/resolve', authRequired, adminOnly, resolveReport);

// ----------------------------------------------------------
// Баны
// ----------------------------------------------------------

// GET /api/admin/bans — список банов
router.get('/bans', authRequired, adminOnly, listBans);

// ----------------------------------------------------------
// Объявления
// ----------------------------------------------------------

// GET /api/admin/announcements — список объявлений
router.get('/announcements', authRequired, adminOnly, listAnnouncements);

// POST /api/admin/announcements — создать объявление
router.post('/announcements', authRequired, adminOnly, createAnnouncement);

// ----------------------------------------------------------
// Feature Flags
// ----------------------------------------------------------

// GET /api/admin/feature-flags — список флагов
router.get('/feature-flags', authRequired, adminOnly, listFeatureFlags);

// POST /api/admin/feature-flags/:id/toggle — переключить флаг
router.post('/feature-flags/:id/toggle', authRequired, adminOnly, toggleFeatureFlag);

// ----------------------------------------------------------
// Версии
// ----------------------------------------------------------

// GET /api/admin/versions — список версий
router.get('/versions', authRequired, adminOnly, listVersions);

// POST /api/admin/versions — публикация версии
router.post('/versions', authRequired, adminOnly, publishVersion);

// ----------------------------------------------------------
// Метрики
// ----------------------------------------------------------

// GET /api/admin/metrics — метрики сервиса
router.get('/metrics', authRequired, adminOnly, getMetrics);

// Информация о системе (тик. 1797663663): версия приложения/Prisma, БД, окружение
router.get('/system', authRequired, adminOnly, getSystemInfo);

// ----------------------------------------------------------
// Логи аудита
// ----------------------------------------------------------

// GET /api/admin/audit-logs — логи действий
router.get('/audit-logs', authRequired, adminOnly, listAuditLogs);
router.get('/employees', authRequired, adminOnly, listEmployees);

// ----------------------------------------------------------
// Реакции: глобальный набор и статистика (тик. 1797324754).
// Доступ: superadmin и admin с правом reactions.manage.
// ----------------------------------------------------------
router.get('/reactions', authRequired, adminOnly, requireAdminPermission('reactions.manage'), adminListReactions);
router.post('/reactions', authRequired, adminOnly, requireAdminPermission('reactions.manage'), adminAddReaction);
router.get('/reactions/stats', authRequired, adminOnly, requireAdminPermission('reactions.manage'), adminReactionStats);
router.get('/reactions/chats', authRequired, adminOnly, requireAdminPermission('reactions.manage'), adminReactionChats);
router.delete('/reactions/:reactionId', authRequired, adminOnly, requireAdminPermission('reactions.manage'), adminDeleteReaction);

// ----------------------------------------------------------
// Чаты и сообщения: статистика и контекст жалобы (тик. 1797603515).
// Ответы владельца 19.12.2026: 17.3 — контекст жалобы видит только admin с
// модулем chats.moderate; 17.4 — метрики без текста сообщений (chats.read);
// 17.5 — просмотр контекста пишется в audit_logs.
// ----------------------------------------------------------

// GET /api/admin/chats/stats — агрегаты: сообщения/сутки, активные чаты, жалобы, реакции
router.get('/chats/stats', authRequired, adminOnly, requireAdminPermission('chats.read'), chatStatsCtrl);

// GET /api/admin/chats/reports/:id/context — окно ±15 сообщений вокруг жалобы
router.get('/chats/reports/:id/context', authRequired, adminOnly, requireAdminPermission('chats.moderate'), reportContextCtrl);

// ----------------------------------------------------------
// Звонки: факты + метрики качества/неудач (тик. 1797603516).
// Доступ: superadmin и admin с правом calls.read (тик. 1797603512).
// ----------------------------------------------------------
router.get('/calls', authRequired, adminOnly, requireAdminPermission('calls.read'), adminListCallsCtrl);

// ----------------------------------------------------------
// Разделы по порядку ответа 19 (тик. 1797603520): чаты и звонки уже есть
// выше; ниже — истории → платежи и баллы → приглашения → устройства →
// уведомления. Права — модули тик. 1797603512 (stories.moderate,
// payments.read, invites.read, devices.read); для журнала уведомлений
// отдельного модуля в каталоге нет — используется settings.manage
// (системный блок).
// ----------------------------------------------------------

// GET /api/admin/stories — список историй (модерация)
router.get('/stories', authRequired, adminOnly, requireAdminPermission('stories.moderate'), adminListStoriesCtrl);

// DELETE /api/admin/stories/:id — удалить историю (модерация)
router.delete('/stories/:id', authRequired, adminOnly, requireAdminPermission('stories.moderate'), adminDeleteStoryCtrl);

// GET /api/admin/payments — донаты + агрегаты + топ балансов баллов
router.get('/payments', authRequired, adminOnly, requireAdminPermission('payments.read'), adminListPaymentsCtrl);

// GET /api/admin/invites — invite-ссылки и принятия
router.get('/invites', authRequired, adminOnly, requireAdminPermission('invites.read'), adminListInvitesCtrl);

// GET /api/admin/devices — устройства пользователей
router.get('/devices', authRequired, adminOnly, requireAdminPermission('devices.read'), adminListDevicesCtrl);

// GET /api/admin/notifications — журнал уведомлений
router.get('/notifications', authRequired, adminOnly, requireAdminPermission('settings.manage'), adminListNotificationsCtrl);

// ----------------------------------------------------------
// Права администраторов узла «Админ» (тик. 1797324754).
// Список — superadmin (полный) или admin (свои коды); выдача — только superadmin.
// ----------------------------------------------------------
router.get('/permissions', authRequired, adminOnly, adminListPermissions);
router.put('/permissions/:userId', authRequired, adminOnly, adminSetPermissions);

// ----------------------------------------------------------
// Заявки в команду Balloo (тик. 1795888510)
// Доступ: admin и superadmin (adminOnly) — «те, кому суперадмин дал доступ».
// ----------------------------------------------------------

// GET /api/admin/team-applications?status=new|accepted|rejected|all
router.get('/team-applications', authRequired, adminOnly, listTeamApplicationsCtrl);

// POST /api/admin/team-applications/:id/accept — принять (выдаёт роль admin)
router.post('/team-applications/:id/accept', authRequired, adminOnly, acceptTeamApplicationCtrl);

// POST /api/admin/team-applications/:id/reject — отклонить
router.post('/team-applications/:id/reject', authRequired, adminOnly, rejectTeamApplicationCtrl);

// POST /api/admin/team-applications/:id/message — написать заявителю
router.post('/team-applications/:id/message', authRequired, adminOnly, messageTeamApplicantCtrl);

// PATCH /api/admin/users/:id/role — назначение роли: только суперадмин
router.patch('/users/:id/role', authRequired, superadminOnly, setUserRoleCtrl);

// ----------------------------------------------------------
// Поддержка (ответ В-33: страница в дашборде админки)
// ----------------------------------------------------------

// GET /api/admin/support/tickets — список тикетов поддержки
router.get('/support/tickets', authRequired, adminOnly, listTicketsCtrl);

// GET /api/admin/support/tickets/:id — тикет с перепиской
router.get('/support/tickets/:id', authRequired, adminOnly, getTicketCtrl);

// POST /api/admin/support/tickets/:id/reply — ответ администратора
router.post('/support/tickets/:id/reply', authRequired, adminOnly, replyCtrl);

// ----------------------------------------------------------
// Отчёты о багах «Сообщить о баге» (тик. 1796805236)
// ----------------------------------------------------------

// GET /api/admin/bug-reports — список отчётов
router.get('/bug-reports', authRequired, adminOnly, bugReportListCtrl);

// GET /api/admin/bug-reports/:id — отчёт целиком
router.get('/bug-reports/:id', authRequired, adminOnly, bugReportGetCtrl);

// PATCH /api/admin/bug-reports/:id — смена статуса разбора
router.patch('/bug-reports/:id', authRequired, adminOnly, bugReportStatusCtrl);

// ----------------------------------------------------------
// Заявки СМИ (тик. 1792137292)
// ----------------------------------------------------------

// GET /api/admin/groups/media-requests?status=pending — очередь заявок
router.get('/groups/media-requests', authRequired, adminOnly, async (req: any, res: any) => {
  try {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    const { status, page, limit } = req.query;
    const where = status ? { status: String(status) } : {};
    const pageNum = parseInt(String(page), 10) || 1;
    const limitNum = Math.min(parseInt(String(limit), 10) || 50, 100);
    const [requests, total] = await Promise.all([
      prisma.groupMediaRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (pageNum - 1) * limitNum,
        take: limitNum,
      }),
      prisma.groupMediaRequest.count({ where }),
    ]);
    res.json({ requests, total, page: pageNum, limit: limitNum });
  } catch (error: any) {
    res.status(500).json({ error: 'Internal Server Error', message: error.message });
  }
});

// PUT /api/admin/groups/media-requests/:id — модерация заявки
router.put('/groups/media-requests/:id', authRequired, adminOnly, async (req: any, res: any) => {
  try {
    const { PrismaClient } = await import('@prisma/client');
    const prisma = new PrismaClient();
    const { id } = req.params;
    const { status, reviewComment } = req.body;
    if (!status || !['approved', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Bad Request', message: 'status: approved | rejected' });
      return;
    }
    const updated = await prisma.groupMediaRequest.update({
      where: { id },
      data: {
        status,
        reviewComment: reviewComment || null,
        reviewedByAdminId: req.user!.id,
        reviewedAt: BigInt(Math.floor(Date.now() / 1000)),
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    });
    res.json(updated);
  } catch (error: any) {
    if (error.code === 'P2025') {
      res.status(404).json({ error: 'Not Found', message: 'Заявка не найдена' });
    } else {
      res.status(500).json({ error: 'Internal Server Error', message: error.message });
    }
  }
});

export { router };
