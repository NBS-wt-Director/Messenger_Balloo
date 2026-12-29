/**
 * Тикет 1798490803 (вопрос 3а): «Мои устройства» — реальный список и отзыв.
 *
 * Покрыто:
 *  - выдача пары токенов пишет строку сессии в таблицу sessions (ключ — familyId);
 *  - GET /api/devices отдаёт реальные устройства/сессии и помечает текущую;
 *  - DELETE /api/devices/:id отзывает сессию: тот же access-токен получает 401;
 *  - POST /api/devices/end-all гасит остальные сессии, но не текущую;
 *  - неизвестный идентификатор → 404 (раньше заглушка отвечала 200 на всё).
 *
 * Redis подменён in-memory фейком (Map + TTL), как в session-revocation.test.ts:
 * отзыв сессии хранится именно там (revokeSessionFamily), реальное подключение
 * не нужно.
 */

const store = new Map<string, { value: string; expiresAt: number }>();

let fakeRedis: {
  setex: (key: string, ttl: number, value: string) => Promise<'OK'>;
  get: (key: string) => Promise<string | null>;
  del: (key: string) => Promise<number>;
} | null = null;

jest.mock('../services/cacheService', () => ({
  getRedis: () => fakeRedis,
}));

import request from 'supertest';
import { app, registerTestUser, loginTestUser } from './helpers';
import { PrismaClient } from '@prisma/client';

const env = require('../config/env').env;
const dbUrl: string = env.DATABASE_URL;
const pooledUrl = `${dbUrl}${dbUrl.includes('?') ? '&' : '?'}connection_limit=2`;

const prisma = new PrismaClient({
  datasources: { db: { url: pooledUrl } },
});

beforeAll(() => {
  fakeRedis = {
    setex: async (key, ttl, value) => {
      store.set(key, { value: String(value), expiresAt: Date.now() + ttl * 1000 });
      return 'OK';
    },
    get: async (key) => {
      const entry = store.get(key);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        store.delete(key);
        return null;
      }
      return entry.value;
    },
    del: async (key) => {
      store.delete(key);
      return 1;
    },
  };
});

afterAll(async () => {
  await prisma.$disconnect();
});

