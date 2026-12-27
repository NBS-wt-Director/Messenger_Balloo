// Тик. 1798401127 (вопросы 27–29) — серверный PNG-снимок чата:
//   format=png в существующем экспорте (тот же HTML-рендер, что и PDF);
//   анонимизация имён/контактов по умолчанию ВКЛЮЧЕНА;
//   anonymize=false|0 принимается сервером без падений;
//   права доступа — как у PDF (exportAccess=all|mods).
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { app, registerTestUser } from './helpers';
import { renderHtmlToPng } from '../services/pdfExportService';

// Рендер PNG (как PDF) проверяем без запуска Chromium — мокаем сервис.
// Мок сохраняет переданный HTML, чтобы проверить анонимизацию.
jest.mock('../services/pdfExportService', () => ({
  renderHtmlToPdf: jest.fn(async () => Buffer.from('%PDF-1.4 test')),
  renderHtmlToPng: jest.fn(async () =>
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  ),
  closePdfBrowser: jest.fn(async () => undefined),
}));

const mockedRenderHtmlToPng = renderHtmlToPng as unknown as jest.Mock;

// Сигнатура PNG-файла (8 байт).
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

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

const sendMessage = (token: string, chatId: string, content: string) =>
  request(app)
    .post(`/api/chats/${chatId}/messages`)
    .set('Authorization', `Bearer ${token}`)
    .send({ type: 'text', content });

/** Группа с двумя участниками и одним сообщением, содержащим контакты. */
async function setupChat(name: string) {
  const owner = await registerTestUser();
  const chat = await createGroup(owner.accessToken, name);
  const member = await registerTestUser();
  await addMember(owner.accessToken, chat, member.id);
  const sent = await sendMessage(
    member.accessToken,
    chat,
    'Позвоните: +7 (900) 123-45-67 или ivan.petrov@example.com'
  );
  if (sent.status !== 201) throw new Error(`sendMessage failed: ${sent.status}`);
  return { owner, member, chat };
}

/** HTML, переданный в renderHtmlToPng последним запросом. */
function lastRenderedHtml(): string {
  const call = mockedRenderHtmlToPng.mock.calls.at(-1);
  if (!call) throw new Error('renderHtmlToPng не вызывался');
  return String(call[0]);
}

describe('PNG-снимок чата (тик. 1798401127, вопросы 27–29)', () => {
  beforeEach(() => {
    mockedRenderHtmlToPng.mockClear();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('format=png: ответ image/png с PNG-сигнатурой (тот же HTML-рендер, что и PDF)', async () => {
    const { owner, chat } = await setupChat('PNG snapshot');

    const res = await request(app)
      .get(`/api/chats/${chat}/export?format=png`)
      .set('Authorization', `Bearer ${owner.accessToken}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/png');
    expect(res.headers['content-disposition']).toContain(`chat-${chat}.png`);
    expect(Buffer.from(res.body).subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    // Рендер шёл через общий HTML-экспорт.
    expect(mockedRenderHtmlToPng).toHaveBeenCalledTimes(1);
  });

  it('анонимизация по умолчанию: имена скрыты («Участник N»), контакты замаскированы', async () => {
    const { member, chat } = await setupChat('PNG anonymized');

    const res = await request(app)
      .get(`/api/chats/${chat}/export?format=png`)
      .set('Authorization', `Bearer ${member.accessToken}`);

    expect(res.status).toBe(200);
    const html = lastRenderedHtml();
    // Реального имени/username отправителя в HTML нет.
    expect(html).not.toContain(member.username);
    expect(html).not.toContain(member.email);
    expect(html).toContain('Участник 1');
    // Аватары — заглушки с номером.
    expect(html).toContain('avatar-stub');
    // Телефоны и e-mail из текста сообщений замаскированы.
    expect(html).not.toContain('ivan.petrov@example.com');
    expect(html).not.toContain('123-45-67');
    expect(html).toContain('***@***');
    expect(html).toContain('***');
    expect(html).toContain('Данные анонимизированы');
  });

  it('anonymize=false: сервер принимает, данные не анонимизированы; anonymize=0 тоже работает', async () => {
    const { member, chat } = await setupChat('PNG deanon');

    const full = await request(app)
      .get(`/api/chats/${chat}/export?format=png&anonymize=false`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(full.status).toBe(200);
    expect(Buffer.from(full.body).subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    const html = lastRenderedHtml();
    expect(html).toContain(member.username);
    expect(html).toContain('ivan.petrov@example.com');
    expect(html).toContain('123-45-67');
    expect(html).not.toContain('Участник 1');

    const zero = await request(app)
      .get(`/api/chats/${chat}/export?format=png&anonymize=0`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(zero.status).toBe(200);
    expect(lastRenderedHtml()).toContain(member.username);
  });

  it('права доступа как у PDF: exportAccess=mods — участник получает 403, owner — 200', async () => {
    const { owner, member, chat } = await setupChat('PNG access');

    // По умолчанию (exportAccess=all) снимок доступен любому участнику.
    const before = await request(app)
      .get(`/api/chats/${chat}/export?format=png`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(before.status).toBe(200);

    const restrict = await request(app)
      .patch(`/api/chats/${chat}/settings`)
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ settings: { exportAccess: 'mods' } });
    expect(restrict.status).toBe(200);

    const denied = await request(app)
      .get(`/api/chats/${chat}/export?format=png`)
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(denied.status).toBe(403);

    const ownerOk = await request(app)
      .get(`/api/chats/${chat}/export?format=png`)
      .set('Authorization', `Bearer ${owner.accessToken}`);
    expect(ownerOk.status).toBe(200);
    expect(ownerOk.headers['content-type']).toContain('image/png');
  });
});
