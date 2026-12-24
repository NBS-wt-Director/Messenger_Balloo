// Тик. 1798026591 — решения владельца по группам от 23.12.2026:
//   3 — 6 ролей (author/reader), бан после 7 предупреждений;
//   4 — удаление только создателем и без других участников;
//   5 — заявки на вступление;
//   6 — ссылки-приглашения: 3 типа срока + slug;
//   10 — канон /api/v1/groups/* + WS group:*;
//   14 — правила до 5000 символов + факт ознакомления;
//   2 — предупреждение при > 10 000 участников.
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';
import { getGroupMemberWarning, GROUP_MEMBER_WARNING_THRESHOLD } from '../services/chatService';

// Решение 32.2: PDF-рендер проверяем без запуска Chromium — мокаем сервис.
jest.mock('../services/pdfExportService', () => ({
  renderHtmlToPdf: jest.fn(async () => Buffer.from('%PDF-1.4 test')),
  closePdfBrowser: jest.fn(async () => undefined),
}));

const prisma = new PrismaClient();

async function createGroup(accessToken: string, name: string, groupType?: string): Promise<string> {
  const res = await request(app)
    .post('/api/chats')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ type: 'group', name, ...(groupType ? { groupType } : {}) });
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

const sendMessage = (token: string, chatId: string, content: string) =>
  request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'text', content });