// Заголовки авторизации для supertest: объект (не массив) — .set(array)
// superagent трактует как набор заголовков с числовыми именами полей
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe('Выдача токенов пишет сессию (sessions)', () => {
  it('после регистрации существует активная сессия с familyId из токена', async () => {
    const user = await registerTestUser();

    const session = await prisma.session.findFirst({
      where: { userId: user.id, isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    expect(session).not.toBeNull();
    // familyId кладётся в access-токен (тик. 1798490803) — по нему сессия
    // узнаётся на каждом запросе
    const jwt = require('jsonwebtoken');
    const decoded: any = jwt.verify(user.accessToken, env.JWT_ACCESS_SECRET);
    expect(decoded.familyId).toBeTruthy();
    expect(session!.sessionToken).toBe(decoded.familyId);
  });
});

describe('GET /api/devices — реальный список', () => {
  it('отдаёт список с признаком текущей сессии и числовыми полями', async () => {
    const user = await registerTestUser();

    const res = await request(app).get('/api/devices').set(auth(user.accessToken));

    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.devices)).toBe(true);
    expect(res.body.devices.length).toBeGreaterThan(0);

    const current = res.body.devices.find((d: any) => d.isCurrent);
    expect(current).toBeDefined();
    expect(Array.isArray(current.sessions)).toBe(true);
    // BigInt не должен уезжать в JSON как есть (иначе stringify падает)
    expect(typeof current.lastActive).toBe('number');
  });

  it('после входа появляется устройство с типом и IP', async () => {
    const user = await registerTestUser();

    const login = await request(app)
      .post('/api/auth/login')
      .send({
        email: user.email,
        password: user.password,
        deviceInfo: { type: 'android', name: 'Тестовый телефон', platform: 'Android 15', lastIp: '10.0.0.7' },
      });
    expect(login.status).toBe(200);

    const token = login.body.tokens?.accessToken ?? user.accessToken;
    const res = await request(app).get('/api/devices').set(auth(token));
    expect(res.status).toBe(200);

    const phone = res.body.devices.find((d: any) => d.name === 'Тестовый телефон');
    expect(phone).toBeDefined();
    expect(phone.type).toBe('android');
    expect(phone.ipAddress).toBe('10.0.0.7');
    expect(phone.isActive).toBe(true);
  });

  it('без авторизации → 401', async () => {
    const res = await request(app).get('/api/devices');
    expect(res.status).toBe(401);
  });
});

describe('DELETE /api/devices/:id — отзыв сессии', () => {
  it('отозванная сессия → следующий запрос с тем же токеном получает 401', async () => {
    const user = await registerTestUser();

    const list = await request(app).get('/api/devices').set(auth(user.accessToken));
    expect(list.status).toBe(200);
    const current = list.body.devices.find((d: any) => d.isCurrent);
    expect(current).toBeDefined();

    // До отзыва токен работает
    const before = await request(app).get('/api/users/me').set(auth(user.accessToken));
    expect(before.status).toBe(200);

    const revoked = await request(app)
      .delete(`/api/devices/${current.id}`)
      .set(auth(user.accessToken));
    expect(revoked.status).toBe(200);
    expect(revoked.body.revoked).toBe(1);

    // После отзыва — 401 token_revoked
    const after = await request(app).get('/api/users/me').set(auth(user.accessToken));
    expect(after.status).toBe(401);
    expect(after.body.code).toBe('token_revoked');
  });

  it('отзыв по familyId (sessions.sessionToken) гасит refresh той же сессии', async () => {
    const user = await registerTestUser();

    const list = await request(app).get('/api/devices').set(auth(user.accessToken));
    const current = list.body.devices.find((d: any) => d.isCurrent);
    const familyId = current.sessions[0].familyId;
    expect(familyId).toBeTruthy();

    const revoked = await request(app)
      .delete(`/api/devices/${familyId}`)
      .set(auth(user.accessToken));
    expect(revoked.status).toBe(200);

    const refresh = await request(app)
      .post('/api/auth/refresh')
      .set(auth(user.refreshToken));
    expect(refresh.status).toBe(401);
  });

  it('несуществующий идентификатор → 404 (заглушка отвечала 200 на всё)', async () => {
    const user = await registerTestUser();

    const res = await request(app)
      .delete('/api/devices/no-such-session-id')
      .set(auth(user.accessToken));

    expect(res.status).toBe(404);
  });

  it('чужую сессию отозвать нельзя: чужой токен продолжает работать', async () => {
    const owner = await registerTestUser();
    const stranger = await registerTestUser();

    const list = await request(app).get('/api/devices').set(auth(owner.accessToken));
    const current = list.body.devices.find((d: any) => d.isCurrent);

    const attempt = await request(app)
      .delete(`/api/devices/${current.id}`)
      .set(auth(stranger.accessToken));
    // Чужой id не находится среди сессий чужого пользователя → 404
    expect(attempt.status).toBe(404);

    const probe = await request(app).get('/api/users/me').set(auth(owner.accessToken));
    expect(probe.status).toBe(200);
  });
});

describe('POST /api/devices/end-all', () => {
  it('гасит остальные сессии, но не текущую', async () => {
    const user = await registerTestUser();

    // Вторая сессия того же пользователя (отдельный вход = отдельная family)
    const second = await loginTestUser(user.email, user.password);
    expect(second.accessToken).toBeTruthy();

    const res = await request(app)
      .post('/api/devices/end-all')
      .set(auth(user.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.revoked).toBeGreaterThanOrEqual(1);

    // Текущая сессия жива
    const mine = await request(app).get('/api/users/me').set(auth(user.accessToken));
    expect(mine.status).toBe(200);

    // Остальная — мертва
    const theirs = await request(app).get('/api/users/me').set(auth(second.accessToken));
    expect(theirs.status).toBe(401);
    expect(theirs.body.code).toBe('token_revoked');
  });
});