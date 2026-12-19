// Тик. 1797663656 (C-3, подзадачи 1–2) — серверная часть бан-апела:
// GET /api/bans/me, GET /api/bans/appeal/status, POST /api/bans/appeal.
//
// Проверяет:
//  1. GET /api/bans/me: без бана — `{ ban: null }`; активный бан отдаётся с
//     причиной, сроком, типом и подтверждениями, метки времени — числа (BigInt
//     наружу не утекает); временный бан с истёкшим expiresAt активным не считается;
//  2. GET /api/bans/appeal/status: апелляции нет — `{ appeal: null }`; поданная
//     видна со статусом «на рассмотрении» и totalConfirmations = 4;
//  3. POST /api/bans/appeal: 201 при подаче; 400 на пустой/слишком длинный текст;
//     403 без активного бана и при истёкшем 72-часовом окне; 409 при апелляции
//     на рассмотрении и в 30-дневном кулдауне после отказа.
//
// Данные создаются напрямую в тестовой БД `balloo` (прецедент admin-chat-stats.test.ts);
// в afterAll удаляются созданные баны и апелляции.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

const prisma = new PrismaClient();

const nowSec = (): number => Math.floor(Date.now() / 1000);

/** Пользователи, для которых создавались баны (чистим в afterAll). */
const createdBanUserIds: string[] = [];

interface MakeBanArgs {
  userId: string;
  reason?: string;
  /** Unix-секунды выдачи бана. */
  createdAt?: number;
  /** Unix-секунды окончания; null/undefined — постоянный бан. */
  expiresAt?: number | null;
  /** Unix-секунды дедлайна обжалования; undefined — не задан. */
  appealDeadline?: number | null;
  type?: string;
  confirmations?: number;
}

const makeBan = async ({
  userId,
  reason = 'Спам в личных сообщениях',
  createdAt = nowSec(),
  expiresAt = null,
  appealDeadline,
  type = 'permanent',
  confirmations = 0,
}: MakeBanArgs) => {
  return prisma.userBan.create({
    data: {
      userId,
      adminId: userId, // админ = сам пользователь: связь FK, реальных админов не трогаем
      type,
      reason,
      confirmations,
      createdAt: BigInt(createdAt),
      expiresAt: expiresAt === null ? null : BigInt(expiresAt),
      appealDeadline: appealDeadline === undefined ? null : BigInt(appealDeadline),
    },
  });
};

const makeAppeal = async (args: {
  banId: string;
  userId: string;
  text?: string;
  decision?: string | null;
  createdAt?: number;
  updatedAt?: number;
}) => {
  const at = BigInt(args.createdAt ?? nowSec());
  return prisma.banAppeal.create({
    data: {
      banId: args.banId,
      userId: args.userId,
      text: args.text ?? 'Прошу пересмотреть блокировку',
      confirmations: 0,
      decision: args.decision === undefined ? null : args.decision,
      createdAt: at,
      updatedAt: BigInt(args.updatedAt ?? Number(at)),
    },
  });
};

const authGet = (path: string, token: string) =>
  request(app).get(path).set('Authorization', `Bearer ${token}`);

const authPost = (path: string, token: string, body: unknown) =>
  request(app).post(path).set('Authorization', `Bearer ${token}`).send(body);

