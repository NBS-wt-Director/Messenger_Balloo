import { IncomingMessage } from 'http';
import { JwtPayload } from 'jsonwebtoken';

// ============================================================
// JWT payload для WebSocket аутентификации
// ============================================================

export interface WsJwtPayload extends JwtPayload {
  userId: string;
  email: string;
  username?: string;
  role?: string;
  type: 'access';
}

// ============================================================
// Подключённый WebSocket с авторизованным пользователем
// ============================================================

export interface AuthenticatedWebSocket {
  ws: import('ws').WebSocket;
  userId: string;
  email: string;
  username?: string;
  role?: string;
  lastPing: number;
  connectedAt: number;
}

// ============================================================
// Запрос handshake с данными авторизованного пользователя
// (verifyClient заполняет wsUser, connection-хендлер читает его)
// ============================================================

export interface WsAuthedRequest extends IncomingMessage {
  wsUser?: {
    userId: string;
    email: string;
    username?: string;
    role?: string;
  };
}

// ============================================================
// Типы WebSocket сообщений (direction: client→server)
// ============================================================

export type WsMessageType =
  | 'chat.join'
  | 'chat.leave'
  | 'message.send'
  | 'message.read'
  | 'typing.start'
  | 'typing.stop'
  | 'presence.update'
  | 'story.view'
  | 'reaction.add'
  | 'reaction.remove'
  | 'call.start'
  | 'call.answer'
  | 'call.decline'
  | 'call.end'
  | 'call.signal'
  | 'call.heartbeat'
  | 'call.fail';

// ============================================================
// Входящие сообщения от клиента
// ============================================================

export interface WsChatJoin {
  type: 'chat.join';
  chatId: string;
}

export interface WsChatLeave {
  type: 'chat.leave';
  chatId: string;
}

export interface WsMessageSend {
  type: 'message.send';
  chatId: string;
  content: string;
  messageType?: 'text' | 'image' | 'file' | 'voice' | 'video' | 'poll' | 'system';
  replyToId?: string;
  attachmentUrl?: string;
  attachmentType?: string;
  attachmentName?: string;
  attachmentSize?: number;
  attachmentWidth?: number;
  attachmentHeight?: number;
  attachmentDuration?: number;
}

export interface WsMessageRead {
  type: 'message.read';
  chatId: string;
  messageId: string;
  readAt: number;
}

export interface WsTypingStart {
  type: 'typing.start';
  chatId: string;
}

export interface WsTypingStop {
  type: 'typing.stop';
  chatId: string;
}

export interface WsPresenceUpdate {
  type: 'presence.update';
  status: 'online' | 'offline' | 'away';
}

export interface WsStoryView {
  type: 'story.view';
  storyId: string;
  viewedAt: number;
}

export interface WsReactionAdd {
  type: 'reaction.add';
  messageId: string;
  emoji: string;
}

export interface WsReactionRemove {
  type: 'reaction.remove';
  messageId: string;
  emoji: string;
}

export interface WsCallStart {
  type: 'call.start';
  callId: string;
  callerId: string;
  callerName: string;
  calleeId: string;
  callType: 'audio' | 'video';
  timestamp: number;
}

export interface WsCallAnswer {
  type: 'call.answer';
  callId: string;
  answeredBy: string;
  timestamp: number;
}

export interface WsCallDecline {
  type: 'call.decline';
  callId: string;
  declinedBy: string;
  timestamp: number;
}

export interface WsCallEnd {
  type: 'call.end';
  callId: string;
  endedBy: string;
  duration: number;
  timestamp: number;
}

/**
 * WebRTC-сигнализация (тик. 1797603501 п.3): SDP offer/answer или ICE-кандидат.
 * Сервер только ретранслирует кадр другим участникам звонка (`call.signal`
 * с полем `from`), не интерпретируя содержимое.
 */
export interface WsCallSignal {
  type: 'call.signal';
  callId: string;
  data: {
    sdp?: string;
    candidate?: unknown;
  };
}

