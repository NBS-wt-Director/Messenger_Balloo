// Тик. 1796027870 C7 — отложенные сообщения.
//
// Покрывает: создание/список/отмену через REST, IDOR (не-участник, чужая
// отмена), валидацию sendAt, и воркер (отправка по времени + статус).

import request from 'supertest';
import { app, registerTestUser } from './helpers';
import { sendPendingScheduledMessages } from '../services/scheduledMessageService';

async function createChatAndGetId(accessToken: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'group', name: 'Scheduled Test Chat' });
  return res.body.id;
}

const nowSec = () => Math.floor(Date.now() / 1000);

describe('Scheduled messages API (тик. 1796027870 C7)', () => {
  describe('POST /api/chats/:id/scheduled', () => {
    it('создаёт pending и отдаёт его в GET-списке', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);
      const sendAt = nowSec() + 3600;

      const created = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Напоминание', type: 'text', sendAt });

      expect(created.status).toBe(201);
      expect(created.body).toMatchObject({
        chatId,
        authorId: user.id,
        content: 'Напоминание',
        type: 'text',
        sendAt,
        status: 'pending',
      });

      const list = await request(app)
        .get(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(list.status).toBe(200);
      expect(list.body).toHaveLength(1);
      expect(list.body[0].id).toBe(created.body.id);
    });

    it('отказывает на sendAt в прошлом и на пустой content', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const past = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Вчера', sendAt: nowSec() - 10 });
      expect(past.status).toBe(400);
      expect(past.body.message).toMatch(/будущем/);

      const empty = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: '   ', sendAt: nowSec() + 60 });
      expect(empty.status).toBe(400);
      expect(empty.body.message).toMatch(/content/);

      const noTime = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Без времени' });
      expect(noTime.status).toBe(400);
    });

    it('не-участнику чата — 403', async () => {
      const owner = await registerTestUser();
      const stranger = await registerTestUser();
      const chatId = await createChatAndGetId(owner.accessToken);

      const created = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${stranger.accessToken}`)
        .send({ content: 'Чужое', sendAt: nowSec() + 60 });
      expect(created.status).toBe(403);

      const list = await request(app)
        .get(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${stranger.accessToken}`);
      expect(list.status).toBe(403);
    });
  });

  describe('DELETE /api/chats/:id/scheduled/:scheduledId', () => {
    it('автор отменяет своё сообщение — статус canceled', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);

      const created = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Отменить меня', sendAt: nowSec() + 60 });
      expect(created.status).toBe(201);

      const canceled = await request(app)
        .delete(`/api/chats/${chatId}/scheduled/${created.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(canceled.status).toBe(200);

      const list = await request(app)
        .get(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(list.body[0]).toMatchObject({ status: 'canceled' });
    });

    it('чужое отменить нельзя — 403, несуществующее — 404', async () => {
      const owner = await registerTestUser();
      const other = await registerTestUser();
      // other должен быть участником чата, иначе проверка «только автор»
      // не отличится от IDOR-проверки списка
      const chatId = await createChatAndGetId(owner.accessToken);
      await request(app)
        .post(`/api/chats/${chatId}/members`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ userId: other.id });

      const created = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${owner.accessToken}`)
        .send({ content: 'Только моё', sendAt: nowSec() + 60 });

      const forbidden = await request(app)
        .delete(`/api/chats/${chatId}/scheduled/${created.body.id}`)
        .set('Authorization', `Bearer ${other.accessToken}`);
      expect(forbidden.status).toBe(403);

      const missing = await request(app)
        .delete(`/api/chats/${chatId}/scheduled/sm_does_not_exist`)
        .set('Authorization', `Bearer ${owner.accessToken}`);
      expect(missing.status).toBe(404);
    });
  });

  describe('воркер отложенной отправки', () => {
    it('отправляет сообщение по времени и помечает sent', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);
      // Через час: time-travel в проверках не задевает записи других тестов,
      // а воркер глобален (берёт все pending), поэтому сверяемся только по
      // собственной записи и собственному тексту, а не по глобальному счёту.
      const sendAt = nowSec() + 3600;

      const created = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'По расписанию', sendAt });
      expect(created.status).toBe(201);
      const scheduledId = created.body.id;

      // До наступления времени — запись still pending, сообщения в чате нет
      await sendPendingScheduledMessages(BigInt(sendAt - 60));
      let list = await request(app)
        .get(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(list.body.find((s: any) => s.id === scheduledId).status).toBe('pending');

      // После — сообщение появляется в чате, статус sent
      await sendPendingScheduledMessages(BigInt(sendAt + 60));

      const history = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      const msg = history.body.messages.find((m: any) => m.content === 'По расписанию');
      expect(msg).toBeTruthy();

      list = await request(app)
        .get(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      const mine = list.body.find((s: any) => s.id === scheduledId);
      expect(mine).toMatchObject({ status: 'sent' });
      expect(mine.sentMessageId).toBe(msg.id);
    });

    it('отменённое сообщение не отправляется', async () => {
      const user = await registerTestUser();
      const chatId = await createChatAndGetId(user.accessToken);
      const sendAt = nowSec() + 60;

      const created = await request(app)
        .post(`/api/chats/${chatId}/scheduled`)
        .set('Authorization', `Bearer ${user.accessToken}`)
        .send({ content: 'Не надо отправлять', sendAt });
      await request(app)
        .delete(`/api/chats/${chatId}/scheduled/${created.body.id}`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      const before = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);

      await sendPendingScheduledMessages(BigInt(sendAt + 60));

      const after = await request(app)
        .get(`/api/chats/${chatId}/messages`)
        .set('Authorization', `Bearer ${user.accessToken}`);
      expect(after.body.messages.length).toBe(before.body.messages.length);
      expect(after.body.messages.find((m: any) => m.content === 'Не надо отправлять')).toBeUndefined();
    });
  });
});
