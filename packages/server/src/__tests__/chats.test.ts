import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

// Тик. 1798197418: проверка ролей — роли участников читаются напрямую из БД.
const prisma = new PrismaClient();

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Chats API', () => {
  describe('POST /api/chats', () => {
    it('creates a group chat', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Test Group' });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body.type).toBe('group');
      expect(res.body.name).toBe('Test Group');
    });

    it('creates a channel', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'channel', name: 'Test Channel' });

      expect(res.status).toBe(201);
      expect(res.body.type).toBe('channel');
    });

    it('rejects without auth', async () => {
      const res = await request(app)
        .post('/api/chats')
        .send({ type: 'group', name: 'Test' });

      expect(res.status).toBe(401);
    });

    it('rejects without type', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'Test' });

      expect(res.status).toBe(400);
    });

    it('rejects without name', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group' });

      expect(res.status).toBe(400);
    });

    it('rejects invalid type', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'invalid', name: 'Test' });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/chats', () => {
    it('returns user chats list', async () => {
      const user = await registerTestUser();

      // Create a chat first
      await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'My Chat' });

      const res = await request(app)
        .get('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.chats || res.body)).toBe(true);
    });

    it('chat list carries description for the info panel (тик. 1796379696 S2)', async () => {
      const user = await registerTestUser();
      await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Described Chat', description: 'Релиз 0.0.6' });

      const res = await request(app)
        .get('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`);

      const chat = (res.body.chats || res.body).find((c: any) => c.name === 'Described Chat');
      expect(chat.description).toBe('Релиз 0.0.6');
    });

    it('rejects without auth', async () => {
      const res = await request(app).get('/api/chats');

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/chats/:id', () => {
    it('returns chat info', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Info Chat' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });

    it('returns 404 for non-existent chat', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .get('/api/chats/nonexistent-id')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(404);
    });

    // ── Тик. 1796379696 S1 (требование 4): правая панель показывает роль,
    //    отображаемое имя и пагинирует участников ────────────────────────────

    it('members include displayName and role', async () => {
      const user = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Members Shape Chat' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.members.length).toBeGreaterThan(0);
      expect(res.body.members[0]).toHaveProperty('displayName');
      expect(res.body.members[0]).toHaveProperty('role', 'owner');
      expect(res.body.members[0]).toHaveProperty('accountStatus');
    });

    it('membersLimit paginates members and reports membersHasMore', async () => {
      const owner = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Paged Members Chat' });
      const chatId = createRes.body.id;

      // Доводим состав до 3 участников
      for (let i = 0; i < 2; i++) {
        const u = await registerTestUser();
        await request(app)
          .post(`/api/chats/${chatId}/members`)
          .set('Authorization', `Bearer ${owner.accessToken}`)
          .send({ memberId: u.userId ?? u.id });
      }

      const page = await request(app)
        .get(`/api/chats/${chatId}`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .query({ membersLimit: 2, membersOffset: 0 });

      expect(page.status).toBe(200);
      expect(page.body.members).toHaveLength(2);
      expect(page.body.memberCount).toBe(3);
      expect(page.body.membersHasMore).toBe(true);

      const tail = await request(app)
        .get(`/api/chats/${chatId}`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .query({ membersLimit: 2, membersOffset: 2 });

      expect(tail.body.members).toHaveLength(1);
      expect(tail.body.membersHasMore).toBe(false);
      // Страницы не пересекаются
      expect(tail.body.members[0].id).not.toBe(page.body.members[0].id);
    });

    it('without membersLimit returns all members (backward compatible)', async () => {
      const owner = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Full Members Chat' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}`)
        .set('Authorization', `Bearer ${owner.accessToken}`);

      expect(res.body.membersHasMore).toBe(false);
      expect(res.body.members).toHaveLength(1);
    });

    it('returns description and groupType for the info panel', async () => {
      const user = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Description Chat', description: 'Обсуждение релиза' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.body.description).toBe('Обсуждение релиза');
      expect(res.body).toHaveProperty('groupType');
    });
  });

  describe('POST /api/chats/:id/invite', () => {
    it('creates invite link', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Invite Chat' });

      const res = await request(app)
        .post(`/api/chats/${createRes.body.id}/invite`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect([200, 201]).toContain(res.status);
      expect(res.body).toHaveProperty('code');
    });
  });

  describe('POST /api/chats/:id/members', () => {
    it('adds a member to chat', async () => {
      const user1 = await registerTestUser();
      const user2 = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user1.accessToken}`)
        .send({ type: 'group', name: 'Members Chat' });

      const res = await request(app)
        .post(`/api/chats/${createRes.body.id}/members`)
        .set('Authorization', `Bearer ${user1.accessToken}`)
        .send({ memberId: user2.id });

      expect([200, 201]).toContain(res.status);
    });
  });

  describe('PUT /api/chats/:id', () => {
    it('updates chat name', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Old Name' });

      const res = await request(app)
        .put(`/api/chats/${createRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ name: 'New Name' });

      expect(res.status).toBe(200);
    });
  });

  describe('DELETE /api/chats/:id', () => {
    it('deletes a chat', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Delete Chat' });

      const res = await request(app)
        .delete(`/api/chats/${createRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });
  });

  // ============================================================
  // GET /api/chats/:id/attachments — тик. 1792335000
  // ============================================================
  describe('GET /api/chats/:id/attachments', () => {
    it('returns empty array when no attachments', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Attachments Test Chat' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'images' });

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(0);
    });

    it('rejects without auth', async () => {
      const res = await request(app)
        .get('/api/chats/someid/attachments')
        .query({ type: 'images' });

      expect(res.status).toBe(401);
    });

    it('rejects missing type parameter', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Attachments Test Chat' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(400);
    });

    it('returns 404 for non-member', async () => {
      const member = await registerTestUser();
      const outsider = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${member.accessToken}`)
        .send({ type: 'group', name: 'Private Chat' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}/attachments`)
        .set('Authorization', `Bearer ${outsider.accessToken}`)
        .query({ type: 'images' });

      expect(res.status).toBe(404);
    });

    it('returns attachments filtered by type', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Attachments Filter Chat' });

      const chatId = createRes.body.id;

      // Send a message with file attachment
      const msgRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'file',
          content: 'Test file message',
          attachments: [
            {
              type: 'file',
              url: 'https://example.com/file.pdf',
              name: 'report.pdf',
              size: 12345,
            },
          ],
        });

      expect(msgRes.status).toBe(201);

      // Now fetch file attachments
      const attRes = await request(app)
        .get(`/api/chats/${chatId}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'files' });

      expect(attRes.status).toBe(200);
      expect(Array.isArray(attRes.body)).toBe(true);
      expect(attRes.body.length).toBeGreaterThan(0);
      expect(attRes.body[0]).toHaveProperty('id');
      expect(attRes.body[0]).toHaveProperty('type', 'file');
      expect(attRes.body[0]).toHaveProperty('url');
      expect(attRes.body[0]).toHaveProperty('name', 'report.pdf');
      expect(attRes.body[0]).toHaveProperty('senderName');
    });

    it('supports search by name', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Search Chat' });

      const chatId = createRes.body.id;

      // Send message with file attachment
      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'file',
          content: 'Test',
          attachments: [
            { type: 'file', url: 'https://example.com/a.pdf', name: 'report.pdf', size: 100 },
            { type: 'file', url: 'https://example.com/b.pdf', name: 'photo.jpg', size: 200 },
          ],
        });

      // Search for "report"
      const res = await request(app)
        .get(`/api/chats/${chatId}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'files', q: 'report' });

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0].name).toContain('report');
    });

    it('returns empty for unknown attachment type', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Unknown Type Chat' });

      const res = await request(app)
        .get(`/api/chats/${createRes.body.id}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'links' });

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body).toHaveLength(0);
    });

    // ── Тик. 1796379696 S5 (требование 2 + Q3): «список вложений» обязан
    //    показывать ВСЕ вложения, включая не-файловые и ссылки ────────────────

    it('tab links returns urls parsed out of message content', async () => {
      const user = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Links Tab Chat' });
      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'Смотри https://balloo.su/pricing, дорого' });

      const res = await request(app)
        .get(`/api/chats/${chatId}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'links' });

      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0]).toHaveProperty('type', 'link');
      expect(res.body[0].url).toBe('https://balloo.su/pricing');
      expect(res.body[0].name).toBe('balloo.su');
    });

    it('tab links ignores bare numbers and urls without protocol', async () => {
      const user = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'No False Links Chat' });
      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'число 3.14 и домен example.com без протокола' });

      const res = await request(app)
        .get(`/api/chats/${chatId}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'links' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(0);
    });

    it('tab polls returns non-file attachments', async () => {
      const user = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'Polls Tab Chat' });
      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [
            {
              type: 'poll',
              url: '',
              data: { question: 'Какой цвет?', options: ['красный', 'синий'] },
            },
          ],
        });

      const res = await request(app)
        .get(`/api/chats/${chatId}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'polls' });

      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThan(0);
      expect(res.body[0]).toHaveProperty('type', 'poll');
      expect(res.body[0].data).toMatchObject({ question: 'Какой цвет?' });
    });

    it('tab all merges files and non-files, sorted by date desc', async () => {
      const user = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'group', name: 'All Tab Chat' });
      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'file',
          content: 'файл',
          attachments: [{ type: 'file', url: 'https://example.com/x.pdf', name: 'x.pdf', size: 10 }],
        });
      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [{ type: 'poll', url: '', data: { question: 'Опрос', options: ['а', 'б'] } }],
        });
      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'ссылка https://balloo.su/pricing' });

      const res = await request(app)
        .get(`/api/chats/${chatId}/attachments`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .query({ type: 'all' });

      expect(res.status).toBe(200);
      const types = res.body.map((a: any) => a.type);
      expect(types).toContain('file');
      expect(types).toContain('poll');
      expect(types).toContain('link');
      // сортировка по убыванию времени
      const times = res.body.map((a: any) => a.createdAt);
      expect([...times].sort((a, b) => b - a)).toEqual(times);
    });
  });

  // ============================================================
  // B3: Роли участников и админов чата (тик. 1792335000)
  // ============================================================

  describe('PUT /api/chats/:id/members/:userId/role', () => {
    it('владелец меняет роль участника', async () => {
      const owner = await registerTestUser();
      const member = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Role Test Chat' });

      const chatId = createRes.body.id;

      // Добавляем участника
      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: member.id });

      // Меняем роль
      const res = await request(app)
        .put(`/api/chats/${chatId}/members/${member.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'moderator' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('message');
    });

    it('отклоняет невалидную роль', async () => {
      const owner = await registerTestUser();
      const member = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Invalid Role Chat' });

      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: member.id });

      const res = await request(app)
        .put(`/api/chats/${chatId}/members/${member.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'invalid' });

      expect(res.status).toBe(400);
    });

    it('участник не может менять роли', async () => {
      const owner = await registerTestUser();
      const member = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Member No Role Chat' });

      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: member.id });

      const res = await request(app)
        .put(`/api/chats/${chatId}/members/${member.id}/role`)
        .set('Authorization', `Bearer ${member.accessToken}`)
        .send({ role: 'admin' });

      expect(res.status).toBe(403);
    });

    // ── Тик. 1798197418: владелец — особый, пока сам не передаст владение ──

    it('админ с roles.manage не может понизить владельца (403)', async () => {
      const owner = await registerTestUser();
      const admin = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Owner Protection Chat' });
      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: admin.id });
      await request(app)
        .put(`/api/chats/${chatId}/members/${admin.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'admin' });

      const res = await request(app)
        .put(`/api/chats/${chatId}/members/${owner.id}/role`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ role: 'member' });
      expect(res.status).toBe(403);

      // И назначать owner сам себе админ тоже не может.
      const self = await request(app)
        .put(`/api/chats/${chatId}/members/${admin.id}/role`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ role: 'owner' });
      expect(self.status).toBe(403);

      const membership = await prisma.userChat.findUnique({
        where: { userId_chatId: { userId: owner.id, chatId } },
      });
      expect(membership?.role).toBe('owner');
    });

    it('передача владения: owner назначает owner другому, прежний становится admin', async () => {
      const owner = await registerTestUser();
      const successor = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Owner Transfer Chat' });
      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: successor.id });

      const res = await request(app)
        .put(`/api/chats/${chatId}/members/${successor.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'owner' });
      expect(res.status).toBe(200);

      const rows = await prisma.userChat.findMany({ where: { chatId } });
      const roles = Object.fromEntries(rows.map((r) => [r.userId, r.role]));
      expect(roles[successor.id]).toBe('owner');
      expect(roles[owner.id]).toBe('admin');

      // Владелец в чате всегда один.
      expect(rows.filter((r) => r.role === 'owner')).toHaveLength(1);
    });

    it('владелец не может снять роль owner с себя без передачи владения (400)', async () => {
      const owner = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Owner Self Demote Chat' });
      const chatId = createRes.body.id;

      const res = await request(app)
        .put(`/api/chats/${chatId}/members/${owner.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'member' });
      expect(res.status).toBe(400);
    });

    it('владельца нельзя снять через DELETE /admins/:adminId (400)', async () => {
      const owner = await registerTestUser();
      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Owner Delete Admin Chat' });
      const chatId = createRes.body.id;

      const res = await request(app)
        .delete(`/api/chats/${chatId}/admins/${owner.id}`)
        .set('Authorization', `Bearer ${owner.accessToken}`);
      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /api/chats/:id/admins/:adminId', () => {
    it('владелец удаляет админа', async () => {
      const owner = await registerTestUser();
      const admin = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Admin Remove Chat' });

      const chatId = createRes.body.id;

      // Добавляем как участника, потом меняем роль на admin
      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: admin.id });

      await request(app)
        .put(`/api/chats/${chatId}/members/${admin.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'admin' });

      const res = await request(app)
        .delete(`/api/chats/${chatId}/admins/${admin.id}`)
        .set('Authorization', `Bearer ${owner.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('message');
    });

    it('возвращает 404 для несуществующего админа', async () => {
      const owner = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'No Admin Chat' });

      const chatId = createRes.body.id;

      const res = await request(app)
        .delete(`/api/chats/${chatId}/admins/nonexistent`)
        .set('Authorization', `Bearer ${owner.accessToken}`);

      expect(res.status).toBe(404);
    });
  });

  describe('PUT /api/chats/:id/admins/:adminId/role', () => {
    it('владелец меняет роль админа', async () => {
      const owner = await registerTestUser();
      const admin = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Admin Role Chat' });

      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: admin.id });

      await request(app)
        .put(`/api/chats/${chatId}/members/${admin.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'admin' });

      const res = await request(app)
        .put(`/api/chats/${chatId}/admins/${admin.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'moderator' });

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('message');
    });

    it('отклоняет невалидную роль для админа', async () => {
      const owner = await registerTestUser();
      const admin = await registerTestUser();

      const createRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ type: 'group', name: 'Invalid Admin Role Chat' });

      const chatId = createRes.body.id;

      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ memberId: admin.id });

      await request(app)
        .put(`/api/chats/${chatId}/members/${admin.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'admin' });

      const res = await request(app)
        .put(`/api/chats/${chatId}/admins/${admin.id}/role`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ role: 'member' });

      expect(res.status).toBe(400);
    });
  });
});
