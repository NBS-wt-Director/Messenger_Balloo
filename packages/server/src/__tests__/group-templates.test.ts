// Тик. 1798055600 — шаблоны сообщений группы (решение владельца 23.12.2026,
// РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31 п.9: «создаём API и таблицы»).
// Макет-источник: mockups/balloo-su/group-settings.html, Tab 3.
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

async function setRole(ownerToken: string, chatId: string, userId: string, role: string): Promise<void> {
  const res = await request(app)
    .put(`/api/chats/${chatId}/members/${userId}/role`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ role });
  if (res.status !== 200) throw new Error(`setRole failed: ${res.status} ${JSON.stringify(res.body)}`);
}

describe('Шаблоны сообщений группы (тик. 1798055600)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('CRUD: создание → список → обновление → удаление (канон /api/v1/groups/*)', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Templates CRUD');

    const created = await request(app)
      .post(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Приветствие', category: 'greeting', content: 'Добро пожаловать!' });
    expect(created.status).toBe(201);
    expect(created.body.category).toBe('greeting');
    expect(created.body.usageCount).toBe(0);

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);

    const updated = await request(app)
      .patch(`/api/v1/groups/${chat}/templates/${created.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ content: 'Добро пожаловать в группу!' });
    expect(updated.status).toBe(200);
    expect(updated.body.content).toBe('Добро пожаловать в группу!');

    const deleted = await request(app)
      .delete(`/api/v1/groups/${chat}/templates/${created.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(deleted.status).toBe(200);

    const afterDelete = await request(app)
      .get(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(afterDelete.body).toHaveLength(0);
  });

  it('права: участник не может создавать шаблон, модератор может', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Templates rights');
    const member = await registerTestUser();
    const moderator = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);
    await addMember(owner.accessToken, chat, moderator.id);
    await setRole(owner.accessToken, chat, moderator.id, 'moderator');

    const forbidden = await request(app)
      .post(`/api/chats/${chat}/templates`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ title: 'Свой шаблон', content: 'Текст' });
    expect(forbidden.status).toBe(403);

    const allowed = await request(app)
      .post(`/api/chats/${chat}/templates`)
      .set('Authorization', `Bearer ${moderator.accessToken}`)
      .send({ title: 'Шаблон модератора', content: 'Текст', category: 'info' });
    expect(allowed.status).toBe(201);

    // Не участник — 403 на список.
    const outsider = await registerTestUser();
    const notMember = await request(app)
      .get(`/api/chats/${chat}/templates`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(notMember.status).toBe(403);
  });

  it('использование: /use инкрементирует usageCount', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Templates usage');

    const created = await request(app)
      .post(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Правила', category: 'rules', content: '1. Уважайте участников' });
    expect(created.status).toBe(201);

    const used = await request(app)
      .post(`/api/v1/groups/${chat}/templates/${created.body.id}/use`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(used.status).toBe(200);
    expect(used.body.usageCount).toBe(1);

    const again = await request(app)
      .post(`/api/v1/groups/${chat}/templates/${created.body.id}/use`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(again.body.usageCount).toBe(2);
  });

  it('валидация: пустое название/текст → 400, неизвестная категория → custom', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Templates validation');

    const noTitle = await request(app)
      .post(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: '   ', content: 'Текст' });
    expect(noTitle.status).toBe(400);

    const noContent = await request(app)
      .post(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Без текста', content: '  ' });
    expect(noContent.status).toBe(400);

    const unknownCategory = await request(app)
      .post(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Длинный', category: 'whatever', content: 'Текст'.repeat(10) });
    expect(unknownCategory.status).toBe(201);
    expect(unknownCategory.body.category).toBe('custom');

    const tooLong = await request(app)
      .post(`/api/v1/groups/${chat}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Слишком длинный', content: 'x'.repeat(4001) });
    expect(tooLong.status).toBe(400);
  });

  it('чужой шаблон не обновляется и не удаляется (404)', async () => {
    const owner = await registerTestUser();
    const chatA = await createGroup(owner.accessToken, 'Templates A');
    const chatB = await createGroup(owner.accessToken, 'Templates B');

    const created = await request(app)
      .post(`/api/v1/groups/${chatA}/templates`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Шаблон A', content: 'Текст A' });
    expect(created.status).toBe(201);

    const crossUpdate = await request(app)
      .patch(`/api/v1/groups/${chatB}/templates/${created.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ content: 'Подмена' });
    expect(crossUpdate.status).toBe(404);

    const crossDelete = await request(app)
      .delete(`/api/v1/groups/${chatB}/templates/${created.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(crossDelete.status).toBe(404);
  });
});