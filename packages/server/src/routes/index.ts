import { Router, Request, Response } from 'express';
import { router as authRouter } from './auth';
import { router as usersRouter } from './users';
import { router as chatsRouter } from './chats';
import { router as messagesRouter } from './messages';
import { router as uploadRouter } from './upload';
import storiesRouter from './stories';
import pollsRouter from './polls';
import { router as blogRouter } from './blog';
import { router as knowledgeRouter } from './knowledge';
import { router as adminRouter } from './admin';
import { router as paymentsRouter } from './payments';
import { router as downloadRouter } from './download';
import { router as installRouter } from './install';
import { router as featuresRouter } from './features';
import { router as historyRouter } from './history';
import { router as docsRouter } from './docs';
import { router as specRouter } from './spec';
import { router as blogLandingRouter } from './blog-landing';
import { getDocsHtml } from '../controllers/docsHtmlController';
import { router as archiveRouter } from './archive';
import { router as devicesRouter } from './devices';
import { router as accountsRouter } from './accounts';
import { router as reportsRouter } from './reports';
import { router as callsRouter } from './calls';
import { router as invitesRouter } from './invites';
import { router as supportRouter } from './support';
import { router as tasksRouter } from './tasks';
import { router as clientErrorsRouter } from './client-errors';
import { router as bugReportsRouter } from './bugReports';
import { router as botsRouter } from './bots';
import { router as botApiRouter } from './botApi';
import { router as contactGroupsRouter } from './contactGroups';
import { router as onboardingRouter } from './onboarding';
import { channelRouter, followRouter, blockedChannelRouter } from './channels';
import { router as searchRouter } from './search';
import { router as serviceRouter } from './service';
import { router as notificationsRouter } from './notifications';
import { router as teamApplicationsRouter } from './teamApplications';
import { router as agentContextRouter } from './agentContext';
import { router as bansRouter } from './bans';
import { router as groupsRouter } from './groups';
import { router as publicGroupsRouter } from './publicGroups';
import { router as actionsRouter } from './actions';

const router = Router() as import('express').Router;

// Базовые маршруты
router.get('/', (_req, res) => {
  res.json({
    service: 'Balloo Messenger API',
    version: '1.0.0',
    status: 'running',
    documentation: 'https://docs.balloo.su',
  });
});

// API маршруты
router.use('/api/auth', authRouter);
router.use('/api/users', contactGroupsRouter);
router.use('/api/users', usersRouter);
router.use('/api/chats', chatsRouter);
// Канон группового API (решение владельца 23.12.2026, тик. 1798026591, ответ 10).
router.use('/api/v1/groups', groupsRouter);
// Публичные формы групп (тик. 1798055800 PR-заявки СМИ, тик. 1798055900
// заявка на локализацию): без авторизации, поэтому вне /api/v1/groups.
router.use('/api/groups', publicGroupsRouter);
// Действия пользователя с платформой (тик. 1798105300): POST /api/v1/actions/log.
router.use('/api/v1/actions', actionsRouter);
// Пути внутри messagesRouter уже содержат полный REST-путь (/chats/:id/messages,
// /messages/:id), поэтому монтируем на /api, а не на /api/messages: иначе
// получалось /api/messages/messages/:id, и клиент не попадал в маршрут.
router.use('/api', messagesRouter);
router.use('/api/upload', uploadRouter);
router.use('/api/stories', storiesRouter);
router.use('/api/polls', pollsRouter);
router.use('/api/channels', channelRouter);
router.use('/api/blog/channels', followRouter);
router.use('/api/blog', blogRouter);
router.use('/api/knowledge', knowledgeRouter);
router.use('/api/hiring', knowledgeRouter);
router.use('/api/admin', adminRouter);
// Заявки в команду Balloo (тик. 1795888510): публичная подача — до /api-роутов
// с общим префиксом, админские операции подключены в adminRouter.
router.use('/api/team-applications', teamApplicationsRouter);
router.use('/api/payments', paymentsRouter);
router.use('/api/downloads', downloadRouter);
router.use('/api/install', installRouter);
router.use('/api/features', featuresRouter);
router.use('/api/history', historyRouter);
router.use('/api/docs', docsRouter);
router.use('/api/specs', specRouter);
router.use('/api/blog-landing', blogLandingRouter);

// Desktop-specific routes
router.use('/api/archive', archiveRouter);
router.use('/api/devices', devicesRouter);
router.use('/api/accounts', accountsRouter);
router.use('/api/reports', reportsRouter);
router.use('/api/calls', callsRouter);
router.use('/api/invites', invitesRouter);
router.use('/api/support', supportRouter);
router.use('/api/tasks', tasksRouter);
router.use('/api/bots', botsRouter);
// Bot API (тик. 1798401132): бот пишет в свою группу и читает её историю по
// API-токену (Bearer или токен в пути). Updates — webhook на bot.webhookUrl.
router.use('/api/v1/bots', botApiRouter);
router.use('/api/onboarding', onboardingRouter);
router.use('/api', clientErrorsRouter);
// Канал «Сообщить о баге» (тик. 1796805236): публичный приём + админка.
router.use('/api/bug-reports', bugReportsRouter);
router.use('/api/search', searchRouter);
router.use('/api/blocked/channels', blockedChannelRouter);
// Уведомления (тик. 1795677854) — список, прочтение, источник морзе-тикера
router.use('/api/notifications', notificationsRouter);
// Баны и обжалование (тик. 1797663656, C-3): /api/bans/me, /api/bans/appeal[/status]
router.use('/api/bans', bansRouter);

// Service API — внутренние эмуляционные эндпоинты, закрыты длинным ключом
// (SERVICE_API_KEY, заголовок X-Service-Key). Пусто в env → 404 на всех путях.
router.use('/api/service', serviceRouter);

// ─── API Documentation (api.balloo.su/docs — решение владельца, тик. 1794575221) ─
router.get('/docs', getDocsHtml);

// Контекстная страница для агентов (тик. 1796999561): закрытый по ключу
// документ-паспорт проекта. Ключ — только в заголовке Authorization: Bearer,
// переменная AGENT_CONTEXT_TOKEN; не задана — маршрут отвечает 404.
router.use('/agent-context', agentContextRouter);

export { router };
