import request from 'supertest';
import { app, registerTestUser } from './helpers';

describe('Features API (фич-реквесты)', () => {
  let user: { id: string; accessToken: string };

  beforeAll(async () => {
    user = await registerTestUser();
  });

  describe('GET /api/features', () => {
    it('returns paginated features list (public)', async () => {
      const res = await request(app).get('/api/features');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('items');
      expect(res.body).toHaveProperty('total');
      expect(res.body).toHaveProperty('page');
      expect(res.body).toHaveProperty('limit');
      expect(res.body).toHaveProperty('totalPages');
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('supports filters and pagination params', async () => {
      const res = await request(app).get('/api/features').query({
        status: 'idea',
        category: 'messenger',
        search: 'test',
        sortBy: 'date',
        page: 1,
        limit: 5,
      });

      expect(res.status).toBe(200);
      expect(res.body.limit).toBe(5);
      expect(res.body.page).toBe(1);
    });

    it('supports sortBy=comments', async () => {
      const res = await request(app).get('/api/features').query({ sortBy: 'comments' });
      expect(res.status).toBe(200);
    });
  });

  describe('GET /api/features/categories', () => {
    it('returns categories list (public)', async () => {
      const res = await request(app).get('/api/features/categories');

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0]).toHaveProperty('id');
      expect(res.body[0]).toHaveProperty('name');
      expect(res.body[0]).toHaveProperty('slug');
    });
  });

  describe('GET /api/features/stats', () => {
    it('returns statistics (public)', async () => {
      const res = await request(app).get('/api/features/stats');

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('total');
      expect(res.body).toHaveProperty('byStatus');
      expect(res.body).toHaveProperty('totalVotes');
    });
  });

  describe('POST /api/features', () => {
    it('creates a feature request', async () => {
      const res = await request(app)
        .post('/api/features')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          title: 'Test Feature',
          description: 'Test description',
          category: 'messenger',
        });

      expect(res.status).toBe(201);
      expect(res.body.title).toBe('Test Feature');
      expect(res.body.status).toBe('idea');
      expect(res.body.author).toBeDefined();
    });

    it('rejects without auth', async () => {
      const res = await request(app)
        .post('/api/features')
        .send({ title: 'X', description: 'Y', category: 'messenger' });

      expect(res.status).toBe(401);
    });

    it('rejects missing required fields', async () => {
      const res = await request(app)
        .post('/api/features')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ title: 'Only title' });

      expect(res.status).toBe(400);
    });

    it('rejects title longer than 80 chars', async () => {
      const res = await request(app)
        .post('/api/features')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          title: 'x'.repeat(81),
          description: 'desc',
          category: 'messenger',
        });

      expect(res.status).toBe(400);
    });
  });

  describe('feature lifecycle (create → vote → update → delete)', () => {
    it('runs full lifecycle', async () => {
      // Create
      const createRes = await request(app)
        .post('/api/features')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          title: 'Lifecycle Feature',
          description: 'Lifecycle description',
          category: 'uiux',
        });
      expect(createRes.status).toBe(201);
      const featureId = createRes.body.id;

      // Get by id
      const getRes = await request(app).get(`/api/features/${featureId}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.voteCount).toBe(0);
      expect(getRes.body.commentCount).toBe(0);

      // Vote
      const voteRes = await request(app)
        .post(`/api/features/${featureId}/vote`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(voteRes.status).toBe(200);

      // Duplicate vote → 409
      const dupRes = await request(app)
        .post(`/api/features/${featureId}/vote`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(dupRes.status).toBe(409);

      // Get by id — vote counted
      const getRes2 = await request(app).get(`/api/features/${featureId}`);
      expect(getRes2.status).toBe(200);
      expect(getRes2.body.voteCount).toBe(1);

      // Unvote
      const unvoteRes = await request(app)
        .delete(`/api/features/${featureId}/vote`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(unvoteRes.status).toBe(200);
      expect(unvoteRes.body.success).toBe(true);

      // Update
      const updateRes = await request(app)
        .put(`/api/features/${featureId}`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ title: 'Updated Feature', status: 'planned' });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.title).toBe('Updated Feature');
      expect(updateRes.body.status).toBe('planned');

      // Delete
      const deleteRes = await request(app)
        .delete(`/api/features/${featureId}`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(deleteRes.status).toBe(200);
      expect(deleteRes.body.success).toBe(true);

      // Get deleted → 404
      const getDeleted = await request(app).get(`/api/features/${featureId}`);
      expect(getDeleted.status).toBe(404);
    });

    it('returns 404 for non-existent feature', async () => {
      const res = await request(app).get('/api/features/nonexistent-id');
      expect(res.status).toBe(404);
    });

    it('returns 404 on update of non-existent feature', async () => {
      const res = await request(app)
        .put('/api/features/nonexistent-id')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ title: 'Nope' });
      expect(res.status).toBe(404);
    });

    it('returns 404 on delete of non-existent feature', async () => {
      const res = await request(app)
        .delete('/api/features/nonexistent-id')
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(res.status).toBe(404);
    });

    it('rejects vote without auth', async () => {
      const res = await request(app).post('/api/features/some-id/vote');
      expect(res.status).toBe(401);
    });
  });

  // Тикет 1795683301 (U4, F2, F3, F6):
  //  - createdAt больше не 0 (список показывает «обновлено N назад»);
  //  - planned-фича хранит номер волны;
  //  - hasVoted возвращается и в списке, и в детальной карточке.
  describe('nodes consistency (U4/F2/F3/F6)', () => {
    let featureId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/features')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ title: 'Wave Feature', description: 'desc', category: 'uiux' });
      featureId = res.body.id;
    });

    it('sets createdAt on create (not zero)', async () => {
      const res = await request(app).get(`/api/features/${featureId}`);

      expect(res.status).toBe(200);
      expect(Number(res.body.createdAt)).toBeGreaterThan(0);
    });

    it('stores wave for planned features', async () => {
      const res = await request(app)
        .put(`/api/features/${featureId}`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ status: 'planned', wave: 2 });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('planned');
      expect(res.body.wave).toBe(2);
    });

    it('returns hasVoted=false before voting (detail)', async () => {
      const res = await request(app)
        .get(`/api/features/${featureId}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.hasVoted).toBe(false);
    });

    it('returns hasVoted=true after voting (detail and list)', async () => {
      await request(app)
        .post(`/api/features/${featureId}/vote`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      const detail = await request(app)
        .get(`/api/features/${featureId}`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(detail.body.hasVoted).toBe(true);

      const list = await request(app)
        .get('/api/features')
        .query({ status: 'planned', limit: 50 })
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(list.status).toBe(200);
      const found = list.body.items.find((f: any) => f.id === featureId);
      expect(found).toBeDefined();
      expect(found.hasVoted).toBe(true);

      // Убираем голос, чтобы не влиять на статистику следующих прогонов
      await request(app)
        .delete(`/api/features/${featureId}/vote`)
        .set('Authorization', `Bearer ${user.accessToken}`);
    });

    it('returns hasVoted=false for anonymous list requests', async () => {
      const res = await request(app).get('/api/features').query({ limit: 5 });

      expect(res.status).toBe(200);
      for (const item of res.body.items) {
        expect(item.hasVoted).toBe(false);
      }
    });
  });

  // В-117 (тикет 1790707718): FeatureDetailScreen.handleComment постит
  // POST /api/features/:id/comments {content} — маршрута не было, комментарий
  // не добавлялся. Модель FeatureComment в схеме существовала.
  describe('feature comments (В-117)', () => {
    let featureId: string;

    beforeAll(async () => {
      const res = await request(app)
        .post('/api/features')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ title: 'Commented Feature', description: 'desc', category: 'messenger' });
      featureId = res.body.id;
    });

    it('adds a comment with content payload (screen contract)', async () => {
      const res = await request(app)
        .post(`/api/features/${featureId}/comments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Нужная фича!' });

      expect(res.status).toBe(201);
      expect(res.body.text).toBe('Нужная фича!');
      expect(res.body.author.id).toBe(user.id);
    });

    it('comment becomes visible in GET /api/features/:id (screen reloads it)', async () => {
      const res = await request(app).get(`/api/features/${featureId}`);

      expect(res.status).toBe(200);
      expect(res.body.commentCount).toBe(1);
      expect(res.body.comments[0].text).toBe('Нужная фича!');
    });

    it('supports text payload and parentId for replies', async () => {
      const parentRes = await request(app)
        .get(`/api/features/${featureId}`);
      const parentId = parentRes.body.comments[0].id;

      const res = await request(app)
        .post(`/api/features/${featureId}/comments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ text: 'Ответ на комментарий', parentId });

      expect(res.status).toBe(201);
      expect(res.body.parentId).toBe(parentId);

      const listRes = await request(app).get(`/api/features/${featureId}/comments`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.total).toBe(2);
      // Тик. 1796817226 A1: не полагаться на индекс `[0]` — родитель и ответ
      // могут попасть в одну секунду `createdAt`. Ищем по id.
      const parent = listRes.body.comments.find((c: any) => c.id === parentId);
      expect(parent).toBeDefined();
      expect(parent._count.replies).toBe(1);
    });

    it('rejects empty comment', async () => {
      const res = await request(app)
        .post(`/api/features/${featureId}/comments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: '   ' });

      expect(res.status).toBe(400);
    });

    it('rejects comment longer than 4000 chars', async () => {
      const res = await request(app)
        .post(`/api/features/${featureId}/comments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'x'.repeat(4001) });

      expect(res.status).toBe(400);
    });

    it('rejects without auth', async () => {
      const res = await request(app)
        .post(`/api/features/${featureId}/comments`)
        .send({ content: 'anon' });

      expect(res.status).toBe(401);
    });

    it('returns 404 for non-existent feature', async () => {
      const res = await request(app)
        .post('/api/features/nonexistent-id/comments')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'boo' });

      expect(res.status).toBe(404);
    });

    it('returns 404 for reply to foreign-parent feature', async () => {
      // Родительский комментарий из другой фичи
      const otherRes = await request(app)
        .post('/api/features')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ title: 'Other Feature', description: 'd', category: 'messenger' });
      const otherComment = await request(app)
        .post(`/api/features/${otherRes.body.id}/comments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'parent from other feature' });

      const res = await request(app)
        .post(`/api/features/${featureId}/comments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'reply', parentId: otherComment.body.id });

      expect(res.status).toBe(404);
    });
  });
});
