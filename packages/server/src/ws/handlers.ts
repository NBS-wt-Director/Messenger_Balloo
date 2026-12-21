import { PrismaClient } from '@prisma/client';
import {
  AuthenticatedWebSocket,
  WsChatJoin,
  WsChatLeave,
  WsIncomingMessage,
  WsOutgoingMessage,
  WsMessageReceived,
  WsMessageRead,
  WsMessageSent,
  WsTypingStart,
  WsTypingStop,
  WsPresenceUpdate,
  WsStoryView,
  WsReactionAdd,
  WsReactionRemove,
  serializeWsMessage,
} from './types';
import { roomManager } from './room-manager';
import { sendMessage as sendMessageService } from '../services/messageService';
import {
  answerCall,
  declineCall,
  endCall as endCallService,
  noteCallActivity,
  failCall,
} from '../services/callService';

const prisma = new PrismaClient();

// ============================================================
// Обработка входящих сообщений
// ============================================================

export const handleWsMessage = async (
  ws: AuthenticatedWebSocket,
  data: string
): Promise<void> => {
  let parsed: WsIncomingMessage;

  try {
    parsed = JSON.parse(data) as WsIncomingMessage;
  } catch {
    sendError(ws, 'INVALID_JSON', 'Неверный формат JSON');
    return;
  }

  // Валидация обязательных полей
  if (!parsed.type) {
    sendError(ws, 'MISSING_TYPE', 'Отсутствует поле type');
    return;
  }

  try {
    switch (parsed.type) {
      case 'chat.join':
        await handleChatJoin(ws, parsed);
        break;

      case 'chat.leave':
        handleChatLeave(ws, parsed);
        break;

      case 'message.send':
        await handleMessageSend(ws, parsed);
        break;

      case 'message.read':
        await handleMessageRead(ws, parsed);
        break;

      case 'typing.start':
        handleTypingStart(ws, parsed);
        break;

      case 'typing.stop':
        handleTypingStop(ws, parsed);
        break;

      case 'presence.update':
        handlePresenceUpdate(ws, parsed);
        break;

      case 'story.view':
        await handleStoryView(ws, parsed);
        break;

      case 'reaction.add':
        await handleReactionAdd(ws, parsed);
        break;

      case 'reaction.remove':
        await handleReactionRemove(ws, parsed);
        break;

      case 'call.start':
        await handleCallStart(ws, parsed);
        break;

      case 'call.answer':
        await handleCallAnswer(ws, parsed);
        break;

      case 'call.decline':
        await handleCallDecline(ws, parsed);
        break;

      case 'call.end':
        await handleCallEnd(ws, parsed);
        break;

      case 'call.signal':
        await handleCallSignal(ws, parsed);
        break;

      case 'call.heartbeat':
        handleCallHeartbeat(ws, parsed);
        break;

      case 'call.fail':
        await handleCallFail(ws, parsed);
        break;

      default:
        sendError(ws, 'UNKNOWN_TYPE', `Неизвестный тип сообщения: ${(parsed as any).type}`);
    }
  } catch (error) {
    console.error(`[WS] Error handling message type ${(parsed as any).type}:`, error);
    sendError(ws, 'INTERNAL_ERROR', 'Внутренняя ошибка сервера');
  }
};

// ============================================================
// chat.join / chat.leave — подписка на комнату чата
// ============================================================

/**
 * Без этого обработчика комнаты чатов были бы пусты всегда: joinRoom()
 * вызывался только для 'presence:global', поэтому broadcast новых сообщений
 * уходил в никуда и получатель видел сообщение только после перезагрузки.
 * Клиент web шлёт chat.join при открытии чата (ChatViewScreen.tsx).
 */
