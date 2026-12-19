// Chat Store — Zustand
// Chats, messages, active chat, typing indicators

import { create } from 'zustand';
import type { Chat, Message, ChatType, UserRole } from '@balloo/shared';
import { api } from '@/services/api';

export interface UserChat extends Chat {
  role?: UserRole;
  joinedAt: number;
  lastRead?: number;
  pinned: boolean;
  muted: boolean;
  unreadCount: number;
  lastMessage?: MessageWithSender;
  description?: string;
  /** id участников чата (тик. 1795369072) — прячем контакты с открытым чатом. */
  memberIds?: string[];
  /** Собеседник direct-чата (тик. 1795369072) — имя/аватар для списка чатов. */
  peer?: {
    id: string;
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
  } | null;
}

/** Ответы на интерактивное не-файловое вложение (тик. 1795894524). */
export interface AttachmentResponses {
  /** Сколько раз отмечен каждый пункт (индекс = индекс пункта). */
  counts: number[];
  /** Пункты, отмеченные текущим пользователем. */
  mine: number[];
  /** Сколько участников чата уже ответили. */
  total: number;
  /** false для list_passive и файлов — интерактив отключён. */
  interactive: boolean;
}

/**
 * Вложение сообщения — как отдаёт сервер
 * (messageService.ts:362-372, ws/handlers.ts:211-220): массив `attachments`.
 */
export interface MessageAttachment {
  id?: string;
  /** image | video | audio | file | text | poll | quiz | list_active | list_passive | personali */
  type: string;
  url: string;
  thumbnail?: string | null;
  name?: string | null;
  size?: number;
  width?: number | null;
  height?: number | null;
  duration?: number | null;
  /** Не-файловые вложения (тик. 1795677071): данные формы. */
  data?: Record<string, unknown> | null;
  /** Ответы участников (тик. 1795894524). */
  responses?: AttachmentResponses | null;
}

/** Возвращает пустой AttachmentResponses для заданного типа вложения. */
export function emptyResponses(isInteractive: boolean): AttachmentResponses {
  return {
    counts: [],
    mine: [],
    total: 0,
    interactive: isInteractive,
  };
}

export interface MessageWithSender extends Message {
  sender?: {
    id: string;
    username: string;
    displayName?: string;
    avatarUrl?: string;
  };
  replyTo?: {
    id: string;
    sender?: { username: string; displayName?: string; avatarUrl?: string };
    content: string;
  };
  forwarded?: boolean;
  /**
   * Источник пересылки (тик. 1796458062 B, решение Q4). Сервер отдаёт имя
   * автора и название чата сразу — метка рисуется без дополнительного запроса.
   */
  forwardedFrom?: {
    userId: string;
    chatId: string | null;
    at: string | number | null;
    sender: {
      id: string;
      username: string | null;
      displayName?: string | null;
      avatarUrl?: string | null;
    };
    chatName: string | null;
  };
  ai?: boolean;
  autoReply?: boolean;
  editHistory?: { old: string; new: string };
  reactions?: Array<{ emoji: string; userId: string }>;
  poll?: {
    question: string;
    options: Array<{ text: string; votes: number }>;
    votes?: number;
    anonymous?: boolean;
  };
  /** Вложения — массив (как отдаёт сервер). */
  attachments?: MessageAttachment[];
  /** Закреплено ли сообщение (тик. 1797603513 п.4; сервер отдаёт поле pinned). */
  pinned?: boolean;
  /** @deprecated одиночное вложение — legacy-форма; читать через resolveAttachments(). */
  attachment?: {
    name?: string;
    size?: number;
    url?: string;
    thumbnail?: string;
    duration?: number;
    width?: number;
    height?: number;
  };
}

export interface TypingUser {
  userId: string;
  username: string;
  avatarUrl?: string;
}

interface ChatState {
  // Chats
  chats: UserChat[];
  activeChatId: string | null;
  activeChat: UserChat | null;

  // Текущий пользователь (для isOwn в MessageList) — синхронизируется из AuthProvider
  currentUserId: string | null;
  setCurrentUserId: (userId: string | null) => void;

  // Messages
  messages: Record<string, MessageWithSender[]>;
  messagesCursor: Record<string, string | null>;
  hasMoreMessages: Record<string, boolean>;

  // Typing indicators
  typingUsers: Record<string, TypingUser[]>;

  // UI state
  searchQuery: string;
  isSidebarOpen: boolean;
  isChatInfoOpen: boolean;

