// Тик. 1798055407 — голосовые каналы группы (MVP1).
// Решения владельца 24.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §33, В-1…В-5):
//  - В-1 лимит = min(300, размер группы);
//  - В-2 один канал «Общий» (POST создания → 501);
//  - В-3 создание/удаление — owner/admin, модерация — owner/admin/moderator;
//  - В-4 микрофон запоминается, первый вход — выключен;
//  - В-5 «трибуна» (pin) — одна на канал.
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

async function getDefaultChannel(token: string, chatId: string): Promise<any> {
  const res = await request(app)
    .get(`/api/v1/groups/${chatId}/voice-channels`)
    .set('Authorization', `Bearer ${token}`);
  expect(res.status).toBe(200);
  expect(res.body.length).toBeGreaterThanOrEqual(1);
  return res.body[0];
}

describe('Голосовые каналы группы (тик. 1798055407)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('presence: канал «Общий», вход/выход двух участников, микрофон запоминается (В-4)', async () => {
    const owner = await registerTestUser();
    const member = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Voice presence');
    await addMember(owner.accessToken, chat, member.id);

    // В-2: в MVP1 один канал «Общий» (создаётся лениво), лимит = min(300, 2) = 2 (В-1).
    const channel = await getDefaultChannel(owner.accessToken, chat);
    expect(channel.name).toBe('Общий');
    expect(channel.isDefault).toBe(true);
    expect(channel.limit).toBe(2);
    expect(channel.activeCount).toBe(0);

    // Первый вход: микрофон выключен (В-4).
    const joinOwner = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/join`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(joinOwner.status).toBe(200);
    expect(joinOwner.body.members).toHaveLength(1);
    expect(joinOwner.body.members[0].micMuted).toBe(true);

    // Второй участник входит — оба видят друг друга.
    const joinMember = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/join`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(joinMember.status).toBe(200);
    expect(joinMember.body.activeCount).toBe(2);

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/voice-channels`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(list.body[0].members.map((m: any) => m.userId).sort()).toEqual(
      [owner.id, member.id].sort()
    );

    // Участник включает микрофон → выбор сохраняется после выхода и повторного входа.
    const micOn = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/mic`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ micMuted: false });
    expect(micOn.status).toBe(200);
    expect(micOn.body.members.find((m: any) => m.userId === member.id).micMuted).toBe(false);

    const leave = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/leave`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(leave.status).toBe(200);
    expect(leave.body.activeCount).toBe(1);

    const rejoin = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/join`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(rejoin.status).toBe(200);
    expect(rejoin.body.members.find((m: any) => m.userId === member.id).micMuted).toBe(false);

    // Не участник группы — 403.
    const outsider = await registerTestUser();
    const denied = await request(app)
      .get(`/api/v1/groups/${chat}/voice-channels`)
      .set('Authorization', `Bearer ${outsider.accessToken}`);
    expect(denied.status).toBe(403);
  });

  it('права: модератор модерирует (mute/pin/kick), участник — 403; создание — 501 (В-2/В-3/В-5)', async () => {
    const owner = await registerTestUser();
    const member = await registerTestUser();
    const moderator = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Voice rights');
    await addMember(owner.accessToken, chat, member.id);
    await addMember(owner.accessToken, chat, moderator.id);
    await setRole(owner.accessToken, chat, moderator.id, 'moderator');

    const channel = await getDefaultChannel(owner.accessToken, chat);

    // В-2: создание дополнительного канала — 501.
    const create = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Второй' });
    expect(create.status).toBe(501);
    expect(create.body.code).toBe('VOICE_CHANNELS_V2');

    // Входим: member и owner.
    await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/join`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/join`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    // Участник не может модерировать.
    const memberMute = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/mute/${owner.id}`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ micMuted: true });
    expect(memberMute.status).toBe(403);

    // Модератор выключает микрофон участнику.
    const modMute = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/mute/${member.id}`)
      .set('Authorization', `Bearer ${moderator.accessToken}`)
      .send({ micMuted: true });
    expect(modMute.status).toBe(200);
    expect(modMute.body.members.find((m: any) => m.userId === member.id).micMuted).toBe(true);

    // В-5: «трибуна» — одна на канал (предыдущая снимается).
    const pinMember = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/pin/${member.id}`)
      .set('Authorization', `Bearer ${moderator.accessToken}`);
    expect(pinMember.status).toBe(200);
    expect(pinMember.body.members.find((m: any) => m.userId === member.id).pinned).toBe(true);

    const pinOwner = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/pin/${owner.id}`)
      .set('Authorization', `Bearer ${moderator.accessToken}`);
    expect(pinOwner.status).toBe(200);
    expect(pinOwner.body.members.find((m: any) => m.userId === member.id).pinned).toBe(false);
    expect(pinOwner.body.members.find((m: any) => m.userId === owner.id).pinned).toBe(true);

    const unpin = await request(app)
      .delete(`/api/v1/groups/${chat}/voice-channels/${channel.id}/pin/${owner.id}`)
      .set('Authorization', `Bearer ${moderator.accessToken}`);
    expect(unpin.status).toBe(200);
    expect(unpin.body.members.find((m: any) => m.userId === owner.id).pinned).toBe(false);

    // Выгон модератором.
    const kick = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/kick/${member.id}`)
      .set('Authorization', `Bearer ${moderator.accessToken}`);
    expect(kick.status).toBe(200);
    expect(kick.body.members.map((m: any) => m.userId)).toEqual([owner.id]);

    // Переименование: участник — 403, owner — 200.
    const renameForbidden = await request(app)
      .patch(`/api/v1/groups/${chat}/voice-channels/${channel.id}`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ name: 'Новое имя' });
    expect(renameForbidden.status).toBe(403);

    const renamed = await request(app)
      .patch(`/api/v1/groups/${chat}/voice-channels/${channel.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Голосовая' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe('Голосовая');

    const emptyName = await request(app)
      .patch(`/api/v1/groups/${chat}/voice-channels/${channel.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: '   ' });
    expect(emptyName.status).toBe(400);
  });

  it('лимит (В-1): при 300 активных и группе > 300 вход → 409 VOICE_CHANNEL_FULL', async () => {
    const owner = await registerTestUser();
    const member = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Voice limit');
    await addMember(owner.accessToken, chat, member.id);

    const channel = await getDefaultChannel(owner.accessToken, chat);

    // Добираем 300 фиктивных участников напрямую в БД (memberCount = 302 → предел 300).
    const suffix = `${Date.now()}_${process.pid}`;
    await prisma.user.createMany({
      data: Array.from({ length: 300 }, (_, i) => ({
        username: `voice_limit_${suffix}_${i}`,
        email: `voice_limit_${suffix}_${i}@test.balloo.ru`,
      })),
      skipDuplicates: true,
    });
    const fakeUsers = await prisma.user.findMany({
      where: { username: { startsWith: `voice_limit_${suffix}_` } },
      select: { id: true },
    });
    await prisma.userChat.createMany({
      data: fakeUsers.map((u) => ({ userId: u.id, chatId: chat, role: 'member' })),
      skipDuplicates: true,
    });
    await prisma.voicePresence.createMany({
      data: fakeUsers.map((u) => ({
        channelId: channel.id,
        userId: u.id,
        micMuted: true,
        joinedAt: BigInt(Math.floor(Date.now() / 1000)),
      })),
      skipDuplicates: true,
    });

    const list = await request(app)
      .get(`/api/v1/groups/${chat}/voice-channels`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(list.body[0].limit).toBe(300);
    expect(list.body[0].activeCount).toBe(300);

    const full = await request(app)
      .post(`/api/v1/groups/${chat}/voice-channels/${channel.id}/join`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(full.status).toBe(409);
    expect(full.body.code).toBe('VOICE_CHANNEL_FULL');
  });
});
