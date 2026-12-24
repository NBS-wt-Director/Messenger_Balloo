// Тик. 1797603514 — предупреждения: «дорога к бану» (7 предупреждений).
//
// Проверяет:
//  1. право: admin без `users.manage` → 403 permission_required; superadmin → 200;
//  2. счётчик за всё время; 7-е предупреждение открывает «дорогу к бану»,
//     АВТОМАТИЧЕСКОГО БАНА нет (status остаётся active, в user_bans пусто);
//  3. предупреждения не сбрасываются (смена статуса не трогает счётчик);
//  4. админ чата выдаёт предупреждение в рамках своего чата (basis=chat_admin),
//     участник без прав → 403, не-участник → 400;
//  5. уведомление пользователю: колокольчик (Notification) + push;
//  6. уведомление от лица поддержки администраторам чата.
//
// Данные создаются напрямую в тестовой БД `balloo` (прецедент admin-calls.test.ts);
// выборка изолирована userId/чатами теста.

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser, generateToken } from './helpers';
import { WARNING_BAN_THRESHOLD, getWarningStats } from '../services/warningService';

// Push в тест не уходит: ловим факт вызова (колокольчик проверяется по БД).
jest.mock('../services/pushService', () => ({
  ...jest.requireActual('../services/pushService'),
  sendVapidPushToUsers: jest.fn().mockResolvedValue(undefined),
}));

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { sendVapidPushToUsers } = require('../services/pushService') as {
  sendVapidPushToUsers: jest.Mock;
};

const prisma = new PrismaClient();

const nowSec = (): bigint => BigInt(Math.floor(Date.now() / 1000));

/** Тестовые чаты (каскадом уносят участников и предупреждения чата). */
const createdChatIds: string[] = [];

const createChat = async (name: string): Promise<string> => {
  const chat = await prisma.chat.create({
    data: { type: 'group', name, createdAt: nowSec(), updatedAt: nowSec() },
  });
  createdChatIds.push(chat.id);
  return chat.id;
};

const addMember = async (chatId: string, userId: string, role: string): Promise<void> => {
  await prisma.userChat.create({
    data: { userId, chatId, role, joinedAt: nowSec() },
  });
};

/** Админ с ролью admin/superadmin; права выдаются отдельным тестом. */
const createAdmin = async (role: 'admin' | 'superadmin') => {
  const user = await registerTestUser();
  await prisma.user.update({ where: { id: user.id }, data: { role } });
  return { ...user, accessToken: generateToken(user.id, user.email, user.username, role) };
};

const grantAdminPermission = async (userId: string, permissions: string[]): Promise<void> => {
  const now = nowSec();
  await prisma.adminPermission.upsert({
    where: { userId },
    update: { permissions, updatedAt: now },
    create: { userId, permissions, createdAt: now, updatedAt: now },
  });
};

