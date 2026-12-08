// Тик. 1796458062 G: настройки чата (G2) и подроль писатель (G3).
// Правила (решение Q14): writer пишет всегда, но не управляет чатом.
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

async function addMember(accessToken: string, chatId: string, memberId: string) {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
}

async function sendMessage(accessToken: string, chatId: string, content: string) {
  return request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'text', content });
}

describe('ChatSettings G2 (тик. 1796458062)', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it('GET /:id/settings отдаёт defaults для нового чата', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'ChatSettings тест');
    const res = await request(app)
      .get(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.settings.whoCanWrite).toBe('all');
    expect(res.body.settings.allowForward).toBe(true);
  });

  it('PATCH /:id/settings: owner/admin → 200, member → 403', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'ChatSettings owner');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    // Owner может
    const byOwner = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { whoCanWrite: 'admin', allowForward: false } });
    expect(byOwner.status).toBe(200);
    expect(byOwner.body.settings.whoCanWrite).toBe('admin');
    expect(byOwner.body.settings.allowForward).toBe(false);

    // Member не может
    const byMember = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ settings: { whoCanWrite: 'all' } });
    expect(byMember.status).toBe(403);

    // Не участник → 404
    const stranger = await registerTestUser();
    const notMember = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${stranger.accessToken}`)
      .send({ settings: { whoCanWrite: 'all' } });
    expect(notMember.status).toBe(404);

    // Partial merge: whoCanWrite сохраняется, allowForward не менялась
    const get2 = await request(app)
      .get(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(get2.body.settings.allowForward).toBe(false);
  });

  it('PATCH: невалидный whoCanWrite → 400', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'ChatSettings bad');
    const bad = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { whoCanWrite: 'evil' } });
    expect(bad.status).toBe(400);
  });
});

describe('Writer subrole G3 (тик. 1796458062, решение Q14)', () => {
  afterAll(async () => { await prisma.$disconnect(); });

  it('writer может писать, когда whoCanWrite=admin; обычный участник — нет', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Writer чат');
    const writer = await registerTestUser();
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, writer.id);
    await addMember(owner.accessToken, chat, member.id);

    // owner/admin меняют role writer'у
    await request(app)
      .put(`/api/chats/${chat}/members/${writer.id}/role`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ role: 'writer' });

    // whoCanWrite = admin
    await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { whoCanWrite: 'admin' } });

    // writer пишет → 201
    const w = await sendMessage(writer.accessToken, chat, 'Пишет писатель');
    expect(w.status).toBe(201);

    // regular member → 403
    const m = await sendMessage(member.accessToken, chat, 'Пишет член');
    expect(m.status).toBe(403);
  });

  it('writer не может менять роли участников', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Writer no manage');
    const writer = await registerTestUser();
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, writer.id);
    await addMember(owner.accessToken, chat, member.id);

    await request(app)
      .put(`/api/chats/${chat}/members/${writer.id}/role`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ role: 'writer' });

    // writer меняет роль → 403
    const roleChange = await request(app)
      .put(`/api/chats/${chat}/members/${member.id}/role`)
      .set('Authorization', `Bearer ${writer.accessToken}`)
      .send({ role: 'admin' });
    expect(roleChange.status).toBe(403);
  });
});
