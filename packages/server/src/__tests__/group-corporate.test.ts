// Тик. 1798055700 — корпоративные настройки группы (решение владельца
// 23.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31 п.9): офисы/расписание, витрина,
// админы чатов клиентов/сотрудников, заказ рекламы.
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

describe('Корпоративные настройки группы (тик. 1798055700)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('офисы: CRUD + расписание (канон /api/v1/groups/:id/offices)', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Corp offices');

    const created = await request(app)
      .post(`/api/v1/groups/${chat}/offices`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        name: 'Офис главный',
        address: 'Москва, ул. Ленина 10',
        scheduleWeekdays: '09:00-18:00',
        scheduleWeekend: 'выходной',
      });
    expect(created.status).toBe(201);
    expect(created.body.position).toBe(0);

    const second = await request(app)
      .post(`/api/v1/groups/${chat}/offices`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Офис второй', address: 'Москва, пр. Мира 25' });
    expect(second.body.position).toBe(1);

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/offices`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(2);

    const updated = await request(app)
      .patch(`/api/v1/groups/${chat}/offices/${created.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ scheduleWeekend: '10:00-14:00' });
    expect(updated.status).toBe(200);
    expect(updated.body.scheduleWeekend).toBe('10:00-14:00');

    const removed = await request(app)
      .delete(`/api/v1/groups/${chat}/offices/${second.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(removed.status).toBe(200);

    // Алиас из MD-макета: /schedule отдаёт те же офисы.
    const viaAlias = await request(app)
      .get(`/api/v1/groups/${chat}/schedule`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(viaAlias.status).toBe(200);
    expect(viaAlias.body).toHaveLength(1);
  });

  it('витрина: product/service, isActive, валидация', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Corp showcase');

    const product = await request(app)
      .post(`/api/v1/groups/${chat}/showcase`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Брендбук Balloo', type: 'product', description: 'Документ' });
    expect(product.status).toBe(201);
    expect(product.body.type).toBe('product');
    expect(product.body.isActive).toBe(true);

    const service = await request(app)
      .post(`/api/v1/groups/${chat}/showcase`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Консультация', type: 'service' });
    expect(service.body.type).toBe('service');

    const deactivated = await request(app)
      .patch(`/api/v1/groups/${chat}/showcase/${service.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ isActive: false });
    expect(deactivated.body.isActive).toBe(false);

    const noTitle = await request(app)
      .post(`/api/v1/groups/${chat}/showcase`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: '  ' });
    expect(noTitle.status).toBe(400);

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/showcase`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.body).toHaveLength(2);
  });

  it('права: участник не управляет корпоративными настройками, модератор — да', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Corp rights');
    const member = await registerTestUser();
    const moderator = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);
    await addMember(owner.accessToken, chat, moderator.id);
    await setRole(owner.accessToken, chat, moderator.id, 'moderator');

    const forbidden = await request(app)
      .post(`/api/v1/groups/${chat}/offices`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ name: 'Офис', address: 'Адрес' });
    expect(forbidden.status).toBe(403);

    const allowed = await request(app)
      .post(`/api/v1/groups/${chat}/offices`)
      .set('Authorization', `Bearer ${moderator.accessToken}`)
      .send({ name: 'Офис', address: 'Адрес' });
    expect(allowed.status).toBe(201);

    // Список доступен и участнику.
    const list = await request(app)
      .get(`/api/v1/groups/${chat}/offices`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(list.status).toBe(200);

    const outsider = await registerTestUser();
    const notMember = await request(app)
      .get(`/api/v1/groups/${chat}/showcase`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(notMember.status).toBe(403);
  });

  it('админы чатов: назначение/снятие, уникальность, kind client/employee', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Corp chat admins');
    const admin = await registerTestUser();
    const targetChat = await createGroup(owner.accessToken, 'Чат клиентов');
    await addMember(owner.accessToken, chat, admin.id);

    const added = await request(app)
      .patch(`/api/v1/groups/${chat}/client-chat-admins`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ targetChatId: targetChat, adminUserId: admin.id });
    expect(added.status).toBe(200);

    // Повторное назначение — идемпотентно (unique), дублей нет.
    const again = await request(app)
      .patch(`/api/v1/groups/${chat}/client-chat-admins`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ targetChatId: targetChat, adminUserId: admin.id });
    expect(again.status).toBe(200);

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/additional-chats`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].kind).toBe('client');

    const removed = await request(app)
      .patch(`/api/v1/groups/${chat}/client-chat-admins`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ targetChatId: targetChat, adminUserId: admin.id, action: 'remove' });
    expect(removed.status).toBe(200);

    // Чужой целевой чат → 404.
    const unknownChat = await request(app)
      .patch(`/api/v1/groups/${chat}/employee-chat-admins`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ targetChatId: 'no-such-chat', adminUserId: admin.id });
    expect(unknownChat.status).toBe(404);
  });

  it('реклама: заказ создаётся в pending, участник не заказывает', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Corp advertising');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const order = await request(app)
      .post(`/api/v1/groups/${chat}/advertising`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ advertiserContact: 'press@balloo.su', message: 'Размещение баннера' });
    expect(order.status).toBe(201);
    expect(order.body.status).toBe('pending');

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/advertising`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.body).toHaveLength(1);

    const forbidden = await request(app)
      .post(`/api/v1/groups/${chat}/advertising`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ advertiserContact: 'a@b.c', message: 'Текст' });
    expect(forbidden.status).toBe(403);

    const noContact = await request(app)
      .post(`/api/v1/groups/${chat}/advertising`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ message: 'Текст' });
    expect(noContact.status).toBe(400);
  });

  it('чужая позиция витрины не обновляется (404)', async () => {
    const owner = await registerTestUser();
    const chatA = await createGroup(owner.accessToken, 'Corp A');
    const chatB = await createGroup(owner.accessToken, 'Corp B');

    const created = await request(app)
      .post(`/api/v1/groups/${chatA}/showcase`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Товар A' });
    expect(created.status).toBe(201);

    const cross = await request(app)
      .patch(`/api/v1/groups/${chatB}/showcase/${created.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ title: 'Подмена' });
    expect(cross.status).toBe(404);
  });
});