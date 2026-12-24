// Входящие PR-заявки СМИ (тик. 1798055800, решение владельца 23.12.2026,
// РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §31 п.9). Макет-источник: mockups/balloo-su/group-settings.html,
// Tab 4 «СМИ» → «📨 PR-заявки (входящие)».
//
// Отправитель заявки не авторизован (СМИ не зарегистрировано в Balloo),
// поэтому публичный POST защищён rate-limit'ом и валидацией контакта.
import { PrismaClient } from '@prisma/client';
import { emitGroupEvent } from './chatService';
import { sendEmail } from './emailService';

const prisma = new PrismaClient();

export const PR_REQUEST_STATUSES = ['pending', 'accepted', 'rejected'] as const;

const FROM_NAME_MAX = 120;
const FROM_CONTACT_MAX = 255;
const SUBJECT_MAX = 255;
const MESSAGE_MAX = 5000;
const RESPONSE_MAX = 5000;

const nowSeconds = (): bigint => BigInt(Math.floor(Date.now() / 1000));

const getUserRoleInChat = async (userId: string, chatId: string): Promise<string | null> => {
  const membership = await prisma.userChat.findUnique({
    where: { userId_chatId: { userId, chatId } },
    select: { role: true },
  });
  return membership?.role ?? null;
};

/** Список/ответ: owner/admin/moderator группы. */
const assertCanManagePr = async (chatId: string, userId: string): Promise<void> => {
  const role = await getUserRoleInChat(userId, chatId);
  if (!role) {
    throw new Error('Доступ запрещён: вы не участник чата');
  }
  if (!['owner', 'admin', 'moderator'].includes(role)) {
    throw new Error('Доступ запрещён: только owner, admin или moderator');
  }
};

const serializePr = (r: {
  id: string;
  groupId: string;
  fromName: string;
  fromContact: string;
  subject: string;
  message: string;
  status: string;
  responseText: string | null;
  respondedById: string | null;
  respondedAt: bigint | null;
  createdAt: bigint;
}) => ({
  id: r.id,
  groupId: r.groupId,
  fromName: r.fromName,
  fromContact: r.fromContact,
  subject: r.subject,
  message: r.message,
  status: r.status,
  responseText: r.responseText,
  respondedById: r.respondedById,
  respondedAt: r.respondedAt,
  createdAt: r.createdAt,
});

// ============================================================
// Публичная подача заявки (СМИ не авторизовано)
// ============================================================

export const createPrRequest = async (
  groupId: string,
  input: {
    fromName?: unknown;
    fromContact?: unknown;
    subject?: unknown;
    message?: unknown;
  }
) => {
  // PR-заявки принимаются только в группы типа «СМИ».
  const chat = await prisma.chat.findFirst({
    where: { id: groupId, type: 'group', groupType: 'media' },
    select: { id: true },
  });
  if (!chat) {
    throw new Error('Группа СМИ не найдена');
  }

  const fromName = String(input.fromName ?? '').trim();
  const fromContact = String(input.fromContact ?? '').trim();
  const subject = String(input.subject ?? '').trim();
  const message = String(input.message ?? '').trim();

  if (!fromName) throw new Error('Имя обязательно');
  if (fromName.length > FROM_NAME_MAX) {
    throw new Error(`Имя не длиннее ${FROM_NAME_MAX} символов`);
  }
  if (!fromContact) throw new Error('Контакт обязателен');
  if (fromContact.length > FROM_CONTACT_MAX) {
    throw new Error(`Контакт не длиннее ${FROM_CONTACT_MAX} символов`);
  }
  if (!subject) throw new Error('Тема обязательна');
  if (subject.length > SUBJECT_MAX) {
    throw new Error(`Тема не длиннее ${SUBJECT_MAX} символов`);
  }
  if (!message) throw new Error('Сообщение обязательно');
  if (message.length > MESSAGE_MAX) {
    throw new Error(`Сообщение не длиннее ${MESSAGE_MAX} символов`);
  }

  const created = await prisma.mediaPrRequest.create({
    data: {
      groupId: chat.id,
      fromName,
      fromContact,
      subject,
      message,
      status: 'pending',
      createdAt: nowSeconds(),
    },
  });

  // Уведомляем админов группы (roomManager рассылает участникам комнаты).
  emitGroupEvent(chat.id, {
    type: 'group:pr_request_received',
    chatId: chat.id,
    requestId: created.id,
    timestamp: Date.now(),
  });

  // Публичному отправителю возвращаем минимум — без внутренних полей.
  return { id: created.id, status: created.status, createdAt: created.createdAt };
};

// ============================================================
// Обработка заявок (owner/admin/moderator)
// ============================================================

export const listPrRequests = async (groupId: string, userId: string) => {
  await assertCanManagePr(groupId, userId);
  const rows = await prisma.mediaPrRequest.findMany({
    where: { groupId },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(serializePr);
};

export const respondPrRequest = async (
  groupId: string,
  requestId: string,
  userId: string,
  action: 'accept' | 'reject',
  responseText?: unknown
) => {
  await assertCanManagePr(groupId, userId);

  const request = await prisma.mediaPrRequest.findFirst({
    where: { id: requestId, groupId },
  });
  if (!request) {
    throw new Error('Заявка не найдена');
  }
  if (request.status !== 'pending') {
    throw new Error('Заявка уже обработана');
  }

  let response: string | null = null;
  if (responseText !== undefined && responseText !== null && String(responseText).trim()) {
    response = String(responseText).trim();
    if (response.length > RESPONSE_MAX) {
      throw new Error(`Ответ не длиннее ${RESPONSE_MAX} символов`);
    }
  }

  const updated = await prisma.mediaPrRequest.update({
    where: { id: request.id },
    data: {
      status: action === 'accept' ? 'accepted' : 'rejected',
      responseText: response,
      respondedById: userId,
      respondedAt: nowSeconds(),
    },
  });

  // Ответ автору — best-effort email, если контакт похож на адрес.
  if (updated.fromContact.includes('@')) {
    sendEmail({
      to: updated.fromContact,
      subject: `PR-заявка «${updated.subject}» — ${
        updated.status === 'accepted' ? 'принята' : 'отклонена'
      }`,
      html: `<p>${response ?? (updated.status === 'accepted' ? 'Ваша заявка принята.' : 'Ваша заявка отклонена.')}</p>`,
    }).catch(() => {
      // SMTP недоступен — не роняем запрос; статус уже сохранён.
    });
  }

  return serializePr(updated);
};