/**
 * Heartbeat активного звонка (тик. 1797603504): клиент шлёт каждые 20 с,
 * пока звонок ongoing. Сервер использует это для watchdog зависшего звонка.
 */
export interface WsCallHeartbeat {
  type: 'call.heartbeat';
  callId: string;
}

/**
 * Клиентский полный сброс после 3 неудачных попыток переподключения
 * (тик. 1797603504 п.2): сервер закрывает звонок со статусом `failed`.
 */
export interface WsCallFail {
  type: 'call.fail';
  callId: string;
  reason?: string;
}

// Union type всех входящих сообщений
export type WsIncomingMessage =
  | WsChatJoin
  | WsChatLeave
  | WsMessageSend
  | WsMessageRead
  | WsTypingStart
  | WsTypingStop
  | WsPresenceUpdate
  | WsStoryView
  | WsReactionAdd
  | WsReactionRemove
  | WsCallStart
  | WsCallAnswer
  | WsCallDecline
  | WsCallEnd
  | WsCallSignal
  | WsCallHeartbeat
  | WsCallFail;

// ============================================================
// Исходящие сообщения от сервера (server→client)
// ============================================================

export interface WsChatJoined {
  type: 'chat.joined';
  chatId: string;
  /** Сколько сокетов теперь состоит в комнате — для диагностики на клиенте. */
  members: number;
}

export interface WsMessageSent {
  type: 'message.sent';
  messageId: string;
  chatId: string;
  senderId: string;
  content: string;
  messageType: string;
  timestamp: number;
}

export interface WsMessageReceived {
  type: 'message.received';
  chatId: string;
  /**
   * Сообщение в той же форме, что отдаёт REST
   * (POST/GET /api/chats/:chatId/messages): клиент вставляет объект в стор
   * без адаптации. BigInt-поля сериализуются в строку тем же реплейсером,
   * что и REST-ответ (app.ts, «BigInt JSON serializer»).
   */
  message: Record<string, any>;
  // Плоские поля ниже — обратная совместимость со старыми клиентами.
  messageId: string;
  senderId: string;
  senderName?: string;
  content: string;
  messageType: string;
  replyToId?: string;
  attachmentUrl?: string;
  timestamp: bigint | number;
}

export interface WsMessageReadUpdate {
  type: 'message.read.update';
  chatId: string;
  messageId: string;
  readerId: string;
  readAt: bigint;
}

/**
 * Тик. 1798401124 (этап 1 «скрывать вместо удалять», вопрос 23): сообщение
 * удалено (soft-delete). Раньше событие не шлось вообще — у второго участника
 * сообщение исчезало только после перезагрузки (баг из доклада п.34).
 * Рассылается ВСЕМ участникам чата (broadcastToRoom без исключений).
 */
export interface WsMessageDeleted {
  type: 'message.deleted';
  chatId: string;
  messageId: string;
  /** Время удаления (ISO-строка после JSON-сериализации Date). */
  deletedAt: Date | string | null;
}

/**
 * Тик. 1798401124: удалённое сообщение восстановлено автором/owner/admin.
 * Несёт полный объект сообщения (та же форма, что у message.received.message),
 * чтобы клиенты вернули текст без перезагрузки.
 */
export interface WsMessageRestored {
  type: 'message.restored';
  chatId: string;
  messageId: string;
  message: Record<string, any>;
}

export interface WsTypingIndicator {
  type: 'typing.indicator';
  chatId: string;
  userId: string;
  userName?: string;
  isTyping: boolean;
}

export interface WsPresenceUpdateBroadcast {
  type: 'presence.update.broadcast';
  userId: string;
  userName?: string;
  status: 'online' | 'offline' | 'away';
}

export interface WsStoryViewBroadcast {
  type: 'story.view.broadcast';
  storyId: string;
  viewerId: string;
  viewerName?: string;
  viewedAt: bigint;
}

