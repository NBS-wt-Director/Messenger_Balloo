// Тик. 1798105300 — действия пользователя с платформой (решение владельца
// 24.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35): платформа пишется в действия
// пользователя (создание чата, приглашение, вход, отправка сообщения,
// регистрация, загрузка файлов, звонки, реакции).
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

const prisma = new PrismaClient();

describe('Действия пользователя с платформой (тик. 1798105300)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('POST /api/v1/actions/log: запись действия с платформой', async () => {
    const user = await registerTestUser();
    const res = await request(app)
      .post('/api/v1/actions/log')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ action: 'message_sent', platform: 'web-chrome-android' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ action: 'message_sent', platform: 'web-chrome-android' });

    const row = await prisma.userActionLog.findUnique({ where: { id: res.body.id } });
    expect(row).not.toBeNull();
    expect(row!.userId).toBe(user.id);
    expect(row!.platform).toBe('web-chrome-android');
  });

  it('без авторизации — 401', async () => {
    const res = await request(app)
      .post('/api/v1/actions/log')
      .send({ action: 'login', platform: 'web-safari-ios' });
    expect(res.status).toBe(401);
  });

  it('неизвестное действие — 400; пустая платформа → unknown', async () => {
    const user = await registerTestUser();

    const bad = await request(app)
      .post('/api/v1/actions/log')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ action: 'delete_everything', platform: 'web-chrome-android' });
    expect(bad.status).toBe(400);

    const noPlatform = await request(app)
      .post('/api/v1/actions/log')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ action: 'call_started', platform: '' });
    expect(noPlatform.status).toBe(201);
    expect(noPlatform.body.platform).toBe('unknown');
  });
});
