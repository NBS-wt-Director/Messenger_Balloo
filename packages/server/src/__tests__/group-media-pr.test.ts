// Тик. 1798055800 — входящие PR-заявки СМИ (решение владельца 23.12.2026,
// РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31 п.9). Макет: mockups/balloo-su/group-settings.html,
// Tab 4 «СМИ» → «📨 PR-заявки (входящие)».
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';

const prisma = new PrismaClient();

async function createMediaGroup(accessToken: string, name: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'group', name, groupType: 'media', mediaCert: { certNumber: 'ПИ №123' } });
  if (!res.body.id) throw new Error(`chat create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

async function addMember(ownerToken: string, chatId: string, memberId: string): Promise<void> {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
}

async function setRole(ownerToken: string, chatId: string, userId: string, role: string): Promise<void> {
  const res = await request(app)
    .put(`/api/chats/${chatId}/members/${userId}/role`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ role });
  if (res.status !== 200) throw new Error(`setRole failed: ${res.status} ${JSON.stringify(res.body)}`);
}

describe('PR-заявки СМИ (тик. 1798055800)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('публичная отправка заявки (без авторизации) и валидация', async () => {
    const owner = await registerTestUser();
    const chat = await createMediaGroup(owner.accessToken, 'Media PR');

    const created = await request(app)
      .post(`/api/groups/${chat}/pr-request`)
      .send({
        fromName: 'Иван Журналист',
        fromContact: 'journalist@example.com',
        subject: 'Интервью о запуске Balloo',
        message: 'Здравствуйте! Хотим взять интервью.',
      });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('pending');
    expect(created.body.id).toBeTruthy();

    const noName = await request(app)
      .post(`/api/groups/${chat}/pr-request`)
      .send({ fromName: '', fromContact: 'a@b.c', subject: 'x', message: 'y' });
    expect(noName.status).toBe(400);

    const notMedia = await request(app)
      .post(`/api/groups/${'000000000000000000000000'}/pr-request`)
      .send({ fromName: 'x', fromContact: 'a@b.c', subject: 'x', message: 'y' });
    expect(notMedia.status).toBe(404);
  });

  it('список: owner видит, рядовой участник и чужой — 403', async () => {
    const owner = await registerTestUser();
    const chat = await createMediaGroup(owner.accessToken, 'Media PR list');
    const member = await registerTestUser();
    const outsider = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);
    await addMember(owner.accessToken, chat, outsider.id);
    await setRole(owner.accessToken, chat, member.id, 'member');
    await setRole(owner.accessToken, chat, outsider.id, 'member');

    await request(app)
      .post(`/api/groups/${chat}/pr-request`)
      .send({ fromName: 'a', fromContact: 'a@b.c', subject: 's', message: 'm' });

    const asOwner = await request(app)
      .get(`/api/v1/groups/${chat}/pr-requests`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(asOwner.status).toBe(200);
    expect(asOwner.body).toHaveLength(1);
    expect(asOwner.body[0].status).toBe('pending');

    const asMember = await request(app)
      .get(`/api/v1/groups/${chat}/pr-requests`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(asMember.status).toBe(403);

    const asOutsider = await request(app)
      .get(`/api/v1/groups/${chat}/pr-requests`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(asOutsider.status).toBe(403);
  });

  it('accept: статус + ответ сохраняются, повторный ответ — 400', async () => {
    const owner = await registerTestUser();
    const chat = await createMediaGroup(owner.accessToken, 'Media PR accept');
    const created = await request(app)
      .post(`/api/groups/${chat}/pr-request`)
      .send({ fromName: 'a', fromContact: 'a@b.c', subject: 's', message: 'm' });

    const accepted = await request(app)
      .post(`/api/v1/groups/${chat}/pr-requests/${created.body.id}/accept`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ responseText: 'Готовы, пишите на press@balloo.su' });
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('accepted');
    expect(accepted.body.responseText).toBe('Готовы, пишите на press@balloo.su');
    expect(accepted.body.respondedById).toBe(owner.id);

    const again = await request(app)
      .post(`/api/v1/groups/${chat}/pr-requests/${created.body.id}/accept`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(again.status).toBe(400);
  });

  it('reject: статус меняется, текст причины сохраняется', async () => {
    const owner = await registerTestUser();
    const chat = await createMediaGroup(owner.accessToken, 'Media PR reject');
    const created = await request(app)
      .post(`/api/groups/${chat}/pr-request`)
      .send({ fromName: 'a', fromContact: 'a@b.c', subject: 's', message: 'm' });

    const rejected = await request(app)
      .post(`/api/v1/groups/${chat}/pr-requests/${created.body.id}/reject`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ responseText: 'Спасибо, но не интересно' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.status).toBe('rejected');
    expect(rejected.body.responseText).toBe('Спасибо, но не интересно');
  });

  it('moderator имеет право отвечать; owner не может чужую заявку из другой группы', async () => {
    const owner = await registerTestUser();
    const chat = await createMediaGroup(owner.accessToken, 'Media PR moderator');
    const mod = await registerTestUser();
    await addMember(owner.accessToken, chat, mod.id);
    await setRole(owner.accessToken, chat, mod.id, 'moderator');

    const created = await request(app)
      .post(`/api/groups/${chat}/pr-request`)
      .send({ fromName: 'a', fromContact: 'a@b.c', subject: 's', message: 'm' });

    const byMod = await request(app)
      .post(`/api/v1/groups/${chat}/pr-requests/${created.body.id}/accept`)
      .set('Authorization', `Bearer ${mod.accessToken}`);
    expect(byMod.status).toBe(200);
    expect(byMod.body.status).toBe('accepted');

    const other = await createMediaGroup(owner.accessToken, 'Other media');
    const cross = await request(app)
      .post(`/api/v1/groups/${other}/pr-requests/${created.body.id}/accept`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(cross.status).toBe(404);
  });
});