describe('Решения владельца по группам (тик. 1798026591)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('ответ 4: создатель не может удалить группу, пока в ней есть другие участники; без них — может', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Delete rules');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const blocked = await request(app)
      .delete(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(blocked.status).toBe(400);

    // Не создатель — тоже нельзя.
    const notOwner = await request(app)
      .delete(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(notOwner.status).toBe(403);

    // Убираем участника — теперь создатель может удалить.
    const removed = await request(app)
      .delete(`/api/chats/${chat}/members/${member.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(removed.status).toBe(200);

    const deleted = await request(app)
      .delete(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(deleted.status).toBe(200);
  });

  it('ответ 3: роль reader не может писать, автор (author) пишет при whoCanWrite=admin', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Roles 6');
    const reader = await registerTestUser();
    const author = await registerTestUser();
    await addMember(owner.accessToken, chat, reader.id);
    await addMember(owner.accessToken, chat, author.id);

    const setReader = await request(app)
      .put(`/api/chats/${chat}/members/${reader.id}/role`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ role: 'reader' });
    expect(setReader.status).toBe(200);

    const setAuthor = await request(app)
      .put(`/api/chats/${chat}/members/${author.id}/role`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ role: 'author' });
    expect(setAuthor.status).toBe(200);

    const readerPost = await sendMessage(reader.accessToken, chat, 'Я читатель');
    expect([400, 403]).toContain(readerPost.status);

    await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { whoCanWrite: 'admin' } });

    const authorPost = await sendMessage(author.accessToken, chat, 'Я автор');
    expect(authorPost.status).toBe(201);
  });

  it('ответ 5: заявка на вступление сохраняется, админ одобряет/отклоняет', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Join requests');
    const applicant = await registerTestUser();
    const rejected = await registerTestUser();

    await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { requiredApprove: true } });

    const created = await request(app)
      .post(`/api/chats/${chat}/join-request`)
      .set('Authorization', `Bearer ${applicant.accessToken}`)
      .send({ comment: 'Хочу в группу' });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('pending');

    const rejectedReq = await request(app)
      .post(`/api/chats/${chat}/join-request`)
      .set('Authorization', `Bearer ${rejected.accessToken}`)
      .send({});
    expect(rejectedReq.status).toBe(201);

    const list = await request(app)
      .get(`/api/chats/${chat}/join-requests`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.length).toBe(2);

    const approve = await request(app)
      .post(`/api/chats/${chat}/join-requests/${created.body.id}/approve`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(approve.status).toBe(200);
    expect(approve.body.status).toBe('approved');

    const memberInfo = await request(app)
      .get(`/api/chats/${chat}`)
      .set('Authorization', `Bearer ${applicant.accessToken}`);
    expect(memberInfo.status).toBe(200);

    const reject = await request(app)
      .post(`/api/chats/${chat}/join-requests/${rejectedReq.body.id}/reject`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ comment: 'Не подходит' });
    expect(reject.status).toBe(200);
    expect(reject.body.status).toBe('rejected');
  });

  it('ответ 14: правила до 5000 символов; факт ознакомления сохраняется', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Rules 5000');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    const tooLong = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { requireRules: true, rulesText: 'я'.repeat(5001) } });
    expect(tooLong.status).toBe(400);

    const ok = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { requireRules: true, rulesText: 'Правила группы' } });
    expect(ok.status).toBe(200);

    const accept = await request(app)
      .post(`/api/chats/${chat}/rules/accept`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(accept.status).toBe(200);
    expect(accept.body.accepted).toBe(true);

    const list = await request(app)
      .get(`/api/chats/${chat}/rules/acceptances`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(list.status).toBe(200);
    expect(list.body.some((r: any) => r.userId === member.id)).toBe(true);
  });

  it('ответ 6: ссылка-приглашение — 3 типа срока и slug', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Invite link');

    const timed = await request(app)
      .post(`/api/chats/${chat}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ttlType: 'timed', durationDays: 5 });
    expect(timed.status).toBe(201);
    expect(timed.body.ttlType).toBe('timed');
    expect(Number(timed.body.expiresAt)).toBeGreaterThan(Math.floor(Date.now() / 1000));

    const onetime = await request(app)
      .post(`/api/chats/${chat}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ttlType: 'onetime' });
    expect(onetime.status).toBe(201);
    expect(onetime.body.maxUses).toBe(1);

    const badDays = await request(app)
      .post(`/api/chats/${chat}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ttlType: 'timed', durationDays: 91 });
    expect(badDays.status).toBe(400);

    const slugValue = `mg-${Date.now()}`;
    const slug = await request(app)
      .post(`/api/chats/${chat}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ttlType: 'permanent', slug: slugValue });
    expect(slug.status).toBe(201);
    expect(slug.body.code).toBe(slugValue);
    expect(slug.body.url).toBe(`https://balloo.su/join/${slugValue}`);

    const badSlug = await request(app)
      .post(`/api/chats/${chat}/invite`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ ttlType: 'permanent', slug: 'Плохой slug' });
    expect(badSlug.status).toBe(400);
  });

  it('ответ 10: /api/v1/groups/* — создание, чтение, поиск публичных групп', async () => {
    const owner = await registerTestUser();

    const created = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ name: 'Public v1 group', groupType: 'public' });
    expect(created.status).toBe(201);
    expect(created.body.type).toBe('group');

    const info = await request(app)
      .get(`/api/v1/groups/${created.body.id}`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(info.status).toBe(200);

    const found = await request(app)
      .get('/api/v1/groups/public?q=Public v1')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(found.status).toBe(200);
    expect(found.body.some((g: any) => g.id === created.body.id)).toBe(true);
  });

  it('ответ 2: лимит отключён, предупреждение только при > 10 000 участников', () => {
    expect(getGroupMemberWarning(GROUP_MEMBER_WARNING_THRESHOLD)).toBeNull();
    expect(getGroupMemberWarning(GROUP_MEMBER_WARNING_THRESHOLD + 1)).not.toBeNull();
  });

  it('ответ 32.1: срок ссылки-приглашения при создании группы + groupType в GET /api/chats', async () => {
    const owner = await registerTestUser();

    // Создание с timed-ссылкой на 5 дней (решение 32.1).
    const created = await request(app)
      .post('/api/chats')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({
        type: 'group',
        name: `Create link ${Date.now()}`,
        groupType: 'ordinary',
        settings: { inviteLinkExpiry: 'timed', inviteLinkDurationDays: 5 },
      });
    expect(created.status).toBe(201);
    expect(created.body.inviteLink).toBeTruthy();
    expect(created.body.inviteLink.url).toMatch(/^https:\/\/balloo\.su\/join\//);

    // groupType виден в списке чатов (решение 13: фильтр «Группы» в контактах).
    const chats = await request(app)
      .get('/api/chats')
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(chats.status).toBe(200);
    const list = Array.isArray(chats.body?.chats) ? chats.body.chats : [];
    const mine = list.find((c: any) => c.id === created.body.id);
    expect(mine).toBeTruthy();
    expect(mine.groupType).toBe('ordinary');
  });

  it('ответ 32.2: PDF-экспорт по умолчанию доступен участнику; exportAccess=mods ограничивает модераторами', async () => {
    const owner = await registerTestUser();
    const chat = await createGroup(owner.accessToken, 'Export PDF');
    const member = await registerTestUser();
    await addMember(owner.accessToken, chat, member.id);

    // По умолчанию (exportAccess=all) PDF может скачать любой участник.
    const memberPdf = await request(app)
      .get(`/api/chats/${chat}/export?format=pdf`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(memberPdf.status).toBe(200);
    expect(memberPdf.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(memberPdf.body).subarray(0, 5).toString()).toBe('%PDF-');

    // Неверное значение настройки — 400.
    const badSetting = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { exportAccess: 'nobody' } });
    expect(badSetting.status).toBe(400);

    // Ограничиваем PDF модераторами.
    const restrict = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { exportAccess: 'mods' } });
    expect(restrict.status).toBe(200);

    const memberDenied = await request(app)
      .get(`/api/chats/${chat}/export?format=pdf`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(memberDenied.status).toBe(403);

    const ownerPdf = await request(app)
      .get(`/api/chats/${chat}/export?format=pdf`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerPdf.status).toBe(200);
    expect(ownerPdf.headers['content-type']).toContain('application/pdf');
  });
});
