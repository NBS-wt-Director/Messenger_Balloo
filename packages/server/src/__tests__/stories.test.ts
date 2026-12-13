import request from 'supertest';
import { app, registerTestUser } from './helpers';

const futureTimestamp = () => Math.floor(Date.now() / 1000) + 86400;

async function createStory(accessToken: string) {
  const res = await request(app)
    .post('/api/stories')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({
      type: 'image',
      mediaUrl: 'https://cdn.balloo.su/test-story.jpg',
      thumbnail: 'https://cdn.balloo.su/test-story-thumb.jpg',
      expiresAt: futureTimestamp(),
    });
  return res;
}

describe('Stories API', () => {
  describe('POST /api/stories', () => {
    it('creates a story', async () => {
      const user = await registerTestUser();

      const res = await createStory(user.accessToken);

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body.type).toBe('image');
    });

    it('rejects without auth', async () => {
      const res = await request(app)
        .post('/api/stories')
        .send({
          type: 'image',
          mediaUrl: 'https://cdn.balloo.su/test.jpg',
          expiresAt: futureTimestamp(),
        });

      expect(res.status).toBe(401);
    });

    it('rejects without required fields', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'image' });

      expect(res.status).toBe(400);
    });

    it('rejects invalid type', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'audio',
          mediaUrl: 'https://cdn.balloo.su/test.mp3',
          expiresAt: futureTimestamp(),
        });

      expect(res.status).toBe(400);
    });

    it('создаёт историю с audienceGroupIds (тик. 1794850879)', async () => {
      const user = await registerTestUser();

      // Создаём группу контактов с участником
      const groupRes = await request(app)
        .post('/api/users/contact-groups')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'Тестовая группа', memberIds: [user.id] });

      expect(groupRes.status).toBe(201);
      const groupId = groupRes.body.id;

      // Создаём историю с audienceGroupIds
      const storyRes = await request(app)
        .post('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'image',
          mediaUrl: 'https://cdn.balloo.su/test.jpg',
          expiresAt: futureTimestamp(),
          visibility: 'selective',
          audienceGroupIds: [groupId],
        });

      expect(storyRes.status).toBe(201);
      expect(storyRes.body.visibility).toBe('selective');
    });
  });

  describe('GET /api/stories', () => {
    it('returns stories list', async () => {
      const user = await registerTestUser();
      await createStory(user.accessToken);

      const res = await request(app)
        .get('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });

    // Концепция 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29, тикет
    // DBG___-stories-koncepciya-kadry): страница историй общедоступна —
    // чтение без авторизации (раньше здесь ожидался 401).
    it('публично доступен без авторизации', async () => {
      const res = await request(app).get('/api/stories');

      expect(res.status).toBe(200);
    });
  });

  describe('GET /api/stories/:id/views', () => {
    it('returns story views', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);

      const res = await request(app)
        .get(`/api/stories/${storyRes.body.id}/views`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });
  });

  describe('POST /api/stories/:id/reactions', () => {
    it('adds a reaction to a story', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);

      const res = await request(app)
        .post(`/api/stories/${storyRes.body.id}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ emoji: '🔥' });

      expect(res.status).toBe(200);
    });
  });

  describe('DELETE /api/stories/:id', () => {
    it('deletes a story', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);

      const res = await request(app)
        .delete(`/api/stories/${storyRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });
  });

  // В-116 (тикет 1790707718): StoriesScreen.handleView зовёт POST /api/stories/:id/view.
  // Маршрута не было — счётчик просмотров не рос. Модель StoryView и уникальность
  // storyId+viewerId в схеме уже существовали.
  describe('POST /api/stories/:id/view (В-116)', () => {
    it('records a story view', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);

      const res = await request(app)
        .post(`/api/stories/${storyRes.body.id}/view`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.storyId).toBe(storyRes.body.id);
      expect(res.body.totalViews).toBe(1);
    });

    it('does not duplicate a repeat view (upsert)', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);

      await request(app)
        .post(`/api/stories/${storyRes.body.id}/view`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      const res = await request(app)
        .post(`/api/stories/${storyRes.body.id}/view`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.totalViews).toBe(1);
    });

    it('rejects without auth', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);

      const res = await request(app)
        .post(`/api/stories/${storyRes.body.id}/view`);

      expect(res.status).toBe(401);
    });

    it('returns 404 for missing story', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/stories/nonexistent-id/view')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(404);
    });

    it('returns 410 for expired story', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);

      // Создать историю с expiresAt в прошлом нельзя (валидация сервиса),
      // поэтому протухаем уже созданную напрямую в БД.
      const { PrismaClient } = await import('@prisma/client');
      const prisma = new PrismaClient();
      try {
        await prisma.story.update({
          where: { id: storyRes.body.id },
          data: { expiresAt: BigInt(Math.floor(Date.now() / 1000) - 3600) },
        });
      } finally {
        await prisma.$disconnect();
      }

      const viewRes = await request(app)
        .post(`/api/stories/${storyRes.body.id}/view`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(viewRes.status).toBe(410);
    });
  });

  // ============================================================
  // B4: GET /api/stories/feed, GET /api/stories/:id
  // ============================================================

  describe('GET /api/stories/feed', () => {
    it('возвращает ленту историй', async () => {
      const user = await registerTestUser();

      // Создаём историю
      await createStory(user.accessToken);

      const res = await request(app)
        .get('/api/stories/feed')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('stories');
      expect(Array.isArray(res.body.stories)).toBe(true);
    });

    // Концепция 13.12.2026: лента публична (без авторизации)
    it('публично доступен без авторизации', async () => {
      const res = await request(app).get('/api/stories/feed');
      expect(res.status).toBe(200);
    });
  });

  describe('GET /api/stories/:id', () => {
    it('возвращает историю по ID', async () => {
      const user = await registerTestUser();

      const storyRes = await createStory(user.accessToken);
      expect(storyRes.status).toBe(201);

      const res = await request(app)
        .get(`/api/stories/${storyRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('id', storyRes.body.id);
      expect(res.body).toHaveProperty('type', 'image');
    });

    it('404 для несуществующей истории', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .get('/api/stories/nonexistent')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(404);
    });
  });

  // ============================================================
  // Концепция историй 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29, тикет
  // DBG___-stories-koncepciya-kadry): кадры 1–5, вложения, публичность
  // ============================================================

  describe('Кадры истории (концепция 13.12.2026)', () => {
    it('создаёт историю из нескольких кадров с вложениями', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          frames: [
            {
              type: 'image',
              mediaUrl: 'https://cdn.balloo.su/frame1.jpg',
              text: 'Первый кадр',
              textColor: '#FFFFFF',
              bgColor: '#000000',
            },
            {
              type: 'video',
              mediaUrl: 'https://cdn.balloo.su/frame2.mp4',
              musicUrl: 'https://cdn.balloo.su/music.mp3',
              linkUrl: 'https://balloo.su',
            },
          ],
          expiresAt: futureTimestamp(),
        });

      expect(res.status).toBe(201);
      expect(Array.isArray(res.body.frames)).toBe(true);
      expect(res.body.frames).toHaveLength(2);
      expect(res.body.frames[0].order).toBe(0);
      expect(res.body.frames[1].order).toBe(1);
      expect(res.body.frames[0].text).toBe('Первый кадр');
      expect(res.body.frames[1].musicUrl).toBe('https://cdn.balloo.su/music.mp3');
      expect(res.body.frames[1].linkUrl).toBe('https://balloo.su');
    });

    it('отдаёт кадры публично, без авторизации', async () => {
      const user = await registerTestUser();

      const storyRes = await request(app)
        .post('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          frames: [{ type: 'image', mediaUrl: 'https://cdn.balloo.su/f.jpg' }],
          expiresAt: futureTimestamp(),
        });
      expect(storyRes.status).toBe(201);

      // Гость без токена — страница историй общедоступна
      const res = await request(app).get(`/api/stories/${storyRes.body.id}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.frames)).toBe(true);
      expect(res.body.frames).toHaveLength(1);
    });

    it('отклоняет более 5 кадров (базовый лимит)', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          frames: Array.from({ length: 6 }, (_, i) => ({
            type: 'image',
            mediaUrl: `https://cdn.balloo.su/f${i}.jpg`,
          })),
          expiresAt: futureTimestamp(),
        });

      expect(res.status).toBe(400);
    });

    it('отклоняет историю без кадров и без legacy-медиа', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/stories')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ expiresAt: futureTimestamp() });

      expect(res.status).toBe(400);
    });

    it('legacy-форма (type+mediaUrl) оборачивается в один кадр', async () => {
      const user = await registerTestUser();
      const storyRes = await createStory(user.accessToken);
      expect(storyRes.status).toBe(201);

      const res = await request(app).get(`/api/stories/${storyRes.body.id}`);

      expect(res.status).toBe(200);
      expect(res.body.frames).toHaveLength(1);
      expect(res.body.frames[0].mediaUrl).toBe('https://cdn.balloo.su/test-story.jpg');
    });
  });
});
