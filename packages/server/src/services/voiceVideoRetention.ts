// Voice/video message retention (тик. 1797059089)
//
// Решение владельца 12.12.2026: голосовые и видео-сообщения доступны 30 дней,
// просроченные — стираем (файлы из MinIO + строки БД). В MVP2 появится платное
// «бессрочное за 2 балла» — тогда здесь понадобится флаг бессрочности на
// сообщении (отмечено намеренно, не реализовано).
//
// Аудио/видео хранятся как MessageAttachment (type audio/video) внутри
// Message (type voice/video). Чистим по message.createdAt (BigInt-секунды):
//   1) удаляем объекты из MinIO (best-effort: если файл уже стёрт — не падаем);
//   2) удаляем строки MessageAttachment;
//   3) если у сообщения не осталось вложений и нет контента — удаляем само
//      сообщение (иначе в чате висела бы пустая «коробка»).

import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';
import { paths } from '../config/paths';
import { deleteFile } from './uploadService';

const prisma = new PrismaClient();

/** Срок жизни аудио/видео-сообщений, секунд (30 дней). */
export const VOICE_VIDEO_TTL_SECONDS = 30 * 24 * 60 * 60;

/**
 * Из CDN URL извлекает имя объекта в бакете MinIO.
 * URL строится как `${paths.cdn.baseUrl}/${fileName}` (см. cdnUrl в
 * uploadService), поэтому вырезаем префикс baseUrl. Если URL не под
 * baseUrl (внешнее хранилище) — fileName не определён, возвращаем null
 * и файл не трогаем (чистим только строки БД).
 */
export const urlToMinioFileName = (url: string): string | null => {
  if (!url) return null;
  const base = paths.cdn.baseUrl;
  if (base && url.startsWith(base + '/')) {
    const name = url.slice(base.length + 1);
    return name.length > 0 ? name : null;
  }
  return null;
};

export interface ExpireVoiceVideoResult {
  scannedCount: number;
  deletedMessages: number;
  deletedAttachments: number;
  deletedFiles: number;
  failedFiles: number;
}

/**
 * Удаляет голосовые/видео-сообщения старше VOICE_VIDEO_TTL_SECONDS.
 * Вызывается из cron (startCron, каждые 15 минут) и может вызываться
 * вручную из тестов/админки.
 */
export const expireOldVoiceVideo = async (
  nowSeconds?: number
): Promise<ExpireVoiceVideoResult> => {
  const now = nowSeconds ?? Math.floor(Date.now() / 1000);
  const cutoff = BigInt(now - VOICE_VIDEO_TTL_SECONDS);

  const result: ExpireVoiceVideoResult = {
    scannedCount: 0,
    deletedMessages: 0,
    deletedAttachments: 0,
    deletedFiles: 0,
    failedFiles: 0,
  };

  // Сообщения типа voice/video старше срока жизни
  const expired = await prisma.message.findMany({
    where: {
      type: { in: ['voice', 'video'] },
      createdAt: { lt: cutoff },
    },
    include: { attachments: true },
    take: 500, // порция за тик, чтобы не блокировать cron на больших объёмах
  });

  result.scannedCount = expired.length;

  for (const message of expired) {
    // 1) Файлы в MinIO (best-effort)
    for (const att of message.attachments) {
      const fileName = urlToMinioFileName(att.url);
      if (!fileName) continue;
      try {
        await deleteFile({ bucket: env.MINIO_BUCKET, fileName });
        result.deletedFiles += 1;
      } catch {
        // Файл мог быть удалён ранее вручную/скриптом уборки — не блокируем
        result.failedFiles += 1;
      }
    }

    // 2) Строки вложений
    if (message.attachments.length > 0) {
      const del = await prisma.messageAttachment.deleteMany({
        where: { messageId: message.id },
      });
      result.deletedAttachments += del.count;
    }

    // 3) Само сообщение — только если оно пустое (без контента и Reply-цели
    //    не проверяем: reply на удалённое сообщение переживает его id,
    //    сервер отдаёт «сообщение недоступно» — это штатное поведение).
    const hasContent = !!message.content && message.content.trim().length > 0;
    if (!hasContent) {
      await prisma.message.delete({ where: { id: message.id } });
      result.deletedMessages += 1;
    }
  }

  return result;
};