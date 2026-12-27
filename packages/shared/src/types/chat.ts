// Chat and message types

export type ChatType = 'direct' | 'group' | 'channel';

export type UserRole = 'owner' | 'admin' | 'moderator' | 'member';

export type MessageStatus = 'sent' | 'delivered' | 'read' | 'failed';

// Не-файловые вложения (тик. 1795677071): сообщение с опросом/квизом/списком/
// персонали получает соответствующий тип — данные формы лежат в attachment.data.
export type MessageType =
  | 'text'
  | 'image'
  | 'file'
  | 'voice'
  | 'video'
  | 'poll'
  | 'quiz'
  | 'list_active'
  | 'list_passive'
  | 'personali'
  | 'system';

export interface Chat {
  id: string;
  type: ChatType;
  name?: string;
  avatarUrl?: string;
  inviteCode?: string;
  createdAt: number; // Unix timestamp in seconds
  updatedAt: number; // Unix timestamp in seconds
}

export interface Message {
  id: string;
  chatId: string;
  senderId: string;
  type: MessageType;
  content: string;
  replyToId?: string;
  editCount: number;
  deleted: boolean;
  status: MessageStatus;
  createdAt: number; // Unix timestamp in seconds
  updatedAt: number; // Unix timestamp in seconds
  // Тик. 1798401124, этап 1 «скрывать вместо удалять»: soft-delete.
  // Сервер отдаёт deletedAt/deletedById всем участникам, originalBody — только
  // автору/owner/admin (модель А, вопрос 24); canRestore/canViewOriginal —
  // готовые флаги прав для клиента.
  deletedAt?: string | number | null;
  deletedById?: string | null;
  originalBody?: string | null;
  canRestore?: boolean;
  canViewOriginal?: boolean;
}

export interface Attachment {
  id: string;
  messageId: string;
  type: 'image' | 'file' | 'voice' | 'video' | 'text' | 'poll' | 'quiz' | 'list_active' | 'list_passive' | 'personali';
  url: string;
  thumbnail?: string;
  size: number; // bytes
  name?: string;
  width?: number;
  height?: number;
  duration?: number; // seconds
  /** Не-файловые вложения (тик. 1795677071): данные формы, url пустой. */
  data?: Record<string, unknown>;
}

/**
 * Подробности интерактивного вложения (тик. 1796027870 A).
 * Ответ GET /api/attachments/:id/details.
 */
export interface AttachmentParticipantDetail {
  userId: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  /** Индексы отмеченных пунктов (пустой массив — участник открыл, но не отметил). */
  selected: number[];
  /** Unix seconds — время последнего ответа. */
  respondedAt: number;
}

export interface AttachmentBreakdownItem {
  index: number;
  count: number;
  /** Процент от проголосовавших, 0 если ответов нет. */
  percent: number;
  /** Отображаемые имена для tooltip (обрезаны сверху). */
  names: string[];
  /** Сколько голосов не попало в names (для «+N» в tooltip). */
  extra: number;
}

/**
 * Отложенное сообщение (тик. 1796027870 C7).
 * Ответ POST/GET /api/chats/:id/scheduled.
 */
export interface ScheduledMessageDto {
  id: string;
  chatId: string;
  authorId: string;
  content: string;
  type: string;
  attachments: unknown;
  replyToId: string | null;
  /** Unix seconds. */
  sendAt: number;
  status: 'pending' | 'sent' | 'canceled' | 'failed';
  sentMessageId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface AttachmentDetailsResponse {
  attachmentId: string;
  messageId: string;
  chatId: string;
  type: string;
  /** Вопрос опроса/квиза или название списка. */
  title: string;
  /** Пункты: options у poll/quiz, items у списков. */
  options: string[];
  /** Только для quiz: индекс правильного пункта, null если не задан. */
  correctIndex: number | null;
  multiple: boolean;
  stats: {
    /** Уникальные авторы ответов. */
    responded: number;
    /** Уникальные прочитавшие сообщение с вложением. */
    viewed: number;
    /** Участники чата (знаменатель для viewed). */
    totalMembers: number;
    /** Уникальные участники действия (производно от responded). */
    used: number;
  };
  participants: AttachmentParticipantDetail[];
  breakdown: AttachmentBreakdownItem[];
}