export interface WsReactionUpdate {
  type: 'reaction.update';
  /** Тик. 1796027870 B1: chatId нужен клиенту, чтобы понять, в какой чат
   * применять событие (WS-комната не гарантирует, что сообщение из текущего). */
  chatId: string;
  messageId: string;
  userId: string;
  emoji: string;
  action: 'add' | 'remove';
}

export interface WsChatNotification {
  type: 'chat.notification';
  chatId: string;
  chatName?: string;
  senderId: string;
  senderName?: string;
  preview?: string;
  timestamp: number;
}

/**
 * Ответ на не-файловое вложение (тик. 1795894524): участник отметил пункт
 * активного списка / проголосовал в опросе. `counts` — счётчики по индексам
 * пунктов, `total` — сколько участников уже ответили. Рассылается в комнату
 * чата, чтобы у остальных обновлялись проценты и отметки.
 */
export interface WsAttachmentResponded {
  type: 'attachment.responded';
  chatId: string;
  messageId: string;
  attachmentId: string;
  counts: number[];
  total: number;
}

/**
 * Отложенное сообщение создано (тик. 1796027870 C7): автору приходит
 * подтверждение с временем отправки, чтобы UI обновил список/бейдж.
 */
export interface WsScheduledCreated {
  type: 'scheduled.created';
  scheduledMessageId: string;
  chatId: string;
  sendAt: number;
}

/** Отложенное сообщение отменено (тик. 1796027870 C7). */
export interface WsScheduledCanceled {
  type: 'scheduled.canceled';
  scheduledMessageId: string;
  chatId: string;
}

/**
 * Отложенное сообщение отправлено по времени (тик. 1796027870 C7): автору —
 * чтобы убрать его из списка отложенных и обновить счётчик бейджа.
 */
export interface WsScheduledSent {
  type: 'scheduled.sent';
  scheduledMessageId: string;
  chatId: string;
  messageId: string;
}

/**
 * Уведомление для морзе-тикера подвала и колокольчика (тик. 1795677854):
 * `source` — что случилось (чат/группа/контакт/приглашение/вызов/обновление),
 * `body` — тело для правого тикера. `moderation` добавлен тик. 1797603514
 * (предупреждения модерации и уведомления поддержки).
 */
export interface WsNotificationNew {
  type: 'notification.new';
  notificationId?: string;
  kind: 'chat' | 'group' | 'contact' | 'invite' | 'call' | 'update' | 'emergency' | 'moderation';
  source: string;
  body: string;
  priority: 'notification' | 'update' | 'emergency';
  timestamp: number;
}

export interface WsCallIncoming {
  type: 'call.incoming';
  callId: string;
  callerId: string;
  callerName: string;
  callType: 'audio' | 'video';
  timestamp: number;
}

/**
 * Групповой звонок (тик. 1797603508): приглашение, вход/выход участников,
 * отключение микрофона админом/инициатором (37.6), завершение.
 */
export interface WsCallGroupIncoming {
  type: 'call.group.incoming';
  callId: string;
  chatId: string;
  initiatorId: string;
  initiatorName: string;
  callType: 'audio' | 'video';
  participantLimit: number;
  timestamp: number;
}

export interface WsCallGroupJoined {
  type: 'call.group.joined';
  callId: string;
  userId: string;
  displayName: string;
  timestamp: number;
}

export interface WsCallGroupLeft {
  type: 'call.group.left';
  callId: string;
  userId: string;
  status: string;
  timestamp: number;
}

export interface WsCallGroupMuted {
  type: 'call.group.muted';
  callId: string;
  userId: string;
  muted: boolean;
  changedBy: string;
  timestamp: number;
}

export interface WsCallGroupEnded {
  type: 'call.group.ended';
  callId: string;
  endedBy: string;
  reason: string | null;
  timestamp: number;
}

/**
 * Медиастек группового звонка (тик. 1798282000): участник опубликовал
 * producer (микрофон/камера/демонстрация) — остальные подписываются через
 * REST `POST /api/calls/group/:id/transports/:transportId/consume`.
 */
