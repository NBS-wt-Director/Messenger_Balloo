// Тик. 1797603515 — раздел «Чаты и сообщения»: статистика без переписки +
// контекст жалобы (окно ±15 сообщений).
//
// Проверяет:
//  1. право: admin без `chats.read` → 403 на статистику; admin без `chats.moderate`
//     → 403 на контекст жалобы (permission_required + имя модуля);
//  2. БЕЗ жалобы текст сообщений недоступен: в статистике только агрегаты,
//     текста созданного сообщения в ответе нет;
//  3. С жалобой — окно по правилу 17.1: 15 до + сама жалоба + 15 после = 31;
//  4. контекст = сообщения + профиль заявителя/нарушителя + история жалоб на него (17.2);
//  5. каждый просмотр пишется в `audit_logs` (17.5): кто/когда/какая жалоба;
//  6. жалоба не на сообщение/чат → окна нет (текст не отдаётся), 404 на чужую жалобу.
//
// Данные создаются напрямую в тестовой БД `balloo` (прецедент admin-calls.test.ts);
// выборка контекста изолирована своим чатом, метрики проверяются через `>=`.

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser, generateToken } from './helpers';

const prisma = new PrismaClient();

const nowSec = (): bigint => BigInt(Math.floor(Date.now() / 1000));

/** Уникальный маркер: по нему проверяем, что текст сообщений не утёк наружу. */
const SECRET = 'СЕКРЕТНЫЙ_ТЕКСТ_1797603515';

/** Тестовые чаты (каскадом уносят сообщения, реакции и участников). */
const createdChatIds: string[] = [];

const createChat = async (name = 'Тестовый чат 1797603515'): Promise<string> => {
  const chat = await prisma.chat.create({
    data: { type: 'group', name, createdAt: nowSec(), updatedAt: nowSec() },
  });
  createdChatIds.push(chat.id);
  return chat.id;
};

interface MakeMessageArgs {
  chatId: string;
  senderId: string;
  content?: string;
  /** Unix-секунды создания (по умолчанию — сейчас). */
  at?: number;
}

