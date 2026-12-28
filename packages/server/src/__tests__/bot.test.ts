// bot.test.ts — тесты для API ботов
//
// Тик. 1798401132 (шаг 3): контракт создания ИЗМЕНЁН — бот привязывается к
// группе 1:1 при создании (поле groupId обязательно), создать его может
// только админ группы (owner/admin). Раньше бот создавался без группы.

import request from 'supertest';
import { app, registerTestUser } from './helpers';

async function createGroup(accessToken: string, name: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'group', name });
  if (!res.body.id) throw new Error(`chat create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

describe('Bot API', () => {
  describe('POST /api/bots', () => {
    it('создаёт бота, привязанного к группе (тик. 1798401132)', async () => {
      const user = await registerTestUser();
      const groupId = await createGroup(user.accessToken, 'Bot group');

      const res = await request(app)
        .post('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'TestBot', description: 'Тестовый бот', groupId });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body.name).toBe('TestBot');
      expect(res.body.description).toBe('Тестовый бот');
      expect(res.body.groupId).toBe(groupId);
    });

    it('возвращает API-токен бота (тик. 1792395490)', async () => {
      const user = await registerTestUser();
      const groupId = await createGroup(user.accessToken, 'Token bot group');

      const res = await request(app)
        .post('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'TokenBot', groupId });

      expect(res.status).toBe(201);
      expect(typeof res.body.token).toBe('string');
      expect(res.body.token.length).toBeGreaterThan(0);
      expect(res.body.token.length).toBeLessThanOrEqual(64);
    });

    it('сохраняет webhookUrl в поле модели (шаг 1)', async () => {
      const user = await registerTestUser();
      const groupId = await createGroup(user.accessToken, 'Webhook field group');
      const webhookUrl = 'https://bot.example.test/hooks/field';

      const res = await request(app)
        .post('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'WebhookFieldBot', groupId, webhookUrl });

      expect(res.status).toBe(201);
      expect(res.body.webhookUrl).toBe(webhookUrl);
    });

    it('отклоняет без name', async () => {
      const user = await registerTestUser();
      const groupId = await createGroup(user.accessToken, 'No name group');

      const res = await request(app)
        .post('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ description: 'Без имени', groupId });

      expect(res.status).toBe(400);
      expect(res.body).toHaveProperty('message');
    });

    it('отклоняет без groupId (бот = группа, 1:1)', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'NoGroupBot' });

      expect(res.status).toBe(400);
    });

    it('отклоняет без авторизации', async () => {
      const res = await request(app)
        .post('/api/bots')
        .send({ name: 'TestBot' });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/bots', () => {
    it('возвращает список ботов', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .get('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
    });

    it('НЕ содержит токенов ботов (утечка закрыта, тик. 1798401121)', async () => {
      const user = await registerTestUser();
      const groupId = await createGroup(user.accessToken, 'List token group');

      const created = await request(app)
        .post('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'ListTokenBot', groupId });
      expect(created.status).toBe(201);
      // Токен выдаётся владельцу только при создании
      expect(typeof created.body.token).toBe('string');

      const res = await request(app)
        .get('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      const bot = res.body.find((b: { id: string }) => b.id === created.body.id);
      expect(bot).toBeDefined();
      expect(bot.token).toBeUndefined();
    });

    it('отклоняет без авторизации', async () => {
      const res = await request(app).get('/api/bots');
      expect(res.status).toBe(401);
    });
  });

  describe('DELETE /api/bots/:id', () => {
    it('удаляет бота владельца', async () => {
      const user = await registerTestUser();
      const groupId = await createGroup(user.accessToken, 'Delete bot group');

      // Создаём бота
      const createRes = await request(app)
        .post('/api/bots')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'DeleteMe', groupId });

      expect(createRes.status).toBe(201);
      const botId = createRes.body.id;

      // Удаляем
      const delRes = await request(app)
        .delete(`/api/bots/${botId}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(delRes.status).toBe(200);
      expect(delRes.body).toHaveProperty('message');
    });

    it('возвращает 404 для несуществующего бота', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .delete('/api/bots/nonexistent')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(404);
    });
  });
});