export interface WsCallGroupProducerNew {
  type: 'call.group.producer.new';
  callId: string;
  producerId: string;
  userId: string;
  kind: 'audio' | 'video';
  displayName: string;
  /** 'camera' | 'screen' (appData клиента). */
  source: string | null;
  timestamp: number;
}

/** Поток участника закрыт (выключил камеру/стоп демонстрации/вышел). */
export interface WsCallGroupProducerClosed {
  type: 'call.group.producer.closed';
  callId: string;
  producerId: string;
  userId: string;
  timestamp: number;
}

export interface WsCallAnswered {
  type: 'call.answered';
  callId: string;
  answeredBy: string;
  answeredByName?: string;
  timestamp: number;
}

export interface WsCallDeclined {
  type: 'call.declined';
  callId: string;
  declinedBy: string;
  timestamp: number;
}

export interface WsCallEnded {
  type: 'call.ended';
  callId: string;
  endedBy: string;
  duration: number;
  timestamp: number;
}

/**
 * Ретранслированная WebRTC-сигнализация (тик. 1797603501 п.3): тот же кадр,
 * что прислал участник, плюс `from` — кто отправил (offer/answer/ICE).
 */
export interface WsCallSignalRelay {
  type: 'call.signal';
  callId: string;
  from: string;
  data: {
    sdp?: string;
    candidate?: unknown;
  };
  timestamp: number;
}

/** Звонок без ответа 90 с (тик. 1797603501 п.5, ответ 39). */
export interface WsCallMissed {
  type: 'call.missed';
  callId: string;
  timestamp: number;
}

/** Инициатор отменил звонок до ответа (тик. 1797603501 п.5, ответ 39). */
export interface WsCallCancelled {
  type: 'call.cancelled';
  callId: string;
  cancelledBy: string;
  timestamp: number;
}

/** Звонок принудительно закрыт после сбоя/зависания (тик. 1797603504). */
export interface WsCallFailed {
  type: 'call.failed';
  callId: string;
  reason: string;
  timestamp: number;
}

export interface WsError {
  type: 'error';
  code: string;
  message: string;
}

export interface WsPing {
  type: 'ping';
  timestamp: number;
}

export interface WsPong {
  type: 'pong';
  timestamp: number;
}

/**
 * Группы (решение владельца 23.12.2026, тик. 1798026591, ответ 10):
 * события `group:*` для группы/канала. Полезная нагрузка минимальна —
 * клиент по `chatId` перечитывает состояние или обновляет стор.
 */
export interface WsGroupCreated {
  type: 'group:created';
  chatId: string;
  name: string;
  createdBy: string;
  timestamp: number;
}

export interface WsGroupUpdated {
  type: 'group:updated';
  chatId: string;
  updatedBy: string;
  timestamp: number;
}

export interface WsGroupMemberJoined {
  type: 'group:member_joined';
  chatId: string;
  userId: string;
  role: string;
  timestamp: number;
}

export interface WsGroupMemberRoleChanged {
  type: 'group:member_role_changed';
  chatId: string;
  userId: string;
  role: string;
  changedBy: string;
  timestamp: number;
}

export interface WsGroupTemplateCreated {
  type: 'group:template_created';
  chatId: string;
  templateId: string;
  timestamp: number;
}

export interface WsGroupTemplateUpdated {
  type: 'group:template_updated';
  chatId: string;
  templateId: string;
  timestamp: number;
}

export interface WsGroupTemplateDeleted {
  type: 'group:template_deleted';
  chatId: string;
  templateId: string;
  timestamp: number;
}

export interface WsGroupShowcaseUpdated {
  type: 'group:showcase_updated';
  chatId: string;
  itemId?: string;
  timestamp: number;
}

export interface WsGroupScheduleUpdated {
  type: 'group:schedule_updated';
  chatId: string;
  timestamp: number;
}

export interface WsGroupChatAdminChanged {
  type: 'group:chat_admin_changed';
  chatId: string;
  userId: string;
  adminChatId: string;
  timestamp: number;
}

