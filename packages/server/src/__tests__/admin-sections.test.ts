// Тик. 1797603520 — разделы админки по порядку ответа 19:
// GET /api/admin/stories (+ DELETE /stories/:id), /payments, /invites,
// /devices, /notifications.
//
// Проверяет для каждого эндпоинта:
//  1. без авторизации → 401;
//  2. admin без своего модуля → 403 permission_required (модуль в теле);
//  3. superadmin → 200 с пагинацией;
//  4. функционально: созданная запись видна в выборке (фильтр userId,
//     где возможно); удаление истории — 200 и запись исчезает.
//
// Данные создаются напрямую в БД (тестовая база `balloo`), как в
// admin-calls.test.ts; в afterAll удаляются созданные записи.

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser, generateToken } from './helpers';

const prisma = new PrismaClient();

const nowSec = (): bigint => BigInt(Math.floor(Date.now() / 1000));

const createdIds = {
  stories: [] as string[],
  donations: [] as string[],
  invites: [] as string[],
  chats: [] as string[],
  devices: [] as string[],
  notifications: [] as string[],
};

const createAdmin = async (role: 'admin' | 'superadmin') => {
  const user = await registerTestUser();
  await prisma.user.update({ where: { id: user.id }, data: { role } });
  return { ...user, accessToken: generateToken(user.id, user.email, user.username, role) };
};

const grantModule = async (userId: string, code: string): Promise<void> => {
  const now = nowSec();
  await prisma.adminPermission.upsert({
    where: { userId },
    update: { permissions: [code], updatedAt: now },
    create: { userId, permissions: [code], createdAt: now, updatedAt: now },
  });
};

interface EndpointCase {
  name: string;
  path: string;
  module: string;
}

const ENDPOINTS: EndpointCase[] = [
  { name: 'Истории', path: '/api/admin/stories', module: 'stories.moderate' },
  { name: 'Платежи и баллы', path: '/api/admin/payments', module: 'payments.read' },
  { name: 'Приглашения', path: '/api/admin/invites', module: 'invites.read' },
  { name: 'Устройства', path: '/api/admin/devices', module: 'devices.read' },
  { name: 'Уведомления', path: '/api/admin/notifications', module: 'settings.manage' },
];