describe('Предупреждения: дорога к бану (тик. 1797603514)', () => {
  afterAll(async () => {
    if (createdChatIds.length > 0) {
      await prisma.chat.deleteMany({ where: { id: { in: createdChatIds } } });
    }
    await prisma.$disconnect();
  });

  beforeEach(() => {
    sendVapidPushToUsers.mockClear();
  });

  it('GET /api/admin/users/:id/warnings без авторизации → 401', async () => {
    const user = await registerTestUser();
    const res = await request(app).get(`/api/admin/users/${user.id}/warnings`);
    expect(res.status).toBe(401);
  });

  it('admin без модуля users.manage → 403 permission_required', async () => {
    const admin = await createAdmin('admin');
    const target = await registerTestUser();

    const res = await request(app)
      .post(`/api/admin/users/${target.id}/warnings`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Спам' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({
      error: 'Forbidden',
      code: 'permission_required',
      module: 'users.manage',
    });
  });

  it('superadmin выдаёт предупреждение: 201, счётчик 1, дорога закрыта', async () => {
    const superadmin = await createAdmin('superadmin');
    const target = await registerTestUser();

    const res = await request(app)
      .post(`/api/admin/users/${target.id}/warnings`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`)
      .send({ reason: 'Оскорбление участника', type: 'abuse' });

    expect(res.status).toBe(201);
    expect(res.body.warning).toMatchObject({
      userId: target.id,
      adminId: superadmin.id,
      reason: 'Оскорбление участника',
      type: 'abuse',
      basis: 'global_admin',
      chatId: null,
    });
    expect(res.body.stats).toMatchObject({
      userId: target.id,
      total: 1,
      threshold: WARNING_BAN_THRESHOLD,
      banRoadOpen: false,
      remaining: WARNING_BAN_THRESHOLD - 1,
    });

    // Уведомление пользователю: колокольчик + push.
    const bell = await prisma.notification.findFirst({
      where: { userId: target.id, type: 'moderation' },
      orderBy: { createdAt: 'desc' },
    });
    expect(bell).not.toBeNull();
    expect(bell!.preview).toContain('Оскорбление участника');
    expect(sendVapidPushToUsers).toHaveBeenCalled();
  });

  it('7-е предупреждение открывает «дорогу к бану», автобана нет', async () => {
    const superadmin = await createAdmin('superadmin');
    const target = await registerTestUser();

    let last: any = null;
    for (let i = 1; i <= WARNING_BAN_THRESHOLD; i++) {
      const res = await request(app)
        .post(`/api/admin/users/${target.id}/warnings`)
        .set('Authorization', `Bearer ${superadmin.accessToken}`)
        .send({ reason: `Нарушение №${i}` });
      expect(res.status).toBe(201);
      last = res.body;
    }

    // 7-е = дорога открыта, но бан НЕ автоматический.
    expect(last.stats).toMatchObject({
      total: WARNING_BAN_THRESHOLD,
      banRoadOpen: true,
      remaining: 0,
    });

    const reloaded = await prisma.user.findUnique({ where: { id: target.id } });
    expect(reloaded!.status).toBe('active');

    const banRows = await prisma.userBan.count({ where: { userId: target.id } });
    expect(banRows).toBe(0);

    // Последнее уведомление предупреждает об открытой дороге к бану.
    // createdAt — секунды: 7 уведомлений подряд могут попасть в одну секунду,
    // поэтому ищем среди всех, а не берём первую строку orderBy createdAt.
    const bells = await prisma.notification.findMany({
      where: { userId: target.id, type: 'moderation' },
    });
    expect(bells.some((b) => b.preview.includes('Дорога к бану открыта'))).toBe(true);
  });

  it('предупреждения не сбрасываются: смена статуса не трогает счётчик', async () => {
    const superadmin = await createAdmin('superadmin');
    const target = await registerTestUser();

    await prisma.userWarning.create({
      data: {
        userId: target.id,
        adminId: superadmin.id,
        reason: 'Старое предупреждение',
        createdAt: nowSec() - 86400n,
      },
    });

    // «Бан» и его снятие (как делает админка) — счётчик не меняется.
    await prisma.user.update({ where: { id: target.id }, data: { status: 'banned' } });
    await prisma.user.update({ where: { id: target.id }, data: { status: 'active' } });

    const stats = await getWarningStats(target.id);
    expect(stats.total).toBe(1);
    expect(stats.banRoadOpen).toBe(false);
  });

  it('админ чата выдаёт предупреждение в рамках своего чата', async () => {
    const owner = await registerTestUser();
    const member = await registerTestUser();
    const chatId = await createChat('Тестовая группа 1797603514');
    await addMember(chatId, owner.id, 'owner');
    await addMember(chatId, member.id, 'member');

    const res = await request(app)
      .post(`/api/chats/${chatId}/members/${member.id}/warning`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ reason: 'Флуд в чате', type: 'flood' });

    expect(res.status).toBe(201);
    expect(res.body.warning).toMatchObject({
      userId: member.id,
      adminId: owner.id,
      basis: 'chat_admin',
      chatId,
      type: 'flood',
    });
    expect(res.body.stats.total).toBe(1);

    // Уведомление пользователю ушло (колокольчик).
    const bell = await prisma.notification.findFirst({
      where: { userId: member.id, type: 'moderation' },
      orderBy: { createdAt: 'desc' },
    });
    expect(bell).not.toBeNull();
    expect(bell!.preview).toContain('Флуд в чате');
  });

  it('участник без прав в чате → 403; не-участник → 400', async () => {
    const owner = await registerTestUser();
    const member = await registerTestUser();
    const outsider = await registerTestUser();
    const chatId = await createChat('Тестовая группа 1797603514 (права)');
    await addMember(chatId, owner.id, 'owner');
    await addMember(chatId, member.id, 'member');

    const forbidden = await request(app)
      .post(`/api/chats/${chatId}/members/${member.id}/warning`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ reason: 'Самоуправство' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body).toMatchObject({ code: 'permission_required', module: 'members.manage' });

    const notMember = await request(app)
      .post(`/api/chats/${chatId}/members/${outsider.id}/warning`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ reason: 'Не состоит в чате' });
    expect(notMember.status).toBe(400);
    expect(notMember.body.code).toBe('NOT_CHAT_MEMBER');
  });

  it('уведомление от лица поддержки доходит до администраторов чата', async () => {
    const superadmin = await createAdmin('superadmin');
    await grantAdminPermission(superadmin.id, ['chats.moderate']);
    const owner = await registerTestUser();
    const moderator = await registerTestUser();
    const member = await registerTestUser();
    const chatId = await createChat('Тестовый чат для уведомления ТП');
    await addMember(chatId, owner.id, 'owner');
    await addMember(chatId, moderator.id, 'moderator');
    await addMember(chatId, member.id, 'member');

    const res = await request(app)
      .post(`/api/admin/chats/${chatId}/support-notice`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`)
      .send({ text: 'Проверьте поведение участника в чате' });

    expect(res.status).toBe(200);
    // Отправитель (superadmin) в чате не состоит → получатели owner + moderator.
    expect(res.body.recipients).toBe(2);

    for (const adminId of [owner.id, moderator.id]) {
      const bell = await prisma.notification.findFirst({
        where: { userId: adminId, type: 'moderation' },
        orderBy: { createdAt: 'desc' },
      });
      expect(bell).not.toBeNull();
      // Тело — текст поддержки по чату; чат лежит в payload кадра.
      expect(bell!.preview).toContain('Проверьте поведение участника в чате');
      expect((bell!.payload as any).chatId).toBe(chatId);
    }

    expect(sendVapidPushToUsers).toHaveBeenCalled();
    const pushArgs = sendVapidPushToUsers.mock.calls.at(-1);
    expect(pushArgs[0].sort()).toEqual([moderator.id, owner.id].sort());
  });

  it('GET /api/admin/users/:id/warnings — история и счётчик', async () => {
    const superadmin = await createAdmin('superadmin');
    const target = await registerTestUser();

    await request(app)
      .post(`/api/admin/users/${target.id}/warnings`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`)
      .send({ reason: 'Первое нарушение' });

    const res = await request(app)
      .get(`/api/admin/users/${target.id}/warnings`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.threshold).toBe(WARNING_BAN_THRESHOLD);
    expect(res.body.warnings).toHaveLength(1);
    expect(res.body.warnings[0]).toMatchObject({
      reason: 'Первое нарушение',
      basis: 'global_admin',
      adminId: superadmin.id,
    });
    expect(res.body.stats.total).toBe(1);
  });

  it('пустая причина → 400', async () => {
    const superadmin = await createAdmin('superadmin');
    const target = await registerTestUser();

    const res = await request(app)
      .post(`/api/admin/users/${target.id}/warnings`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`)
      .send({ reason: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('REASON_REQUIRED');
  });
});