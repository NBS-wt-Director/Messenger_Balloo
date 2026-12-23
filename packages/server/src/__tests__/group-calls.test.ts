// Тик. 1797603508 — серверная часть групповых звонков.
//
// Решения владельца 19.12.2026 (ОТВЕТЫ §8):
//   37.2 — по умолчанию звонок начинают owner/админы; в настройках — любой участник;
//   37.3 — по умолчанию инициатор + админы; настройки self_only / all;
//   37.4 — своя схема прав звонка (не chat_admin_permissions);
//   37.5 — до MVP2 лимит 30 участников бесплатно;
//   37.6 — отключить микрофон участника может инициатор или админ.
//
// Проверяется через реальное приложение (supertest) и тестовую БД.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser, type TestUser } from './helpers';

const prisma = new PrismaClient();

async function createGroup(ownerToken: string, name: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${ownerToken}`)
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

const setCallSettings = (chatId: string, whoCanStartCall: string, callVisibility: string) =>
  prisma.chatSettings.upsert({
    where: { chatId },
    create: { chatId, whoCanStartCall, callVisibility },
    update: { whoCanStartCall, callVisibility },
  });

const startCall = (token: string, chatId: string, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/calls/group')
    .set('Authorization', `Bearer ${token}`)
    .send({ chatId, type: 'audio', ...extra });

describe('Групповые звонки — серверная сигнализация (тик. 1797603508)', () => {
  const cleanupUsers: string[] = [];
  const cleanupChats: string[] = [];

  const newUser = async (): Promise<TestUser> => {
    const u = await registerTestUser();
    cleanupUsers.push(u.id);
    return u;
  };

  const newGroup = async (owner: TestUser, members: TestUser[]): Promise<string> => {
    const chatId = await createGroup(owner.accessToken, `GC-${Date.now()}`);
    cleanupChats.push(chatId);
    for (const m of members) await addMember(owner.accessToken, chatId, m.id);
    return chatId;
  };

  afterAll(async () => {
    if (cleanupChats.length) {
      await prisma.call.deleteMany({ where: { chatId: { in: cleanupChats } } });
      await prisma.chat.deleteMany({ where: { id: { in: cleanupChats } } });
    }
    if (cleanupUsers.length) {
      await prisma.user.deleteMany({ where: { id: { in: cleanupUsers } } });
    }
    await prisma.$disconnect();
  });

  it('37.2: по умолчанию звонок начинает owner/админ, обычный участник — 403', async () => {
    const owner = await newUser();
    const member = await newUser();
    const chatId = await newGroup(owner, [member]);

    const ownerRes = await startCall(owner.accessToken, chatId);
    expect(ownerRes.status).toBe(201);
    expect(ownerRes.body.call.id).toBeTruthy();
    expect(ownerRes.body.call.initiatorId).toBe(owner.id);
    expect(ownerRes.body.call.status).toBe('ongoing');

    // В чате уже идёт звонок → повторный запуск обычным участником сначала
    // упирается в право (37.2), а не в активный звонок.
    const memberRes = await startCall(member.accessToken, chatId);
    expect(memberRes.status).toBe(403);
    expect(memberRes.body.code).toBe('CALL_START_FORBIDDEN');
  });

  it('37.2: настройка whoCanStartCall=all разрешает начинать любому участнику', async () => {
    const owner = await newUser();
    const member = await newUser();
    const chatId = await newGroup(owner, [member]);
    await setCallSettings(chatId, 'all', 'initiator_admins');

    const res = await startCall(member.accessToken, chatId);
    expect(res.status).toBe(201);
    expect(res.body.call.initiatorId).toBe(member.id);
  });

  it('37.6: активный звонок — 409 GROUP_CALL_ACTIVE с callId; replaceActive завершает текущий', async () => {
    const owner = await newUser();
    const chatId = await newGroup(owner, []);

    const first = await startCall(owner.accessToken, chatId);
    expect(first.status).toBe(201);

    const conflict = await startCall(owner.accessToken, chatId);
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('GROUP_CALL_ACTIVE');
    expect(conflict.body.callId).toBe(first.body.call.id);

    const replaced = await startCall(owner.accessToken, chatId, { replaceActive: true });
    expect(replaced.status).toBe(201);
    expect(replaced.body.call.id).not.toBe(first.body.call.id);

    const oldCall = await prisma.call.findUnique({ where: { id: first.body.call.id } });
    expect(oldCall?.status).toBe('ended');
  });

  it('37.3: по умолчанию в звонок входят инициатор и админы, обычный участник — 403', async () => {
    const owner = await newUser();
    const admin = await newUser();
    const member = await newUser();
    const chatId = await newGroup(owner, [admin, member]);

    // admin — роль admin в чате
    await prisma.userChat.update({
      where: { userId_chatId: { userId: admin.id, chatId } },
      data: { role: 'admin' },
    });

    const start = await startCall(owner.accessToken, chatId);
    expect(start.status).toBe(201);
    const callId = start.body.call.id;

    const adminJoin = await request(app)
      .post(`/api/calls/group/${callId}/join`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(adminJoin.status).toBe(200);
    expect(adminJoin.body.call.participants.map((p: any) => p.userId)).toContain(admin.id);

    const memberJoin = await request(app)
      .post(`/api/calls/group/${callId}/join`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(memberJoin.status).toBe(403);
    expect(memberJoin.body.code).toBe('CALL_JOIN_FORBIDDEN');
  });

  it('37.3: настройка callVisibility=all пускает обычного участника; self_only — только инициатора', async () => {
    const owner = await newUser();
    const member = await newUser();
    const chatId = await newGroup(owner, [member]);
    await setCallSettings(chatId, 'admins', 'all');

    const start = await startCall(owner.accessToken, chatId);
    const callId = start.body.call.id;

    const memberJoin = await request(app)
      .post(`/api/calls/group/${callId}/join`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(memberJoin.status).toBe(200);
    expect(memberJoin.body.call.participants).toHaveLength(2);

    // self_only: даже админ (не инициатор) войти не может
    const admin = await newUser();
    await addMember(owner.accessToken, chatId, admin.id);
    await prisma.userChat.update({
      where: { userId_chatId: { userId: admin.id, chatId } },
      data: { role: 'admin' },
    });
    await setCallSettings(chatId, 'admins', 'self_only');

    const adminJoin = await request(app)
      .post(`/api/calls/group/${callId}/join`)
      .set('Authorization', `Bearer ${admin.accessToken}`);
    expect(adminJoin.status).toBe(403);
    expect(adminJoin.body.code).toBe('CALL_JOIN_FORBIDDEN');
  });

  it('37.5: лимит 30 участников — 31-й получает 409 GROUP_CALL_FULL', async () => {
    const owner = await newUser();
    const chatId = await newGroup(owner, []);
    await setCallSettings(chatId, 'admins', 'all');

    const start = await startCall(owner.accessToken, chatId);
    const callId = start.body.call.id;

    // 29 «участников» напрямую в БД (не тратим регистрацию) — итого 30 с owner.
    const now = BigInt(Math.floor(Date.now() / 1000));
    const extraUsers: string[] = [];
    for (let i = 0; i < 29; i++) {
      const u = await prisma.user.create({
        data: {
          email: `gc-limit-${Date.now()}-${i}@test.balloo.ru`,
          username: `gc_limit_${Date.now()}_${i}`,
          passwordHash: 'x',
          createdAt: now,
          updatedAt: now,
        },
        select: { id: true },
      });
      extraUsers.push(u.id);
      await prisma.userChat.create({
        data: { userId: u.id, chatId, role: 'member', joinedAt: now },
      });
      await prisma.callParticipant.create({
        data: { callId, userId: u.id, joinedAt: now },
      });
    }

    // 31-й — участник чата, но не в звонке
    const late = await newUser();
    await addMember(owner.accessToken, chatId, late.id);

    const lateJoin = await request(app)
      .post(`/api/calls/group/${callId}/join`)
      .set('Authorization', `Bearer ${late.accessToken}`);
    expect(lateJoin.status).toBe(409);
    expect(lateJoin.body.code).toBe('GROUP_CALL_FULL');

    // Чистим созданных напрямую пользователей (каскад снимет и call_participants).
    await prisma.callParticipant.deleteMany({ where: { userId: { in: extraUsers } } });
    await prisma.userChat.deleteMany({ where: { userId: { in: extraUsers } } });
    await prisma.user.deleteMany({ where: { id: { in: extraUsers } } });
  });

  it('37.6: отключить микрофон участника может инициатор/админ, обычный участник — 403', async () => {
    const owner = await newUser();
    const member = await newUser();
    const chatId = await newGroup(owner, [member]);
    await setCallSettings(chatId, 'admins', 'all');

    const start = await startCall(owner.accessToken, chatId);
    const callId = start.body.call.id;

    await request(app)
      .post(`/api/calls/group/${callId}/join`)
      .set('Authorization', `Bearer ${member.accessToken}`);

    const byMember = await request(app)
      .post(`/api/calls/group/${callId}/participants/${owner.id}/mute`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ muted: true });
    expect(byMember.status).toBe(403);
    expect(byMember.body.code).toBe('CALL_MANAGE_FORBIDDEN');

    const byOwner = await request(app)
      .post(`/api/calls/group/${callId}/participants/${member.id}/mute`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ muted: true });
    expect(byOwner.status).toBe(200);
    const mutedRow = byOwner.body.call.participants.find((p: any) => p.userId === member.id);
    expect(mutedRow.isMuted).toBe(true);
  });

  it('выход последнего участника завершает звонок (status=ended)', async () => {
    const owner = await newUser();
    const chatId = await newGroup(owner, []);

    const start = await startCall(owner.accessToken, chatId);
    const callId = start.body.call.id;

    const leave = await request(app)
      .post(`/api/calls/group/${callId}/leave`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(leave.status).toBe(200);
    expect(leave.body.call.status).toBe('ended');

    const row = await prisma.callParticipant.findFirst({ where: { callId, userId: owner.id } });
    expect(row?.leftAt).toBeTruthy();
  });

  it('GET active: возвращает активный звонок чата, после завершения — null', async () => {
    const owner = await newUser();
    const chatId = await newGroup(owner, []);

    const start = await startCall(owner.accessToken, chatId);
    const active = await request(app)
      .get(`/api/calls/group/active/${chatId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(active.status).toBe(200);
    expect(active.body.call.id).toBe(start.body.call.id);

    // несуществующий чат — пустой ответ, не 500
    const missing = await request(app)
      .get('/api/calls/group/active/no-such-chat')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(missing.status).toBe(200);
    expect(missing.body.call).toBeNull();

    // после завершения активного звонка нет
    await request(app)
      .post(`/api/calls/group/${start.body.call.id}/end`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    const after = await request(app)
      .get(`/api/calls/group/active/${chatId}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(after.body.call).toBeNull();
  });

  it('37.2/37.3: настройка звонка переключается через PATCH /api/chats/:id/settings', async () => {
    const owner = await newUser();
    const member = await newUser();
    const chatId = await newGroup(owner, [member]);

    const defaults = await request(app)
      .get(`/api/chats/${chatId}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(defaults.status).toBe(200);
    expect(defaults.body.settings.whoCanStartCall).toBe('admins');
    expect(defaults.body.settings.callVisibility).toBe('initiator_admins');

    const patch = await request(app)
      .patch(`/api/chats/${chatId}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { whoCanStartCall: 'all', callVisibility: 'all' } });
    expect(patch.status).toBe(200);
    expect(patch.body.settings.whoCanStartCall).toBe('all');
    expect(patch.body.settings.callVisibility).toBe('all');

    // После переключения обычный участник может начинать звонок.
    const start = await startCall(member.accessToken, chatId);
    expect(start.status).toBe(201);

    // Некорректное значение отклоняется.
    const bad = await request(app)
      .patch(`/api/chats/${chatId}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { whoCanStartCall: 'nobody' } });
    expect(bad.status).toBe(400);
  });
});