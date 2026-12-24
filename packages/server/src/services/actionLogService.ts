// Действия пользователя с платформой (тик. 1798105300, решение владельца
// 24.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35). Фиксируем идентификатор платформы
// (web-chrome-android / pwa-safari-ios / desktop-electron) для действий
// пользователя: создание чата, приглашение, вход, отправка сообщения,
// регистрация, загрузка файлов, звонки, реакции.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Канонический список действий (синхронизируется с packages/web
// src/services/actionLogger.ts — UserAction).
export const USER_ACTIONS = [
  'chat_created',
  'invite_created',
  'login',
  'message_sent',
  'register',
  'file_upload',
  'call_started',
  'reaction_added',
] as const;

const PLATFORM_MAX = 64;

const nowSeconds = (): bigint => BigInt(Math.floor(Date.now() / 1000));

export const logUserAction = async (
  userId: string,
  input: { action?: unknown; platform?: unknown }
) => {
  const action = String(input.action ?? '').trim();
  if (!action) throw new Error('Действие обязательно');
  if (!USER_ACTIONS.includes(action as any)) {
    throw new Error('Неизвестное действие');
  }

  const platformRaw = String(input.platform ?? '').trim();
  const platform = platformRaw ? platformRaw.slice(0, PLATFORM_MAX) : 'unknown';

  const created = await prisma.userActionLog.create({
    data: {
      userId,
      action,
      platform,
      createdAt: nowSeconds(),
    },
  });

  return { id: created.id, action: created.action, platform: created.platform };
};