const handleChatJoin = async (ws: AuthenticatedWebSocket, msg: WsChatJoin): Promise<void> => {
  const chatId = String(msg.chatId ?? '');

  if (!chatId) {
    sendError(ws, 'MISSING_CHAT_ID', 'Для chat.join обязателен chatId');
    return;
  }

  // Подписывать можно только тот чат, в котором ты участник — иначе любой
  // клиент по чужому chatId получал бы чужие сообщения в реальном времени.
  const member = await prisma.userChat.findFirst({
    where: { userId: ws.userId, chatId },
  });

  if (!member) {
    sendError(ws, 'NOT_IN_CHAT', 'Вы не участник этого чата');
    return;
  }

  roomManager.joinRoom(chatId, ws);

  ws.ws.send(
    serializeWsMessage({
      type: 'chat.joined',
      chatId,
      members: roomManager.getRoomMembers(chatId).size,
    })
  );
};

const handleChatLeave = (ws: AuthenticatedWebSocket, msg: WsChatLeave): void => {
  const chatId = String(msg.chatId ?? '');
  if (!chatId) return;
  roomManager.leaveRoom(chatId, ws);
};

// ============================================================
// message.send — отправка сообщения в чат
// ============================================================

const handleMessageSend = async (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'message.send' }
): Promise<void> => {
  const { chatId, content, messageType = 'text', replyToId } = msg;

  // Проверка: существует ли чат
  const chat = await prisma.chat.findUnique({
    where: { id: chatId },
  });

  if (!chat) {
    sendError(ws, 'CHAT_NOT_FOUND', 'Чат не найден');
    return;
  }

  // Проверка: является ли пользователь участником чата
  const member = await prisma.userChat.findFirst({
    where: { userId: ws.userId, chatId },
  });

  if (!member) {
    sendError(ws, 'NOT_IN_CHAT', 'Вы не участник этого чата');
    return;
  }

  // Проверка: не заблокирован ли чат
  const chatSettings = await prisma.chatSettings.findUnique({
    where: { chatId },
  });

  if (chatSettings && !chatSettings.allowMessages) {
    sendError(ws, 'CHAT_MESSAGES_DISABLED', 'Отправка сообщений в этом чате запрещена');
    return;
  }

  // Единый путь создания сообщения с REST (controllers/messageController.ts):
  // unread, lastMessage у чата, вложения и broadcast в комнату делает сервис.
  // Прежая копия логики здесь не обновляла unread и молча падала на
  // JSON.stringify(BigInt) в serializeWsMessage.
  let payload: Awaited<ReturnType<typeof sendMessageService>>;
  try {
    payload = await sendMessageService(ws.userId, {
      chatId,
      type: messageType as any,
      content,
      replyToId: replyToId || undefined,
      attachments: msg.attachmentUrl
        ? [
            {
              type: msg.attachmentType || 'file',
              url: msg.attachmentUrl,
              name: msg.attachmentName,
              size: msg.attachmentSize,
              width: msg.attachmentWidth,
              height: msg.attachmentHeight,
              duration: msg.attachmentDuration,
            },
          ]
        : undefined,
    });
  } catch (error: any) {
    // Сервис говорит текстом (как и REST-контроллер, который его переводит в
    // 403/404). Здесь тот же смысл отдаётся кодом WS-контракта, а не
    // обезличенным INTERNAL_ERROR из handleWsMessage.
    const message = String(error?.message ?? '');
    // Тик. 1797749000: мут/бан участника чата (ChatMute/ChatBan).
    if (error?.code === 'CHAT_BANNED') {
      sendError(ws, 'CHAT_BANNED', message);
    } else if (error?.code === 'CHAT_MUTED') {
      sendError(ws, 'CHAT_MUTED_MEMBER', message);
    } else if (message.includes('не являетесь участником')) {
      sendError(ws, 'NOT_IN_CHAT', message);
    } else if (message.includes('заблокировали уведомления')) {
      sendError(ws, 'CHAT_MUTED', message);
    } else if (message.includes('не найдено')) {
      sendError(ws, 'CHAT_NOT_FOUND', message);
    } else {
      throw error;
    }
    return;
  }

  // Подтверждение отправителю. Собственное сообщение ему не возвращается
  // событием message.received — сервис исключает сокеты отправителя.
  const sentConfirmation: WsMessageSent = {
    type: 'message.sent',
    messageId: payload.id,
    chatId,
    senderId: ws.userId,
    content,
    messageType,
    timestamp: Number(payload.createdAt),
  };
  ws.ws.send(serializeWsMessage(sentConfirmation));
};

