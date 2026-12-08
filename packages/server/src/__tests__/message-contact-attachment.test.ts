// Тик. 1796458062 E: вложение «Контакт».
// Правила (Q11): данные — снапшот (карточка переживает удаление аккаунта),
// сервер принимает type='contact' и требует data.userId.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

const prisma = new PrismaClient();

async function createDirectChat(accessToken: string, peerId: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'direct', memberIds: [peerId] });
  if (!res.body.id) throw new Error(`chat create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

describe('Вложение «Контакт» (тик. 1796458062 E)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('принимает контакт и сохраняет снапшот в data вложения', async () => {
    const alice = await registerTestUser();
    const bob = await registerTestUser();
    const chat = await createDirectChat(alice.accessToken, bob.id);

    const contactData = {
      userId: bob.id,
      username: bob.username,
      displayName: 'Боб Свидетель',
      avatarUrl: null,
    };

    const res = await request(app)
      .post(`/api/chats/${chat}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({
        type: 'contact',
        content: '',
        attachments: [{ type: 'contact', url: '', data: contactData }],
      });

    expect(res.status).toBe(201);
    expect(res.body.attachments).toHaveLength(1);
    expect(res.body.attachments[0].type).toBe('contact');
    expect(res.body.attachments[0].data).toMatchObject(contactData);

    // История чата отдаёт тот же снапшот
    const history = await request(app)
      .get(`/api/chats/${chat}/messages`)
      .set('Authorization', `Bearer ${bob.accessToken}`);
    const withContact = history.body.messages.find((m: any) => m.type === 'contact');
    expect(withContact?.attachments?.[0]?.data?.userId).toBe(bob.id);
  });

  it('отклоняет контакт без data.userId (400)', async () => {
    const alice = await registerTestUser();
    const bob = await registerTestUser();
    const chat = await createDirectChat(alice.accessToken, bob.id);

    const res = await request(app)
      .post(`/api/chats/${chat}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({
        type: 'contact',
        content: '',
        attachments: [{ type: 'contact', url: '', data: { displayName: 'Без id' } }],
      });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Контакт');
  });

  it('карточка остаётся после удаления аккаунта контакта (данные — снапшот)', async () => {
    const alice = await registerTestUser();
    const bob = await registerTestUser();
    const chat = await createDirectChat(alice.accessToken, bob.id);

    await request(app)
      .post(`/api/chats/${chat}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({
        type: 'contact',
        content: '',
        attachments: [
          { type: 'contact', url: '', data: { userId: bob.id, displayName: 'Боб', username: bob.username, avatarUrl: null } },
        ],
      });

    // Жёстко удаляем аккаунт собеседника — сообщения direct-чата каскадно
    // удалятся, поэтому проверяем другой чат: alice создаёт группу и постит
    // контакт туда.
    const group = await request(app)
      .post('/api/chats')
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({ type: 'group', name: 'Группа после удаления' });
    const groupId = group.body.id;

    await request(app)
      .post(`/api/chats/${groupId}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`)
      .send({
        type: 'contact',
        content: '',
        attachments: [
          { type: 'contact', url: '', data: { userId: bob.id, displayName: 'Боб', username: bob.username, avatarUrl: null } },
        ],
      });

    await prisma.user.delete({ where: { id: bob.id } });

    const history = await request(app)
      .get(`/api/chats/${groupId}/messages`)
      .set('Authorization', `Bearer ${alice.accessToken}`);
    const withContact = history.body.messages.find((m: any) => m.type === 'contact');
    expect(withContact?.attachments?.[0]?.data?.displayName).toBe('Боб');
  });
});
