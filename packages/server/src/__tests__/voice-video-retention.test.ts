// Тик. 1797059089: retention голосовых/видео-сообщений — 30 дней.
//
// Проверяем:
//  1) urlToMinioFileName — извлечение имени файла из CDN URL;
//  2) expireOldVoiceVideo — просроченное пустое voice-сообщение удаляется
//     вместе с вложениями;
//  3) свежее сообщение (меньше TTL) не трогается;
//  4) сообщение с контентом: вложения чистятся, само сообщение остаётся.
//
// MinIO в тестах не дёргаем намеренно: URL вложений — внешние (не под
// paths.cdn.baseUrl), urlToMinioFileName вернёт null и файл пропускается.

import { PrismaClient } from '@prisma/client';
import {
  expireOldVoiceVideo,
  urlToMinioFileName,
  VOICE_VIDEO_TTL_SECONDS,
} from '../services/voiceVideoRetention';
import { paths } from '../config/paths';

const prisma = new PrismaClient();

const TS = Date.now();

describe('Voice/video retention (тик. 1797059089)', () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('urlToMinioFileName', () => {
    it('вырезает имя файла из CDN URL под baseUrl', () => {
      const name = urlToMinioFileName(`${paths.cdn.baseUrl}/attachments/123-abc.webm`);
      expect(name).toBe('attachments/123-abc.webm');
    });

    it('возвращает null для внешнего URL и пустых строк', () => {
      expect(urlToMinioFileName('https://cdn.example.com/x.webm')).toBeNull();
      expect(urlToMinioFileName('')).toBeNull();
    });
  });

  it('TTL равен 30 дням', () => {
    expect(VOICE_VIDEO_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('просроченное пустое voice-сообщение удаляется с вложениями', async () => {
    const chat = await prisma.chat.create({
      data: { id: `cvr_d_${TS}`, name: 'VR delete', createdAt: BigInt(Math.floor(Date.now() / 1000)) },
    });
    const user = await prisma.user.create({
      data: {
        email: `vrd_${TS}@test.local`,
        username: `vrd_${TS}`,
        passwordHash: 'x',
      },
    });

    const now = Math.floor(Date.now() / 1000);
    const old = BigInt(now - VOICE_VIDEO_TTL_SECONDS - 60);

    const message = await prisma.message.create({
      data: {
        chatId: chat.id,
        senderId: user.id,
        type: 'voice',
        content: null,
        createdAt: old,
        updatedAt: old,
        attachments: {
          create: [{ type: 'audio', url: 'https://cdn.example.com/voice.ogg', size: BigInt(100) }],
        },
      },
    });

    const result = await expireOldVoiceVideo(now);

    expect(result.deletedMessages).toBeGreaterThanOrEqual(1);
    expect(result.deletedAttachments).toBeGreaterThanOrEqual(1);

    const gone = await prisma.message.findUnique({ where: { id: message.id } });
    expect(gone).toBeNull();
    const atts = await prisma.messageAttachment.findMany({ where: { messageId: message.id } });
    expect(atts).toHaveLength(0);
  });

  it('свежее сообщение (меньше TTL) не удаляется', async () => {
    const chat = await prisma.chat.create({
      data: { id: `cvr_f_${TS}`, name: 'VR fresh', createdAt: BigInt(Math.floor(Date.now() / 1000)) },
    });
    const user = await prisma.user.create({
      data: {
        email: `vrf_${TS}@test.local`,
        username: `vrf_${TS}`,
        passwordHash: 'x',
      },
    });

    const now = Math.floor(Date.now() / 1000);
    const fresh = BigInt(now - 60); // минута назад

    const message = await prisma.message.create({
      data: {
        chatId: chat.id,
        senderId: user.id,
        type: 'video',
        content: null,
        createdAt: fresh,
        updatedAt: fresh,
        attachments: {
          create: [{ type: 'video', url: 'https://cdn.example.com/video.webm', size: BigInt(100) }],
        },
      },
    });

    const result = await expireOldVoiceVideo(now);

    // scannedCount может включать чужие просроченные voice/video из общей
    // тестовой БД — проверяем только своё сообщение: свежее не тронуто.
    expect(result.deletedMessages).toBeGreaterThanOrEqual(0);
    const stays = await prisma.message.findUnique({ where: { id: message.id } });
    expect(stays).not.toBeNull();
    const atts = await prisma.messageAttachment.findMany({ where: { messageId: message.id } });
    expect(atts).toHaveLength(1);
  });

  it('просроченное сообщение с контентом: вложения чистятся, сообщение остаётся', async () => {
    const chat = await prisma.chat.create({
      data: { id: `cvr_t_${TS}`, name: 'VR text', createdAt: BigInt(Math.floor(Date.now() / 1000)) },
    });
    const user = await prisma.user.create({
      data: {
        email: `vrt_${TS}@test.local`,
        username: `vrt_${TS}`,
        passwordHash: 'x',
      },
    });

    const now = Math.floor(Date.now() / 1000);
    const old = BigInt(now - VOICE_VIDEO_TTL_SECONDS - 60);

    const message = await prisma.message.create({
      data: {
        chatId: chat.id,
        senderId: user.id,
        type: 'voice',
        content: 'подпись к голосовому',
        createdAt: old,
        updatedAt: old,
        attachments: {
          create: [{ type: 'audio', url: 'https://cdn.example.com/voice2.ogg', size: BigInt(100) }],
        },
      },
    });

    const result = await expireOldVoiceVideo(now);

    expect(result.deletedAttachments).toBeGreaterThanOrEqual(1);

    const stays = await prisma.message.findUnique({ where: { id: message.id } });
    expect(stays).not.toBeNull();
    const atts = await prisma.messageAttachment.findMany({ where: { messageId: message.id } });
    expect(atts).toHaveLength(0);
  });
});