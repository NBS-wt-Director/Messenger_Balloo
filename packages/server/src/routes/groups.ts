// /api/v1/groups/* — канон группового API (решение владельца 23.12.2026,
// тик. 1798026591, ответ 10). Обработчики переиспользуют chatController /
// chatService: группа — это Chat с type='group' (тик. 1792160006).
// Старые пути /api/chats/* остаются для совместимости клиентов.
import { Router, Request, Response, NextFunction } from 'express';
import { PrismaClient } from '@prisma/client';
import { authRequired } from '../middleware/auth';
import {
  createChat,
  getChats,
  getChatInfo,
  updateChat,
  deleteChat,
  addMember,
  removeMember,
  joinByInvite,
  createInviteLink,
  leaveChat,
  getChatSettings,
  updateChatSettings,
  getChatAttachments,
  updateMemberRole,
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
  getOffices,
  postOffice,
  patchOffice,
  removeOffice,
  getShowcase,
  postShowcaseItem,
  patchShowcaseItem,
  removeShowcaseItem,
  getAdditionalChats,
  patchClientChatAdmins,
  patchEmployeeChatAdmins,
  postAdvertising,
  getAdvertising,
} from '../controllers/corporateController';
import {
  getPrRequests,
  acceptPrRequest,
  rejectPrRequest,
} from '../controllers/mediaPrController';
import {
  getLocalizations,
  putLocalizations,
} from '../controllers/localizationController';
import {
  listVoiceChannelsCtrl,
  createVoiceChannelCtrl,
  renameVoiceChannelCtrl,
  deleteVoiceChannelCtrl,
  joinVoiceChannelCtrl,
  leaveVoiceChannelCtrl,
  micVoiceChannelCtrl,
  muteVoiceUserCtrl,
  pinVoiceUserCtrl,
  unpinVoiceUserCtrl,
  kickVoiceUserCtrl,
} from '../controllers/voiceChannelController';

const prisma = new PrismaClient();
const router = Router() as import('express').Router;

// POST /api/v1/groups — всегда создаём группу (type='group').
const forceGroupType = (req: Request, _res: Response, next: NextFunction): void => {
  req.body = { ...(req.body ?? {}), type: 'group' };
  next();
};