// ============================================================
// message.read — отметка прочтения
// ============================================================

const handleMessageRead = async (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'message.read' }
): Promise<void> => {
  const { chatId, messageId } = msg;

  // Обновление lastRead у участника чата
  await prisma.userChat.updateMany({
    where: {
      userId: ws.userId,
      chatId,
    },
    data: {
      lastRead: BigInt(Math.floor(Date.now() / 1000)),
    },
  });

  // Тик. 1796027870 A: фиксируем факт прочтения в MessageReadCount — иначе
  // «просмотрели N из M» в подробностях вложения всегда показало 0.
  if (messageId) {
    await prisma.messageReadCount.upsert({
      where: { messageId_userId: { messageId, userId: ws.userId } },
      create: { messageId, userId: ws.userId, readAt: BigInt(Math.floor(Date.now() / 1000)) },
      update: {},
    });
  }

  // Broadcast всем в комнате
  const broadcast: WsOutgoingMessage & { type: 'message.read.update' } = {
    type: 'message.read.update',
    chatId,
    messageId,
    readerId: ws.userId,
    readAt: BigInt(Math.floor(Date.now() / 1000)),
  };

  roomManager.broadcastToRoom(chatId, serializeWsMessage(broadcast));
};

// ============================================================
// typing.start / typing.stop — индикатор набора
// ============================================================

/**
 * Автостоп индикатора. roomManager.setTyping(true) сам через 5 с помечает
 * состояние false, но **рассылку не делает**: если клиент оборвался и не прислал
 * typing.stop, получатель навсегда остаётся с «печатает». Поэтому сервер сам
 * рассылает isTyping:false. Таймер сбрасывается на каждом typing.start, чтобы
 * индикатор не мигал у того, кто печатает длинное сообщение.
 */
const TYPING_AUTOSTOP_MS = 5_000;
const typingAutoStop = new Map<string, NodeJS.Timeout>();

const typingKey = (userId: string, chatId: string) => `${userId}:${chatId}`;

const broadcastTypingIndicator = (
  ws: AuthenticatedWebSocket,
  chatId: string,
  isTyping: boolean,
): void => {
  const indicator: WsOutgoingMessage & { type: 'typing.indicator' } = {
    type: 'typing.indicator',
    chatId,
    userId: ws.userId,
    userName: ws.username,
    isTyping,
  };
  roomManager.broadcastToRoom(chatId, serializeWsMessage(indicator), ws.ws);
};

const handleTypingStart = (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'typing.start' }
): void => {
  roomManager.setTyping(ws.userId, ws.username, msg.chatId, true);
  broadcastTypingIndicator(ws, msg.chatId, true);

  const key = typingKey(ws.userId, msg.chatId);
  const previous = typingAutoStop.get(key);
  if (previous) clearTimeout(previous);
  typingAutoStop.set(
    key,
    setTimeout(() => {
      typingAutoStop.delete(key);
      // Сокет мог закрыться между стартом и автостопом — broadcast это терпит,
      // но рассылать «печатает выключился» от умершего соединения смысла нет.
      if (ws.ws.readyState !== 1 /* WebSocket.OPEN */) return;
      roomManager.setTyping(ws.userId, ws.username, msg.chatId, false);
      broadcastTypingIndicator(ws, msg.chatId, false);
    }, TYPING_AUTOSTOP_MS),
  );
};

const handleTypingStop = (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'typing.stop' }
): void => {
  roomManager.setTyping(ws.userId, ws.username, msg.chatId, false);

  const pending = typingAutoStop.get(typingKey(ws.userId, msg.chatId));
  if (pending) {
    clearTimeout(pending);
    typingAutoStop.delete(typingKey(ws.userId, msg.chatId));
  }

  broadcastTypingIndicator(ws, msg.chatId, false);
};

