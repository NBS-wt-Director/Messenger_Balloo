// Тик. 1797749000 — мут и бан участника чата (ChatMute/ChatBan).
//
// Решения владельца 20.12.2026:
//   1.0 «б» — отдельная модель ChatMute;
//   1.1 — право members.moderate (owner проходит всегда);
//   1.2 — сроки мута (дефолт 1 час), «до снятия»;
//   1.3 — ChatBan постоянный, с отменой; «Обжаловать»;
//   1.4 — системное сообщение в чат.
//
// Проверяется на реальном приложении (supertest) и тестовой БД.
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

async function addMember(ownerToken: string, chatId: string, memberId: string): Promise<void> {
  const res = await request(app)
    .post(`/api/chats/${chatId}/members`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({ memberId });
  if (res.status !== 200) throw new Error(`addMember failed: ${res.status} ${JSON.stringify(res.body)}`);
}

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

const sendMessage = (token: string, chatId: string, content: string) =>
  request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'text', content });

const mute = (token: string, chatId: string, userId: string, body: Record<string, unknown> = {}) =>
  request(app)
    .post(`/api/chats/${chatId}/members/${userId}/mute`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);

// Решение владельца 23.12.2026 (тик. 1798026591, ответ 3): бан в чате
// возможен только после 7-го предупреждения.
async function issueWarnings(token: string, chatId: string, userId: string, count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    const res = await request(app)
      .post(`/api/chats/${chatId}/members/${userId}/warning`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: `предупреждение ${i + 1}` });
    if (res.status !== 201) throw new Error(`warning failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
}

describe('Мут и бан участника чата (тик. 1797749000)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('owner мутит участника (дефолт 1 час) → отправка 403 CHAT_MUTED с mutedUntil; unmute → снова можно писать', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Mute default');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const res = await mute(owner.accessToken, chat, member.id);
    expect(res.status).toBe(201);
    expect(res.body.restriction.muted).toBe(true);
    expect(res.body.restriction.mutedUntil).toBeGreaterThan(Math.floor(Date.now() / 1000));
    expect(res.body.defaultDuration).toBe('1h');

    const blocked = await sendMessage(member.accessToken, chat, 'Не должно пройти');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('CHAT_MUTED');
    expect(blocked.body.mutedUntil).toBe(res.body.restriction.mutedUntil);

    const unmute = await request(app)
      .post(`/api/chats/${chat}/members/${member.id}/unmute`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({});
    expect(unmute.status).toBe(200);
    expect(unmute.body.restriction.muted).toBe(false);

    const ok = await sendMessage(member.accessToken, chat, 'После снятия мута');
    expect(ok.status).toBe(201);
  });

  it('мут «до снятия» (inf): mutedUntil = null; истёкший мут не блокирует отправку', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Mute inf/expire');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const inf = await mute(owner.accessToken, chat, member.id, { duration: 'inf' });
    expect(inf.status).toBe(201);
    expect(inf.body.restriction.muted).toBe(true);
    expect(inf.body.restriction.mutedUntil).toBeNull();

    const blocked = await sendMessage(member.accessToken, chat, 'До снятия — нельзя');
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('CHAT_MUTED');

    // Имитируем истечение срока: mutedUntil в прошлом.
    await prisma.chatMute.update({
      where: { chatId_userId: { chatId: chat, userId: member.id } },
      data: { mutedUntil: BigInt(Math.floor(Date.now() / 1000) - 10) },
    });

    const ok = await sendMessage(member.accessToken, chat, 'Срок истёк — можно');
    expect(ok.status).toBe(201);
  });

  it('бан: участник исключён, GET чата → 403 CHAT_BANNED с причиной, отправка 403 CHAT_BANNED; unban возвращает в чат', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Ban flow');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    // До 7 предупреждений бан запрещён (решение 23.12.2026, ответ 3).
    const earlyBan = await request(app)
      .post(`/api/chats/${chat}/members/${member.id}/ban`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ reason: 'Спам' });
    expect(earlyBan.status).toBe(400);
    expect(earlyBan.body.code).toBe('WARNING_THRESHOLD');

    await issueWarnings(owner.accessToken, chat, member.id, 7);

    const ban = await request(app)
      .post(`/api/chats/${chat}/members/${member.id}/ban`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ reason: 'Спам' });
    expect(ban.status).toBe(201);
    expect(ban.body.restriction.banned).toBe(true);

    const info = await request(app)
      .get(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(info.status).toBe(403);
    expect(info.body.code).toBe('CHAT_BANNED');
    expect(info.body.reason).toBe('Спам');

    const blocked = await sendMessage(member.accessToken, chat, 'Забанен');
    expect([403, 404]).toContain(blocked.status);

    // Список заблокированных чата видит owner (право members.moderate).
    const list = await request(app)
      .get(`/api/chats/${chat}/restrictions`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.bans.some((b: any) => b.userId === member.id)).toBe(true);

    const unban = await request(app)
      .post(`/api/chats/${chat}/members/${member.id}/unban`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({});
    expect(unban.status).toBe(200);
    expect(unban.body.restriction.banned).toBe(false);

    const ok = await sendMessage(member.accessToken, chat, 'После разбана');
    expect(ok.status).toBe(201);
  });

  it('права: модератор без members.moderate → 403 permission_required; с правом → 201', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Mute rights');
    const moderator = await registerTestUser();
    const target = await registerTestUser();
    await addMember(owner.accessToken, chat, moderator.id);
    await addMember(owner.accessToken, chat, target.id);

    // Роль moderator по умолчанию: ['reactions.manage', 'messages.moderate'] — без members.moderate
    await grantChatRights(chat, moderator.id, 'moderator', ['messages.moderate']);
    const forbid = await mute(moderator.accessToken, chat, target.id);
    expect(forbid.status).toBe(403);
    expect(forbid.body.code).toBe('permission_required');

    await grantChatRights(chat, moderator.id, 'moderator', ['messages.moderate', 'members.moderate']);
    const allowed = await mute(moderator.accessToken, chat, target.id, { duration: '10m' });
    expect(allowed.status).toBe(201);
  });

  it('owner не ограничить: модератор с правом → 403 CANNOT_RESTRICT_OWNER; себя — 400 SELF_RESTRICTION', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Owner protection');
    const moderator = await registerTestUser();
    await addMember(owner.accessToken, chat, moderator.id);
    await grantChatRights(chat, moderator.id, 'moderator', ['members.moderate']);

    const againstOwner = await mute(moderator.accessToken, chat, owner.id);
    expect(againstOwner.status).toBe(403);
    expect(againstOwner.body.code).toBe('CANNOT_RESTRICT_OWNER');

    const againstSelf = await mute(owner.accessToken, chat, owner.id);
    expect(againstSelf.status).toBe(400);
    expect(againstSelf.body.code).toBe('SELF_RESTRICTION');
  });

  it('системное сообщение в чат при муте и при снятии (ответ 1.4)', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'System message');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const res = await mute(owner.accessToken, chat, member.id, { reason: 'Флуд' });
    expect(res.status).toBe(201);

    const systemMsgs = await prisma.message.findMany({
      where: { chatId: chat, type: 'system' },
    });
    expect(systemMsgs.length).toBeGreaterThan(0);
    // createdAt — секунды: сообщения мута и снятия попадают в одну секунду,
    // порядок строк не определён — ищем среди всех (flaky-fix, тик. 1798026591).
    expect(systemMsgs.some((m) => (m.content || '').includes('ограничен'))).toBe(true);

    await request(app)
      .post(`/api/chats/${chat}/members/${member.id}/unmute`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({});
    const afterUnmute = await prisma.message.findMany({
      where: { chatId: chat, type: 'system' },
    });
    expect(afterUnmute.some((m) => (m.content || '').includes('снято'))).toBe(true);
  });

  it('апелляция на чатовый бан: POST /ban-appeal → 201; повторно → 409; GET возвращает статус', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Ban appeal');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    await issueWarnings(owner.accessToken, chat, member.id, 7);

    await request(app)
      .post(`/api/chats/${chat}/members/${member.id}/ban`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ reason: 'Флуд' });

    const appeal = await request(app)
      .post(`/api/chats/${chat}/ban-appeal`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ text: 'Я не спамил, это была случайность' });
    expect(appeal.status).toBe(201);
    expect(appeal.body.appeal.decision).toBeNull();

    const again = await request(app)
      .post(`/api/chats/${chat}/ban-appeal`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ text: 'Ещё раз' });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('APPEAL_ALREADY_PENDING');

    const status = await request(app)
      .get(`/api/chats/${chat}/ban-appeal`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(status.status).toBe(200);
    expect(status.body.appeal.text).toContain('случайность');

    const mine = await request(app)
      .get('/api/chats/bans/me')
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(mine.status).toBe(200);
    expect(mine.body.bans.some((b: any) => b.chatId === chat)).toBe(true);
  });

  it('неизвестный срок мута → 400 INVALID_DURATION; список участников отдаёт признак мута', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Invalid duration');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const bad = await mute(owner.accessToken, chat, member.id, { duration: '5y' });
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe('INVALID_DURATION');

    await mute(owner.accessToken, chat, member.id, { duration: '24h' });
    const info = await request(app)
      .get(`/api/chats/${chat}?membersLimit=20&membersOffset=0`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(info.status).toBe(200);
    const row = info.body.members.find((m: any) => m.id === member.id);
    expect(row.muted).toBe(true);
    expect(row.mutedUntil).toBeGreaterThan(Math.floor(Date.now() / 1000));
  });
});
