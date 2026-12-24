// Тик. 1798055900 — «Инагент»: локализация группы (решение владельца
// 23.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31 п.9). Макет: mockups/balloo-su/group-settings.html,
// Tab 4 «СМИ» → «🌍 Локализация — Инагент».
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

async function addMember(ownerToken: string, chatId: string, memberId: string): Promise<void> {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
}

describe('«Инагент»: локализация группы (тик. 1798055900)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('PUT отметок: upsert, уникальность, повторный вызов не дублирует', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Localization');

    const first = await request(app)
      .put(`/api/v1/groups/${chat}/localizations`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ countries: [{ country: 'ru', isForeignAgent: true }, { country: 'lt', isForeignAgent: true }] });
    expect(first.status).toBe(200);
    expect(first.body).toHaveLength(2);

    const second = await request(app)
      .put(`/api/v1/groups/${chat}/localizations`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ countries: [{ country: 'ru', isForeignAgent: false }] });
    expect(second.status).toBe(200);

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/localizations`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(2);
    const ru = list.body.find((x: any) => x.country === 'ru');
    expect(ru.isForeignAgent).toBe(false);
  });

  it('права: рядовой участник читает, но не правит; чужой — 403', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Localization rights');
    const member = await registerTestUser();
    const outsider = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const asMember = await request(app)
      .get(`/api/v1/groups/${chat}/localizations`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(asMember.status).toBe(200);

    const memberPut = await request(app)
      .put(`/api/v1/groups/${chat}/localizations`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ countries: [{ country: 'ru', isForeignAgent: true }] });
    expect(memberPut.status).toBe(403);

    const outsiderGet = await request(app)
      .get(`/api/v1/groups/${chat}/localizations`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(outsiderGet.status).toBe(403);
  });

  it('публичная заявка на локализацию: 201, валидация, 404', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Localization request');

    const created = await request(app)
      .post(`/api/groups/${chat}/localization-requests`)
      .send({ country: 'ee', contact: 'agent@example.com', message: 'Просим локализацию' });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('pending');
    expect(created.body.country).toBe('ee');

    const badCountry = await request(app)
      .post(`/api/groups/${chat}/localization-requests`)
      .send({ country: 'xx', contact: 'a@b.c', message: 'm' });
    expect(badCountry.status).toBe(400);

    const noContact = await request(app)
      .post(`/api/groups/${chat}/localization-requests`)
      .send({ country: 'ru', contact: '', message: 'm' });
    expect(noContact.status).toBe(400);

    const notFound = await request(app)
      .post('/api/groups/000000000000000000000000/localization-requests')
      .send({ country: 'ru', contact: 'a@b.c', message: 'm' });
    expect(notFound.status).toBe(404);
  });
});