// ============================================================
// presence.update — статус онлайн/оффлайн
// ============================================================

const handlePresenceUpdate = (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'presence.update' }
): void => {
  // Обновление статуса пользователя
  roomManager.setUserPresence(ws.userId, ws.username, msg.status);

  // Broadcast всем подключённым (для обновления онлайн-статуса в списке контактов)
  const broadcast: WsOutgoingMessage & { type: 'presence.update.broadcast' } = {
    type: 'presence.update.broadcast',
    userId: ws.userId,
    userName: ws.username,
    status: msg.status,
  };

  roomManager.broadcastAll(serializeWsMessage(broadcast));
};

// ============================================================
// story.view — просмотр истории
// ============================================================

const handleStoryView = async (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'story.view' }
): Promise<void> => {
  const { storyId } = msg;

  // Проверка: существует ли история
  const story = await prisma.story.findUnique({
    where: { id: storyId },
  });

  if (!story) {
    sendError(ws, 'STORY_NOT_FOUND', 'История не найдена');
    return;
  }

  // Проверка: не истекла ли история
  if (story.expiresAt && BigInt(story.expiresAt) < BigInt(Math.floor(Date.now() / 1000))) {
    sendError(ws, 'STORY_EXPIRED', 'История истекла');
    return;
  }

  // Проверка: не записан ли уже просмотр
  const existingView = await prisma.storyView.findFirst({
    where: {
      storyId,
      viewerId: ws.userId,
    },
  });

  if (!existingView) {
    await prisma.storyView.create({
      data: {
        storyId,
        viewerId: ws.userId,
        viewedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    });

    // Обновление счётчика просмотров
    await prisma.story.update({
      where: { id: storyId },
      data: {
        viewCount: { increment: 1 },
      },
    });
  }

  // Broadcast владельцу истории
  const broadcast: WsOutgoingMessage & { type: 'story.view.broadcast' } = {
    type: 'story.view.broadcast',
    storyId,
    viewerId: ws.userId,
    viewerName: ws.username,
    viewedAt: BigInt(Math.floor(Date.now() / 1000)),
  };

  roomManager.broadcastToRoom(`story:${storyId}`, serializeWsMessage(broadcast));
};

// ============================================================
// reaction.add / reaction.remove — реакции на сообщения
// ============================================================

const handleReactionAdd = async (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'reaction.add' }
): Promise<void> => {
  const { messageId, emoji } = msg;

  // Проверка: существует ли сообщение
  const message = await prisma.message.findUnique({
    where: { id: messageId },
  });

  if (!message) {
    sendError(ws, 'MESSAGE_NOT_FOUND', 'Сообщение не найдено');
    return;
  }

  // Создание/обновление реакции в БД
  await prisma.messageReaction.upsert({
    where: {
      messageId_userId: {
        messageId,
        userId: ws.userId,
      },
    },
    create: {
      messageId,
      userId: ws.userId,
      emoji,
      createdAt: BigInt(Math.floor(Date.now() / 1000)),
    },
    update: {
      emoji,
      updatedAt: BigInt(Math.floor(Date.now() / 1000)),
    },
  });

  // Broadcast всем в комнате чата
  const broadcast: WsOutgoingMessage & { type: 'reaction.update' } = {
    type: 'reaction.update',
    chatId: message.chatId,
    messageId,
    userId: ws.userId,
    emoji,
    action: 'add',
  };

  roomManager.broadcastToRoom(message.chatId, serializeWsMessage(broadcast));
};