// GET /api/v1/groups/public?q=&limit= — поиск публичных групп (ответ 13).
router.get('/public', authRequired, async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q ?? '').trim();
    const limit = Math.min(parseInt(String(req.query.limit ?? '20'), 10) || 20, 50);
    const groups = await prisma.chat.findMany({
      where: {
        type: 'group',
        groupType: 'public',
        ...(q ? { name: { contains: q, mode: 'insensitive' as const } } : {}),
      },
      select: {
        id: true,
        name: true,
        description: true,
        avatarUrl: true,
        slug: true,
        groupType: true,
        isVerified: true,
        _count: { select: { members: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    res.json(
      groups.map((g) => ({
        id: g.id,
        name: g.name ?? '',
        description: g.description,
        avatarUrl: g.avatarUrl,
        slug: g.slug,
        groupType: g.groupType,
        isVerified: g.isVerified,
        memberCount: g._count.members,
      }))
    );
  } catch (err) {
    console.error('[groups] GET /api/v1/groups/public error:', err);
    res.status(500).json({ error: 'internal_error' });
  }
});

// GET /api/v1/groups — мои группы/чаты (тот же список, что GET /api/chats).
router.get('/', authRequired, getChats);

// POST /api/v1/groups — создание группы.
router.post('/', authRequired, forceGroupType, createChat);

// GET /api/v1/groups/:id — информация о группе.
router.get('/:id', authRequired, getChatInfo);

// PATCH /api/v1/groups/:id — обновление названия/описания/аватара.
router.patch('/:id', authRequired, updateChat);

// DELETE /api/v1/groups/:id — удаление (только создатель, ответ 4).
router.delete('/:id', authRequired, deleteChat);

// Участники.
router.post('/:id/members', authRequired, addMember);
router.delete('/:id/members/:userId', authRequired, removeMember);
router.put('/:id/members/:userId/role', authRequired, updateMemberRole);

// Вход/выход.
router.post('/:id/join', authRequired, (req: Request, res: Response, next: NextFunction) => {
  // Для /join по id: если у группы requiredApprove — заявка, иначе вступление
  // по внутреннему коду приглашения.
  req.params.code = req.params.id;
  joinByInvite(req as any, res, next);
});
router.post('/:id/leave', authRequired, leaveChat);

// Настройки.
router.get('/:id/settings', authRequired, getChatSettings);
router.patch('/:id/settings', authRequired, updateChatSettings);

// Ссылки-приглашения (3 типа срока + slug, ответ 6).
router.post('/:id/invite', authRequired, createInviteLink);
router.post('/:id/invite-link', authRequired, createInviteLink);

// Заявки на вступление (ответ 5).
router.post('/:id/join-request', authRequired, createJoinRequest);
router.get('/:id/join-requests', authRequired, listJoinRequests);
router.post('/:id/join-requests/:requestId/approve', authRequired, approveJoinRequest);
router.post('/:id/join-requests/:requestId/reject', authRequired, rejectJoinRequest);

// Правила и факт ознакомления (ответ 14).
router.post('/:id/rules/accept', authRequired, acceptRules);
router.get('/:id/rules/acceptances', authRequired, listRulesAcceptances);

// Корпоративные настройки (тик. 1798055700): офисы/расписание, витрина,
// чаты клиентов и сотрудников, заказ рекламы.
router.get('/:id/offices', authRequired, getOffices);
router.post('/:id/offices', authRequired, postOffice);
router.patch('/:id/offices/:officeId', authRequired, patchOffice);
router.delete('/:id/offices/:officeId', authRequired, removeOffice);

// Алиасы из MD-макета group-settings: /schedule = те же офисы.
router.get('/:id/schedule', authRequired, getOffices);
router.post('/:id/schedule', authRequired, postOffice);
router.delete('/:id/schedule/:officeId', authRequired, removeOffice);

router.get('/:id/showcase', authRequired, getShowcase);
router.post('/:id/showcase', authRequired, postShowcaseItem);
router.patch('/:id/showcase/:itemId', authRequired, patchShowcaseItem);
router.delete('/:id/showcase/:itemId', authRequired, removeShowcaseItem);

router.get('/:id/additional-chats', authRequired, getAdditionalChats);
router.patch('/:id/client-chat-admins', authRequired, patchClientChatAdmins);
router.patch('/:id/employee-chat-admins', authRequired, patchEmployeeChatAdmins);

router.post('/:id/advertising', authRequired, postAdvertising);
router.get('/:id/advertising', authRequired, getAdvertising);

// Входящие PR-заявки СМИ (тик. 1798055800). Публичная подача —
// routes/publicGroups.ts (POST /api/groups/:id/pr-request, без авторизации).
router.get('/:id/pr-requests', authRequired, getPrRequests);
router.post('/:id/pr-requests/:requestId/accept', authRequired, acceptPrRequest);
router.post('/:id/pr-requests/:requestId/reject', authRequired, rejectPrRequest);

// «Инагент»: отметки стран (тик. 1798055900). Публичная заявка на
// локализацию — routes/publicGroups.ts (POST /api/groups/:id/localization-requests).
router.get('/:id/localizations', authRequired, getLocalizations);
router.put('/:id/localizations', authRequired, putLocalizations);

// Шаблоны сообщений группы (тик. 1798055600).
router.get('/:id/templates', authRequired, listTemplates);
router.post('/:id/templates', authRequired, createTemplate);
router.patch('/:id/templates/:templateId', authRequired, updateTemplate);
router.delete('/:id/templates/:templateId', authRequired, deleteTemplate);
router.post('/:id/templates/:templateId/use', authRequired, useTemplate);

// Голосовые каналы группы (тик. 1798055407, решения владельца §33 В-1…В-5).
router.get('/:id/voice-channels', authRequired, listVoiceChannelsCtrl);
router.post('/:id/voice-channels', authRequired, createVoiceChannelCtrl);
router.patch('/:id/voice-channels/:channelId', authRequired, renameVoiceChannelCtrl);
router.delete('/:id/voice-channels/:channelId', authRequired, deleteVoiceChannelCtrl);
router.post('/:id/voice-channels/:channelId/join', authRequired, joinVoiceChannelCtrl);
router.post('/:id/voice-channels/:channelId/leave', authRequired, leaveVoiceChannelCtrl);
router.post('/:id/voice-channels/:channelId/mic', authRequired, micVoiceChannelCtrl);
router.post('/:id/voice-channels/:channelId/mute/:userId', authRequired, muteVoiceUserCtrl);
router.post('/:id/voice-channels/:channelId/pin/:userId', authRequired, pinVoiceUserCtrl);
router.delete('/:id/voice-channels/:channelId/pin/:userId', authRequired, unpinVoiceUserCtrl);
router.post('/:id/voice-channels/:channelId/kick/:userId', authRequired, kickVoiceUserCtrl);

// Вложения, экспорт/импорт.
router.get('/:id/attachments', authRequired, getChatAttachments);
router.get('/:id/export', authRequired, exportChat);
router.get('/:id/export/members', authRequired, exportChatMembers);
router.post('/:id/import/members', authRequired, importChatMembers);

export { router };
