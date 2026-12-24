// «Инагент»: локализация группы (тик. 1798055900, решение владельца
// 23.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31 п.9). Макет-источник:
// mockups/balloo-su/group-settings.html, Tab 4 «СМИ» → «🌍 Локализация —
// Инагент».
import { PrismaClient } from '@prisma/client';
import { emitGroupEvent } from './chatService';

const prisma = new PrismaClient();

// Коды стран из макета (чекбоксы Tab 4).
export const LOCALIZATION_COUNTRIES = ['ru', 'ua', 'lt', 'pl', 'lv', 'ee'] as const;

const CONTACT_MAX = 255;
const MESSAGE_MAX = 5000;

const nowSeconds = (): bigint => BigInt(Math.floor(Date.now() / 1000));

const getUserRoleInChat = async (userId: string, chatId: string): Promise<string | null> => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  return membership?.role ?? null;
};

/** Отметки стран правят owner/admin/moderator. */
const assertCanManageLocalization = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!['owner', 'admin', 'moderator'].includes(role)) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }
};

const assertMember = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
};

const normalizeCountry = (value: unknown): string => {
  const v = String(value ?? '').toLowerCase();
  return LOCALIZATION_COUNTRIES.includes(v as any) ? v : '';
};

// ============================================================
// Отметки стран
// ============================================================

export const listLocalizations = async (chatId: string, userId: string) => {
  await assertMember(chatId, userId);
  const rows = await prisma.chatLocalization.findMany({ where: { chatId } });
  return rows.map((r) => ({
    country: r.country,
    isForeignAgent: r.isForeignAgent,
    updatedAt: r.updatedAt,
  }));
};

/** Upsert отметок: одна запись на страну (unique chatId+country). */
export const upsertLocalizations = async (
  chatId: string,
  userId: string,
  input: { countries?: unknown }
) => {
  await assertCanManageLocalization(chatId, userId);

  const countries = Array.isArray(input.countries) ? input.countries : [];
  const now = nowSeconds();
  const result: { country: string; isForeignAgent: boolean }[] = [];

  for (const entry of countries) {
    const country = normalizeCountry((entry as any)?.country);
    if (!country) continue;
    const isForeignAgent = (entry as any)?.isForeignAgent !== false;
    await prisma.chatLocalization.upsert({
      where: { chatId_country: { chatId, country } },
      update: { isForeignAgent, updatedAt: now },
      create: { chatId, country, isForeignAgent, createdAt: now, updatedAt: now },
    });
    result.push({ country, isForeignAgent });
  }

  emitGroupEvent(chatId, {
    type: 'group:localization_updated',
    chatId,
    timestamp: Date.now(),
  });

  return result;
};

// ============================================================
// Публичная заявка на локализацию (без авторизации)
// ============================================================

export const createLocalizationRequest = async (
  chatId: string,
  input: { country?: unknown; contact?: unknown; message?: unknown }
) => {
  const chat = await prisma.chat.findFirst({
    where: { id: chatId, type: 'group' },
    select: { id: true },
  });
  if (!chat) {
    throw new Error('Группа не найдена');
  }

  const country = normalizeCountry(input.country);
  if (!country) {
    throw new Error('Некорректная страна');
  }
  const contact = String(input.contact ?? '').trim();
  if (!contact) throw new Error('Контакт обязателен');
  if (contact.length > CONTACT_MAX) {
    throw new Error(`Контакт не длиннее ${CONTACT_MAX} символов`);
  }
  const message = String(input.message ?? '').trim();
  if (!message) throw new Error('Сообщение обязательно');
  if (message.length > MESSAGE_MAX) {
    throw new Error(`Сообщение не длиннее ${MESSAGE_MAX} символов`);
  }

  const created = await prisma.localizationRequest.create({
    data: {
      chatId: chat.id,
      country,
      contact,
      message,
      status: 'pending',
      createdAt: nowSeconds(),
    },
  });

  emitGroupEvent(chat.id, {
    type: 'group:localization_updated',
    chatId: chat.id,
    timestamp: Date.now(),
  });

  return { id: created.id, country: created.country, status: created.status };
};