const handleReactionRemove = async (
  ws: AuthenticatedWebSocket,
  msg: WsIncomingMessage & { type: 'reaction.remove' }
): Promise<void> => {
  const { messageId, emoji } = msg;

  // Удаление реакции из БД
  await prisma.messageReaction.deleteMany({
    where: {
      messageId,
      userId: ws.userId,
      emoji,
    },
  });

  const message = await prisma.message.findUnique({
    where: { id: messageId },
  });

  if (!message) return;

  // Broadcast всем в комнате чата
  const broadcast: WsOutgoingMessage & { type: 'reaction.update' } = {
    type: 'reaction.update',
    chatId: message.chatId,
    messageId,
    userId: ws.userId,
    emoji,
    action: 'remove',
  };

  roomManager.broadcastToRoom(message.chatId, serializeWsMessage(broadcast));
};

// ============================================================
// Call signaling handlers
// ============================================================

const handleCallStart = async (ws: AuthenticatedWebSocket, msg: any): Promise<void> => {
  const { callId, calleeId, type } = msg;
  if (!callId || !calleeId) {
    sendError(ws, 'INVALID_CALL', 'callId и calleeId обязательны');
    return;
  }

  const caller = await prisma.user.findUnique({
    where: { id: ws.userId },
    select: { username: true },
  });

  const outgoing: WsOutgoingMessage & { type: 'call.incoming' } = {
    type: 'call.incoming',
    callId,
    callerId: ws.userId,
    callerName: caller?.username || ws.userId,
    callType: type === 'video' ? 'video' : 'audio',
    timestamp: Date.now(),
  };

  roomManager.sendToUser(calleeId, serializeWsMessage(outgoing));
};

const handleCallAnswer = async (ws: AuthenticatedWebSocket, msg: any): Promise<void> => {
  const { callId } = msg;
  if (!callId) {
    sendError(ws, 'INVALID_CALL', 'callId обязателен');
    return;
  }

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });

  if (!call) {
    sendError(ws, 'CALL_NOT_FOUND', 'Звонок не найден');
    return;
  }

  // Тик. 1797603501 п.2: статус ringing → ongoing (таймер missed снимается).
  await answerCall(callId, ws.userId).catch((err) =>
    console.warn('[WS] answerCall failed:', err)
  );

  const user = await prisma.user.findUnique({
    where: { id: ws.userId },
    select: { username: true },
  });

  const otherParticipants = call.participants
    .filter(p => p.userId !== ws.userId)
    .map(p => p.userId);

  for (const userId of otherParticipants) {
    const outgoing: WsOutgoingMessage & { type: 'call.answered' } = {
      type: 'call.answered',
      callId,
      answeredBy: ws.userId,
      answeredByName: user?.username || ws.userId,
      timestamp: Date.now(),
    };
    roomManager.sendToUser(userId, serializeWsMessage(outgoing));
  }
};

const handleCallDecline = async (ws: AuthenticatedWebSocket, msg: any): Promise<void> => {
  const { callId } = msg;
  if (!callId) {
    sendError(ws, 'INVALID_CALL', 'callId обязателен');
    return;
  }

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });

  if (!call) {
    sendError(ws, 'CALL_NOT_FOUND', 'Звонок не найден');
    return;
  }

  // Тик. 1797603501 п.2: статус ringing → declined.
  await declineCall(callId, ws.userId).catch((err) =>
    console.warn('[WS] declineCall failed:', err)
  );

  const otherParticipants = call.participants
    .filter(p => p.userId !== ws.userId)
    .map(p => p.userId);

  for (const userId of otherParticipants) {
    const outgoing: WsOutgoingMessage & { type: 'call.declined' } = {
      type: 'call.declined',
      callId,
      declinedBy: ws.userId,
      timestamp: Date.now(),
    };
    roomManager.sendToUser(userId, serializeWsMessage(outgoing));
  }
};

