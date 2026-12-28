// botWebhookService.ts — Webhook-доставка обновлений ботам (тик. 1798401132,
// шаг 2, решение 30 → (А): сервер шлёт события на webhookUrl бота).
//
// Правила этапа 1: доставка асинхронная (не блокирует основной поток отправки),
// ошибки только логируются, ретраев нет. Long polling — позже запасным.

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

/** Таймаут одного webhook-запроса, мс. */
const WEBHOOK_TIMEOUT_MS = 10_000;

/**
 * JSON.stringify бросает TypeError на BigInt (см. ws/types.ts): timestamps в
 * схеме Prisma — BigInt, реплейсер совпадает с REST-сериализатором в app.ts.
 */
const bigIntReplacer = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? value.toString() : value;

/**
 * Уведомить бота, привязанного к группе, о новом сообщении.
 *
 * Вызывается из messageService.sendMessage после создания сообщения:
 * fire-and-forget, результат не влияет на отправку. У бота без webhookUrl
 * (или без бота в группе) — тихий выход.
 */
export const notifyBotOfNewMessage = (chatId: string, message: unknown): void => {
  prisma.bot
    .findUnique({ where: { groupId: chatId }, select: { id: true, webhookUrl: true } })
    .then((bot) => {
      if (!bot?.webhookUrl) return;
      return deliverWebhook(bot.id, bot.webhookUrl, chatId, message);
    })
    .catch((err) => {
      console.error('[bot-webhook] bot lookup failed:', err);
    });
};

const deliverWebhook = async (
  botId: string,
  webhookUrl: string,
  chatId: string,
  message: unknown
): Promise<void> => {
  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Balloo-Bot-Event': 'message.received',
        'X-Balloo-Bot-Id': botId,
      },
      body: JSON.stringify(
        {
          event: 'message.received',
          botId,
          chatId,
          timestamp: BigInt(Math.floor(Date.now() / 1000)),
          message,
        },
        bigIntReplacer
      ),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    if (!res.ok) {
      console.error(`[bot-webhook] delivery failed: HTTP ${res.status} for bot ${botId}`);
    }
  } catch (err) {
    // Ретраев нет (условие этапа 1) — только лог
    console.error('[bot-webhook] delivery failed:', err);
  }
};