  // Actions — Chats
  setChats: (chats: UserChat[]) => void;
  addChat: (chat: UserChat) => void;
  updateChat: (chatId: string, updates: Partial<UserChat>) => void;
  removeChat: (chatId: string) => void;
  setActiveChat: (chatId: string | null) => void;
  pinChat: (chatId: string) => void;
  muteChat: (chatId: string) => void;

  // Actions — Messages
  setMessages: (chatId: string, messages: MessageWithSender[]) => void;
  addMessage: (chatId: string, message: MessageWithSender) => void;
  updateMessage: (chatId: string, messageId: string, updates: Partial<MessageWithSender>) => void;
  deleteMessage: (chatId: string, messageId: string) => void;
  setMessagesCursor: (chatId: string, cursor: string | null) => void;
  setHasMoreMessages: (chatId: string, hasMore: boolean) => void;
  /**
   * Обновить ответы не-файлового вложения (тик. 1795894524): после своего клика
   * (ответ сервера) и после WS `attachment.responded` (клик другого участника).
   * `mine` меняется только своим ответом — в чужом мы его не знаем и не трогаем.
   */
  setAttachmentResponses: (
    chatId: string,
    messageId: string,
    attachmentId: string,
    responses: Partial<AttachmentResponses>
  ) => void;
  /**
   * Тик. 1796027870 (группа B): применить событие WS `reaction.update`
   * (add | remove) к списку реакций сообщения. Идемпотентно: повторный add
   * того же эмодзи от того же пользователя не дублирует запись, remove
   * несуществующей — не роняет стор.
   */
  applyReactionUpdate: (
    chatId: string,
    messageId: string,
    userId: string,
    emoji: string,
    action: 'add' | 'remove'
  ) => void;

  // Actions — Typing
  setTypingUsers: (chatId: string, users: TypingUser[]) => void;
  addTypingUser: (chatId: string, user: TypingUser) => void;
  removeTypingUser: (chatId: string, userId: string) => void;

  // Actions — UI
  setSearchQuery: (query: string) => void;
  setSidebarOpen: (isOpen: boolean) => void;
  setChatInfoOpen: (isOpen: boolean) => void;

  // Utility
  getActiveChat: () => UserChat | null;
}

