// Тик. 1797603513 — единая схема прав чата: все действия модерации в чате
// проходят через chat_admin_permissions (hasChatPermission), а не через грубый
// список ролей UserChat.role. Глобальный админ (admin_permissions) внутри чужого
// чата прав не имеет — он не участник (ответ 23.8 «в»).
//
// Критерии тикета: действие админа чата в своём чате — 200; в чужом чате — 403;
// глобальный админ в чужом чате без основания — 403.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser, generateToken } from './helpers';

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

/** Выдать роль + явную запись chat_admin_permissions (тик. 1797603513). */
async function grantChatRights(chatId: string, userId: string, role: string, permissions: string[]) {
  await prisma.userChat.update({
    where: { userId_chatId: { userId, chatId } },
    data: { role },
  });
  await prisma.chatAdminPermission.upsert({
    where: { chatId_userId: { chatId, userId } },
    create: { chatId, userId, role, permissions },
    update: { role, permissions },
  });
}

async function sendMessage(token: string, chatId: string, content: string): Promise<string> {
  const res = await request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'text', content });
  if (!res.body.id) throw new Error(`message create failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.id;
}

/** Глобальный админ (role в JWT) — не участник чатов. */
const createGlobalAdmin = async () => {
  const user = await registerTestUser();
  return { ...user, accessToken: generateToken(user.id, user.email, user.username, 'admin') };
};

describe('Единый guard chat_admin_permissions (тик. 1797603513)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('админ чата со settings.manage: PUT /:id (название) → 200; PATCH /:id/settings → 200', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Guard settings');
    const admin = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, admin.id);
    await grantChatRights(chat, admin.id, 'admin', ['settings.manage', 'members.manage', 'roles.manage', 'messages.moderate']);

    const byAdmin = await request(app)
      .put(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Переименован админом' });
    expect(byAdmin.status).toBe(200);

    const bySettings = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ settings: { allowForward: false } });
    expect(bySettings.status).toBe(200);
  });

  it('админ чата без settings.manage (явная запись прав): PUT /:id → 403', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Guard granular');
    const admin = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, admin.id);
    // Роль admin, но явная запись прав БЕЗ settings.manage — granular-решение
    // owner важнее дефолтного набора роли.
    await grantChatRights(chat, admin.id, 'admin', ['messages.moderate']);

    const res = await request(app)
      .put(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ name: 'Нельзя' });
    expect(res.status).toBe(403);
  });

  it('модератор с messages.moderate: удаление чужого сообщения → 403 (только автор/owner/admin), закреп → 200; addMember → 403', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Guard moderator');
    const author = await registerTestUser();
    const mod = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, author.id);
    await addMemberViaApi(owner.accessToken, chat, mod.id);
    await grantChatRights(chat, mod.id, 'moderator', ['messages.moderate']);

    const messageId = await sendMessage(author.accessToken, chat, 'Сообщение для модерации');

    const del = await request(app)
      .delete(`/api/messages/${messageId}`)
      .set('Authorization', `Bearer ${mod.accessToken}`);
    // Тик. 1798401124 (модель А, вопрос 24, решение владельца 28.12.2026):
    // скрывать/восстанавливать сообщения и видеть оригинал удалённого может
    // только автор, owner чата и admin — модератор удаления лишён (прежде
    // здесь был 200 по широкому messages.moderate-guard).
    expect(del.status).toBe(403);

    const messageId2 = await sendMessage(author.accessToken, chat, 'Второе сообщение');
    const pin = await request(app)
      .post(`/api/messages/${messageId2}/pin`)
      .set('Authorization', `Bearer ${mod.accessToken}`);
    expect(pin.status).toBe(200);

    // members.manage нет — добавить участника модератор не может
    const newcomer = await registerTestUser();
    const add = await request(app)
      .post(`/api/chats/${chat}/members`)
      .set('Authorization', `Bearer ${mod.accessToken}`)
      .send({ memberId: newcomer.id });
    expect(add.status).toBe(403);
  });

  it('рядовой участник: чужое сообщение не удалить, настройки не менять → 403', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Guard member');
    const author = await registerTestUser();
    const member = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, author.id);
    await addMemberViaApi(owner.accessToken, chat, member.id);

    const messageId = await sendMessage(author.accessToken, chat, 'Чужое сообщение');
    const del = await request(app)
      .delete(`/api/messages/${messageId}`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(del.status).toBe(403);

    const settings = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ settings: { allowForward: false } });
    expect(settings.status).toBe(403);
  });

  it('глобальный админ (admin_permissions) в чужом чате без основания → 403', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Guard global admin');
    const globalAdmin = await createGlobalAdmin();

    // Не участник: rename чужого чата запрещён (глобальный админ — только
    // чтение по жалобе, ответ 23.8 «в»; запись — через админ-эндпоинты).
    const rename = await request(app)
      .put(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${globalAdmin.accessToken}`)
      .send({ name: 'Взлом глобальным админом' });
    expect(rename.status).toBe(403);

    const settings = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${globalAdmin.accessToken}`)
      .send({ settings: { allowForward: false } });
    // Не-участник → «Чат не найден» → 404 (существующий контракт контроллера)
    expect([403, 404]).toContain(settings.status);
  });

  it('owner своего чата: все действия → 200 (регресс)', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Guard owner');
    const member = await registerTestUser();

    const rename = await request(app)
      .put(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Owner rename' });
    expect(rename.status).toBe(200);

    const add = await request(app)
      .post(`/api/chats/${chat}/members`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ memberId: member.id });
    expect(add.status).toBe(200);

    const settings = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { whoCanWrite: 'all' } });
    expect(settings.status).toBe(200);
  });

  it('смена роли участника: admin с roles.manage → 200; без rights → 403', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Guard roles');
    const admin = await registerTestUser();
    const target = await registerTestUser();
    await addMemberViaApi(owner.accessToken, chat, admin.id);
    await addMemberViaApi(owner.accessToken, chat, target.id);
    await grantChatRights(chat, admin.id, 'admin', ['roles.manage']);

    const promote = await request(app)
      .put(`/api/chats/${chat}/members/${target.id}/role`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ role: 'moderator' });
    expect(promote.status).toBe(200);

    // target теперь moderator без roles.manage — понизить никого не может
    await grantChatRights(chat, target.id, 'moderator', ['messages.moderate']);
    const forbid = await request(app)
      .put(`/api/chats/${chat}/members/${admin.id}/role`)
      .set('Authorization', `Bearer ${target.accessToken}`)
      .send({ role: 'member' });
    expect(forbid.status).toBe(403);
  });
});