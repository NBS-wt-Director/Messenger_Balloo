// Тесты канала «Сообщить о баге» (тик. 1796805236).
//
// Уровни:
//   1. Санитайзер (shared) — маскирование email/телефона/@username/id/query.
//   2. Валидация и fingerprint сервиса.
//   3. Интеграция POST /api/bug-reports: гость, авторизованный, honeypot,
//      админский список/просмотр/статус.
//
// Доставку (письмо/бот) в тестах не ждём: она fire-and-forget, поэтому
// проверяем запись в БД и статусы skipped/failed/sent, не завися от SMTP.

import request from 'supertest';
import { sanitizeText, sanitizeUrl, sanitizeDeep } from '@balloo/shared';
import { app, registerTestUser, TestUser, generateToken } from './helpers';
import { validateBugReport, buildFingerprint } from '../services/bugReportService';

const prisma = new (require('@prisma/client').PrismaClient)();

let user: TestUser;
let adminId: string;

const validBody = () => ({
  kind: 'bug',
  severity: 'major',
  summary: 'Не открывается чат из профиля на телефоне',
  expected: 'Должен открыться личный чат',
  steps: '1) Контакты 2) Нажать Написать',
  route: '/contacts',
});

beforeAll(async () => {
  user = await registerTestUser();
  const now = BigInt(Math.floor(Date.now() / 1000));
  const admin = await prisma.user.create({
    data: {
      email: `bug.admin.${Date.now()}@test.balloo.ru`,
      username: `bugadmin${Date.now()}`,
      role: 'admin',
      createdAt: now,
      updatedAt: now,
    },
  });
  adminId = admin.id;
});

afterAll(async () => {
  await prisma.bugReport.deleteMany({ where: { userId: user.id } });
  await prisma.user.deleteMany({ where: { id: { in: [adminId, user.id] } } });
  await prisma.$disconnect();
});

describe('bugSanitize (shared)', () => {
  it('маскирует email, телефон, @username и id', () => {
    const raw =
      'пиши на ivan.petrov@example.ru, тел +7 999 123-45-67, ник @ivan_petrov, id cm1234567890abcdefghijklm';
    const clean = sanitizeText(raw);
    expect(clean).not.toContain('ivan.petrov@example.ru');
    expect(clean).not.toContain('999 123-45-67');
    expect(clean).not.toContain('@ivan_petrov');
    expect(clean).not.toContain('cm1234567890abcdefghijklm');
    expect(clean).toContain('[email]');
    expect(clean).toContain('[username]');
    expect(clean).toContain('[id]');
  });

  it('не трогает коды ответов и версии', () => {
    expect(sanitizeText('ответ 401 и 500, версия 0.0.5')).toBe('ответ 401 и 500, версия 0.0.5');
  });

  it('URL: путь остаётся, query и id-сегменты вырезаются', () => {
    expect(sanitizeUrl('https://api.balloo.su/api/chats/cm1234567890abcdefghijklm/messages?limit=20')).toBe(
      'https://api.balloo.su/api/chats/[id]/messages[query]'
    );
  });

  it('sanitizeDeep удаляет ключи с персональными данными', () => {
    const clean = sanitizeDeep({
      email: 'a@b.ru',
      userId: 'u1',
      nested: { phone: '+79991234567', ok: 'keep' },
    }) as Record<string, unknown>;
    expect(clean.email).toBeUndefined();
    expect(clean.userId).toBeUndefined();
    expect(clean.nested).toEqual({ ok: 'keep' });
  });
});

describe('bugReportService — валидация', () => {
  it('слишком короткое описание — ошибка', () => {
    expect(validateBugReport({ summary: 'ой' }).error).toBeDefined();
  });

  it('неизвестные kind/severity → значения по умолчанию', () => {
    const { value } = validateBugReport({ summary: 'Что-то сломалось на экране' });
    expect(value?.kind).toBe('bug');
    expect(value?.severity).toBe('major');
  });

  it('includeTech=false отбрасывает техснимок', () => {
    const { value } = validateBugReport({
      summary: 'Что-то сломалось на экране',
      includeTech: false,
      clientMeta: { browser: 'Chrome 120' },
    });
    expect(value?.clientMeta).toBeNull();
  });

  it('fingerprint детерминирован и не зависит от текста', () => {
    const a = buildFingerprint({ userAgent: 'UA', viewport: '375x812', route: '/chat', kind: 'bug' });
    const b = buildFingerprint({ userAgent: 'UA', viewport: '375x812', route: '/chat', kind: 'bug' });
    const c = buildFingerprint({ userAgent: 'UA', viewport: '375x812', route: '/settings', kind: 'bug' });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a).toHaveLength(64);
  });
});