describe('Админка: разделы по порядку ответа 19 (тик. 1797603520)', () => {
  afterAll(async () => {
    // Порядок важен: invite-ссылки уносят acceptance, чат — ссылки каскадом.
    if (createdIds.stories.length) await prisma.story.deleteMany({ where: { id: { in: createdIds.stories } } });
    if (createdIds.donations.length) await prisma.donation.deleteMany({ where: { id: { in: createdIds.donations } } });
    if (createdIds.invites.length) await prisma.inviteLink.deleteMany({ where: { id: { in: createdIds.invites } } });
    if (createdIds.chats.length) await prisma.chat.deleteMany({ where: { id: { in: createdIds.chats } } });
    if (createdIds.devices.length) await prisma.device.deleteMany({ where: { id: { in: createdIds.devices } } });
    if (createdIds.notifications.length) await prisma.notification.deleteMany({ where: { id: { in: createdIds.notifications } } });
    await prisma.$disconnect();
  });

  describe.each(ENDPOINTS)('$name', (ep) => {
    it(`GET ${ep.path} без авторизации → 401`, async () => {
      const res = await request(app).get(ep.path);
      expect(res.status).toBe(401);
    });

    it(`обычный пользователь → 403 (adminOnly)`, async () => {
      const user = await registerTestUser();
      const res = await request(app)
        .get(ep.path)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(res.status).toBe(403);
    });

    it(`admin без модуля ${ep.module} → 403 permission_required`, async () => {
      const admin = await createAdmin('admin');
      const res = await request(app)
        .get(ep.path)
        .set('Authorization', `Bearer ${admin.accessToken}`);
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({
        error: 'Forbidden',
        code: 'permission_required',
        module: ep.module,
      });
    });

    it(`superadmin → 200 с пагинацией`, async () => {
      const superadmin = await createAdmin('superadmin');
      const res = await request(app)
        .get(ep.path)
        .set('Authorization', `Bearer ${superadmin.accessToken}`);
      expect(res.status).toBe(200);
      expect(res.body.pagination).toHaveProperty('total');
      expect(res.body.pagination).toHaveProperty('totalPages');
    });
  });

  it('admin с модулем stories.moderate → 200', async () => {
    const admin = await createAdmin('admin');
    await grantModule(admin.id, 'stories.moderate');
    const res = await request(app)
      .get('/api/admin/stories')
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.stories)).toBe(true);
  });

  it('GET /api/admin/stories?userId= — история автора видна; DELETE удаляет', async () => {
    const superadmin = await createAdmin('superadmin');
    const author = await registerTestUser();

    const story = await prisma.story.create({
      data: {
        userId: author.id,
        type: 'image',
        mediaUrl: '/test-story.jpg',
        expiresAt: nowSec() + 86400n,
        createdAt: nowSec(),
      },
    });
    createdIds.stories.push(story.id);

    const listRes = await request(app)
      .get(`/api/admin/stories?userId=${author.id}`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.stories).toHaveLength(1);
    expect(listRes.body.stories[0]).toMatchObject({ id: story.id, userId: author.id });

    const delRes = await request(app)
      .delete(`/api/admin/stories/${story.id}`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(delRes.status).toBe(200);

    const afterRes = await request(app)
      .get(`/api/admin/stories?userId=${author.id}`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(afterRes.body.stories).toHaveLength(0);
  });

  it('GET /api/admin/payments — донат виден, агрегаты по статусам', async () => {
    const superadmin = await createAdmin('superadmin');
    const user = await registerTestUser();

    const donation = await prisma.donation.create({
      data: {
        userId: user.id,
        amount: 10000,
        currency: 'RUB',
        status: 'completed',
        provider: 'sbp_manual',
        createdAt: nowSec(),
        updatedAt: nowSec(),
      },
    });
    createdIds.donations.push(donation.id);

    const res = await request(app)
      .get('/api/admin/payments?status=completed')
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.donations.some((d: any) => d.id === donation.id)).toBe(true);
    expect(res.body.summary.completedCount).toBeGreaterThanOrEqual(1);
    expect(res.body.summary.byStatus.completed).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(res.body.topBalances)).toBe(true);
  });

  it('GET /api/admin/invites — ссылка видна со счётчиком принятий', async () => {
    const superadmin = await createAdmin('superadmin');
    const creator = await registerTestUser();

    const chat = await prisma.chat.create({
      data: { type: 'group', name: 'Тест-приглашения', createdAt: nowSec(), updatedAt: nowSec() },
    });
    createdIds.chats.push(chat.id);

    const invite = await prisma.inviteLink.create({
      data: {
        chatId: chat.id,
        creatorId: creator.id,
        // code — VarChar(20): короткий суффикс времени + случайность.
        code: `t${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`.slice(0, 20),
        status: 'pending',
        createdAt: nowSec(),
        updatedAt: nowSec(),
      },
    });
    createdIds.invites.push(invite.id);

    const res = await request(app)
      .get('/api/admin/invites?status=pending')
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(res.status).toBe(200);
    const found = res.body.invites.find((i: any) => i.id === invite.id);
    expect(found).toBeDefined();
    expect(found).toMatchObject({ chat: { id: chat.id }, usedCount: 0, acceptancesCount: 0 });
  });

  it('GET /api/admin/devices?userId= — устройство видно, фильтр работает', async () => {
    const superadmin = await createAdmin('superadmin');
    const user = await registerTestUser();

    const device = await prisma.device.create({
      data: {
        userId: user.id,
        type: 'web',
        name: 'Тестовый браузер',
        platform: 'Linux',
        lastActive: nowSec(),
        createdAt: nowSec(),
      },
    });
    createdIds.devices.push(device.id);

    const res = await request(app)
      .get(`/api/admin/devices?userId=${user.id}`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.devices).toHaveLength(1);
    expect(res.body.devices[0]).toMatchObject({ id: device.id, type: 'web' });
  });

  it('GET /api/admin/notifications?userId= — уведомление видно', async () => {
    const superadmin = await createAdmin('superadmin');
    const user = await registerTestUser();

    const notification = await prisma.notification.create({
      data: {
        userId: user.id,
        type: 'test',
        preview: 'Тестовое уведомление',
        createdAt: nowSec(),
      },
    });
    createdIds.notifications.push(notification.id);

    const res = await request(app)
      .get(`/api/admin/notifications?userId=${user.id}`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.notifications).toHaveLength(1);
    expect(res.body.notifications[0]).toMatchObject({ id: notification.id, isRead: false });
  });
});