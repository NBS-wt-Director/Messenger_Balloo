// ChatViewScreen — окно активного чата (P34: редизайн по mockups/balloo-su/chats.html)
// Структура макета: .content → chat-header → messages → reply-panel → input-area.
// Интеграция с WebSocket для realtime.

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useChatStore, type MessageWithSender, type MessageAttachment } from '@/store/chatStore';
import { useAuthStore } from '@/store/authStore';
import { seedPresenceFromRest } from '@/store/presenceStore';
import { MessageList } from '@/components/chat/MessageList';
import { MessageInput, type MessageTemplate } from '@/components/chat/MessageInput';
import { AttachmentDetailsModal } from '@/components/chat/AttachmentDetailsModal';
import { ScheduledMessagesModal } from '@/components/chat/ScheduledMessagesModal';
import { AttachmentPanel } from '@/components/chat/AttachmentPanel';
import { ContactPickerModal } from '@/components/chat/ContactPickerModal';
import { AttachmentFormModal } from '@/components/chat/AttachmentFormModal';
import {
  type NonFileAttachmentType,
  type PendingNonFile,
  isNonFileType,
  nextAttachmentId,
} from '@/components/chat/attachmentTypes';
import { VoiceMessageModal } from '@/components/chat/VoiceMessageModal';
import { TextNoteModal } from '@/components/chat/TextNoteModal';
import { FileViewer } from '@/components/chat/FileViewer';
import { ForwardModal } from '@/components/chat/ForwardModal';
import { ChatHeader } from '@/components/chat/ChatHeader';
import { ChatSnapshotDialog } from '@/components/chat/ChatSnapshotDialog';
import InviteQrModal from '@/components/invite/InviteQrModal';
// Тик. 1798268485: настройки группы/канала — модалкой поверх чата (вместо
// перехода на отдельный экран /group/:id/settings).
import GroupSettingsScreen from '@/screens/groups/GroupSettingsScreen';
import ChannelSettingsScreen from '@/screens/channels/ChannelSettingsScreen';
import {
  ChatInfoPanel,
  MEMBERS_PAGE,
  type ChatInfoMember,
  type ChatInfoAttachment,
} from '@/components/chat/ChatInfoPanel';
import { ReplyPreview } from '@/components/chat/ReplyPreview';
import { ReactionPicker } from '@/components/chat/ReactionPicker';
import { EmptyChatState } from '@/components/chat/EmptyChatState';
import { ChatBanScreen } from '@/components/chat/ChatBanScreen';
import { api } from '@/services/api';
import { startGroupCall } from '@/services/groupCallService';
import { replyPrivatelyToMessage } from '@/components/chat/replyPrivately';
import { useUIStore } from '@/store/uiStore';

