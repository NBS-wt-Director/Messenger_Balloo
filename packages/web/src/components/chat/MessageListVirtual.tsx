// MessageList — виртуальный скроллинг с react-virtuoso (тикет №64)
// P34: редизайн по mockups/balloo-su/chats.html —
// date-separator (chip с датой), typing-пузырь (message--receiver + typing dots).
// Оптимизация: рендерит только видимые сообщения, поддержка 10000+ без лагов

import React, { useRef, useEffect, useCallback, useMemo } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { useChatStore, type MessageWithSender, type MessageAttachment } from '@/store/chatStore';
import { MessageBubble } from './MessageBubble';

interface MessageListProps {
  chatId: string;
  onReact?: (messageId: string, emoji: string) => void;
  /** Кнопка «Реакция» (😊): открыть ReactionPicker с якорем на кнопке. */
  onOpenReactionPicker?: (messageId: string, anchor: HTMLElement) => void;
  onReply?: (message: MessageWithSender) => void;
  onEdit?: (messageId: string, content: string) => void;
  onDelete?: (messageId: string) => void;
  onForward?: (message: MessageWithSender) => void;
  /** Клик по вложению — открыть полноэкранный просмотрщик */
  onFileView?: (attachment: MessageAttachment, index: number, all: MessageAttachment[]) => void;
  /** Ответ на интерактивное вложение (тик. 1795894524). */
  onRespondAttachment?: (attachmentId: string, itemIndex: number) => void;
  /** Тик. 1796027870 A4: открыть подробности интерактивного вложения. */
  onShowAttachmentDetails?: (attachmentId: string) => void;
  /**
   * Режим выделения сообщений для пакетной пересылки (тик. 1796458062 B3,
   * решение Q5): клик по сообщению отмечает его, а не открывает действия.
   */
  selectionMode?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (message: MessageWithSender) => void;
  /** Тик. 1796458062 E: кнопка «Написать» на карточке контакта → открыть direct-чат. */
  onCreateChat?: (contact: { userId: string }) => void;
  /** Тик. 1796583994 пункт 4: «Ответить лично» → переслать автору в личку. */
  onReplyPrivately?: (message: MessageWithSender) => void;
  /** Тип чата: 'group' — показывать кнопку «Написать» на чужих сообщениях. */
  chatType?: string;
  /** Тик. 1797603513 п.4: пользователь — админ чата (messages.moderate). */
  canModerate?: boolean;
  /** Тик. 1797603513 п.4: закрепить сообщение (модерация). */
  onPin?: (messageId: string) => void;
  /**
   * Тик. 1798401124 (модель А, вопрос 24): пользователь — owner/admin чата.
   * Вместе с авторством (isOwn) даёт права «Удалить»/«Восстановить» и
   * просмотр оригинала удалённого.
   */
  canManageDeleted?: boolean;
  /** Тик. 1798401124: восстановить удалённое сообщение. */
  onRestore?: (messageId: string) => void;
  onScrollToBottom?: () => void;
}

// Row height estimation for virtualization
const ROW_HEIGHT = 80;
const HEADER_HEIGHT = 36; // date separator