export interface WsGroupPrRequestReceived {
  type: 'group:pr_request_received';
  chatId: string;
  requestId: string;
  timestamp: number;
}

export interface WsGroupLocalizationUpdated {
  type: 'group:localization_updated';
  chatId: string;
  timestamp: number;
}

/**
 * Голосовые каналы группы (тик. 1798055407, решения владельца 24.12.2026 —
 * РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §33, В-1…В-5). События `voice.*`: присутствие в
 * канале, состояние микрофона, «трибуна» (pin), выгон модератором.
 */
export interface WsVoiceChannelPresence {
  type: 'voice.channel.presence';
  chatId: string;
  channelId: string;
  userId: string;
  displayName?: string;
  micMuted?: boolean;
  activeCount?: number;
  timestamp: number;
}

export interface WsVoiceMicState {
  type: 'voice.mic_state';
  chatId: string;
  channelId: string;
  userId: string;
  micMuted: boolean;
  changedBy: string;
  timestamp: number;
}

export interface WsVoicePinned {
  type: 'voice.pinned';
  chatId: string;
  channelId: string;
  userId: string;
  pinned: boolean;
  changedBy: string;
  timestamp: number;
}

export interface WsVoiceKicked {
  type: 'voice.kicked';
  chatId: string;
  channelId: string;
  userId: string;
  changedBy: string;
  timestamp: number;
}

export interface WsConnected {
  type: 'connected';
  userId: string;
  timestamp: number;
}

// Union type всех исходящих сообщений
export type WsOutgoingMessage =
  | WsChatJoined
  | WsMessageSent
  | WsMessageReceived
  | WsMessageReadUpdate
  | WsMessageDeleted
  | WsMessageRestored
  | WsTypingIndicator
  | WsPresenceUpdateBroadcast
  | WsStoryViewBroadcast
  | WsReactionUpdate
  | WsChatNotification
  | WsAttachmentResponded
  | WsScheduledCreated
  | WsScheduledCanceled
  | WsScheduledSent
  | WsNotificationNew
  | WsCallIncoming
  | WsCallGroupIncoming
  | WsCallGroupJoined
  | WsCallGroupLeft
  | WsCallGroupMuted
  | WsCallGroupEnded
  | WsCallGroupProducerNew
  | WsCallGroupProducerClosed
  | WsCallAnswered
  | WsCallDeclined
  | WsCallEnded
  | WsCallSignalRelay
  | WsCallMissed
  | WsCallCancelled
  | WsCallFailed
  | WsGroupCreated
  | WsGroupUpdated
  | WsGroupMemberJoined
  | WsGroupMemberRoleChanged
  | WsGroupTemplateCreated
  | WsGroupTemplateUpdated
  | WsGroupTemplateDeleted
  | WsGroupShowcaseUpdated
  | WsGroupScheduleUpdated
  | WsGroupChatAdminChanged
  | WsGroupPrRequestReceived
  | WsGroupLocalizationUpdated
  | WsVoiceChannelPresence
  | WsVoiceMicState
  | WsVoicePinned
  | WsVoiceKicked
  | WsError
  | WsPing
  | WsPong
  | WsConnected;

// ============================================================
// Утилитарные функции
// ============================================================

/**
 * JSON.stringify бросает TypeError на BigInt («Do not know how to serialize a
 * BigInt»), а timestamps в схеме Prisma — BigInt. Любой исходящий
 * ивент с `timestamp: message.createdAt` ронял обработку сообщения целиком
 * (клиент получал error INTERNAL_ERROR, рассылка не происходила).
 * Реплейсер совпадает с REST-сериализатором в app.ts: BigInt → строка.
 */
const bigIntReplacer = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? value.toString() : value;

export const serializeWsMessage = (msg: WsOutgoingMessage): string =>
  JSON.stringify(msg, bigIntReplacer);

export const deserializeWsMessage = (data: string): WsIncomingMessage =>
  JSON.parse(data) as WsIncomingMessage;