export const useChatStore = create<ChatState>()((set, get) => ({
  // State
  chats: [],
  activeChatId: null,
  activeChat: null,
  currentUserId: null,
  setCurrentUserId: (userId) => set({ currentUserId: userId }),
  messages: {},
  messagesCursor: {},
  hasMoreMessages: {},
  typingUsers: {},
  searchQuery: '',
  isSidebarOpen: true,
  isChatInfoOpen: false,

  // Chats
  setChats: (chats) => set({ chats }),

  addChat: (chat) =>
    set((state) => ({
      chats: [chat, ...state.chats.filter((c) => c.id !== chat.id)],
    })),

  updateChat: (chatId, updates) =>
    set((state) => ({
      chats: state.chats.map((c) =>
        c.id === chatId ? { ...c, ...updates } : c
      ),
    })),

  removeChat: (chatId) =>
    set((state) => ({
      chats: state.chats.filter((c) => c.id !== chatId),
      messages: Object.fromEntries(
        Object.entries(state.messages).filter(([id]) => id !== chatId)
      ),
    })),

  setActiveChat: (chatId) => {
    const chat = get().chats.find((c) => c.id === chatId) || null;
    set({ activeChatId: chatId, activeChat: chat, isChatInfoOpen: false });

    // Reset unread count
    if (chatId) {
      get().updateChat(chatId, { unreadCount: 0, lastRead: Date.now() });
    }
  },

  pinChat: (chatId) =>
    get().updateChat(chatId, { pinned: !get().chats.find((c) => c.id === chatId)?.pinned }),

  // Mute чата (тик. 1796458062 C4, решение Q8): optimistic-переключение +
  // PATCH /api/chats/:id/mute. Раньше mute жил только в Zustand и пропадал
  // после перезагрузки страницы. При ошибке сервера — откат.
  muteChat: (chatId) => {
    const previous = get().chats.find((c) => c.id === chatId)?.muted ?? false;
    const next = !previous;
    get().updateChat(chatId, { muted: next });
    api.setChatMuted(chatId, next).catch(() => {
      get().updateChat(chatId, { muted: previous });
    });
  },

  // Messages
  setMessages: (chatId: string, messages: MessageWithSender[]) =>
    set((state) => ({
      messages: { ...state.messages, [chatId]: messages },
    })),

  addMessage: (chatId, message) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [chatId]: [...(state.messages[chatId] || []), message],
      },
    })),

  updateMessage: (chatId, messageId, updates) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [chatId]: (state.messages[chatId] || []).map((m) =>
          m.id === messageId ? { ...m, ...updates } : m
        ),
      },
    })),

  deleteMessage: (chatId, messageId) =>
    set((state) => ({
      messages: {
        ...state.messages,
        [chatId]: (state.messages[chatId] || []).filter((m) => m.id !== messageId),
      },
    })),

  setMessagesCursor: (chatId, cursor) =>
    set((state) => ({
      messagesCursor: { ...state.messagesCursor, [chatId]: cursor },
    })),

  setHasMoreMessages: (chatId, hasMore) =>
    set((state) => ({
      hasMoreMessages: { ...state.hasMoreMessages, [chatId]: hasMore },
    })),

  // Typing
  setTypingUsers: (chatId, users) =>
    set((state) => ({
      typingUsers: { ...state.typingUsers, [chatId]: users },
    })),

  addTypingUser: (chatId, user) =>
    set((state) => ({
      typingUsers: {
        ...state.typingUsers,
        [chatId]: [
          ...state.typingUsers[chatId]?.filter((u) => u.userId !== user.userId) || [],
          user,
        ],
      },
    })),

  removeTypingUser: (chatId, userId) =>
    set((state) => ({
      typingUsers: {
        ...state.typingUsers,
        [chatId]: state.typingUsers[chatId]?.filter((u) => u.userId !== userId) || [],
      },
    })),

  // UI
  setSearchQuery: (query) => set({ searchQuery: query }),
  setSidebarOpen: (isOpen) => set({ isSidebarOpen: isOpen }),
  setChatInfoOpen: (isOpen) => set({ isChatInfoOpen: isOpen }),

  // Utility
  getActiveChat: () => get().activeChat,

  // Actions — Attachment responses (тик. 1795894524)
  setAttachmentResponses: (
    chatId: string,
    messageId: string,
    attachmentId: string,
    responses: Partial<AttachmentResponses>
  ) => set((state) => {
    const chatMessages = state.messages[chatId] || [];
    const msgIdx = chatMessages.findIndex((m) => m.id === messageId);
    if (msgIdx < 0) return state;
    const msg = chatMessages[msgIdx];
    const att = msg.attachments?.find((a) => a.id === attachmentId);
    if (!att) return state;
    const newResponses: AttachmentResponses = {
      ...(att.responses ?? emptyResponses(true)),
      ...responses,
    };
    // Build updated message with new responses
    const updatedMsg: MessageWithSender = {
      ...msg,
      attachments: msg.attachments?.map((a) =>
        a.id === attachmentId ? { ...a, responses: newResponses } : a
      ),
    };
    return {
      messages: {
        ...state.messages,
        [chatId]: msgIdx >= 0 && msgIdx < chatMessages.length
          ? [...chatMessages.slice(0, msgIdx), updatedMsg, ...chatMessages.slice(msgIdx + 1)]
          : state.messages[chatId],
      },
    };
  }),

  // Тик. 1796027870 B3: применяем WS reaction.update к сообщению.
  // Модель сервера — одна реакция на пользователя на сообщение (upsert).
  // Поэтому add: убираем любую прежнюю реакцию этого userId и ставим новую
  // (идемпотентно). remove: убираем точное совпадение userId+emoji.
  applyReactionUpdate: (chatId, messageId, userId, emoji, action) =>
    set((state) => {
      const chatMessages = state.messages[chatId] || [];
      const msgIdx = chatMessages.findIndex((m) => m.id === messageId);
      if (msgIdx < 0) return state;
      const msg = chatMessages[msgIdx];
      const prev = msg.reactions || [];
      let next: Array<{ emoji: string; userId: string }>;
      if (action === 'add') {
        const withoutUser = prev.filter((r) => r.userId !== userId);
        const alreadySame = withoutUser.length === prev.length - 1 &&
          prev.some((r) => r.userId === userId && r.emoji === emoji);
        next = alreadySame ? prev : [...withoutUser, { emoji, userId }];
      } else {
        next = prev.filter((r) => !(r.userId === userId && r.emoji === emoji));
      }
      if (next === prev) return state;
      const updatedMsg: MessageWithSender = { ...msg, reactions: next };
      const nextMessages = chatMessages.slice();
      nextMessages[msgIdx] = updatedMsg;
      return {
        messages: {
          ...state.messages,
          [chatId]: nextMessages,
        },
      };
    }),
}));