describe('POST /api/bug-reports', () => {
  it('гость отправляет отчёт и получает publicId', async () => {
    const res = await request(app).post('/api/bug-reports').send(validBody());
    expect(res.status).toBe(201);
    expect(res.body.publicId).toMatch(/^BR-[2-9A-HJ-NP-Z]{6}$/);

    const saved = await prisma.bugReport.findUnique({ where: { publicId: res.body.publicId } });
    expect(saved).not.toBeNull();
    expect(saved!.isAuthenticated).toBe(false);
    expect(saved!.userId).toBeNull();
    await prisma.bugReport.delete({ where: { id: saved!.id } });
  });

  it('авторизованный отчёт помечается isAuthenticated', async () => {
    const res = await request(app)
      .post('/api/bug-reports')
      .set('Cookie', `balloo-access-token=${user.accessToken}`)
      .send(validBody());
    expect(res.status).toBe(201);
    const saved = await prisma.bugReport.findUnique({ where: { publicId: res.body.publicId } });
    expect(saved!.isAuthenticated).toBe(true);
    expect(saved!.userId).toBe(user.id);
  });

  it('персональные данные в тексте маскируются на сервере', async () => {
    const res = await request(app)
      .post('/api/bug-reports')
      .send({ ...validBody(), summary: 'Пишу с ivan.petrov@example.ru, мой ник @ivan_petrov' });
    expect(res.status).toBe(201);
    const saved = await prisma.bugReport.findUnique({ where: { publicId: res.body.publicId } });
    expect(saved!.summary).not.toContain('ivan.petrov@example.ru');
    expect(saved!.summary).not.toContain('@ivan_petrov');
  });

  it('короткое описание → 400', async () => {
    const res = await request(app).post('/api/bug-reports').send({ summary: 'ой' });
    expect(res.status).toBe(400);
  });

  it('honeypot: запись есть, доставка пропущена', async () => {
    const res = await request(app)
      .post('/api/bug-reports')
      .send({ ...validBody(), website: 'http://spam.example' });
    expect(res.status).toBe(201);
    const saved = await prisma.bugReport.findUnique({ where: { publicId: res.body.publicId } });
    expect(saved!.emailStatus).toBe('skipped');
    expect(saved!.botStatus).toBe('skipped');
    await prisma.bugReport.delete({ where: { id: saved!.id } });
  });
});

describe('Админский контур /api/admin/bug-reports', () => {
  let reportId: string;

  beforeAll(async () => {
    const res = await request(app)
      .post('/api/bug-reports')
      .set('Cookie', `balloo-access-token=${user.accessToken}`)
      .send(validBody());
    const saved = await prisma.bugReport.findUnique({ where: { publicId: res.body.publicId } });
    reportId = saved!.id;
  });

  afterAll(async () => {
    await prisma.bugReport.deleteMany({ where: { id: reportId } });
  });

  it('гость получает 401', async () => {
    const res = await request(app).get('/api/admin/bug-reports');
    expect(res.status).toBe(401);
  });

  it('админ видит список без персональных полей', async () => {
    const token = generateToken(adminId, 'admin@test.balloo.ru', 'admin', 'admin');
    const res = await request(app)
      .get('/api/admin/bug-reports')
      .set('Cookie', `balloo-access-token=${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
    const item = res.body.items.find((r: any) => r.id === reportId);
    expect(item).toBeDefined();
    expect(item.userId).toBeUndefined();
    expect(item.ipHash).toBeUndefined();
  });

  it('админ открывает отчёт и меняет статус', async () => {
    const token = generateToken(adminId, 'admin@test.balloo.ru', 'admin', 'admin');
    const detail = await request(app)
      .get(`/api/admin/bug-reports/${reportId}`)
      .set('Cookie', `balloo-access-token=${token}`);
    expect(detail.status).toBe(200);
    expect(detail.body.publicId).toMatch(/^BR-/);

    const patch = await request(app)
      .patch(`/api/admin/bug-reports/${reportId}`)
      .set('Cookie', `balloo-access-token=${token}`)
      .send({ status: 'triaged' });
    expect(patch.status).toBe(200);
    expect(patch.body.status).toBe('triaged');
  });

  it('неизвестный статус → 400', async () => {
    const token = generateToken(adminId, 'admin@test.balloo.ru', 'admin', 'admin');
    const res = await request(app)
      .patch(`/api/admin/bug-reports/${reportId}`)
      .set('Cookie', `balloo-access-token=${token}`)
      .send({ status: 'nonsense' });
    expect(res.status).toBe(400);
  });
});
