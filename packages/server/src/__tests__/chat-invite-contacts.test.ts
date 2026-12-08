// Тик. 1796646000 J2/J3 — ссылки-приглашения из панели чата/настроек группы.
//
// Проверяет, что:
//  1) POST /api/chats/:id/invite сохраняет флаг addToContacts (раньше терялся,
//     из-за чего приглашённые не попадали в контакты создателя);
//  2) вступление по такой ссылке (POST /api/chats/invite/:code) создаёт
//     взаимные контакты создателя и приглашённого при addToContacts=true;
//  3) при addToContacts=false контакты НЕ создаются.

import request from 'supertest';
import { app, registerTestUser } from './helpers';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

describe('Chat invite link → addToContacts (тик. 1796646000)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  const makeGroup = async (token: string) => {
    const res = await request(app)
      .post('/api/chats')
      .set('Authorization', `Bearer ${token}`)
      .send({ type: 'group', name: `Invite contacts ${Date.now()}` });
    return res.body.id as string;
  };

  it('сохраняет addToContacts=true и добавляет приглашённого в контакты', async () => {
    const owner = await registerTestUser();
    const guest = await registerTestUser();
    const groupId = await makeGroup(owner.accessToken);

    const link = await request(app)
      .post(`/api/chats/${groupId}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ addToContacts: true });

    expect(link.status).toBe(201);
    expect(link.body.addToContacts).toBe(true);

    const join = await request(app)
      .post(`/api/chats/invite/${link.body.code}`)
      .set('Authorization', `Bearer ${guest.accessToken}`);
    expect(join.status).toBe(200);

    const contacts = await request(app)
      .get('/api/users/contacts')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(contacts.body.map((c: any) => c.id)).toContain(guest.id);
  });

  it('addToContacts=false — контакты не создаются', async () => {
    const owner = await registerTestUser();
    const guest = await registerTestUser();
    const groupId = await makeGroup(owner.accessToken);

    const link = await request(app)
      .post(`/api/chats/${groupId}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ addToContacts: false });

    expect(link.status).toBe(201);
    expect(link.body.addToContacts).toBe(false);

    const join = await request(app)
      .post(`/api/chats/invite/${link.body.code}`)
      .set('Authorization', `Bearer ${guest.accessToken}`);
    expect(join.status).toBe(200);

    const contacts = await request(app)
      .get('/api/users/contacts')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(contacts.body.map((c: any) => c.id)).not.toContain(guest.id);
  });
});
