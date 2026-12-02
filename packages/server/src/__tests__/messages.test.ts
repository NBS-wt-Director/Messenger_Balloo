import request from 'supertest';
import { app, registerTestUser } from './helpers';

async function createChatAndGetId(accessToken: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'group', name: 'Messages Test Chat' });
  return res.body.id;
}

describe('Messages API', () => {
  describe('POST /api/chats/:chatId/messages', () => {
    it('sends a text message', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const res = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'Hello World' });

      expect(res.status).toBe(201);
      expect(res.body).toHaveProperty('id');
      expect(res.body.content).toBe('Hello World');
      expect(res.body.type).toBe('text');
    });

    it('rejects without auth', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const res = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .send({ type: 'text', content: 'Hello' });

      expect(res.status).toBe(401);
    });

    it('rejects without type', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const res = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Hello' });

      expect(res.status).toBe(400);
    });

    it('rejects invalid type', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const res = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'invalid', content: 'Hello' });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/chats/:chatId/messages', () => {
    it('returns message history', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      // Send a message
      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'Test message' });

      const res = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('messages');
      expect(res.body.messages.length).toBeGreaterThan(0);
    });

    it('supports pagination with cursor', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      // Send multiple messages
      for (let i = 0; i < 3; i++) {
        await request(app)
          .post(`/api/chats/${chatId}/messages`)
          .set('Authorization', `Bearer ${user.accessToken}`)
          .send({ type: 'text', content: `Message ${i}` });
      }

      const res = await request(app)
        .get(`/api/chats/${chatId}/messages?limit=2`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.messages.length).toBeLessThanOrEqual(2);
    });

    // Тик. 1795094089 (A2): до правки getMessages возвращал reactions: [] всегда.
    it('history includes reactions added to a message', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'Reactions in history' });

      await request(app)
        .post(`/api/messages/${sendRes.body.id}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ emoji: '🔥' });

      const res = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      const msg = res.body.messages.find((m: any) => m.id === sendRes.body.id);
      expect(msg).toBeDefined();
      expect(Array.isArray(msg.reactions)).toBe(true);
      expect(msg.reactions.length).toBe(1);
      expect(msg.reactions[0].emoji).toBe('🔥');
      expect(msg.reactions[0]).toHaveProperty('user');
    });
  });

  describe('PUT /api/messages/:id', () => {
    it('edits a message', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'Original' });

      const res = await request(app)
        .put(`/api/messages/${sendRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Edited' });

      expect(res.status).toBe(200);
    });
  });

  describe('DELETE /api/messages/:id', () => {
    it('deletes a message', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'To delete' });

      const res = await request(app)
        .delete(`/api/messages/${sendRes.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });
  });

  describe('POST /api/messages/:id/reactions', () => {
    it('adds a reaction', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'React to me' });

      const res = await request(app)
        .post(`/api/messages/${sendRes.body.id}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ emoji: '👍' });

      expect([200, 201]).toContain(res.status);
    });

    // Тик. 1796027870 B7: toggle-последовательность POST→DELETE→POST.
    it('toggle: add → remove → add оставляет ровно одну реакцию', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'Toggle me' });
      const msgId = sendRes.body.id;

      await request(app)
        .post(`/api/messages/${msgId}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ emoji: '👍' });

      const del = await request(app)
        .delete(`/api/messages/${msgId}/reactions?emoji=${encodeURIComponent('👍')}`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(del.status).toBe(200);

      await request(app)
        .post(`/api/messages/${msgId}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ emoji: '👍' });

      const history = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      const msg = history.body.messages.find((m: any) => m.id === msgId);
      const mine = (msg?.reactions || []).filter((r: any) => r.userId === user.id);
      expect(mine).toHaveLength(1);
      expect(mine[0].emoji).toBe('👍');
    });
  });

  describe('DELETE /api/messages/:id/reactions', () => {
    it('removes own reaction', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'React' });
      const msgId = sendRes.body.id;

      await request(app)
        .post(`/api/messages/${msgId}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ emoji: '🎉' });

      const res = await request(app)
        .delete(`/api/messages/${msgId}/reactions?emoji=${encodeURIComponent('🎉')}`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(res.status).toBe(200);

      const history = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      const msg = history.body.messages.find((m: any) => m.id === msgId);
      expect((msg?.reactions || []).filter((r: any) => r.userId === user.id)).toHaveLength(0);
    });

    // Тик. 1796027870 B7: удаление чужой реакции запрещено.
    it('нельзя удалить чужую реакцию', async () => {
      const author = await registerTestUser();
      const other = await registerTestUser();
      const chatRes = await request(app)
        .post('/api/chats')
        .set('Authorization', `Bearer ${author.accessToken}`)
        .send({ type: 'group', name: 'Reactions ACL', memberIds: [other.id] });
      expect(chatRes.status).toBe(201);
      const chatId = chatRes.body.id;

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${author.accessToken}`)
        .send({ type: 'text', content: 'Hello' });
      const msgId = sendRes.body.id;

      await request(app)
        .post(`/api/messages/${msgId}/reactions`)
        .set('Authorization', `Bearer ${author.accessToken}`)
        .send({ emoji: '👍' });

      const res = await request(app)
        .delete(`/api/messages/${msgId}/reactions?emoji=${encodeURIComponent('👍')}`)
        .set('Authorization', `Bearer ${other.accessToken}`);
      expect(res.status).toBeGreaterThanOrEqual(400);

      const history = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${author.accessToken}`);
      const msg = history.body.messages.find((m: any) => m.id === msgId);
      expect((msg?.reactions || []).some((r: any) => r.userId === author.id && r.emoji === '👍')).toBe(true);
    });
  });

  describe('GET /api/messages/:id/reactions', () => {
    it('returns reactions for a message', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'React' });

      await request(app)
        .post(`/api/messages/${sendRes.body.id}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ emoji: '❤' });

      const res = await request(app)
        .get(`/api/messages/${sendRes.body.id}/reactions`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });
  });

  describe('POST /api/messages/:id/pin', () => {
    it('pins a message', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'Pin me' });

      const res = await request(app)
        .post(`/api/messages/${sendRes.body.id}/pin`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
    });
  });

  // Регрессия: routes/messages.ts объявляет пути уже с сегментом /messages
  // (/messages/:id/reactions) и с полным /api/chats/:chatId/messages, поэтому
  // routes/index.ts обязан монтировать его на '/api'. Монтирование на
  // '/api/messages' удваивало сегмент: сервер слушал /api/messages/messages/*,
  // а веб-клиент вызывал /api/messages/* — история чата молча уходила в 404.
  describe('route table matches the paths the web client calls', () => {
    it('serves the client paths without a doubled /api/messages prefix', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const sendRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ type: 'text', content: 'guard' });

      const clientPaths: [string, string][] = [
        ['get', `/api/chats/${chatId}/messages?limit=20`],
        ['get', `/api/messages/${sendRes.body.id}/reactions`],
        ['post', `/api/messages/${sendRes.body.id}/read`],
        ['post', `/api/messages/${sendRes.body.id}/pin`],
      ];

      for (const [method, path] of clientPaths) {
        const res = await (request(app) as any)[method](path).set(
          'Authorization',
          `Bearer ${user.accessToken}`,
        );
        // Маршрут смонтирован: ответ не 404 (валидация/конфликт допустимы).
        expect([404, 405]).not.toContain(res.status);
      }
    });

    it('does not expose the doubled /api/messages/messages prefix', async () => {
      const user = await registerTestUser();

      const res = await request(app)
        .get('/api/messages/messages/00000000-0000-4000-8000-000000000000/reactions')
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(404);
    });
  });

  // Тик. 1795677071: не-файловые вложения (опрос/квиз/списки/персонали) —
  // url пустой, данные формы в attachment.data.
  describe('не-файловые вложения', () => {
    it('принимает poll-вложение с data и отдаёт его в ответе', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const res = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [
            {
              type: 'poll',
              url: '',
              data: { question: 'Где встречаемся?', options: ['Парк', 'Кафе'], multiple: false },
            },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.type).toBe('poll');
      expect(res.body.attachments).toHaveLength(1);
      expect(res.body.attachments[0]).toMatchObject({
        type: 'poll',
        url: '',
        data: { question: 'Где встречаемся?', options: ['Парк', 'Кафе'], multiple: false },
      });
    });

    it('сохраняет data в истории сообщений', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'quiz',
          content: '',
          attachments: [
            {
              type: 'quiz',
              url: '',
              data: { question: '2+2?', options: ['3', '4'], multiple: false, correctIndex: 1 },
            },
          ],
        });

      const res = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      const msg = res.body.messages.find((m: any) => m.type === 'quiz');
      expect(msg).toBeDefined();
      expect(msg.attachments[0].data).toMatchObject({
        question: '2+2?',
        options: ['3', '4'],
        correctIndex: 1,
      });
    });

    it('файл + опрос в одном сообщении: оба вложения сохраняются', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const res = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [
            { type: 'image', url: 'https://cdn.example.com/pic.png', name: 'pic.png', size: 100 },
            { type: 'poll', url: '', data: { question: 'Q?', options: ['A', 'B'], multiple: true } },
          ],
        });

      expect(res.status).toBe(201);
      expect(res.body.attachments).toHaveLength(2);
      expect(res.body.attachments[0]).toMatchObject({ type: 'image', url: 'https://cdn.example.com/pic.png' });
      expect(res.body.attachments[1]).toMatchObject({ type: 'poll', url: '' });
      expect(res.body.attachments[1].data.question).toBe('Q?');
    });

    it('принимает все не-файловые типы сообщений', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      for (const type of ['poll', 'quiz', 'list_active', 'list_passive', 'personali']) {
        const res = await request(app)
          .post(`/api/chats/${chatId}/messages`)
          .set('Authorization', `Bearer ${user.accessToken}`)
          .send({
            type,
            content: '',
            attachments: [{ type, url: '', data: { title: 'T', items: ['A'] } }],
          });

        expect(res.status).toBe(201);
        expect(res.body.type).toBe(type);
      }
    });
  });

  // Тик. 1795894524: интерактивные ответы на не-файловые вложения.
  describe('ответы на не-файловые вложения', () => {
    it('list_active: toggle пункта сохраняется и отдаётся в истории', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const msgRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'list_active',
          content: '',
          attachments: [{ type: 'list_active', url: '', data: { title: 'Дела', items: ['Хлеб', 'Молоко', 'Сыр'] } }],
        });
      expect(msgRes.status).toBe(201);
      const attachmentId = msgRes.body.attachments[0].id;
      // sendMessage отдаёт emptyResponses (пустые массивы, клиент строит UI по data.items.length)
      expect(msgRes.body.attachments[0].responses).toMatchObject({
        counts: [],
        mine: [],
        total: 0,
        interactive: true,
      });

      const pick = await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ itemIndex: 1 });
      expect(pick.status).toBe(200);
      expect(pick.body).toMatchObject({
        attachmentId,
        mine: [1],
        counts: [0, 1, 0],
        total: 1,
      });

      // Повторный клик — снимает отметку, но запись остаётся (total=1, counts=[0,0,0])
      const unpick = await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ itemIndex: 1 });
      expect(unpick.status).toBe(200);
      expect(unpick.body).toMatchObject({ mine: [], counts: [0, 0, 0], total: 1 });

      const history = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      const msg = history.body.messages.find((m: any) => m.id === msgRes.body.id);
      // После снятия: counts обнулились, total=1 (участник оставил запись), mine=[]
      expect(msg.attachments[0].responses).toMatchObject({ counts: [0, 0, 0], mine: [], total: 1 });
    });

    it('poll: одиночный выбор заменяется, multiple — накапливается', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const single = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [{ type: 'poll', url: '', data: { question: 'Q', options: ['A', 'B', 'C'], multiple: false } }],
        });
      const singleId = single.body.attachments[0].id;

      await request(app)
        .post(`/api/attachments/${singleId}/respond`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ itemIndex: 0 });
      const replaced = await request(app)
        .post(`/api/attachments/${singleId}/respond`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ itemIndex: 2 });
      expect(replaced.body).toMatchObject({ mine: [2], counts: [0, 0, 1], total: 1 });

      const multi = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [{ type: 'poll', url: '', data: { question: 'Q2', options: ['A', 'B', 'C'], multiple: true } }],
        });
      const multiId = multi.body.attachments[0].id;
      await request(app)
        .post(`/api/attachments/${multiId}/respond`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ itemIndex: 0 });
      const multiRes = await request(app)
        .post(`/api/attachments/${multiId}/respond`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ itemIndex: 2 });
      expect(multiRes.body).toMatchObject({ mine: [0, 2], counts: [1, 0, 1], total: 1 });
    });

    it('агрегирует ответы разных участников и отдаёт mine для каждого', async () => {
      const user1 = await registerTestUser();
      const user2 = await registerTestUser();
      const chatId = await createChatAndGetId(user1.accessToken);

      // Добавляем user2 в чат
      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${user1.accessToken}`)
        .send({ memberId: user2.id });

      const msgRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user1.accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [{ type: 'poll', url: '', data: { question: 'Q', options: ['Да', 'Нет'], multiple: false } }],
        });
      const attachmentId = msgRes.body.attachments[0].id;

      await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${user1.accessToken}`)
        .send({ itemIndex: 0 });
      await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${user2.accessToken}`)
        .send({ itemIndex: 1 });

      const history1 = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user1.accessToken}`);
      const history2 = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user2.accessToken}`);

      const msg1 = history1.body.messages.find((m: any) => m.id === msgRes.body.id);
      const msg2 = history2.body.messages.find((m: any) => m.id === msgRes.body.id);
      expect(msg1.attachments[0].responses).toMatchObject({ counts: [1, 1], total: 2, mine: [0] });
      expect(msg2.attachments[0].responses).toMatchObject({ counts: [1, 1], total: 2, mine: [1] });
    });

    it('отказывает не-участнику и на некорректный индекс', async () => {
      const owner = await registerTestUser();
      const stranger = await registerTestUser();
      const chatId = await createChatAndGetId(owner.accessToken);

      const msgRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({
          type: 'list_active',
          content: '',
          attachments: [{ type: 'list_active', url: '', data: { title: 'T', items: ['A', 'B'] } }],
        });
      const attachmentId = msgRes.body.attachments[0].id;

      const forbidden = await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${stranger.accessToken}`)
        .send({ itemIndex: 0 });
      expect(forbidden.status).toBe(403);

      const badIndex = await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ itemIndex: 5 });
      expect(badIndex.status).toBe(400);
    });

    it('list_passive не принимает ответы, но отдаёт responses.interactive=false', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const msgRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'list_passive',
          content: '',
          attachments: [{ type: 'list_passive', url: '', data: { title: 'Список', items: ['A', 'B'] } }],
        });
      const attachmentId = msgRes.body.attachments[0].id;
      expect(msgRes.body.attachments[0].responses).toMatchObject({ interactive: false, total: 0 });

      const res = await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ itemIndex: 0 });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/не поддерживает/);
    });
  });

  // ============================================================
  // Тик. 1796027870 A: подробности интерактивного вложения
  // ============================================================
  describe('GET /api/attachments/:id/details', () => {
    /** Опрос с двумя ответами от автора сообщения. */
    const createPollWithResponses = async (accessToken: string, chatId: string) => {
      const msgRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          type: 'poll',
          content: '',
          attachments: [
            {
              type: 'poll',
              url: '',
              data: { question: 'Какой цвет?', options: ['Зелёный', 'Мятный', 'Бирюзовый'] },
            },
          ],
        });
      const attachmentId = msgRes.body.attachments[0].id;
      await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ itemIndex: 0 });
      await request(app)
        .post(`/api/attachments/${attachmentId}/respond`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ itemIndex: 2 });
      return { attachmentId, messageId: msgRes.body.id };
    };

    it('отдаёт участников поимённо, сводку и разбивку по пунктам', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);
      const { attachmentId, messageId } = await createPollWithResponses(user.accessToken, chatId);

      // Просмотрели: автор отмечает своё сообщение прочитанным
      await request(app)
        .post(`/api/messages/${messageId}/read`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({});

      const res = await request(app)
        .get(`/api/attachments/${attachmentId}/details`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        attachmentId,
        messageId,
        chatId,
        type: 'poll',
        title: 'Какой цвет?',
        options: ['Зелёный', 'Мятный', 'Бирюзовый'],
        correctIndex: null,
      });
      // Один участник, одна запись ответа (poll без multiple заменяет выбор:
      // клик 0, затем клик 2 → остаётся только [2]).
      expect(res.body.stats).toMatchObject({ responded: 1, viewed: 1, totalMembers: 1, used: 1 });
      expect(res.body.participants).toHaveLength(1);
      expect(res.body.participants[0]).toMatchObject({
        userId: user.id,
        username: user.username,
        selected: [2],
      });
      expect(res.body.participants[0].respondedAt).toBeGreaterThan(0);
      expect(res.body.breakdown).toHaveLength(3);
      expect(res.body.breakdown.map((b: any) => b.count)).toEqual([0, 0, 1]);
      expect(res.body.breakdown[2].percent).toBe(100);
      expect(res.body.breakdown[2].names).toEqual([user.username]);
    });

    it('пустое вложение: участники пустые, сводка нулевая, проценты 0', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);
      const msgRes = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'quiz',
          content: '',
          attachments: [
            { type: 'quiz', url: '', data: { question: 'Q?', options: ['A', 'B'], correctIndex: 1 } },
          ],
        });
      const attachmentId = msgRes.body.attachments[0].id;

      const res = await request(app)
        .get(`/api/attachments/${attachmentId}/details`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      expect(res.status).toBe(200);
      expect(res.body.participants).toEqual([]);
      expect(res.body.stats).toMatchObject({ responded: 0, viewed: 0, totalMembers: 1, used: 0 });
      expect(res.body.correctIndex).toBe(1);
      expect(res.body.breakdown.map((b: any) => b.percent)).toEqual([0, 0]);
    });

    it('не-участнику чата — 403', async () => {
      const owner = await registerTestUser();
      const stranger = await registerTestUser();
      const chatId = await createChatAndGetId(owner.accessToken);
      const { attachmentId } = await createPollWithResponses(owner.accessToken, chatId);

      const res = await request(app)
        .get(`/api/attachments/${attachmentId}/details`)
        .set('Authorization', `Bearer ${stranger.accessToken}`);
      expect(res.status).toBe(403);
    });

    it('нет-файловое неинтерактивное вложение — 400, неизвестное — 404', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const passive = await request(app)
        .post(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({
          type: 'list_passive',
          content: '',
          attachments: [{ type: 'list_passive', url: '', data: { title: 'Список', items: ['A'] } }],
        });
      const passiveRes = await request(app)
        .get(`/api/attachments/${passive.body.attachments[0].id}/details`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(passiveRes.status).toBe(400);
      expect(passiveRes.body.message).toMatch(/не поддерживает/);

      const missing = await request(app)
        .get('/api/attachments/att_does_not_exist/details')
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(missing.status).toBe(404);
    });
  });
});