export const ChatViewScreen: React.FC = () => {
  const { chatId } = useParams<{ chatId?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    chats,
    activeChat,
    setActiveChat,
    setMessages,
    addMessage,
    updateMessage,
    setTypingUsers,
  } = useChatStore();

  // Тикет 1795560002: авто-создание direct-чата при переходе /chat?userId=<id>.
  // Кнопки «Написать» в ContactsScreen и PublicProfileScreen ведут сюда.
  const [chatCreateError, setChatCreateError] = useState<string | null>(null);
  useEffect(() => {
    if (chatId) return;
    const userId = searchParams.get('userId');
    if (!userId) return;

    let cancelled = false;
    (async () => {
      try {
        const chat = await api.createDirectChat(userId);
        if (cancelled) return;
        const state = useChatStore.getState();
        if (!state.chats.find((c) => c.id === chat.id)) {
          state.addChat({
            ...chat,
            joinedAt: chat.joinedAt ?? chat.createdAt ?? 0,
            pinned: !!chat.pinned,
            muted: !!chat.muted,
            unreadCount: chat.unreadCount ?? chat.unread ?? 0,
          });
        }
        // replace: не оставляем в истории /chat?userId= — иначе «Назад» снова
        // триггерит создание.
        navigate(`/chat/${chat.id}`, { replace: true });
      } catch (err: any) {
        if (!cancelled) {
          const message = err?.message || 'Не удалось открыть чат';
          setChatCreateError(message);
          // Тик. 1796727426: на мобиле после очистки query Outlet с баннером
          // размонтируется — дублируем ошибку в бегущую строку шапки.
          useUIStore.getState().showNotice(message);
          // чистим query чтобы не зацикливать
          setSearchParams({}, { replace: true });
        }
      }
    })();

    return () => { cancelled = true; };
  }, [chatId, searchParams, navigate, setSearchParams]);

  // State
  const [isLoading, setIsLoading] = useState(true);
  const [showInfo, setShowInfo] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; author: string; content: string; avatarUrl?: string } | null>(null);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [reactionAnchor, setReactionAnchor] = useState<HTMLElement | null>(null);
  const [reactionMessageId, setReactionMessageId] = useState<string | null>(null);
  // Тик. 1793873744: прежде здесь был useState typingTimeout, который больше
  // нигде не использовался — набор текста наружу не сообщался. Теперь refs:
  // таймер стопа и флаг «typing.start уже отправлен в этой сессии набора».
  const typingStopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingStartSent = useRef(false);
  // Сокет нужен не только внутри эффекта подключения: typing.* шлётся из
  // обработчика ввода, который живёт вне замыкания useEffect.
  const wsRef = useRef<WebSocket | null>(null);
  // Панель вложений (тик. 1792124253, макет attachment-panel.html)
  const [attachmentPanelOpen, setAttachmentPanelOpen] = useState(false);
  // Модалка записи голосового (тик. 1792160023, макет voice-message.html).
  // Тик. 1797059089: модалка теперь двухвкладочная (Аудио/Видео) —
  // recordTab выбирает стартовую вкладку при открытии.
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [recordTab, setRecordTab] = useState<'audio' | 'video'>('audio');
  // Тикет 1795560006: модалка текстовой заметки.
  const [textNoteOpen, setTextNoteOpen] = useState(false);
  // Тикет 1795677071: форма не-файлового вложения (slash-команда или панель)
  const [formType, setFormType] = useState<NonFileAttachmentType | null>(null);
  /** Тик. 1796027870 A4: открытая модалка подробностей вложения. */
  const [detailsAttachmentId, setDetailsAttachmentId] = useState<string | null>(null);
  /**
   * Пересылка (тик. 1796458062 B3): id сообщений, которые пересылают, либо null,
   * когда модалка закрыта. Массив — потому что переслать можно и несколько
   * сообщений сразу (решение Q5).
   */
  const [forwardIds, setForwardIds] = useState<string[] | null>(null);
  /** Режим выделения сообщений для пакетной пересылки. */
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  /** Идёт пересылка (кнопки блокируются до ответа сервера). */
  const [sendingForward, setSendingForward] = useState(false);
  /**
   * Тик. 1797663652 B-3: заблокирован ли собеседник открытого direct-чата.
   * null — состояние неизвестно (не личный чат или запрос не удался):
   * пункт меню тогда предлагает «Заблокировать».
   */
  const [peerBlocked, setPeerBlocked] = useState<boolean | null>(null);
  /** Тик. 1796027870 A5: счётчик WS-событий attachment.responded → рефетч модалки. */
  const [detailsRefreshSignal, setDetailsRefreshSignal] = useState(0);
  // WS-эффект закрыт на chatId, поэтому актуальное открытое вложение держим в ref.
  const detailsAttachmentIdRef = useRef<string | null>(null);
  useEffect(() => {
    detailsAttachmentIdRef.current = detailsAttachmentId;
  }, [detailsAttachmentId]);
  /** Тик. 1796027870 C7: открытая модалка отложенных сообщений. */
  const [scheduledOpen, setScheduledOpen] = useState(false);
  /** Текст поля ввода на момент клика по ⏱ — превью в модалке. */
  const [scheduledDraft, setScheduledDraft] = useState('');
  /** Сколько pending-сообщений на этот чат у автора — бейдж на кнопке ⏱. */
  const [scheduledCount, setScheduledCount] = useState(0);
  /**
   * Тик. 1797603513 п.4: текущий пользователь — админ этого чата
   * (право messages.moderate). Загружается при открытии чата из GET
   * /api/chats/:id/reactions — эндпоинт отдаёт myPermissions/myRole участника.
   */
  const [canModerate, setCanModerate] = useState(false);
  /**
   * Тик. 1797749000 п.8: текущий пользователь заблокирован в этом чате.
   * Заполняется, когда GET /api/chats/:id вернул 403 CHAT_BANNED: показываем
   * экран «Вы заблокированы в этом чате» с причиной и кнопкой «Обжаловать».
   */
  const [chatBan, setChatBan] = useState<{ reason: string | null } | null>(null);
  /** Право members.moderate — показывать меню мут/бан в панели участников. */
  const [canModerateMembers, setCanModerateMembers] = useState(false);
  /**
   * Тик. 1798197418: моя роль в этом чате — по ней меню чата показывает
   * «Настройки группы/канала» (owner/admin). Источник — GET /api/chats/:id/reactions
   * (myRole), с подстраховкой на role из store.
   */
  const [myChatRole, setMyChatRole] = useState<string | null>(null);
  const currentUserId = useAuthStore((s: any) => s.user?.id ?? null);

  // ── Тик. 1798208484 (п.6): модалка приглашений с QR (меню чата «📨 Пригласить»)
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  // ── Тик. 1798268485: настройки группы/канала модалкой (меню чата «⚙️ …»)
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  // Тик. 1798401127 (вопрос 28): диалог «📸 Снимок чата» (PNG) из меню чата.
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  /** Группы, где я owner/admin (только они доступны для выбора в модалке). */
  const [invitableGroups, setInvitableGroups] = useState<
    { id: string; name?: string; type?: string; avatarUrl?: string | null }[]
  >([]);

  const loadInvitableGroups = useCallback(async () => {
    try {
      const data: any = await api.getChats();
      const list: any[] = Array.isArray(data) ? data : data?.chats ?? [];
      setInvitableGroups(
        list
          .filter(
            (c) =>
              (c.type === 'group' || c.type === 'channel') &&
              ['owner', 'admin'].includes(c.role ?? '') &&
              c.id !== chatId
          )
          .map((c) => ({ id: c.id, name: c.name, type: c.type, avatarUrl: c.avatarUrl ?? null }))
      );
    } catch {
      setInvitableGroups([]);
    }
  }, [chatId]);

  // ── Тик. 1796379696 S3: данные правой панели (требования 1 и 4) ──────────
  // Участники подгружаются при ОТКРЫТИИ панели, а не вместе с чатом: панель
  // открыта редко, а в больших группах выборка полная (getChatInfo до правки
  // отдавал всех). Пагинация — MEMBERS_PAGE по 20, кнопка «…».
  const [infoMembers, setInfoMembers] = useState<ChatInfoMember[]>([]);
  const [infoMembersTotal, setInfoMembersTotal] = useState(0);
  const [infoMembersHasMore, setInfoMembersHasMore] = useState(false);
  const [loadingMoreMembers, setLoadingMoreMembers] = useState(false);
  const [infoAttachments, setInfoAttachments] = useState<ChatInfoAttachment[]>([]);

  const loadMembersPage = useCallback(async (offset: number) => {
    if (!chatId) return;
    if (offset > 0) setLoadingMoreMembers(true);
    try {
      const res = await api.getChatMembers(chatId, MEMBERS_PAGE, offset);
      const page: ChatInfoMember[] = (res?.members || []).map((m: any) => ({
        id: m.id,
        username: m.username,
        displayName: m.displayName ?? null,
        avatarUrl: m.avatarUrl ?? null,
        role: m.role,
        online: Boolean(m.online),
        // Тик. 1797749000 п.7: индикатор мута в списке участников.
        muted: Boolean(m.muted),
        mutedUntil: m.mutedUntil != null ? Number(m.mutedUntil) : null,
      }));
      // offset=0 — новая страница вместо списка; догрузка — дописать.
      setInfoMembers((prev) => (offset === 0 ? page : [...prev, ...page]));
      setInfoMembersTotal(Number(res?.memberCount ?? page.length));
      setInfoMembersHasMore(Boolean(res?.membersHasMore));
    } catch {
      // 404/сеть — панель остаётся с тем, что уже есть
    } finally {
      setLoadingMoreMembers(false);
    }
  }, [chatId]);

  useEffect(() => {
    if (!showInfo || !chatId) return;
    let cancelled = false;
    loadMembersPage(0);
    // Последние вложения чата: вкладка «all» (тик. 1796379696 S5 — сервер
    // отдаёт файлы + не-файловые + ссылки одним списком, сортировка по дате).
    api.getChatAttachments(chatId, 'all')
      .then((list: any[]) => {
        if (cancelled) return;
        setInfoAttachments(
          (list || []).slice(0, 10).map((a) => ({
            id: a.id,
            type: a.type,
            url: a.url,
            name: a.name ?? null,
            createdAt: Number(a.createdAt ?? 0),
            // Подпись опроса/квиза/списка берётся из payload (имени файла нет).
            data: a.data ?? null,
          })),
        );
      })
      .catch(() => { if (!cancelled) setInfoAttachments([]); });
    return () => { cancelled = true; };
  }, [showInfo, chatId, loadMembersPage]);

  const refreshScheduledCount = useCallback(async () => {
    if (!chatId) return;
    try {
      const list = await api.getScheduledMessages(chatId);
      setScheduledCount(list.filter((s) => s.status === 'pending').length);
    } catch {
      // 403/сеть — бейдж просто остаётся прежним, чат работает дальше
    }
  }, [chatId]);

  useEffect(() => {
    refreshScheduledCount();
  }, [refreshScheduledCount]);
  // Готовое не-файловое вложение ждёт добавления в массив панели
  const [incomingNonFile, setIncomingNonFile] = useState<PendingNonFile | null>(null);
  // Полноэкранный просмотрщик вложений (макет file-viewer.html, тик. 1795456886)
  const [viewer, setViewer] = useState<{ attachments: MessageAttachment[]; index: number } | null>(null);

  const handleFileView = useCallback(
    (attachment: MessageAttachment, index: number, all: MessageAttachment[]) => {
      // Тик. 1795677071: не-файловые вложения (опрос/квиз/списки/персонали) не
      // имеют url — просмотрщик по ним показал бы пустой файл. Открываем только
      // файловые и пересчитываем индекс выбранного элемента.
      const files = all.filter((a) => !isNonFileType(a.type));
      const picked = files.findIndex(
        (a) => a === attachment || (!!a.id && a.id === attachment.id)
      );
      setViewer({
        attachments: files.length > 0 ? files : [attachment],
        index: picked >= 0 ? picked : Math.max(0, Math.min(index, files.length - 1)),
      });
    },
    []
  );

  // Тикет 1795677071: открыть форму не-файлового вложения. Панель тоже
  // открываем — пользователь сразу видит, куда попадёт вложение.
  const openAttachmentForm = useCallback((type: NonFileAttachmentType) => {
    setFormType(type);
    setAttachmentPanelOpen(true);
  }, []);

  // Slash-команда из поля ввода: /poll_ и т.п. — открываем форму, не отправляем.
  const handleSlashCommand = useCallback(
    (cmd: string) => {
      if (isNonFileType(cmd)) openAttachmentForm(cmd);
    },
    [openAttachmentForm]
  );

  // Подтверждение формы: вложение кладётся в общий массив панели.
  const handleAddNonFile = useCallback(
    (type: NonFileAttachmentType, data: Record<string, unknown>) => {
      setIncomingNonFile({ kind: 'non-file', id: nextAttachmentId(), type, data });
      setFormType(null);
      setAttachmentPanelOpen(true);
    },
    []
  );

  // Load chat and messages
  useEffect(() => {
    if (!chatId) {
      setIsLoading(false);
      return;
    }

    const loadChat = async () => {
      setIsLoading(true);
      try {
        const chatData = await api.getChatInfo(chatId);

        // P34: чата может не быть в store (список ещё не загружен) —
        // добавляем, иначе activeChat = null и шапка чата не отрисуется
        const state = useChatStore.getState();
        if (chatData && !state.chats.find((c) => c.id === chatId)) {
          state.addChat({
            ...chatData,
            joinedAt: chatData.joinedAt ?? chatData.createdAt ?? 0,
            pinned: !!chatData.pinned,
            muted: !!chatData.muted,
            // Тикет 1795560003: сервер getChatInfo/getChats теперь отдаёт
            // unreadCount И unread — читаем оба для совместимости.
            unreadCount: chatData.unreadCount ?? chatData.unread ?? 0,
          });
        }
        setActiveChat(chatId);

        // Тик. 1797603513 п.4: права модерации чата (messages.moderate).
        // Эндпоинт реакций отдаёт myPermissions участника; для не-участника — 403.
        // typeof-страховка: юнит-тесты мокают api частично (без getChatReactions).
        if (typeof api.getChatReactions === 'function') {
          api
            .getChatReactions(chatId)
            .then((res) => {
              const perms: string[] = res?.myPermissions ?? [];
              setCanModerate(Boolean(perms.includes('messages.moderate')));
              // Тик. 1797749000 п.7: мут/бан участника — по members.moderate.
              setCanModerateMembers(Boolean(perms.includes('members.moderate')));
              // Тик. 1798197418: роль участника — для меню «Настройки группы».
              setMyChatRole((res as any)?.myRole ?? null);
            })
            .catch(() => {
              setCanModerate(false);
              setCanModerateMembers(false);
              setMyChatRole(null);
            });
        }

        // Тикет 1795560001: presence собеседника direct-чата из REST (members).
        if (chatData?.members && Array.isArray(chatData.members)) {
          seedPresenceFromRest(
            chatData.members.map((m: any) => ({ id: m.id, online: m.online }))
          );
        }

        const messagesData = await api.getMessages(chatId);
        const messagesWithSender: MessageWithSender[] = messagesData.map((m: any) => ({
          ...m,
          sender: {
            id: m.senderId,
            username: m.sender?.username || '',
            displayName: m.sender?.displayName,
            avatarUrl: m.sender?.avatarUrl,
          },
        }));
        setMessages(chatId, messagesWithSender);
      } catch (error: any) {
        // Тик. 1797749000 п.8: чатовый бан — отдельный экран с причиной и
        // «Обжаловать», а не редирект на /chat.
        if (error?.code === 'CHAT_BANNED' && error?.status === 403) {
          setChatBan({ reason: error?.details?.reason ?? null });
          setIsLoading(false);
          return;
        }
        // `chats` из замыкания рендера устаревает: чат мог появиться в сторе
        // строкой выше (addChat) или быть добавленным списком во время этого
        // await. Сверяемся с getState(), иначе первая же ошибка загрузки
        // выбрасывала пользователя из открытого чата на /chat.
        const localChat = useChatStore.getState().chats.find((c) => c.id === chatId);
        if (localChat) {
          setActiveChat(chatId);
        } else {
          navigate('/chat');
        }
      }
      setIsLoading(false);
    };

    loadChat();
  }, [chatId]);

  // WebSocket connection for real-time
  useEffect(() => {
    if (!chatId) return;

    const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3100';
    let ws: WebSocket | null = null;
    let cancelled = false;

    const connect = async () => {
      try {
        const response = await fetch(`${API_BASE}/api/auth/ws-token`, {
          method: 'GET',
          credentials: 'include',
        });

        if (!response.ok || cancelled) {
          console.log('[WS] No auth for WebSocket');
          return;
        }

        const { token } = await response.json();
        const wsUrl = `${API_BASE.replace('http', 'ws')}/ws/?token=${token}`;
        ws = new WebSocket(wsUrl);
      } catch {
        console.log('[WS] Connection failed');
        return;
      }

      if (!ws || cancelled) return;

      if (ws) {
        wsRef.current = ws;
        ws.onopen = () => {
          console.log('WS connected');
          ws!.send(JSON.stringify({ type: 'chat.join', chatId }));
        };

        ws.onmessage = (event) => {
          const data = JSON.parse(event.data);
          switch (data.type) {
            // Сервер доставляет новое сообщение событием message.received
            // (см. packages/server/src/ws/types.ts). Прежний case 'message.send'
            // слушал имя, которого сервер не отправляет никогда, поэтому
            // входящие сообщения появлялись только после перезагрузки.
            case 'message.received':
              if (data.chatId === chatId && data.message) {
                addMessage(chatId, {
                  ...data.message,
                  sender: data.message.sender
                    ? {
                        id: data.message.sender.id,
                        username: data.message.sender.username,
                        displayName: data.message.sender.displayName,
                        avatarUrl: data.message.sender.avatarUrl,
                      }
                    : { id: '', username: '' },
                });
              }
              break;
            // Тик. 1796027870 B5: сервер шлёт `message.read.update`
            // (ws/handlers.ts:278), а не `message.read` — прежний case
            // слушал несуществующее событие, галочки прочтения не
            // обновлялись в живом чате.
            case 'message.read.update':
              if (data.chatId === chatId) {
                updateMessage(chatId, data.messageId, { status: 'read' });
              }
              break;
            // Тик. 1793873744: сервер рассылает индикатор набор
            // событием typing.indicator ({chatId,userId,userName,isTyping}).
            // Прежние case 'typing.start'/'typing.stop' слушали имена ВХОДЯЩИХ
            // событий клиента, которых сервер не отправляет, — индикатор не
            // появлялся.
            case 'typing.indicator':
              if (data.chatId === chatId) {
                const current = useChatStore.getState().typingUsers[chatId] || [];
                if (data.isTyping) {
                  if (!current.some((u) => u.userId === data.userId)) {
                    setTypingUsers(chatId, [
                      ...current,
                      { userId: data.userId, username: data.userName },
                    ]);
                  }
                } else {
                  setTypingUsers(
                    chatId,
                    current.filter((u) => u.userId !== data.userId)
                  );
                }
              }
              break;
            // Тик. 1795894524: ответ на не-файловое вложение от другого участника.
            // Обновляем счётчики (counts/total) в store, чтобы проценты обновились
            // у всех, кто открыл чат.
            case 'attachment.responded':
              if (data.chatId === chatId) {
                useChatStore
                  .getState()
                  .setAttachmentResponses(chatId, data.messageId, data.attachmentId, {
                    counts: data.counts,
                    total: data.total,
                  });
                // Тик. 1796027870 A5: если открыта модалка этого вложения —
                // перезапрашиваем её детали, не закрывая.
                if (detailsAttachmentIdRef.current === data.attachmentId) {
                  setDetailsRefreshSignal((n) => n + 1);
                }
              }
              break;
            // Тик. 1796027870 C7: сервер подтвердил создание/отмену/отправку
            // отложенного сообщения автору — обновляем бейдж ⏱.
            case 'scheduled.created':
            case 'scheduled.canceled':
            case 'scheduled.sent':
              if (data.chatId === chatId) {
                refreshScheduledCount();
              }
              break;
            // Тик. 1796027870 B4: реакция от другого участника приходит по WS.
            // Применяем к сообщению без перезагрузки списка.
            case 'reaction.update':
              {
                // У WS reaction.update нет chatId в payload (см. ws/types.ts),
                // поэтому применяем по messageId в активном чате.
                const targetChatId = data.chatId || chatId;
                if (targetChatId && data.messageId) {
                  useChatStore
                    .getState()
                    .applyReactionUpdate(
                      targetChatId,
                      data.messageId,
                      data.userId,
                      data.emoji,
                      data.action === 'remove' ? 'remove' : 'add'
                    );
                }
              }
              break;
            // Тик. 1798401124: сервер рассылает message.deleted всем участникам
            // чата (баг «события удаления нет вообще» — доклад п.34). Сообщение
            // не убирается — заменяется плейсхолдером «Сообщение удалено».
            case 'message.deleted':
              if (data.chatId === chatId && data.messageId) {
                const prev = useChatStore
                  .getState()
                  .messages[chatId]
                  ?.find((m) => m.id === data.messageId);
                updateMessage(chatId, data.messageId, {
                  deleted: true,
                  content: '',
                  originalBody: prev?.content || '',
                  deletedAt: data.deletedAt ?? null,
                  deletedById: data.deletedById ?? null,
                });
              }
              break;
            // Тик. 1798401124: восстановление возвращает текст без перезагрузки.
            case 'message.restored':
              if (data.chatId === chatId && data.messageId && data.message) {
                updateMessage(chatId, data.messageId, {
                  ...data.message,
                  deleted: false,
                  deletedAt: null,
                  deletedById: null,
                  originalBody: null,
                });
              }
              break;
          }
        };

        ws.onclose = () => {
          console.log('WS disconnected');
        };
      }
    };

    connect();

    return () => {
      cancelled = true;
      // Тик. 1793873744: сокет и таймер набора принадлежат этому chatId —
      // при смене чата иначе остался бы висеть typing.stop от старого сокета.
      if (typingStopTimer.current) {
        clearTimeout(typingStopTimer.current);
        typingStopTimer.current = null;
      }
      typingStartSent.current = false;
      if (wsRef.current === ws) wsRef.current = null;
      if (ws) ws.close();
    };
  }, [chatId]);

  // Тик. 1793873744 — набор текста.
  // typing.start отправляется один раз на сессию набора (не на каждый символ),
  // typing.stop — по таймауту простоя и сразу после отправки. Без стопа
  // собеседник видел бы «печатает» до автостопа сервера (5 с).
  const TYPING_STOP_MS = 3000;

  const stopTyping = useCallback(() => {
    if (typingStopTimer.current) {
      clearTimeout(typingStopTimer.current);
      typingStopTimer.current = null;
    }
    if (!typingStartSent.current) return;
    typingStartSent.current = false;
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN && chatId) {
      socket.send(JSON.stringify({ type: 'typing.stop', chatId }));
    }
  }, [chatId]);

  const handleTyping = useCallback(() => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !chatId) return;

    if (!typingStartSent.current) {
      typingStartSent.current = true;
      socket.send(JSON.stringify({ type: 'typing.start', chatId }));
    }

    if (typingStopTimer.current) clearTimeout(typingStopTimer.current);
    typingStopTimer.current = setTimeout(stopTyping, TYPING_STOP_MS);
  }, [chatId, stopTyping]);

  // Отправка снимает индикатор немедленно, не дожидаясь таймаута.
  useEffect(() => () => stopTyping(), [stopTyping]);

  // Send message
  const handleSend = useCallback(
    async (content: string, type: string) => {
      if (!chatId || !content.trim()) return;

      stopTyping();
      try {
        const payload: any = { type, content };
        if (replyTo) {
          payload.replyToId = replyTo.id;
        }

        const result = await api.sendMessage(chatId, payload);

        const newMessage: MessageWithSender = {
          ...result,
          sender: {
            id: result.senderId || '',
            username: result.sender?.username || 'Вы',
            displayName: result.sender?.displayName,
            avatarUrl: result.sender?.avatarUrl,
          },
        };

        addMessage(chatId, newMessage);
        setReplyTo(null);
      } catch (error) {
        console.error('Failed to send message:', error);
      }
    },
    [chatId, replyTo, addMessage, stopTyping]
  );

  // ── Тик. 1798055600: шаблоны сообщений группы (кнопка 📝 в панели ввода) ──
  // Список грузится при открытии чата; выбор шаблона подставляет текст в поле
  // (делает MessageInput) и увеличивает usageCount на сервере.
  const [groupTemplates, setGroupTemplates] = useState<MessageTemplate[]>([]);

  const loadGroupTemplates = useCallback(async () => {
    if (!chatId || activeChat?.type !== 'group') {
      setGroupTemplates([]);
      return;
    }
    try {
      const list = await api.listTemplates(chatId);
      setGroupTemplates(Array.isArray(list) ? list : []);
    } catch {
      setGroupTemplates([]);
    }
  }, [chatId, activeChat?.type]);

  useEffect(() => {
    void loadGroupTemplates();
  }, [loadGroupTemplates]);

  const handleTemplateUse = useCallback(
    (tpl: MessageTemplate) => {
      if (!chatId) return;
      // Счётчик — не критичный путь: ошибка не должна мешать отправке.
      void api.useTemplate(chatId, tpl.id).catch(() => undefined);
      setGroupTemplates((prev) =>
        prev.map((t) => (t.id === tpl.id ? { ...t, usageCount: (t.usageCount ?? 0) + 1 } : t))
      );
    },
    [chatId]
  );

  // Перезагрузка сообщений чата — после отправки вложений из панели
  // (тик. 1792124253): сервер нормализует attachments, берём канонический список.
  const refreshMessages = useCallback(async () => {
    if (!chatId) return;
    try {
      const messagesData = await api.getMessages(chatId);
      const messagesWithSender: MessageWithSender[] = messagesData.map((m: any) => ({
        ...m,
        sender: {
          id: m.senderId,
          username: m.sender?.username || '',
          displayName: m.sender?.displayName,
          avatarUrl: m.sender?.avatarUrl,
        },
      }));
      setMessages(chatId, messagesWithSender);
    } catch {
      // сообщения останутся в store до следующей успешной загрузки
    }
  }, [chatId, setMessages]);

  // React to message — тик. 1796027870 B5: toggle. Если у текущего
  // пользователя уже стоит реакция с этим эмодзи — снимаем (DELETE),
  // иначе ставим/заменяем (POST). Оптимистично обновляем стор до ответа.
  const handleReact = useCallback(async (messageId: string, emoji: string) => {
    const currentUserId = useAuthStore.getState().user?.id;
    if (!chatId || !currentUserId) return;

    const msgs = useChatStore.getState().messages[chatId] || [];
    const msg = msgs.find((m) => m.id === messageId);
    const alreadyMine = msg?.reactions?.some(
      (r) => r.userId === currentUserId && r.emoji === emoji
    );

    // Оптимистично: сразу меняем локальное состояние, чтобы чип появился/
    // исчез без перезагрузки (B3 «реакция ставится и снимается кликом»).
    useChatStore
      .getState()
      .applyReactionUpdate(chatId, messageId, currentUserId, emoji, alreadyMine ? 'remove' : 'add');

    try {
      if (alreadyMine) {
        await api.removeReaction(messageId, emoji);
      } else {
        await api.reactToMessage(messageId, emoji);
      }
    } catch (error) {
      // Откат оптимистичного обновления при ошибке сервера
      useChatStore
        .getState()
        .applyReactionUpdate(chatId, messageId, currentUserId, emoji, alreadyMine ? 'add' : 'remove');
      console.error('Failed to toggle reaction:', error);
    }
  }, [chatId]);

  // Reply to message
  const handleReply = useCallback((message: MessageWithSender) => {
    setReplyTo({
      id: message.id,
      author: message.sender?.displayName || message.sender?.username || 'Пользователь',
      content: message.content || '',
      avatarUrl: message.sender?.avatarUrl,
    });
  }, []);

  // Edit message
  const handleEdit = useCallback(
    async (messageId: string, content: string) => {
      try {
        await api.updateMessage(messageId, content);
        updateMessage(chatId!, messageId, { content, editCount: 1 });
      } catch (error) {
        console.error('Failed to edit:', error);
      }
    },
    [chatId, updateMessage]
  );

  // Delete message
  // Тик. 1798401124, этап 1 «скрывать вместо удалять»: сервер делает soft-delete,
  // поэтому сообщение НЕ убирается из списка — оно становится плейсхолдером
  // «Сообщение удалено» (иначе восстановить его будет не с чего).
  const handleDelete = useCallback(
    async (messageId: string) => {
      if (!chatId) return;
      try {
        const res = await api.deleteMessage(messageId);
        // Оригинал прячем в originalBody: «показать оригинал» доступен только
        // автору/owner/admin (модель А), см. MessageBubble.
        const prev = useChatStore
          .getState()
          .messages[chatId]?.find((m) => m.id === messageId);
        updateMessage(chatId, messageId, {
          deleted: true,
          content: '',
          originalBody: prev?.content || '',
          deletedAt: res?.deletedAt ?? null,
          deletedById: res?.deletedById ?? null,
          canRestore: true,
          canViewOriginal: true,
        });
      } catch (error) {
        console.error('Failed to delete:', error);
      }
    },
    [chatId, updateMessage]
  );

  // Тик. 1798401124: восстановление удалённого сообщения (автор/owner/admin).
  // Сервер возвращает оригинал из originalBody — плейсхолдер заменяется без
  // перезагрузки чата.
  const handleRestore = useCallback(
    async (messageId: string) => {
      if (!chatId) return;
      try {
        const res = await api.restoreMessage(messageId);
        updateMessage(chatId, messageId, {
          deleted: false,
          deletedAt: null,
          deletedById: null,
          content: res?.content ?? '',
          originalBody: null,
          attachments: res?.attachments ?? [],
          canRestore: false,
          canViewOriginal: false,
        });
      } catch (error) {
        console.error('Failed to restore:', error);
      }
    },
    [chatId, updateMessage]
  );

  // Тик. 1797603513 п.4: закрепить сообщение (модерация чата, messages.moderate).
  // Серверная семантика POST /api/messages/:id/pin: новое сообщение закрепляется,
  // предыдущий пин в чате снимается — поэтому в сторе гасим все остальные pinned.
  const handlePin = useCallback(
    async (messageId: string) => {
      if (!chatId) return;
      try {
        await api.pinMessage(messageId);
        const state = useChatStore.getState();
        (state.messages[chatId] || []).forEach((m) => {
          if (m.pinned && m.id !== messageId) {
            state.updateMessage(chatId, m.id, { pinned: false });
          }
        });
        state.updateMessage(chatId, messageId, { pinned: true });
      } catch (error) {
        console.error('Failed to pin:', error);
      }
    },
    [chatId]
  );

  // Ответ на интерактивное не-файловое вложение (тик. 1795894524).
  const handleRespondAttachment = useCallback(
    async (attachmentId: string, itemIndex: number) => {
      try {
        const res = await api.respondAttachment(attachmentId, itemIndex);
        // Находим сообщение с этим вложением и обновляем responses
        const msgs = useChatStore.getState().messages[chatId!] || [];
        const msg = msgs.find((m) => m.attachments?.some((a) => a.id === attachmentId));
        if (msg) {
          useChatStore.getState().setAttachmentResponses(chatId!, msg.id, attachmentId, {
            counts: res.counts,
            mine: res.mine,
            total: res.total,
            interactive: res.interactive,
          });
        }
      } catch (error) {
        console.error('Failed to respond to attachment:', error);
      }
    },
    [chatId]
  );

  // Пересылка (тик. 1796458062 B): открывает модалку выбора чатов. В режиме
  // выделения пересылаются все отмеченные сообщения, иначе — одно.
  const handleForward = useCallback(
    (message: MessageWithSender) => {
      setSelectedIds(new Set([message.id]));
      setForwardIds([message.id]);
    },
    []
  );

  const toggleSelected = useCallback((message: MessageWithSender) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(message.id)) next.delete(message.id);
      else next.add(message.id);
      return next;
    });
  }, []);

  const exitSelectMode = useCallback(() => {
    setSelectMode(false);
    setSelectedIds(new Set());
  }, []);

  const forwardFromSelection = useCallback(() => {
    if (selectedIds.size === 0) return;
    setForwardIds(Array.from(selectedIds));
  }, [selectedIds]);

  // Тик. 1796458062 E: «Написать» на карточке контакта → существующий цикл
  // авто-создания direct-чата (тот же путь, что «Написать» в ContactsScreen).
  const handleContactWrite = useCallback(
    (contact: { userId: string }) => {
      navigate(`/chat?userId=${contact.userId}`);
    },
    [navigate]
  );

  /**
   * Тик. 1796646000 S12 (вариант А): «Ответить лично» — direct с автором
   * (создаётся, если его нет), туда пересылается исходное сообщение, и
   * ответ печатается уже в личке с цитатой на копию. Сценарий — в
   * components/chat/replyPrivately.ts (покрыт тестом).
   */
  const handleReplyPrivately = useCallback(
    async (message: MessageWithSender) => {
      const state = useChatStore.getState();
      try {
        await replyPrivatelyToMessage(message, {
          createDirectChat: api.createDirectChat,
          forwardMessages: api.forwardMessages,
          hasChat: (id) => Boolean(useChatStore.getState().chats.find((c) => c.id === id)),
          addChat: state.addChat,
          addMessage: state.addMessage,
          navigate,
          setReplyTo,
        });
      } catch (error) {
        console.error('Failed to open private reply:', error);
      }
    },
    [navigate]
  );

  /**
   * Звонок из шапки чата (тик. 1797603506): в direct-чате создаём звонок на
   * сервере (POST /api/calls, статус ringing) и открываем экран активного
   * звонка — тот же путь, что у CallStartModal (тик. 1797603501).
   * В группе/канале — групповой звонок (тик. 1797603508, POST /api/calls/group):
   * экран сигнализации `/group-call` (медиа-транспорт — mediasoup после coturn).
   */
  const handleCall = useCallback(
    async (type: 'audio' | 'video') => {
      if (!activeChat) return;
      if (activeChat.type === 'direct') {
        if (!activeChat.peer) return;
        try {
          const call = await api.startCall(activeChat.peer.id, type);
          navigate('/active-call', {
            state: {
              callId: call?.id,
              peerId: activeChat.peer.id,
              peerName: activeChat.peer.displayName || activeChat.peer.username || 'Собеседник',
              callType: type,
            },
          });
        } catch (error) {
          console.error('Failed to start call:', error);
        }
        return;
      }
      const res = await startGroupCall(activeChat.id, type);
      if (res.ok && res.callId) {
        navigate('/group-call', { state: { callId: res.callId } });
      } else if (res.error && res.error !== 'Звонок не начат') {
        useUIStore.getState().showNotice(res.error);
      }
    },
    [activeChat, navigate]
  );

  /**
   * Тик. 1797663652 B-3: состояние блокировки собеседника для пункта меню чата.
   * Список блокировок берётся с GET /api/users/me/blocked (тот же источник,
   * что у экрана «Заблокированные пользователи»).
   */
  const peerIdForBlock =
    activeChat?.type === 'direct' ? activeChat.peer?.id ?? null : null;

  useEffect(() => {
    if (!peerIdForBlock) {
      setPeerBlocked(null);
      return;
    }
    let cancelled = false;
    api
      .getBlockedUsers()
      .then((res) => {
        if (cancelled) return;
        const blocked = new Set<string>(
          ((res?.blocked ?? []) as { id?: string }[])
            .map((u) => u?.id)
            .filter((id): id is string => Boolean(id))
        );
        setPeerBlocked(blocked.has(peerIdForBlock));
      })
      .catch(() => {
        // Список недоступен (сеть/401) — пункт меню остаётся «Заблокировать».
        if (!cancelled) setPeerBlocked(null);
      });
    return () => {
      cancelled = true;
    };
  }, [peerIdForBlock]);

  /**
   * Тик. 1797663652 B-3: блокировка/разблокировка собеседника из меню чата.
   * Тот же путь, что в карточке контакта: POST/DELETE /api/users/:id/block.
   * В группе/канале пункт неактивен — сервер знает только user↔user-блокировку.
   */
  const handleToggleBlock = useCallback(async () => {
    if (!activeChat || activeChat.type !== 'direct' || !activeChat.peer) return;
    const peer = activeChat.peer;
    const name = peer.displayName || peer.username || 'пользователя';
    const blocking = peerBlocked !== true;
    const question = blocking
      ? `Заблокировать ${name}? Он не сможет писать вам и звонить.`
      : `Разблокировать ${name}?`;
    if (!window.confirm(question)) return;
    try {
      if (blocking) await api.blockUser(peer.id);
      else await api.unblockUser(peer.id);
      setPeerBlocked(blocking);
      useUIStore
        .getState()
        .showNotice(blocking ? 'Пользователь заблокирован' : 'Пользователь разблокирован');
    } catch (error: any) {
      useUIStore.getState().showNotice(error?.message || 'Не удалось изменить блокировку');
    }
  }, [activeChat, peerBlocked]);

  if (isLoading) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          background: 'var(--bg-primary)',
        }}
      >
        <div className="spinner" />
      </div>
    );
  }

  // Тик. 1797749000 п.8: чатовый бан — «Вы заблокированы в этом чате» + «Обжаловать».
  if (chatBan && chatId) {
    return (
      <ChatBanScreen
        chatId={chatId}
        reason={chatBan.reason}
        onBack={() => navigate('/chat')}
      />
    );
  }

  return (
    <div
      className="content content--chat"
      style={{ overflow: 'hidden', height: '100%' }} /* скролл внутри .messages */
    >
      {chatId ? (
        <>
          {/* Chat Header */}
          {activeChat && (
            <ChatHeader
              chat={activeChat}
              onCall={handleCall}
              onAttachments={() => setAttachmentPanelOpen((v) => !v)}
              // Тик. 1796379696 S3: клик по ⋮ больше НЕ открывает правую
              // панель — панель открывается кликом по названию (требование 1),
              // иначе одно действие делало два разных.
              onNameClick={() => setShowInfo((v) => !v)}
              // Требование 2: скрепка в меню чата = вложения этого чата.
              onViewAttachments={() => navigate(`/chats/${activeChat.id}/attachments`)}
              // Тик. 1798055407: голосовые каналы группы (MVP1).
              onVoiceChannels={() => navigate(`/group/${activeChat.id}/voice`)}
              // Тик. 1798208484 (п.6): «📨 Пригласить» — модалка приглашений с QR.
              onInvite={() => {
                void loadInvitableGroups();
                setInviteModalOpen(true);
              }}
              // Тик. 1798197418: меню администратора — настройки группы/канала
              // для owner/admin (у остальных пункт не показывается).
              // Тик. 1798268485: модалка поверх чата вместо перехода на экран.
              onSettings={
                ['owner', 'admin'].includes(myChatRole ?? activeChat.role ?? '')
                  ? () => setSettingsModalOpen(true)
                  : undefined
              }
              onSelectMessages={() => {
                setSelectMode(true);
                setSelectedIds(new Set());
              }}
              onPin={() => useChatStore.getState().pinChat(activeChat.id)}
              onMute={() => useChatStore.getState().muteChat(activeChat.id)}
              onArchive={() => api.archiveChat(activeChat.id).catch(() => {})}
              // Тик. 1798401127 (вопрос 28): «📸 Снимок чата» — серверный PNG
              // (format=png, анонимизация по умолчанию включена) вместо
              // заглушки «позже». Блокировка — реальное действие для личного чата.
              onSnapshot={() => setSnapshotOpen(true)}
              blockDisabled={activeChat.type !== 'direct' || !activeChat.peer}
              peerBlocked={peerBlocked}
              onBlock={handleToggleBlock}
            />
          )}

          {/* Main area: messages + info panel */}
          <div style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
            {/* Messages column */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: 0 }}>
              {/* Reply preview (панель ответа — inline над полем ввода) */}
              {replyTo && (
                <ReplyPreview
                  message={replyTo}
                  onCancel={() => setReplyTo(null)}
                />
              )}

              {/* Message list */}
              <MessageList
                chatId={chatId}
                onReact={handleReact}
                onOpenReactionPicker={(id, el) => {
                  setReactionMessageId(id);
                  setReactionAnchor(el);
                  setShowReactionPicker(true);
                }}
                onReply={handleReply}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onForward={handleForward}
                onFileView={handleFileView}
                onRespondAttachment={handleRespondAttachment}
                onShowAttachmentDetails={setDetailsAttachmentId}
                selectionMode={selectMode}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelected}
                onCreateChat={handleContactWrite}
                onReplyPrivately={handleReplyPrivately}
                chatType={activeChat?.type}
                canModerate={canModerate}
                // Тик. 1798401124 (модель А, вопрос 24): «Удалить»/«Восстановить»
                // и просмотр оригинала — автор, owner чата и admin (не модератор).
                canManageDeleted={['owner', 'admin'].includes(myChatRole ?? activeChat?.role ?? '')}
                onPin={handlePin}
                onRestore={handleRestore}
              />

              {/* Панель режима выделения (тик. 1796458062 B3, решение Q5) */}
              {selectMode && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 16px',
                    borderTop: '1px solid var(--border-color)',
                    background: 'var(--bg-secondary)',
                  }}
                >
                  <span className="text-sm" style={{ flex: 1 }}>
                    Выбрано: {selectedIds.size}
                  </span>
                  <button className="btn btn--secondary btn--sm" onClick={exitSelectMode} disabled={sendingForward}>
                    Отмена
                  </button>
                  <button
                    className="btn btn--primary btn--sm"
                    onClick={forwardFromSelection}
                    disabled={selectedIds.size === 0 || sendingForward}
                  >
                    Переслать
                  </button>
                </div>
              )}

              {/* Message input */}
              <MessageInput
                onSend={handleSend}
                onTyping={handleTyping}
                onAttachClick={() => setAttachmentPanelOpen(true)}
                onVoiceClick={() => { setRecordTab('audio'); setVoiceModalOpen(true); }}
                // Тик. 1797059089: 🎥 открывает модалку записи на вкладке
                // «Видео» (раньше открывалась панель вложений — видео с
                // камеры не записывалось вовсе).
                onVideoClick={() => { setRecordTab('video'); setVoiceModalOpen(true); }}
                onScheduleClick={(draft) => {
                  setScheduledDraft(draft);
                  setScheduledOpen(true);
                }}
                scheduledCount={scheduledCount}
                onSlashCommand={handleSlashCommand}
                // Тик. 1797314243 (баг 4): верхняя полукнопка правой колонки —
                // описание чата (группы/канала) или профиль собеседника (п2п).
                chatType={activeChat?.type}
                templates={groupTemplates}
                onTemplateUse={handleTemplateUse}
                onChatInfoClick={() => setShowInfo(true)}
              />
            </div>

            {/* Панель вложений (тик. 1792124253, 1795677071) */}
            {chatId && (
              <AttachmentPanel
                open={attachmentPanelOpen}
                chatId={chatId}
                onClose={() => setAttachmentPanelOpen(false)}
                onSent={refreshMessages}
                onTextNote={() => setTextNoteOpen(true)}
                onNonFileAction={openAttachmentForm}
                incomingNonFile={incomingNonFile}
                onIncomingConsumed={() => setIncomingNonFile(null)}
              />
            )}

            {/* Тик. 1796458062 B3: выбор чатов для пересылки */}
            {forwardIds && chatId && (
              <ForwardModal
                messageIds={forwardIds}
                sourceChatId={chatId}
                onClose={() => {
                  setForwardIds(null);
                  exitSelectMode();
                }}
                onSent={() => setSendingForward(false)}
              />
            )}

            {/* Тикет 1795677071: форма не-файлового вложения (poll/quiz/list/personali) */}
            {formType !== null && formType !== 'contact' && (
              <AttachmentFormModal
                open={formType !== null}
                type={formType}
                onClose={() => setFormType(null)}
                onAdd={handleAddNonFile}
              />
            )}

            {/* Тик. 1796458062 E: выбор контакта для шаринга */}
            {formType === 'contact' && chatId && (
              <ContactPickerModal
                onClose={() => setFormType(null)}
                onPick={(contactData) =>
                  handleAddNonFile('contact', contactData as unknown as Record<string, unknown>)
                }
              />
            )}

            {/* Тик. 1796027870 A: подробности интерактивного вложения */}
            {detailsAttachmentId && (
              <AttachmentDetailsModal
                attachmentId={detailsAttachmentId}
                refreshSignal={detailsRefreshSignal}
                onClose={() => setDetailsAttachmentId(null)}
              />
            )}

            {/* Тик. 1796027870 C7: отложенные сообщения */}
            {chatId && scheduledOpen && (
              <ScheduledMessagesModal
                chatId={chatId}
                draftContent={scheduledDraft}
                onClose={() => setScheduledOpen(false)}
                onChanged={refreshScheduledCount}
              />
            )}

            {/* Модалка записи голосового/видео (тик. 1792160023, 1797059089) */}
            {chatId && (
              <VoiceMessageModal
                open={voiceModalOpen}
                chatId={chatId}
                initialTab={recordTab}
                onClose={() => setVoiceModalOpen(false)}
                onSent={refreshMessages}
              />
            )}

            {/* Тикет 1795560006: модалка текстовой заметки */}
            {chatId && (
              <TextNoteModal
                open={textNoteOpen}
                chatId={chatId}
                onClose={() => setTextNoteOpen(false)}
                onSent={refreshMessages}
              />
            )}

            {/* Chat info panel (right sidebar) */}
            <ChatInfoPanel
              chat={activeChat || { id: '', type: 'direct', name: '', joinedAt: 0, pinned: false, muted: false, unreadCount: 0, createdAt: 0, updatedAt: 0 }}
              isOpen={showInfo}
              onClose={() => setShowInfo(false)}
              members={infoMembers}
              membersTotal={infoMembersTotal}
              membersHasMore={infoMembersHasMore}
              loadingMoreMembers={loadingMoreMembers}
              onLoadMoreMembers={(offset) => loadMembersPage(offset)}
              attachments={infoAttachments}
              onAttachmentClick={(att) => {
                // Окно подробностей есть только для реальных вложений
                // (тик. 1796027870 A); у ссылки id синтетический (`link:…`) и
                // подробностей нет — открываем сам URL.
                if (att.type === 'link' || att.id.startsWith('link:')) {
                  window.open(att.url, '_blank', 'noopener');
                } else {
                  setDetailsAttachmentId(att.id);
                }
              }}
              onOpenAllAttachments={() =>
                navigate(`/chats/${(activeChat?.id ?? chatId ?? '')}/attachments`)
              }
              // Требование 1 (Q1): профиль собеседника — переход из информации
              // о чате. Роут публичного профиля — /profile/:username.
              onOpenPeerProfile={
                activeChat?.type === 'direct' && activeChat?.peer?.username
                  ? () => navigate(`/profile/${activeChat.peer!.username}`)
                  : undefined
              }
              onMemberClick={(userId) => {
                const m = infoMembers.find((x) => x.id === userId);
                if (m?.username) navigate(`/profile/${m.username}`);
              }}
              // Тик. 1797749000 п.7: модерация участника (мут/бан) из панели.
              canModerateMembers={canModerateMembers}
              currentUserId={currentUserId}
              onMuteMember={async (userId, duration, reason) => {
                try {
                  await api.muteChatMember(chatId!, userId, duration, reason);
                  useUIStore.getState().showNotice('Участник ограничен в отправке сообщений');
                  await loadMembersPage(0);
                } catch (e: any) {
                  useUIStore.getState().showNotice(e?.message || 'Не удалось выдать мут');
                }
              }}
              onUnmuteMember={async (userId) => {
                try {
                  await api.unmuteChatMember(chatId!, userId);
                  useUIStore.getState().showNotice('Мут снят');
                  await loadMembersPage(0);
                } catch (e: any) {
                  useUIStore.getState().showNotice(e?.message || 'Не удалось снять мут');
                }
              }}
              onBanMember={async (userId, reason) => {
                try {
                  await api.banChatMember(chatId!, userId, reason);
                  useUIStore.getState().showNotice('Участник заблокирован в этом чате');
                  await loadMembersPage(0);
                } catch (e: any) {
                  useUIStore.getState().showNotice(e?.message || 'Не удалось заблокировать');
                }
              }}
              onUnbanMember={async (userId) => {
                try {
                  await api.unbanChatMember(chatId!, userId);
                  useUIStore.getState().showNotice('Участник разблокирован');
                  await loadMembersPage(0);
                } catch (e: any) {
                  useUIStore.getState().showNotice(e?.message || 'Не удалось разблокировать');
                }
              }}
              onPin={activeChat ? () => useChatStore.getState().pinChat(activeChat.id) : undefined}
              onMute={activeChat ? () => useChatStore.getState().muteChat(activeChat.id) : undefined}
              onArchive={activeChat ? () => api.archiveChat(activeChat.id).catch(() => {}) : undefined}
            />
          </div>

          {/* Полноэкранный просмотрщик вложений (тик. 1795456886) */}
          {viewer && viewer.attachments.length > 0 && (
            <FileViewer
              attachments={viewer.attachments.map((a, i) => ({
                id: a.id || String(i),
                type: a.type,
                url: a.url,
                thumbnail: a.thumbnail || undefined,
                name: a.name || undefined,
                size: a.size,
                width: a.width || undefined,
                height: a.height || undefined,
              }))}
              initialIndex={viewer.index}
              onClose={() => setViewer(null)}
            />
          )}

          {/* Тик. 1798208484 (п.6): модалка приглашений с QR (меню чата «📨 Пригласить») */}
          {inviteModalOpen && activeChat && (
            <InviteQrModal
              open={inviteModalOpen}
              onClose={() => setInviteModalOpen(false)}
              chat={{
                id: activeChat.id,
                name: activeChat.name,
                type: activeChat.type,
                avatarUrl: (activeChat as any).avatarUrl ?? null,
              }}
              groups={invitableGroups}
            />
          )}

          {/* Тик. 1798268485: настройки группы/канала модалкой (меню чата «⚙️ …») */}
          {settingsModalOpen && activeChat && activeChat.type === 'group' && (
            <GroupSettingsScreen
              chatId={activeChat.id}
              onClose={() => setSettingsModalOpen(false)}
            />
          )}
          {settingsModalOpen && activeChat && activeChat.type === 'channel' && (
            <ChannelSettingsScreen
              chatId={activeChat.id}
              onClose={() => setSettingsModalOpen(false)}
            />
          )}

          {/* Тик. 1798401127 (вопросы 28–29): снимок чата — PNG с анонимизацией
              по умолчанию; отключение — только с предупреждением о рисках. */}
          {snapshotOpen && activeChat && (
            <ChatSnapshotDialog
              chatId={activeChat.id}
              onClose={() => setSnapshotOpen(false)}
            />
          )}

          {/* Reaction picker */}
          {showReactionPicker && reactionMessageId && (
            <ReactionPicker
              messageId={reactionMessageId}
              onSelect={handleReact}
              anchorElement={reactionAnchor}
              onClose={() => setShowReactionPicker(false)}
              chatId={chatId}
            />
          )}
        </>
      ) : (
        /* Empty state when no chat is selected */
        <>
          {chatCreateError && (
            <div
              role="alert"
              style={{
                padding: '12px 16px',
                margin: '8px',
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                borderRadius: '8px',
                color: 'var(--danger)',
                fontSize: '14px',
              }}
            >
              ⚠ {chatCreateError}
            </div>
          )}
          <EmptyChatState />
        </>
      )}
    </div>
  );
};

export default ChatViewScreen;