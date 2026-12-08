// replyPrivately.ts — «Ответить лично» (тикет 1796646000 S12, вариант А).
//
// Требование владельца (донор 1796583994 пункт 4): «ответить на сообщение …
// лично — пересылается в личную переписку, даже если она не создана — создаём».
// Кнопка «↩️ Ответить лично» живёт в MessageBubble; здесь сам сценарий:
//
//   1. direct-чат с автором: POST /api/chats {type:'direct'} — сервер отдаёт
//      существующий или создаёт новый (идемпотентно);
//   2. исходное сообщение пересылается копией в этот чат — иначе цитата
//      невозможна: сервер принимает replyToId только того же чата
//      (packages/server/src/services/messageService.ts:146 «Сообщение для
//      ответа не найдено»), а сообщение осталось в группе;
//   3. открываем direct и ставим цитату на копию — ответ печатается сразу там.
//
// Логика вынесена из ChatViewScreen (и зависимости инжектируются), чтобы
// сценарий был покрыт тестом без монтирования всего экрана чата.

import type { MessageWithSender, UserChat } from '@/store/chatStore';

/** Цитата в панели ответа (та же форма, что state replyTo в ChatViewScreen). */
export interface ReplyQuote {
  id: string;
  author: string;
  content: string;
  avatarUrl?: string;
}

export interface ReplyPrivatelyDeps {
  /** api.createDirectChat — find-or-create на сервере. */
  createDirectChat: (peerId: string) => Promise<Record<string, any>>;
  /** api.forwardMessages — пересылка 1..N сообщений в 1..N чатов. */
  forwardMessages: (
    messageIds: string[],
    chatIds: string[]
  ) => Promise<{ results: Array<{ chatId: string; message: any }> }>;
  /** Есть ли чат уже в списке (чтобы не переставлять существующий наверх). */
  hasChat: (chatId: string) => boolean;
  addChat: (chat: UserChat) => void;
  addMessage: (chatId: string, message: MessageWithSender) => void;
  navigate: (path: string) => void;
  setReplyTo: (quote: ReplyQuote | null) => void;
}

/** Имя автора цитаты — displayName, иначе @username, иначе «Пользователь». */
const authorName = (message: MessageWithSender): string =>
  message.sender?.displayName || message.sender?.username || 'Пользователь';

/**
 * Открывает direct-чат с автором сообщения и готовит ответ с цитатой.
 * Ошибку отдаём вызывающему: экран чата логирует её и не меняет состояние,
 * частичных переходов нет — переход только после успешной пересылки.
 */
export async function replyPrivatelyToMessage(
  message: MessageWithSender,
  deps: ReplyPrivatelyDeps
): Promise<void> {
  const authorId = message.sender?.id;
  if (!authorId) return;

  const chat = await deps.createDirectChat(authorId);
  if (!chat?.id) return;

  // Чат мог отсутствовать в сайдбаре (создан только что) — докладываем,
  // иначе после перехода список чатов не содержит активный чат.
  // Существующий чат не переставляем наверх: порядок списка меняет
  // последний открытый чат (тот же принцип, что в цикле /chat?userId=).
  if (!deps.hasChat(chat.id)) {
    deps.addChat({
      ...chat,
      joinedAt: chat.joinedAt ?? chat.createdAt ?? 0,
      pinned: !!chat.pinned,
      muted: !!chat.muted,
      unreadCount: chat.unreadCount ?? chat.unread ?? 0,
    } as UserChat);
  }

  // Копия исходного сообщения в direct — законный target для replyToId.
  const forwarded = await deps.forwardMessages([message.id], [chat.id]);
  const copy = forwarded?.results?.[0]?.message;
  if (!copy?.id) return;

  deps.addMessage(chat.id, {
    ...copy,
    sender: {
      id: copy.senderId || '',
      username: copy.sender?.username || '',
      displayName: copy.sender?.displayName,
      avatarUrl: copy.sender?.avatarUrl,
    },
  } as MessageWithSender);

  deps.setReplyTo({
    id: copy.id,
    author: authorName(message),
    content: message.content || '',
    avatarUrl: message.sender?.avatarUrl,
  });

  deps.navigate(`/chat/${chat.id}`);
}
