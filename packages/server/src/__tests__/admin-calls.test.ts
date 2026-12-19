// Тик. 1797603516 — админский раздел «Звонки»: GET /api/admin/calls.
//
// Проверяет:
//  1. право: admin без модуля `calls.read` → 403 permission_required;
//  2. superadmin и admin с `calls.read` → 200 со списком и агрегатами;
//  3. фильтры: статус, участник, период (агрегаты считаются по той же выборке);
//  4. метрики: успех/неудача, средняя длительность (computeCallStats).
//
// Данные звонков создаются напрямую в БД (тестовая база `balloo`), как в
// admin.test.ts/calls.test.ts; выборка изолирована фильтром participantId,
// поэтому записи других наборов на цифры не влияют.

import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser, generateToken } from './helpers';
import { computeCallStats } from '../services/callService';

const prisma = new PrismaClient();

const nowSec = (): bigint => BigInt(Math.floor(Date.now() / 1000));

/** Тестовые чаты (каскадом уносят звонки и участников). */
const createdChatIds: string[] = [];

const createChat = async (): Promise<string> => {
  const chat = await prisma.chat.create({
    data: { type: 'direct', createdAt: nowSec(), updatedAt: nowSec() },
  });
  createdChatIds.push(chat.id);
  return chat.id;
};

interface MakeCallArgs {
  chatId: string;
  participants: string[];
  status: 'ringing' | 'ongoing' | 'ended' | 'missed' | 'declined' | 'cancelled' | 'failed';
  /** Длительность в секундах (endedAt - startedAt). */
  durationSec?: number;
  /** Возраст звонка в секундах (createdAt). */
  ageSec?: number;
  type?: 'audio' | 'video';
}

const makeCall = async ({
  chatId,
  participants,
  status,
  durationSec = 0,
  ageSec = 0,
  type = 'audio',
}: MakeCallArgs) => {
  const startedAt = nowSec() - BigInt(ageSec);
  return prisma.call.create({
    data: {
      chatId,
      type,
      status,
      isGroup: false,
      startedAt,
      endedAt: status === 'ringing' ? null : startedAt + BigInt(durationSec),
      createdAt: startedAt,
      participants: {
        create: participants.map((userId) => ({ userId, joinedAt: startedAt })),
      },
    },
  });
};

/** Админ с ролью admin/superadmin; права выдаются отдельным тестом. */
const createAdmin = async (role: 'admin' | 'superadmin') => {
  const user = await registerTestUser();
  await prisma.user.update({ where: { id: user.id }, data: { role } });
  return { ...user, accessToken: generateToken(user.id, user.email, user.username, role) };
};

const grantCallRead = async (userId: string): Promise<void> => {
  const now = nowSec();
  await prisma.adminPermission.upsert({
    where: { userId },
    update: { permissions: ['calls.read'], updatedAt: now },
    create: { userId, permissions: ['calls.read'], createdAt: now, updatedAt: now },
  });
};

