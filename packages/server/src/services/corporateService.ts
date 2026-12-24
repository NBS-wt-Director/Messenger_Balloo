// Корпоративные настройки группы (решение владельца 23.12.2026, ответ 9;
// тик. 1798055700). Макет-источник: mockups/balloo-su/group-settings.html,
// Tab 5 «Корпоративные»: офисы + расписание, витрина товаров/услуг,
// назначение админов чатов клиентов/сотрудников, заказ рекламы.
import { PrismaClient } from '@prisma/client';
import { emitGroupEvent } from './chatService';

const prisma = new PrismaClient();

export const SHOWCASE_TYPES = ['product', 'service'] as const;
export const CHAT_ADMIN_KINDS = ['client', 'employee'] as const;
export const ADVERTISING_STATUSES = ['pending', 'accepted', 'rejected'] as const;

const OFFICE_MAX_NAME = 120;
const OFFICE_MAX_ADDRESS = 255;
const SHOWCASE_MAX_TITLE = 120;
const SHOWCASE_MAX_URL = 500;
const ADVERTISING_MAX_CONTACT = 255;

const nowSeconds = (): bigint => BigInt(Math.floor(Date.now() / 1000));

const getUserRoleInChat = async (userId: string, chatId: string): Promise<string | null> => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  return membership?.role ?? null;
};

/** CRUD корпоративных настроек: owner/admin/moderator. */
const assertCanManageCorporate = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!['owner', 'admin', 'moderator'].includes(role)) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }
};

/** Заказ рекламы и чтение списка: owner/admin (решение по умолчанию). */
const assertCanOrderAdvertising = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!['owner', 'admin'].includes(role)) {
    throw new Error('Доступ запрещён: только owner или admin');
  }
};

const assertMember = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
};

const normalizeEnum = (value: unknown, allowed: readonly string[], fallback: string): string => {
  const v = String(value ?? fallback);
  return allowed.includes(v) ? v : fallback;
};

// ============================================================
// Офисы и расписание
// ============================================================

const serializeOffice = (o: {
  id: string;
  chatId: string;
  name: string;
  address: string;
  scheduleWeekdays: string | null;
  scheduleWeekend: string | null;
  position: number;
  createdAt: bigint;
}) => ({
  id: o.id,
  chatId: o.chatId,
  name: o.name,
  address: o.address,
  scheduleWeekdays: o.scheduleWeekdays,
  scheduleWeekend: o.scheduleWeekend,
  position: o.position,
  createdAt: o.createdAt,
});