export const MessageList = React.memo<MessageListProps>(({
  chatId,
  onReact,
  onOpenReactionPicker,
  onReply,
  onEdit,
  onDelete,
  onForward,
  onFileView,
  onRespondAttachment,
  onShowAttachmentDetails,
  selectionMode,
  selectedIds,
  onToggleSelect,
  onCreateChat,
  onReplyPrivately,
  chatType,
  canModerate,
  onPin,
  canManageDeleted,
  onRestore,
  onScrollToBottom,
}) => {
  const messages = useChatStore((s) => s.messages[chatId] || []);
  const typingUsers = useChatStore((s) => s.typingUsers[chatId] || []);
  const listRef = useRef<any>(null);

  // Кэшируем groupByDate — не пересчитывать при ре-рендере
  const groupedMessages = useMemo(() => groupByDate(messages), [messages]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    if (listRef.current && messages.length > 0) {
      setTimeout(() => {
        listRef.current?.scrollToIndex({
          index: groupedMessages.length - 1,
          align: 'end',
        });
      }, 50);
    }
  }, [messages.length, groupedMessages.length]);

  // Render each row (either date separator + messages)
  const renderItem = useCallback(
    (index: number) => {
      const group = groupedMessages[index];
      if (!group) return null;

      return (
        <div key={index}>
          {/* Date separator — chip с датой (как в макете) */}
          <div style={{ textAlign: 'center', padding: '8px' }}>
            <span className="chip">{group.date}</span>
          </div>

          {/* Messages */}
          {group.messages.map((msg) => {
            const currentUserId = useChatStore.getState().currentUserId;
            const isOwn = msg.sender?.id === currentUserId;
            return (
              <MessageBubble
                key={msg.id}
                message={msg}
                isOwn={isOwn}
                onReact={onReact}
                onOpenReactionPicker={onOpenReactionPicker}
                onReply={onReply}
                onEdit={onEdit}
                onDelete={onDelete}
                onForward={onForward}
                onFileView={onFileView}
                onRespondAttachment={onRespondAttachment}
                onShowAttachmentDetails={onShowAttachmentDetails}
                selectionMode={selectionMode}
                selected={selectedIds?.has(msg.id) ?? false}
                onToggleSelect={onToggleSelect}
                onCreateChat={onCreateChat}
                onReplyPrivately={onReplyPrivately}
                chatType={chatType}
                canModerate={canModerate}
                onPin={onPin}
                canManageDeleted={canManageDeleted}
                onRestore={onRestore}
              />
            );
          })}
        </div>
      );
    },
    [groupedMessages, onReact, onOpenReactionPicker, onReply, onEdit, onDelete, onForward, onFileView, onRespondAttachment, onShowAttachmentDetails, selectionMode, selectedIds, onToggleSelect, onCreateChat, onReplyPrivately, chatType, canModerate, onPin, canManageDeleted, onRestore]
  );

  // Count total items (groups)
  const itemCount = groupedMessages.length;

  return (
    <div style={{ flex: 1, background: 'var(--bg-primary)', display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>
      {/* Virtual scroll list — viewport = контейнер (P34: useWindowScroll не работал
          во вложенном flex-контейнере — окно приложения не скроллится) */}
      <Virtuoso
        ref={listRef}
        style={{ height: '100%', flex: 1 }}
        totalCount={itemCount}
        itemContent={renderItem}
        defaultItemHeight={ROW_HEIGHT + HEADER_HEIGHT}
        customScrollParent={undefined}
      />

      {/* Typing indicator — пузырь с точками, как в макете (последнее сообщение) */}
      {typingUsers.length > 0 && (
        <div style={{ padding: '0 16px 8px' }}>
          <div className="message message--receiver" style={{ maxWidth: '80px' }}>
            <div className="message__bubble" style={{ padding: '10px 14px' }}>
              <span className="typing">
                <span className="typing__dots">
                  <span className="typing__dot" />
                  <span className="typing__dot" />
                  <span className="typing__dot" />
                </span>
                <span style={{ marginLeft: '4px' }}>
                  {typingUsers.length === 1 ? 'печатает...' : 'печатают...'}
                </span>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}); // React.memo

// Group messages by date — кэшируется через useMemo
function groupByDate(messages: MessageWithSender[]) {
  const groups: { date: string; messages: MessageWithSender[] }[] = [];
  let currentDate = '';

  messages.forEach((msg) => {
    if (!msg.createdAt) return;
    // unix-секунды в строке (BigInt → string на сервере) → мс. Без Number()*1000
    // разделитель даты рисовал «Invalid Date» (приёмка «два окна», тик. 1793567633).
    const date = new Date(Number(msg.createdAt) * 1000);
    const dateStr = date.toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    if (dateStr !== currentDate) {
      currentDate = dateStr;
      groups.push({ date: dateStr, messages: [msg] });
    } else {
      groups[groups.length - 1].messages.push(msg);
    }
  });

  return groups;
}