describe('Баны и обжалование (тик. 1797663656, C-3)', () => {
  afterAll(async () => {
    if (createdBanUserIds.length > 0) {
      const where = { userId: { in: createdBanUserIds } };
      await prisma.banAppeal.deleteMany({ where });
      await prisma.userBan.deleteMany({ where });
    }
    await prisma.$disconnect();
  });

  // ----------------------------------------------------------
  // GET /api/bans/me
  // ----------------------------------------------------------

  it('GET /api/bans/me без авторизации → 401', async () => {
    const res = await request(app).get('/api/bans/me');
    expect(res.status).toBe(401);
  });

  it('GET /api/bans/me без бана → { ban: null }', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const res = await authGet('/api/bans/me', user.accessToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ban: null });
  });

  it('GET /api/bans/me: активный бан отдаёт причину, срок, тип (числа, не BigInt)', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const createdAt = nowSec() - 3600;
    const expiresAt = nowSec() + 7 * 86400;
    await makeBan({
      userId: user.id,
      reason: 'Массовая рассылка',
      createdAt,
      expiresAt,
      appealDeadline: createdAt + 72 * 3600,
      type: 'temporary',
      confirmations: 3,
    });

    const res = await authGet('/api/bans/me', user.accessToken);

    expect(res.status).toBe(200);
    expect(res.body.ban).toMatchObject({
      reason: 'Массовая рассылка',
      type: 'temporary',
      global: false,
      confirmations: 3,
      createdAt,
      expiresAt,
      appealDeadline: createdAt + 72 * 3600,
    });
    expect(typeof res.body.ban.id).toBe('string');
    // BigInt наружу не торчит: JSON отдаёт числа.
    for (const field of ['createdAt', 'expiresAt', 'appealDeadline', 'confirmations']) {
      expect(typeof res.body.ban[field]).toBe('number');
    }
  });

  it('GET /api/bans/me: постоянный бан → expiresAt null', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const createdAt = nowSec() - 60;
    await makeBan({ userId: user.id, createdAt });

    const res = await authGet('/api/bans/me', user.accessToken);

    expect(res.status).toBe(200);
    expect(res.body.ban.type).toBe('permanent');
    expect(res.body.ban.expiresAt).toBeNull();
    // appealDeadline в БД не задан → окно считаем от createdAt + 72 ч.
    expect(res.body.ban.appealDeadline).toBe(createdAt + 72 * 3600);
  });

  it('GET /api/bans/me: временный бан с истёкшим expiresAt активным не считается', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    await makeBan({
      userId: user.id,
      type: 'temporary',
      createdAt: nowSec() - 10 * 86400,
      expiresAt: nowSec() - 86400,
    });

    const res = await authGet('/api/bans/me', user.accessToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ban: null });
  });

  // ----------------------------------------------------------
  // GET /api/bans/appeal/status
  // ----------------------------------------------------------

  it('GET /api/bans/appeal/status без апелляции → { appeal: null }', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const res = await authGet('/api/bans/appeal/status', user.accessToken);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ appeal: null });
  });

  // ----------------------------------------------------------
  // POST /api/bans/appeal
  // ----------------------------------------------------------

  it('POST /api/bans/appeal: подача → 201, апелляция видна в статусе', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const createdAt = nowSec() - 600;
    await makeBan({ userId: user.id, createdAt, appealDeadline: createdAt + 72 * 3600 });

    const text = 'Я ошибся с настройками приватности, прошу снять блокировку';
    const created = await authPost('/api/bans/appeal', user.accessToken, { text });

    expect(created.status).toBe(201);
    expect(created.body.appeal).toMatchObject({
      banId: expect.any(String),
      text,
      confirmations: 0,
      totalConfirmations: 4,
      decision: null,
    });
    expect(typeof created.body.appeal.createdAt).toBe('number');

    const status = await authGet('/api/bans/appeal/status', user.accessToken);
    expect(status.status).toBe(200);
    expect(status.body.appeal).toMatchObject({
      id: created.body.appeal.id,
      banId: created.body.appeal.banId,
      text,
      decision: null,
      totalConfirmations: 4,
    });

    const row = await prisma.banAppeal.findUnique({ where: { id: created.body.appeal.id } });
    expect(row).not.toBeNull();
    expect(row!.decision).toBeNull();
    expect(row!.userId).toBe(user.id);
  });

  it('POST /api/bans/appeal: пустой текст → 400', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);
    await makeBan({ userId: user.id });

    const res = await authPost('/api/bans/appeal', user.accessToken, { text: '   ' });

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: 'Bad Request', code: 'APPEAL_TEXT_REQUIRED' });
    expect(typeof res.body.message).toBe('string');
  });

  it('POST /api/bans/appeal: текст длиннее 2000 символов → 400', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);
    await makeBan({ userId: user.id });

    const res = await authPost('/api/bans/appeal', user.accessToken, { text: 'а'.repeat(2001) });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('APPEAL_TEXT_TOO_LONG');

    // Ровно 2000 — валидно (и закрывает кулдаун/окно для этого пользователя).
    const ok = await authPost('/api/bans/appeal', user.accessToken, { text: 'а'.repeat(2000) });
    expect(ok.status).toBe(201);
  });

  it('POST /api/bans/appeal: без активного бана → 403 NO_ACTIVE_BAN', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const res = await authPost('/api/bans/appeal', user.accessToken, { text: 'Зачем мне апелляция?' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'Forbidden', code: 'NO_ACTIVE_BAN' });
  });

  it('POST /api/bans/appeal: истёкшее 72-часовое окно → 403 APPEAL_WINDOW_EXPIRED', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const createdAt = nowSec() - 100 * 3600;
    await makeBan({ userId: user.id, createdAt, appealDeadline: createdAt + 72 * 3600 });

    const res = await authPost('/api/bans/appeal', user.accessToken, { text: 'Ещё не поздно?' });

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: 'Forbidden', code: 'APPEAL_WINDOW_EXPIRED' });
  });

  it('POST /api/bans/appeal: апелляция уже на рассмотрении → 409', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const createdAt = nowSec() - 600;
    const ban = await makeBan({ userId: user.id, createdAt, appealDeadline: createdAt + 72 * 3600 });
    await makeAppeal({ banId: ban.id, userId: user.id, decision: null });

    const res = await authPost('/api/bans/appeal', user.accessToken, { text: 'И ещё раз напишу' });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'Conflict', code: 'APPEAL_ALREADY_PENDING' });
  });

  it('POST /api/bans/appeal: отказ менее 30 дней назад → 409 APPEAL_RETRY_LATER', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const createdAt = nowSec() - 600;
    const ban = await makeBan({ userId: user.id, createdAt, appealDeadline: createdAt + 72 * 3600 });
    await makeAppeal({
      banId: ban.id,
      userId: user.id,
      decision: 'rejected',
      createdAt: nowSec() - 5 * 86400,
      updatedAt: nowSec() - 86400, // отказ вчера
    });

    const res = await authPost('/api/bans/appeal', user.accessToken, { text: 'А теперь по-другому' });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: 'Conflict', code: 'APPEAL_RETRY_LATER' });
  });

  it('POST /api/bans/appeal: отказ более 30 дней назад → 201', async () => {
    const user = await registerTestUser();
    createdBanUserIds.push(user.id);

    const createdAt = nowSec() - 600;
    const ban = await makeBan({ userId: user.id, createdAt, appealDeadline: createdAt + 72 * 3600 });
    await makeAppeal({
      banId: ban.id,
      userId: user.id,
      decision: 'rejected',
      createdAt: nowSec() - 40 * 86400,
      updatedAt: nowSec() - 35 * 86400, // отказ 35 дней назад
    });

    const res = await authPost('/api/bans/appeal', user.accessToken, { text: 'Прошу ещё раз' });

    expect(res.status).toBe(201);
    expect(res.body.appeal.decision).toBeNull();
  });
});