export const listOffices = async (chatId: string, userId: string) => {
  await assertMember(chatId, userId);
  const rows = await prisma.corporateOffice.findMany({
    where: { chatId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });
  return rows.map(serializeOffice);
};

const assertOfficeInput = (input: {
  name?: unknown;
  address?: unknown;
}): { name: string; address: string } => {
  const name = String(input.name ?? '').trim();
  const address = String(input.address ?? '').trim();
  if (!name) throw new Error('Название офиса обязательно');
  if (name.length > OFFICE_MAX_NAME) {
    throw new Error(`Название офиса не длиннее ${OFFICE_MAX_NAME} символов`);
  }
  if (!address) throw new Error('Адрес офиса обязателен');
  if (address.length > OFFICE_MAX_ADDRESS) {
    throw new Error(`Адрес офиса не длиннее ${OFFICE_MAX_ADDRESS} символов`);
  }
  return { name, address };
};

export const createOffice = async (
  chatId: string,
  userId: string,
  input: {
    name?: unknown;
    address?: unknown;
    scheduleWeekdays?: unknown;
    scheduleWeekend?: unknown;
  }
) => {
  await assertCanManageCorporate(chatId, userId);
  const { name, address } = assertOfficeInput(input);

  const last = await prisma.corporateOffice.findFirst({
    where: { chatId },
    orderBy: { position: 'desc' },
    select: { position: true },
  });

  const created = await prisma.corporateOffice.create({
    data: {
      chatId,
      name,
      address,
      scheduleWeekdays:
        input.scheduleWeekdays !== undefined ? String(input.scheduleWeekdays) || null : null,
      scheduleWeekend:
        input.scheduleWeekend !== undefined ? String(input.scheduleWeekend) || null : null,
      position: (last?.position ?? -1) + 1,
      createdAt: nowSeconds(),
    },
  });

  emitGroupEvent(chatId, {
    type: 'group:schedule_updated',
    chatId,
    timestamp: Date.now(),
  });

  return serializeOffice(created);
};

const findOffice = async (chatId: string, officeId: string) => {
  const office = await prisma.corporateOffice.findFirst({ where: { id: officeId, chatId } });
  if (!office) throw new Error('Офис не найден');
  return office;
};

export const updateOffice = async (
  chatId: string,
  officeId: string,
  userId: string,
  input: {
    name?: unknown;
    address?: unknown;
    scheduleWeekdays?: unknown;
    scheduleWeekend?: unknown;
  }
) => {
  await assertCanManageCorporate(chatId, userId);
  const existing = await findOffice(chatId, officeId);

  const data: Record<string, unknown> = {};
  if (input.name !== undefined || input.address !== undefined) {
    const checked = assertOfficeInput({
      name: input.name ?? existing.name,
      address: input.address ?? existing.address,
    });
    data.name = checked.name;
    data.address = checked.address;
  }
  if (input.scheduleWeekdays !== undefined) {
    data.scheduleWeekdays = String(input.scheduleWeekdays) || null;
  }
  if (input.scheduleWeekend !== undefined) {
    data.scheduleWeekend = String(input.scheduleWeekend) || null;
  }

  const updated = await prisma.corporateOffice.update({ where: { id: existing.id }, data });

  emitGroupEvent(chatId, {
    type: 'group:schedule_updated',
    chatId,
    timestamp: Date.now(),
  });

  return serializeOffice(updated);
};

export const deleteOffice = async (chatId: string, officeId: string, userId: string) => {
  await assertCanManageCorporate(chatId, userId);
  const existing = await findOffice(chatId, officeId);
  await prisma.corporateOffice.delete({ where: { id: existing.id } });

  emitGroupEvent(chatId, {
    type: 'group:schedule_updated',
    chatId,
    timestamp: Date.now(),
  });

  return { deleted: true, id: existing.id };
};

// ============================================================
// Витрина товаров/услуг
// ============================================================

const serializeShowcase = (i: {
  id: string;
  chatId: string;
  title: string;
  description: string | null;
  type: string;
  fileUrl: string | null;
  isActive: boolean;
  position: number;
  createdAt: bigint;
}) => ({
  id: i.id,
  chatId: i.chatId,
  title: i.title,
  description: i.description,
  type: i.type,
  fileUrl: i.fileUrl,
  isActive: i.isActive,
  position: i.position,
  createdAt: i.createdAt,
});

export const listShowcase = async (chatId: string, userId: string) => {
  await assertMember(chatId, userId);
  const rows = await prisma.corporateShowcaseItem.findMany({
    where: { chatId },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
  });
  return rows.map(serializeShowcase);
};

const assertShowcaseInput = (input: { title?: unknown }): { title: string } => {
  const title = String(input.title ?? '').trim();
  if (!title) throw new Error('Название товара обязательно');
  if (title.length > SHOWCASE_MAX_TITLE) {
    throw new Error(`Название товара не длиннее ${SHOWCASE_MAX_TITLE} символов`);
  }
  return { title };
};

export const createShowcaseItem = async (
  chatId: string,
  userId: string,
  input: {
    title?: unknown;
    description?: unknown;
    type?: unknown;
    fileUrl?: unknown;
    isActive?: unknown;
  }
) => {
  await assertCanManageCorporate(chatId, userId);
  const { title } = assertShowcaseInput(input);

  const last = await prisma.corporateShowcaseItem.findFirst({
    where: { chatId },
    orderBy: { position: 'desc' },
    select: { position: true },
  });

  const fileUrl =
    input.fileUrl !== undefined && input.fileUrl !== null ? String(input.fileUrl) : null;
  if (fileUrl && fileUrl.length > SHOWCASE_MAX_URL) {
    throw new Error(`Ссылка на файл не длиннее ${SHOWCASE_MAX_URL} символов`);
  }

  const created = await prisma.corporateShowcaseItem.create({
    data: {
      chatId,
      title,
      description:
        input.description !== undefined && input.description !== null
          ? String(input.description)
          : null,
      type: normalizeEnum(input.type, SHOWCASE_TYPES, 'product'),
      fileUrl,
      isActive: input.isActive === undefined ? true : !!input.isActive,
      position: (last?.position ?? -1) + 1,
      createdAt: nowSeconds(),
    },
  });

  emitGroupEvent(chatId, {
    type: 'group:showcase_updated',
    chatId,
    timestamp: Date.now(),
  });

  return serializeShowcase(created);
};

const findShowcaseItem = async (chatId: string, itemId: string) => {
  const item = await prisma.corporateShowcaseItem.findFirst({ where: { id: itemId, chatId } });
  if (!item) throw new Error('Позиция витрины не найдена');
  return item;
};

export const updateShowcaseItem = async (
  chatId: string,
  itemId: string,
  userId: string,
  input: {
    title?: unknown;
    description?: unknown;
    type?: unknown;
    fileUrl?: unknown;
    isActive?: unknown;
  }
) => {
  await assertCanManageCorporate(chatId, userId);
  const existing = await findShowcaseItem(chatId, itemId);

  const data: Record<string, unknown> = {};
  if (input.title !== undefined) {
    data.title = assertShowcaseInput(input).title;
  }
  if (input.description !== undefined) {
    data.description = input.description === null ? null : String(input.description);
  }
  if (input.type !== undefined) {
    data.type = normalizeEnum(input.type, SHOWCASE_TYPES, existing.type);
  }
  if (input.fileUrl !== undefined) {
    const fileUrl = input.fileUrl === null ? null : String(input.fileUrl);
    if (fileUrl && fileUrl.length > SHOWCASE_MAX_URL) {
      throw new Error(`Ссылка на файл не длиннее ${SHOWCASE_MAX_URL} символов`);
    }
    data.fileUrl = fileUrl;
  }
  if (input.isActive !== undefined) {
    data.isActive = !!input.isActive;
  }

  const updated = await prisma.corporateShowcaseItem.update({ where: { id: existing.id }, data });

  emitGroupEvent(chatId, {
    type: 'group:showcase_updated',
    chatId,
    timestamp: Date.now(),
  });

  return serializeShowcase(updated);
};

export const deleteShowcaseItem = async (chatId: string, itemId: string, userId: string) => {
  await assertCanManageCorporate(chatId, userId);
  const existing = await findShowcaseItem(chatId, itemId);
  await prisma.corporateShowcaseItem.delete({ where: { id: existing.id } });

  emitGroupEvent(chatId, {
    type: 'group:showcase_updated',
    chatId,
    timestamp: Date.now(),
  });

  return { deleted: true, id: existing.id };
};

// ============================================================
// Чаты клиентов/сотрудников (назначение админов)
// ============================================================

export const listAdditionalChats = async (chatId: string, userId: string) => {
  await assertMember(chatId, userId);
  const rows = await prisma.corporateChatAdmin.findMany({
    where: { chatId },
    orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
    include: {
      targetChat: { select: { id: true, name: true, type: true } },
      adminUser: { select: { id: true, username: true, displayName: true } },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    targetChatId: r.targetChatId,
    targetChat: r.targetChat,
    adminUserId: r.adminUserId,
    adminUser: r.adminUser,
    createdAt: r.createdAt,
  }));
};

export const setChatAdmin = async (
  chatId: string,
  userId: string,
  input: { kind?: unknown; targetChatId?: unknown; adminUserId?: unknown; action?: unknown }
) => {
  await assertCanManageCorporate(chatId, userId);

  const kind = normalizeEnum(input.kind, CHAT_ADMIN_KINDS, 'client');
  const targetChatId = String(input.targetChatId ?? '').trim();
  const adminUserId = String(input.adminUserId ?? '').trim();
  const action = String(input.action ?? 'add');

  if (!targetChatId) throw new Error('targetChatId обязателен');
  if (!adminUserId) throw new Error('adminUserId обязателен');

  const targetChat = await prisma.chat.findUnique({ where: { id: targetChatId } });
  if (!targetChat) throw new Error('Целевой чат не найден');

  if (action === 'remove') {
    const removed = await prisma.corporateChatAdmin.deleteMany({
      where: { chatId, targetChatId, adminUserId },
    });
    if (removed.count === 0) throw new Error('Назначение не найдено');

    emitGroupEvent(chatId, {
      type: 'group:chat_admin_changed',
      chatId,
      userId: adminUserId,
      adminChatId: targetChatId,
      timestamp: Date.now(),
    });

    return { removed: true, kind, targetChatId, adminUserId };
  }

  const admin = await prisma.user.findUnique({ where: { id: adminUserId } });
  if (!admin) throw new Error('Пользователь не найден');

  const created = await prisma.corporateChatAdmin.upsert({
    where: {
      chatId_targetChatId_adminUserId: { chatId, targetChatId, adminUserId },
    },
    update: { kind },
    create: { chatId, targetChatId, kind, adminUserId, createdAt: nowSeconds() },
  });

  emitGroupEvent(chatId, {
    type: 'group:chat_admin_changed',
    chatId,
    userId: adminUserId,
    adminChatId: targetChatId,
    timestamp: Date.now(),
  });

  return {
    id: created.id,
    kind: created.kind,
    targetChatId: created.targetChatId,
    adminUserId: created.adminUserId,
    createdAt: created.createdAt,
  };
};

// ============================================================
// Реклама
// ============================================================

export const createAdvertisingOrder = async (
  chatId: string,
  userId: string,
  input: { advertiserContact?: unknown; message?: unknown }
) => {
  await assertCanOrderAdvertising(chatId, userId);

  const contact = String(input.advertiserContact ?? '').trim();
  const message = String(input.message ?? '').trim();
  if (!contact) throw new Error('Контакт рекламодателя обязателен');
  if (contact.length > ADVERTISING_MAX_CONTACT) {
    throw new Error(`Контакт рекламодателя не длиннее ${ADVERTISING_MAX_CONTACT} символов`);
  }
  if (!message) throw new Error('Сообщение обязательно');

  const created = await prisma.advertisingOrder.create({
    data: {
      chatId,
      advertiserContact: contact,
      message,
      status: 'pending',
      createdAt: nowSeconds(),
    },
  });

  return {
    id: created.id,
    chatId: created.chatId,
    advertiserContact: created.advertiserContact,
    message: created.message,
    status: created.status,
    createdAt: created.createdAt,
  };
};

export const listAdvertisingOrders = async (chatId: string, userId: string) => {
  await assertCanOrderAdvertising(chatId, userId);
  const rows = await prisma.advertisingOrder.findMany({
    where: { chatId },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((r) => ({
    id: r.id,
    chatId: r.chatId,
    advertiserContact: r.advertiserContact,
    message: r.message,
    status: r.status,
    createdAt: r.createdAt,
  }));
};