// Ticket 1798401124, stage 1 "hide instead of delete" (owner decisions
// 28.12.2026, questions 23-25):
//  - delete = soft-delete: deletedAt/deletedById/originalBody, content is
//    nulled so the text cannot leak via quotes/search; the row stays;
//  - restore/view-original permission model A (question 24): message author,
//    chat owner and chat admin only;
//  - history shows a "Сообщение удалено" placeholder instead of dropping
//    deleted messages.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

const prisma = new PrismaClient();

async function createGroup(accessToken: string, name: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'group', name });
  if (!res.body.id) throw new Error(`chat create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

async function addMemberViaApi(ownerToken: string, chatId: string, memberId: string) {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
}

async function sendMessage(
  token: string,
  chatId: string,
  content: string,
  replyToId?: string
): Promise<string> {
  const res = await request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'text', content, replyToId });
  if (!res.body.id) throw new Error(`message create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

async function getHistory(token: string, chatId: string): Promise<any[]> {
  const res = await request(app)
    .get(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  return res.body.messages;
}

describe('Soft-delete сообщений (тик. 1798401124)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('автор удаляет своё сообщение → soft-delete: строка живёт, оригинал в originalBody', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Soft delete: автор');
    const secret = `Оригинал-${Date.now()}`;
    const messageId = await sendMessage(owner.accessToken, chat, secret);

    const del = await request(app)
      .delete(`/api/messages/${messageId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(del.status).toBe(200);
    expect(del.body.deleted).toBe(true);
    expect(del.body.deletedAt).toBeTruthy();

    // Row is not physically deleted; the original body survives.
    const row = await prisma.message.findUnique({ where: { id: messageId } });
    expect(row).toBeTruthy();
    expect(row!.deleted).toBe(true);
    expect(row!.originalBody).toBe(secret);
    expect(row!.content).toBeNull();
    expect(row!.deletedById).toBe(owner.id);

    // Author sees the placeholder plus the original (model A).
    const history = await getHistory(owner.accessToken, chat);
    const msg = history.find((m) => m.id === messageId);
    expect(msg).toBeTruthy();
    expect(msg.deleted).toBe(true);
    expect(msg.content).toBeNull();
    expect(msg.originalBody).toBe(secret);
    expect(msg.canRestore).toBe(true);
    expect(msg.canViewOriginal).toBe(true);
  });

  it('права на удаление (модель А): member → 403, модератор → 403, admin чата → 200', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Soft delete: права');
    const author = await registerTestUser();
    const member = await registerTestUser();
    const mod = await registerTestUser();
    const admin = await registerTestUser();
    for (const u of [author, member, mod, admin]) {
      await addMemberViaApi(owner.accessToken, chat, u.id);
    }
    await prisma.userChat.update({
      where: { userId_chatId: { userId: mod.id, chatId: chat } },
      data: { role: 'moderator' },
    });
    await prisma.userChat.update({
      where: { userId_chatId: { userId: admin.id, chatId: chat } },
      data: { role: 'admin' },
    });

    const first = await sendMessage(author.accessToken, chat, 'Первое');
    const second = await sendMessage(author.accessToken, chat, 'Второе');
    const third = await sendMessage(author.accessToken, chat, 'Третье');

    const byMember = await request(app)
      .delete(`/api/messages/${first}`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(byMember.status).toBe(403);

    const byMod = await request(app)
      .delete(`/api/messages/${second}`)
      .set('Authorization', `Bearer ${mod.accessToken}`);
    expect(byMod.status).toBe(403);

    const byAdmin = await request(app)
      .delete(`/api/messages/${third}`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(byAdmin.status).toBe(200);
  });

  it('маскирование: участник видит плейсхолдер без оригинала и без вложений', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Soft delete: маска');
    const member = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, member.id);

    const secret = `Скрытый-${Date.now()}`;
    const sent = await request(app)
      .post(`/api/chats/${chat}/messages`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        type: 'image',
        content: secret,
        attachments: [{ type: 'image', url: 'https://cdn.test/hidden.png' }],
      });
    expect(sent.status).toBe(201);
    const messageId = sent.body.id;

    await request(app)
      .delete(`/api/messages/${messageId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    const history = await getHistory(member.accessToken, chat);
    const msg = history.find((m) => m.id === messageId);
    expect(msg).toBeTruthy();
    expect(msg.deleted).toBe(true);
    expect(msg.content).toBeNull();
    // The original text and media are only for author/owner/admin.
    expect(msg.originalBody ?? null).toBeNull();
    expect(msg.canRestore).toBe(false);
    expect(msg.canViewOriginal).toBe(false);
    expect(msg.attachments).toEqual([]);
  });

  it('восстановление: автор → 200 и текст возвращается; чужой → 403; не-удалённое → 400', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Soft delete: restore');
    const member = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, member.id);

    const secret = `Вернётся-${Date.now()}`;
    const messageId = await sendMessage(owner.accessToken, chat, secret);

    await request(app)
      .delete(`/api/messages/${messageId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    const byStranger = await request(app)
      .post(`/api/messages/${messageId}/restore`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(byStranger.status).toBe(403);

    const byAuthor = await request(app)
      .post(`/api/messages/${messageId}/restore`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(byAuthor.status).toBe(200);
    expect(byAuthor.body.content).toBe(secret);
    expect(byAuthor.body.deleted).toBe(false);

    const row = await prisma.message.findUnique({ where: { id: messageId } });
    expect(row!.deleted).toBe(false);
    expect(row!.content).toBe(secret);
    expect(row!.originalBody).toBeNull();

    // Restoring a live message is a client error, not a crash.
    const again = await request(app)
      .post(`/api/messages/${messageId}/restore`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(again.status).toBe(400);
  });

  it('цитата ответа (replyTo) не утекает после удаления исходного', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Soft delete: reply');
    const secret = `Цитируемый-${Date.now()}`;
    const firstId = await sendMessage(owner.accessToken, chat, secret);
    await sendMessage(owner.accessToken, chat, 'Ответ', firstId);

    await request(app)
      .delete(`/api/messages/${firstId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    const history = await getHistory(owner.accessToken, chat);
    const reply = history.find((m) => m.content === 'Ответ');
    expect(reply).toBeTruthy();
    expect(reply.replyTo).toBeTruthy();
    expect(reply.replyTo.id).toBe(firstId);
    expect(reply.replyTo.content ?? '').not.toContain(secret);
  });

  it('история правок удалённого скрыта от участника и видна автору', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Soft delete: edits');
    const member = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, member.id);

    const messageId = await sendMessage(owner.accessToken, chat, 'Было');
    await request(app)
      .put(`/api/messages/${messageId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ content: 'Стало' });
    await request(app)
      .delete(`/api/messages/${messageId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    const byMember = await request(app)
      .get(`/api/messages/${messageId}/history`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(byMember.status).toBe(200);
    expect(byMember.body).toEqual([]);

    const byAuthor = await request(app)
      .get(`/api/messages/${messageId}/history`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(byAuthor.status).toBe(200);
    expect(Array.isArray(byAuthor.body)).toBe(true);
    expect(byAuthor.body.length).toBeGreaterThan(0);
  });
});