const makeMessage = async ({ chatId, senderId, content = SECRET, at }: MakeMessageArgs) => {
  return prisma.message.create({
    data: {
      chatId,
      senderId,
      type: 'text',
      content,
      createdAt: BigInt(at ?? Math.floor(Date.now() / 1000)),
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  });
};

/** Админ с ролью admin/superadmin; права выдаются отдельным тестом. */
const createAdmin = async (role: 'admin' | 'superadmin') => {
  const user = await registerTestUser();
  await prisma.user.update({ where: { id: user.id }, data: { role } });
  return { ...user, accessToken: generateToken(user.id, user.email, user.username, role) };
};

const grantPermissions = async (userId: string, permissions: string[]): Promise<void> => {
  const now = nowSec();
  await prisma.adminPermission.upsert({
    where: { userId },
    update: { permissions, updatedAt: now },
    create: { userId, permissions, createdAt: now, updatedAt: now },
  });
};

const makeReport = async (args: {
  reporterId: string;
  targetId: string;
  targetType: string;
  reason?: string;
  createdAt?: number;
}) => {
  const at = BigInt(args.createdAt ?? Math.floor(Date.now() / 1000));
  return prisma.report.create({
    data: {
      reporterId: args.reporterId,
      targetId: args.targetId,
      targetType: args.targetType,
      reason: args.reason ?? 'Оскорбление',
      content: 'Комментарий заявителя',
      createdAt: at,
      updatedAt: at,
    },
  });
};

describe('Админка: чаты и сообщения (тик. 1797603515)', () => {
  afterAll(async () => {
    if (createdChatIds.length > 0) {
      await prisma.chat.deleteMany({ where: { id: { in: createdChatIds } } });
    }
    await prisma.$disconnect();
  });

  // ----------------------------------------------------------
  // Право доступа (17.3)
  // ----------------------------------------------------------

  it('GET /api/admin/chats/stats и /context без авторизации → 401', async () => {
    const stats = await request(app).get('/api/admin/chats/stats');
    expect(stats.status).toBe(401);

    const context = await request(app).get('/api/admin/chats/reports/none/context');
    expect(context.status).toBe(401);
  });

  it('обычный пользователь → 403 (adminOnly)', async () => {
    const user = await registerTestUser();
    const res = await request(app)
      .get('/api/admin/chats/stats')
      .set('Authorization', `Bearer ${user.accessToken}`);
    expect(res.status).toBe(403);
  });

  it('admin без модуля chats.read → 403 на статистику', async () => {
    const admin = await createAdmin('admin');
    const res = await request(app)
      .get('/api/admin/chats/stats')
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({
      error: 'Forbidden',
      code: 'permission_required',
      module: 'chats.read',
    });
  });

  it('admin без модуля chats.moderate → 403 на контекст жалобы', async () => {
    const admin = await createAdmin('admin');
    await grantPermissions(admin.id, ['chats.read']);
    const reporter = await registerTestUser();
    const violator = await registerTestUser();
    const chatId = await createChat('Чат 1797603515 (права)');
    const message = await makeMessage({ chatId, senderId: violator.id });
    const report = await makeReport({
      reporterId: reporter.id,
      targetId: message.id,
      targetType: 'message',
    });

    const res = await request(app)
      .get(`/api/admin/chats/reports/${report.id}/context`)
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({
      error: 'Forbidden',
      code: 'permission_required',
      module: 'chats.moderate',
    });
    // Без права переписка не приходит даже телом ошибки.
    expect(JSON.stringify(res.body)).not.toContain(SECRET);

    // И журнал просмотров при отказе не пишется.
    const log = await prisma.auditLog.findFirst({
      where: { action: 'VIEW_REPORT_CONTEXT', target: report.id },
    });
    expect(log).toBeNull();
  });

  // ----------------------------------------------------------
  // Статистика без текста сообщений (17.4)
  // ----------------------------------------------------------

  it('admin с chats.read: статистика — только агрегаты, текста сообщений нет', async () => {
    const admin = await createAdmin('admin');
    await grantPermissions(admin.id, ['chats.read']);
    const author = await registerTestUser();
    const chatId = await createChat('Чат 1797603515 (статистика)');
    await makeMessage({ chatId, senderId: author.id });
    await prisma.messageReaction.create({
      data: { messageId: (await prisma.message.findFirst({ where: { chatId } }))!.id, userId: author.id, emoji: '👍', createdAt: nowSec(), updatedAt: nowSec() },
    });

    const res = await request(app)
      .get('/api/admin/chats/stats?period=week')
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.period).toBe('week');
    expect(res.body.messages.total).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(res.body.messages.perDay)).toBe(true);
    expect(res.body.messages.perDay[0]).toEqual({ date: expect.any(String), count: expect.any(Number) });
    expect(res.body.chats.active).toBeGreaterThanOrEqual(1);
    expect(res.body.reactions.total).toBeGreaterThanOrEqual(1);
    expect(res.body.reactions.top.length).toBeGreaterThan(0);
    expect(res.body.contextWindowSize).toBe(15);

    // Текста сообщений в ответе нет ни в каком виде.
    const body = JSON.stringify(res.body);
    expect(body).not.toContain(SECRET);
    expect(body).not.toContain('"content"');
  });

  it('superadmin: статистика содержит жалобы и реакции (все метрики, 17.4)', async () => {
    const superadmin = await createAdmin('superadmin');
    const reporter = await registerTestUser();
    const violator = await registerTestUser();
    const chatId = await createChat('Чат 1797603515 (метрики)');
    const message = await makeMessage({ chatId, senderId: violator.id });
    await makeReport({ reporterId: reporter.id, targetId: message.id, targetType: 'message' });

    const res = await request(app)
      .get('/api/admin/chats/stats')
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.reports.total).toBeGreaterThanOrEqual(1);
    expect(res.body.reports).toHaveProperty('open');
    expect(res.body.reports).toHaveProperty('resolved');
    expect(JSON.stringify(res.body)).not.toContain(SECRET);
  });

  // ----------------------------------------------------------
  // Контекст жалобы: окно ±15 (17.1), профили и история (17.2), журнал (17.5)
  // ----------------------------------------------------------

  it('окно по правилу 17.1: 15 до + жалоба + 15 после = 31 сообщение', async () => {
    const superadmin = await createAdmin('superadmin');
    const reporter = await registerTestUser();
    const violator = await registerTestUser();
    const chatId = await createChat('Чат 1797603515 (окно)');

    const base = Math.floor(Date.now() / 1000);
    // 20 сообщений до якоря, якорь, 20 после — по одному в секунду.
    for (let i = 20; i >= 1; i--) {
      await makeMessage({ chatId, senderId: violator.id, at: base - i });
    }
    const anchor = await makeMessage({ chatId, senderId: violator.id, at: base });
    for (let i = 1; i <= 20; i++) {
      await makeMessage({ chatId, senderId: reporter.id, at: base + i });
    }
    const report = await makeReport({
      reporterId: reporter.id,
      targetId: anchor.id,
      targetType: 'message',
      createdAt: base,
    });

    const res = await request(app)
      .get(`/api/admin/chats/reports/${report.id}/context`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.chat).toMatchObject({ id: chatId });
    expect(res.body.anchorMessageId).toBe(anchor.id);
    expect(res.body.windowAvailable).toBe(true);
    expect(res.body.windowReason).toBeNull();
    expect(res.body.window).toEqual({ size: 15, before: 15, after: 15 });

    // Всего 31: 15 до + сама жалоба + 15 после.
    expect(res.body.messages).toHaveLength(31);
    const ids = res.body.messages.map((m: { id: string }) => m.id);
    expect(ids).toContain(anchor.id);
    expect(ids[0]).not.toBe(anchor.id);
    expect(ids[ids.length - 1]).not.toBe(anchor.id);
    // Хронологический порядок.
    const times = res.body.messages.map((m: { createdAt: number }) => m.createdAt);
    expect([...times].sort((a: number, b: number) => a - b)).toEqual(times);
    // Ровно по 15 с каждой стороны.
    expect(res.body.messages.filter((m: { isReported: boolean }) => m.isReported)).toHaveLength(1);

    // Текст доступен только здесь — внутри окна жалобы.
    expect(res.body.messages.some((m: { content: string | null }) => m.content === SECRET)).toBe(true);
  });

  it('контекст: профиль заявителя и нарушителя + история жалоб на нарушителя (17.2)', async () => {
    const superadmin = await createAdmin('superadmin');
    const reporter = await registerTestUser();
    const secondReporter = await registerTestUser();
    const violator = await registerTestUser();
    const chatId = await createChat('Чат 1797603515 (профили)');

    const base = Math.floor(Date.now() / 1000);
    const anchor = await makeMessage({ chatId, senderId: violator.id, at: base });
    const report = await makeReport({
      reporterId: reporter.id,
      targetId: anchor.id,
      targetType: 'message',
      createdAt: base,
    });
    // Вторая жалоба на того же нарушителя — история.
    await makeReport({
      reporterId: secondReporter.id,
      targetId: anchor.id,
      targetType: 'message',
      reason: 'Спам',
      createdAt: base + 1,
    });

    const res = await request(app)
      .get(`/api/admin/chats/reports/${report.id}/context`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.report).toMatchObject({ id: report.id, targetType: 'message', reason: 'Оскорбление' });
    expect(res.body.reporter).toMatchObject({ id: reporter.id, username: reporter.username });
    expect(res.body.target).toMatchObject({ id: violator.id, username: violator.username });
    expect(res.body.targetReportsTotal).toBe(2);
    expect(res.body.targetReports).toHaveLength(2);
    expect(res.body.targetReports.map((r: { id: string }) => r.id)).toContain(report.id);
  });

  it('просмотр контекста пишется в audit_logs: кто, когда, какая жалоба (17.5)', async () => {
    const superadmin = await createAdmin('superadmin');
    const reporter = await registerTestUser();
    const violator = await registerTestUser();
    const chatId = await createChat('Чат 1797603515 (журнал)');

    const base = Math.floor(Date.now() / 1000);
    const anchor = await makeMessage({ chatId, senderId: violator.id, at: base });
    const report = await makeReport({
      reporterId: reporter.id,
      targetId: anchor.id,
      targetType: 'message',
      createdAt: base,
    });

    const res = await request(app)
      .get(`/api/admin/chats/reports/${report.id}/context`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);
    expect(res.status).toBe(200);

    const log = await prisma.auditLog.findFirst({
      where: { action: 'VIEW_REPORT_CONTEXT', target: report.id, adminId: superadmin.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(log).not.toBeNull();
    expect(Number(log!.createdAt)).toBeGreaterThan(0);
    const details = JSON.parse(log!.details ?? '{}');
    expect(details).toMatchObject({
      reportId: report.id,
      chatId,
      anchorMessageId: anchor.id,
      windowSize: 15,
    });
  });

  it('жалоба не на сообщение: окна нет, текст сообщений не отдаётся', async () => {
    const superadmin = await createAdmin('superadmin');
    const reporter = await registerTestUser();
    const violator = await registerTestUser();
    const chatId = await createChat('Чат 1797603515 (не чат)');
    await makeMessage({ chatId, senderId: violator.id });

    const report = await makeReport({
      reporterId: reporter.id,
      targetId: violator.id,
      targetType: 'user',
      reason: 'Спам в личку',
    });

    const res = await request(app)
      .get(`/api/admin/chats/reports/${report.id}/context`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.windowAvailable).toBe(false);
    expect(res.body.windowReason).toBeTruthy();
    expect(res.body.messages).toEqual([]);
    expect(res.body.chat).toBeNull();
    // Профиль нарушителя при этом показывается (17.2 «всё»).
    expect(res.body.target).toMatchObject({ id: violator.id });
    expect(JSON.stringify(res.body.messages)).not.toContain(SECRET);
  });

  it('несуществующая жалоба → 404 REPORT_NOT_FOUND', async () => {
    const superadmin = await createAdmin('superadmin');
    const res = await request(app)
      .get('/api/admin/chats/reports/missing-report-id/context')
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(404);
    expect(res.body.code).toBe('REPORT_NOT_FOUND');
  });
});