const handleCallEnd = async (ws: AuthenticatedWebSocket, msg: any): Promise<void> => {
  const { callId } = msg;
  if (!callId) {
    sendError(ws, 'INVALID_CALL', 'callId обязателен');
    return;
  }

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });

  if (!call) {
    sendError(ws, 'CALL_NOT_FOUND', 'Звонок не найден');
    return;
  }

  // Тик. 1797603501 п.2: persist статуса ended (иначе история звонков не
  // знала о завершении — end шёл только по REST POST /api/calls/:id/end).
  let duration = 0;
  try {
    const result = await endCallService(ws.userId, callId);
    if (call.startedAt) {
      duration = result.endedAt - Number(call.startedAt);
    }
  } catch (err) {
    console.warn('[WS] endCall failed:', err);
  }

  const otherParticipants = call.participants
    .filter(p => p.userId !== ws.userId)
    .map(p => p.userId);

  for (const userId of otherParticipants) {
    const outgoing: WsOutgoingMessage & { type: 'call.ended' } = {
      type: 'call.ended',
      callId,
      endedBy: ws.userId,
      duration,
      timestamp: Date.now(),
    };
    roomManager.sendToUser(userId, serializeWsMessage(outgoing));
  }
};

/**
 * Тик. 1797603501 п.3: ретрансляция WebRTC-сигнализации (SDP offer/answer,
 * ICE-кандидаты) между участниками звонка. Сервер проверяет, что отправитель —
 * участник звонка, и пересылает кадр остальным с полем `from`.
 */
const handleCallSignal = async (ws: AuthenticatedWebSocket, msg: any): Promise<void> => {
  const { callId, data } = msg;
  if (!callId || !data) {
    sendError(ws, 'INVALID_CALL', 'callId и data обязательны');
    return;
  }

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });

  if (!call) {
    sendError(ws, 'CALL_NOT_FOUND', 'Звонок не найден');
    return;
  }

  const participants = call.participants.map((p) => p.userId);
  if (!participants.includes(ws.userId)) {
    sendError(ws, 'CALL_FORBIDDEN', 'Вы не участник этого звонка');
    return;
  }

  const outgoing: WsOutgoingMessage & { type: 'call.signal' } = {
    type: 'call.signal',
    callId,
    from: ws.userId,
    data,
    timestamp: Date.now(),
  };

  // Тик. 1797603504: сигнализация — активность по звонку (watchdog).
  noteCallActivity(callId);

  for (const userId of participants) {
    if (userId !== ws.userId) {
      roomManager.sendToUser(userId, serializeWsMessage(outgoing));
    }
  }
};

/**
 * Heartbeat активного звонка (тик. 1797603504): клиент шлёт каждые 20 с.
 * Отметка активности для watchdog зависшего ongoing.
 */
const handleCallHeartbeat = (ws: AuthenticatedWebSocket, msg: any): void => {
  const { callId } = msg;
  if (!callId) return;
  noteCallActivity(String(callId));
};

/**
 * Клиентский полный сброс после 3 неудачных попыток (тик. 1797603504 п.2):
 * сервер закрывает звонок со статусом `failed`, обе стороны получают
 * `call.failed` (отправляет failCall внутри callService).
 */
const handleCallFail = async (ws: AuthenticatedWebSocket, msg: any): Promise<void> => {
  const { callId, reason } = msg;
  if (!callId) {
    sendError(ws, 'INVALID_CALL', 'callId обязателен');
    return;
  }

  const call = await prisma.call.findUnique({
    where: { id: callId },
    include: { participants: { select: { userId: true } } },
  });

  if (!call) {
    sendError(ws, 'CALL_NOT_FOUND', 'Звонок не найден');
    return;
  }

  const participants = call.participants.map((p) => p.userId);
  if (!participants.includes(ws.userId)) {
    sendError(ws, 'CALL_FORBIDDEN', 'Вы не участник этого звонка');
    return;
  }

  await failCall(callId, typeof reason === 'string' && reason ? reason : 'Сбой соединения');
};

// ============================================================
// Утилиты
// ============================================================

const sendError = (ws: AuthenticatedWebSocket, code: string, message: string): void => {
  const error: WsOutgoingMessage & { type: 'error' } = {
    type: 'error',
    code,
    message,
  };
  ws.ws.send(serializeWsMessage(error));
};