describe('Админка: раздел «Звонки» (тик. 1797603516)', () => {
  afterAll(async () => {
    if (createdChatIds.length > 0) {
      await prisma.chat.deleteMany({ where: { id: { in: createdChatIds } } });
    }
    await prisma.$disconnect();
  });

  it('GET /api/admin/calls без авторизации → 401', async () => {
    const res = await request(app).get('/api/admin/calls');
    expect(res.status).toBe(401);
  });

  it('обычный пользователь → 403 (adminOnly)', async () => {
    const user = await registerTestUser();
    const res = await request(app)
      .get('/api/admin/calls')
      .set('Authorization', `Bearer ${user.accessToken}`);
    expect(res.status).toBe(403);
  });

  it('admin без модуля calls.read → 403 permission_required', async () => {
    const admin = await createAdmin('admin');
    const res = await request(app)
      .get('/api/admin/calls')
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({
      error: 'Forbidden',
      code: 'permission_required',
      module: 'calls.read',
    });
  });

  it('admin с модулем calls.read → 200 со списком и агрегатами', async () => {
    const admin = await createAdmin('admin');
    await grantCallRead(admin.id);

    const res = await request(app)
      .get('/api/admin/calls')
      .set('Authorization', `Bearer ${admin.accessToken}`);

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.calls)).toBe(true);
    expect(res.body.stats).toMatchObject({ total: expect.any(Number) });
    expect(res.body.pagination).toHaveProperty('total');
  });

  it('superadmin → 200: список звонков и метрики успех/неудача', async () => {
    const superadmin = await createAdmin('superadmin');
    const alice = await registerTestUser();
    const bob = await registerTestUser();
    const chatId = await createChat();

    // 2 завершённых (60 с и 120 с) + 1 пропущенный (длительности нет).
    await makeCall({ chatId, participants: [alice.id, bob.id], status: 'ended', durationSec: 60 });
    await makeCall({ chatId, participants: [alice.id, bob.id], status: 'ended', durationSec: 120 });
    await makeCall({ chatId, participants: [alice.id, bob.id], status: 'missed' });

    const res = await request(app)
      .get(`/api/admin/calls?participantId=${alice.id}`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.calls).toHaveLength(3);

    const first = res.body.calls[0];
    expect(first).toMatchObject({
      status: expect.any(String),
      durationSec: expect.any(Number),
      chatId,
    });
    expect(first.participants.map((p: { userId: string }) => p.userId).sort()).toEqual(
      [alice.id, bob.id].sort()
    );

    // Агрегаты по той же выборке: 2 успеха из 3 завершённых, средняя 90 с.
    expect(res.body.stats).toMatchObject({
      total: 3,
      answered: 2,
      missed: 1,
      successRate: 66.7,
      avgDurationSec: 90,
      totalDurationSec: 180,
    });
    expect(res.body.stats.byStatus).toMatchObject({ ended: 2, missed: 1 });
    expect(res.body.pagination.total).toBe(3);
  });

  it('фильтр по статусу: только завершённые, агрегаты по ним же', async () => {
    const superadmin = await createAdmin('superadmin');
    const alice = await registerTestUser();
    const chatId = await createChat();

    await makeCall({ chatId, participants: [alice.id], status: 'ended', durationSec: 30 });
    await makeCall({ chatId, participants: [alice.id], status: 'missed' });

    const res = await request(app)
      .get(`/api/admin/calls?participantId=${alice.id}&status=ended`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.calls).toHaveLength(1);
    expect(res.body.calls[0].status).toBe('ended');
    expect(res.body.stats).toMatchObject({ total: 1, answered: 1, missed: 0, successRate: 100 });
  });

  it('фильтр по периоду: звонок старше периода не попадает', async () => {
    const superadmin = await createAdmin('superadmin');
    const alice = await registerTestUser();
    const chatId = await createChat();

    await makeCall({ chatId, participants: [alice.id], status: 'ended', durationSec: 10 });
    await makeCall({
      chatId,
      participants: [alice.id],
      status: 'ended',
      durationSec: 20,
      ageSec: 40 * 24 * 60 * 60,
    });

    const res = await request(app)
      .get(`/api/admin/calls?participantId=${alice.id}&period=month`)
      .set('Authorization', `Bearer ${superadmin.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.filters.period).toBe('month');
    expect(res.body.calls).toHaveLength(1);
    expect(res.body.stats).toMatchObject({ total: 1, avgDurationSec: 10 });
  });

  it('computeCallStats: ringing не влияет на successRate, нули по всем статусам', () => {
    const stats = computeCallStats([
      { status: 'ringing', startedAt: 100n, endedAt: null },
      { status: 'ongoing', startedAt: 100n, endedAt: null },
      { status: 'ended', startedAt: 100n, endedAt: 160n },
      { status: 'missed', startedAt: 100n, endedAt: 105n },
    ]);

    expect(stats.total).toBe(4);
    expect(stats.ringing).toBe(1);
    expect(stats.answered).toBe(2);
    // Завершённых попыток 3 (ongoing + ended + missed) → 2/3 ≈ 66.7 %.
    expect(stats.successRate).toBe(66.7);
    expect(stats.avgDurationSec).toBe(60);
    expect(stats.byStatus).toMatchObject({ ringing: 1, ongoing: 1, ended: 1, missed: 1 });
    expect(stats.byStatus.declined).toBe(0);
    expect(stats.byStatus.cancelled).toBe(0);
    expect(stats.byStatus.failed).toBe(0);
  });

  it('computeCallStats: пустая выборка → нули, без деления на ноль', () => {
    expect(computeCallStats([])).toMatchObject({
      total: 0,
      successRate: 0,
      avgDurationSec: 0,
      totalDurationSec: 0,
    });
  });
});