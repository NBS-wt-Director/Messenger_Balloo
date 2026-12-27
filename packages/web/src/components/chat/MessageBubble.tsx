// MessageBubble — пузырь сообщения (P34: редизайн по mockups/balloo-su/chats.html)
// Дизайн-система common.css:
//   - пузырь без скруглений, угловой срез 45° на кончике (4%): sender — справа
//     внизу (--bubble-sender), receiver — слева внизу (--bubble-receiver)
//   - sender: border-right 4px accent; receiver: border-left 4px border-strong
//   - действия на противоположном от среза углу (CSS: message--sender/-receiver)
//   - header: время + теги (Переслано / ИИ / Автоответ)
//   - reply-quote, реакции-chips, edit history с diff, msg-ticks (✓✓)

import React, { useState, useMemo } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useI18n } from '@/components/providers/I18nProvider';
import type { MessageWithSender, MessageAttachment, AttachmentResponses } from '@/store/chatStore';
import { emptyResponses } from '@/store/chatStore';
import {
  isNonFileType,
  attachmentTypeIcon,
  attachmentTypeLabel,
  type PollData,
  type ListData,
  type ContactData,
} from './attachmentTypes';

interface MessageBubbleProps {
  message: MessageWithSender;
  isOwn: boolean;
  onReact?: (messageId: string, emoji: string) => void;
  /** Кнопка «Реакция» (😊): открыть ReactionPicker с якорем на кнопке. */
  onOpenReactionPicker?: (messageId: string, anchor: HTMLElement) => void;
  onReply?: (message: MessageWithSender) => void;
  onEdit?: (messageId: string, content: string) => void;
  onDelete?: (messageId: string) => void;
  onForward?: (message: MessageWithSender) => void;
  onFileView?: (attachment: MessageAttachment, index: number, all: MessageAttachment[]) => void;
  onRespondAttachment?: (attachmentId: string, itemIndex: number) => void;
  /** Тик. 1796027870 A4: открыть подробности интерактивного вложения. */
  onShowAttachmentDetails?: (attachmentId: string) => void;
  /** Тик. 1796458062 B3: включить режим выделения сообщений для пересылки. */
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (message: MessageWithSender) => void;
  /** Тик. 1796458062 E: кнопка «Написать» на карточке контакта → открыть/создать direct-чат. */
  onCreateChat?: (contact: { userId: string }) => void;
  /**
   * Тик. 1796583994 пункт 4: «Ответить лично» — сообщение пересылается автору
   * в личную переписку (создаётся, если её ещё нет).
   */
  onReplyPrivately?: (message: MessageWithSender) => void;
  /** Тип чата: 'group' — показывать кнопку «Написать» на чужих сообщениях. */
  chatType?: string;
  /**
   * Тик. 1797603513 п.4: текущий пользователь — админ этого чата
   * (право messages.moderate). На чужих сообщениях показываются кнопки
   * модерации: «Закрепить» и «Удалить».
   */
  canModerate?: boolean;
  /** Тик. 1797603513 п.4: закрепить сообщение (сервер снимает предыдущий пин). */
  onPin?: (messageId: string) => void;
  /**
   * Тик. 1798401124 (модель А, вопрос 24): пользователь — owner/admin чата.
   * Вместе с авторством (isOwn) даёт права «Удалить»/«Восстановить» и
   * просмотр оригинала удалённого.
   */
  canManageDeleted?: boolean;
  /** Тик. 1798401124: восстановить удалённое сообщение. */
  onRestore?: (messageId: string) => void;
}

/** Вложения сообщения: сервер отдаёт массив, legacy — одиночный объект. */
export function resolveAttachments(message: MessageWithSender): MessageAttachment[] {
  if (message.attachments && message.attachments.length > 0) return message.attachments;
  const legacy = message.attachment;
  if (legacy && (legacy.url || legacy.name)) {
    return [{ type: message.type || 'file', ...legacy, url: legacy.url || '' }];
  }
  return [];
}

/** Типы, которые имеют интерактив: чекбоксы, кнопки, счётчики. */
const INTERACTIVE_TYPES = ['list_active', 'poll', 'quiz', 'personali'];

function isInteractiveType(type: string): boolean {
  return INTERACTIVE_TYPES.includes(type);
}

function isImageAtt(att: MessageAttachment): boolean {
  if (att.type === 'image') return true;
  return /\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i.test(att.url || '');
}

function isTextAtt(att: MessageAttachment): boolean {
  if (att.type === 'text') return true;
  return /\.(txt|md|csv|json|log|xml|yml|yaml|ini)$/i.test(att.name || att.url || '');
}

function attachmentIcon(att: MessageAttachment): string {
  if (isImageAtt(att)) return '🖼';
  if (att.type === 'video') return '🎥';
  if (att.type === 'audio') return '🎵';
  if (isTextAtt(att)) return '📝';
  return '📄';
}

// Memoized — не перерисовывать при изменениях в других сообщениях
export const MessageBubble = React.memo<MessageBubbleProps>(({
  message,
  isOwn,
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
  selected,
  onToggleSelect,
  onCreateChat,
  onReplyPrivately,
  chatType,
  canModerate,
  onPin,
  canManageDeleted,
  onRestore,
}) => {
  const { t } = useI18n();
  const [showActions, setShowActions] = useState(false);
  const [showEditHistory, setShowEditHistory] = useState(false);
  // Тик. 1798401124: раскрыт ли оригинал удалённого сообщения
  // (только для автора/owner/admin — сервер отдаёт originalBody лишь им).
  const [showOriginal, setShowOriginal] = useState(false);
  // Раскрыт ли collapsible-блок вложений (макет chats.html:245-255)
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  // Тик. 1796458062 B4: подробности пересылки (кто, откуда, когда) — по клику
  // на метку, чтобы не перегружать пузырь (решение Q4).
  const [showForwardDetails, setShowForwardDetails] = useState(false);
  // Тик. 1796027870 B6: чтобы подсветить «свою» реакцию, нужен id текущего
  // пользователя — раньше класс --mine ставился любому совпадению эмодзи.
  const currentUserId = useAuthStore((s) => s.user?.id) ?? null;

  // Вложения: массив от сервера либо legacy-одиночное
  const attachments = useMemo(() => resolveAttachments(message), [message]);

  // Кэшируем вычисления — не пересчитывать при ре-рендере
  const time = useMemo(() => {
    return message.createdAt
      ? // createdAt приходит секундами unix в строке (BigInt сериализуется
        // строкой на сервере, см. app.ts). new Date("1794768916") → Invalid
        // Date, поэтому Number() и ×1000 — как во всех остальных экранах
        // (ArchiveScreen, ChannelViewScreen, SupportScreen и др.).
        new Date(Number(message.createdAt) * 1000).toLocaleTimeString('ru-RU', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  }, [message.createdAt]);

  const isEdited = message.editCount ? message.editCount > 0 : false;
  const isDeleted = message.deleted;
  // Тик. 1798401124 (модель А, вопрос 24): «Удалить»/«Восстановить» и
  // просмотр оригинала — только автор сообщения, owner чата и admin.
  const canManage = isOwn || Boolean(canManageDeleted);

  // Render message content based on type
  const renderContent = () => {
    if (isDeleted) {
      return (
        <div>
          <div style={{ fontStyle: 'italic', color: 'var(--text-muted)' }}>Сообщение удалено</div>
          {/* Оригинал видят только автор/owner/admin (сервер отдаёт originalBody
              лишь им) — раскрывается по кнопке, в потоке не светится. */}
          {canManage && message.originalBody ? (
            <div style={{ marginTop: 6 }}>
              <button
                className="text-xs"
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  cursor: 'pointer',
                  color: 'var(--text-secondary)',
                  textDecoration: 'underline',
                }}
                onClick={() => setShowOriginal((v) => !v)}
              >
                {showOriginal ? 'Скрыть оригинал' : 'Показать оригинал'}
              </button>
              {showOriginal && (
                <div
                  style={{
                    marginTop: 4,
                    fontStyle: 'italic',
                    color: 'var(--text-secondary)',
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {message.originalBody}
                </div>
              )}
            </div>
          ) : null}
        </div>
      );
    }

    switch (message.type) {
      case 'voice':
        // Голосовое: если есть аудио-вложение — плеер, иначе макетная заглушка
        return attachments.length > 0 ? renderAttachments(attachments) : renderVoiceMessage();
      case 'poll':
        return (
          <>
            {renderPollMessage()}
            {attachments.length > 0 && renderAttachments(attachments)}
          </>
        );
      case 'system':
        return renderSystemMessage();
      default:
        return (
          <>
            {message.content ? (
              <div
                className="message__body--markdown"
                style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}
                dangerouslySetInnerHTML={{ __html: formatMarkdown(message.content || '') }}
              />
            ) : null}
            {attachments.length > 0 && renderAttachments(attachments)}
          </>
        );
    }
  };

  const renderVoiceMessage = () => {
    // Waveform как в макете: чередование accent / border-strong полос
    const bars = [8, 16, 24, 12, 28, 20, 8, 16, 12, 24, 8, 20, 16, 12];
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 0' }}>
        <button className="btn btn--secondary btn--icon">▶</button>
        <div style={{ flex: 1, height: '32px', display: 'flex', alignItems: 'center', gap: '2px' }}>
          {bars.map((h, i) => (
            <div
              key={i}
              style={{
                width: '3px',
                height: `${h}px`,
                background: i < 6 ? 'var(--accent)' : 'var(--border-strong)',
              }}
            />
          ))}
        </div>
        <span className="text-xs text-muted">0:14</span>
        <button className="text-xs text-accent">1.5x</button>
      </div>
    );
  };

  // Одиночное вложение — превью по типу (изображение/видео/аудио/файл)
  const renderSingleAttachment = (att: MessageAttachment, index: number, all: MessageAttachment[]) => {
    // Не-файловое вложение (тик. 1795677071) — карточка формы, без url.
    if (isNonFileType(att.type)) return renderNonFileAttachment(att);

    const open = () => onFileView?.(att, index, all);

    if (isImageAtt(att)) {
      return (
        <img
          src={att.thumbnail || att.url}
          alt={att.name || 'Изображение'}
          className="message__attachment-image"
          onClick={open}
          style={{ display: 'block', maxWidth: 280, maxHeight: 280, objectFit: 'cover', cursor: 'pointer' }}
        />
      );
    }
    if (att.type === 'video') {
      // Тик. 1797082600: видео-сообщение — восьмиугольный контейнер с
      // квадратным кадром 1×1 (дизайн-контракт проекта, требование владельца
      // 12.12.2026). Круглых элементов нет; clipPath дублируется инлайном,
      // т.к. это значение не вынесено в CSS-переменные web-пакета.
      return (
        <div
          className="message__attachment-video-octagon"
          style={{
            width: 240,
            height: 240,
            clipPath:
              'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
            background: 'var(--bg-tertiary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <video
            src={att.url}
            controls
            className="message__attachment-video"
            style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      );
    }
    if (att.type === 'audio') {
      return <audio src={att.url} controls style={{ display: 'block', maxWidth: 280 }} />;
    }
    // Файл / текстовое вложение — карточка (имя + размер), клик открывает просмотрщик
    return (
      <div
        className="message__attachment-file"
        onClick={att.url ? open : undefined}
        style={{ cursor: att.url ? 'pointer' : 'default' }}
        title={att.name || 'Файл'}
      >
        <span className="message__attachment-file-icon">{attachmentIcon(att)}</span>
        <div className="message__attachment-file-info">
          <span className="message__attachment-file-name">{att.name || 'Файл'}</span>
          <span className="message__attachment-file-size">{formatBytes(att.size || 0)}</span>
        </div>
      </div>
    );
  };

  // Вложения: одиночное — превью; несколько — collapsible-блок по макету
  const renderAttachments = (list: MessageAttachment[]) => {
    if (list.length === 1) {
      return <div style={{ marginTop: 6 }}>{renderSingleAttachment(list[0], 0, list)}</div>;
    }
    // Не-файловые вложения (тик. 1795677071) не открываются просмотрщиком
    // (url пустой) — в ленту миниатюр не попадают, рендерятся карточками.
    const files = list.filter((att) => !isNonFileType(att.type));
    const nonFiles = list.filter((att) => isNonFileType(att.type));
    return (
      <div className={`message__attachments${attachmentsOpen ? ' message__attachments--open' : ''}`}>
        <div className="message__attachments-toggle" onClick={() => setAttachmentsOpen((v) => !v)}>
          <span>📎 {list.length} вложений</span>
          <span>{attachmentsOpen ? '▲' : '▼'}</span>
        </div>
        <div className="message__attachments-content">
          {files.map((att, i) =>
            isImageAtt(att) ? (
              <img
                key={att.id || i}
                src={att.thumbnail || att.url}
                alt={att.name || ''}
                className="message__attachment-thumb"
                onClick={() => onFileView?.(att, i, files)}
              />
            ) : (
              <div
                key={att.id || i}
                className="message__attachment-thumb message__attachment-thumb--file"
                title={att.name || 'Файл'}
                onClick={() => onFileView?.(att, i, files)}
              >
                <span>{attachmentIcon(att)}</span>
              </div>
            )
          )}
        </div>
        {/* Не-файловые вложения внутри свёрнутого блока не видны — показываем
            их карточками под списком, чтобы опрос/список читались сразу. */}
        {nonFiles.length > 0 && (
          <div style={{ padding: '0 14px 10px' }}>
            {nonFiles.map((att, i) => (
              <div key={`nf-${att.id || i}`}>{renderNonFileAttachment(att)}</div>
            ))}
          </div>
        )}
      </div>
    );
  };

  // Карточка не-файлового вложения (тик. 1795894524): интерактивные
  // чекбоксы/варианты, счётчики ответов, проценты для poll/quiz.
  const renderNonFileAttachment = (att: MessageAttachment) => {
    const responses = att.responses ?? emptyResponses(isInteractiveType(att.type));
    const data = (att.data || {}) as Partial<PollData & ListData>;
    const isPollLike = att.type === 'poll' || att.type === 'quiz';
    const items = isPollLike ? data.options || [] : data.items || [];
    const heading = isPollLike ? data.question : data.title;
    const totalResponses = responses.total || 0;
    const showPercentages = (att.type === 'poll' || att.type === 'quiz') && totalResponses > 0;

    // Тик. 1796458062 E: карточка контакта (решение Q11) — аватар + имя +
    // @username + «Написать». Данные — снапшот из att.data, поэтому карточка
    // рисуется и остаётся кликабельной даже после удаления аккаунта.
    if (att.type === 'contact') {
      const c = (att.data || {}) as Partial<ContactData>;
      const name = c.displayName || c.username || 'Контакт';
      const initials = name
        .split(' ')
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase())
        .join('')
        .slice(0, 2);
      return (
        <div
          className="message__nonfile"
          data-testid="nonfile-contact"
          style={{
            marginTop: 6,
            border: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)',
            padding: '10px 12px',
            maxWidth: 320,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: '50%',
              background: 'var(--bg-tertiary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 13,
              fontWeight: 600,
              flexShrink: 0,
              overflow: 'hidden',
            }}
          >
            {c.avatarUrl ? (
              <img src={c.avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              initials || '?'
            )}
          </span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span
              style={{
                display: 'block',
                fontSize: 14,
                fontWeight: 600,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {name}
            </span>
            {c.username && <span className="text-xs text-muted">@{c.username}</span>}
          </span>
          {onCreateChat && c.userId && (
            <button
              className="btn btn--primary btn--sm"
              style={{ flexShrink: 0 }}
              onClick={() => onCreateChat({ userId: c.userId! })}
            >
              Написать
            </button>
          )}
        </div>
      );
    }

    const handleItemClick = (index: number) => {
      if (!responses.interactive || !att.id) return;
      onRespondAttachment?.(att.id, index);
    };

    return (
      <div
        className="message__nonfile"
        data-testid={`nonfile-${att.type}`}
        style={{
          marginTop: 6,
          border: '1px solid var(--border-color)',
          background: 'var(--bg-secondary)',
          padding: '10px 12px',
          maxWidth: 320,
        }}
      >
        <div className="text-xs text-muted" style={{ marginBottom: 4 }}>
          {attachmentTypeIcon(att.type)} {attachmentTypeLabel(att.type)}
        </div>
        {heading && (
          <div className="text-sm font-bold" style={{ marginBottom: 6 }}>
            {heading}
          </div>
        )}
        {items.length > 0 ? (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, listStyle: isPollLike ? 'none' : undefined }}>
            {items.map((item, i) => {
              const selected = responses.mine?.includes(i);
              const count = responses.counts?.[i] ?? 0;
              const pct = showPercentages ? Math.round((count / totalResponses) * 100) : 0;
              const isCorrect = att.type === 'quiz' && data.correctIndex === i;

              return (
                <li
                  key={i}
                  style={{
                    marginBottom: 4,
                    cursor: responses.interactive ? 'pointer' : 'default',
                    display: isPollLike ? 'flex' : undefined,
                    alignItems: isPollLike ? 'center' : undefined,
                    gap: isPollLike ? 6 : undefined,
                  }}
                  onClick={() => handleItemClick(i)}
                >
                  {att.type === 'list_active' || att.type === 'personali' ? (
                    // НЕ <label>: label нативно активирует вложенный input, и
                    // один клик даёт два всплывающих click на <li> — отметка
                    // ставилась и сразу снималась (пункт выглядел неактивным).
                    // Чекбокс здесь декоративный, единственный обработчик — на <li>.
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={!!selected}
                        readOnly
                        tabIndex={-1}
                        aria-hidden
                        style={{ pointerEvents: 'none' }}
                      />
                      <span>{item}</span>
                      {responses.total > 0 && (
                        <span className="text-xs text-muted" style={{ marginLeft: 4 }}>
                          {count}
                        </span>
                      )}
                    </span>
                  ) : (
                    <>
                      <span
                        style={{
                          display: 'inline-block',
                          width: 14,
                          height: 14,
                          border: '1px solid var(--border-color)',
                          borderRadius: att.type === 'poll' ? '50%' : 2,
                          background: selected ? 'var(--accent)' : 'transparent',
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ flex: 1 }}>
                        {item}
                        {isCorrect && (
                          <span style={{ color: 'var(--accent)', marginLeft: 6 }}>✓</span>
                        )}
                        {selected && !isCorrect && (
                          <span style={{ color: 'var(--danger, #e55)', marginLeft: 6 }}>✗</span>
                        )}
                      </span>
                      {showPercentages && (
                        <span className="text-xs text-muted" style={{ minWidth: 36, textAlign: 'right' }}>
                          {pct}%
                        </span>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="text-xs text-muted">Нет данных</div>
        )}
        {(att.type === 'poll' || att.type === 'personali') && data.multiple && (
          <div className="text-xs text-muted" style={{ marginTop: 6 }}>
            Можно выбрать несколько
          </div>
        )}
        {(att.type === 'poll' || att.type === 'quiz') && totalResponses > 0 && (
          <div className="text-xs text-muted" style={{ marginTop: 6 }}>
            Ответов: {totalResponses}
          </div>
        )}
        {/* Тик. 1796027870 A4: подробности — только для интерактивных типов.
            У list_passive и файлов кнопки нет (неинтерактивно). */}
        {responses.interactive && att.id && onShowAttachmentDetails && (
          <button
            className="message__details-btn"
            data-testid={`attachment-details-btn-${att.type}`}
            style={{
              marginTop: 8,
              fontSize: 12,
              color: 'var(--text-secondary)',
              background: 'transparent',
              border: '1px solid var(--border-color)',
              borderRadius: 4,
              padding: '3px 8px',
              cursor: 'pointer',
            }}
            onClick={() => onShowAttachmentDetails(att.id!)}
          >
            {attachmentTypeIcon(att.type)} {t('attachment.details')}
          </button>
        )}
      </div>
    );
  };

  const renderPollMessage = () => {
    const poll = message.poll || (message.content ? parsePollContent(message.content) : null);
    if (!poll) return null;

    return (
      <div className="poll">
        <div className="poll__question">📊 {poll.question}</div>
        {poll.options.map((option: { text: string; votes: number }, i: number) => {
          const percent = poll.votes ? Math.round((option.votes / poll.votes) * 100) : 0;
          return (
            <div key={i} className="poll__option">
              <div className="poll__option-bar" style={{ width: `${percent}%` }} />
              <span className="poll__option-text">{option.text}</span>
              <span className="poll__option-percent">{percent}%</span>
            </div>
          );
        })}
        <div className="poll__meta">
          <span>{poll.votes || 0} голосов</span>
          {poll.anonymous && <span>• Анонимный</span>}
          <span>• Можно переслать</span>
        </div>
      </div>
    );
  };

  const renderSystemMessage = () => (
    <div style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)', padding: '4px 0' }}>
      {message.content}
    </div>
  );

  const parsePollContent = (content: string) => {
    try {
      return JSON.parse(content);
    } catch {
      return null;
    }
  };

  // Reactions — chips с эмодзи и счётчиком
  const reactions = message.reactions || [];
  const reactionCounts: Record<string, number> = {};
  reactions.forEach((r) => {
    reactionCounts[r.emoji] = (reactionCounts[r.emoji] || 0) + 1;
  });

  return (
    <div
      className={`message ${isOwn ? 'message--sender' : 'message--receiver'}`}
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
      onClick={selectionMode ? () => onToggleSelect?.(message) : undefined}
      style={
        selectionMode
          ? { cursor: 'pointer', opacity: selected ? 1 : 0.72, outline: selected ? '2px solid var(--accent)' : 'none', outlineOffset: 2 }
          : undefined
      }
    >
      {/* Чекбокс выделения — только в режиме пересылки нескольких сообщений */}
      {selectionMode && (
        <span
          aria-hidden
          style={{
            alignSelf: 'center',
            width: 20,
            height: 20,
            marginRight: 6,
            flexShrink: 0,
            borderRadius: '50%',
            border: '2px solid var(--accent)',
            background: selected ? 'var(--accent)' : 'transparent',
            color: '#fff',
            fontSize: 12,
            lineHeight: '16px',
            textAlign: 'center',
          }}
        >
          {selected ? '✓' : ''}
        </span>
      )}
      <div className="message__bubble">
        {/* Header: время + теги */}
        <div className="message__header">
          <span>{time}</span>
          {/* Пересылка (тик. 1796458062 B, Q4): по умолчанию «от кого и из
              какого чата», подробности (время) — по клику. */}
          {message.forwardedFrom ? (
            <button
              type="button"
              className="message__header-tag message__header-tag--forwarded"
              title="Подробности пересылки"
              onClick={() => setShowForwardDetails((v) => !v)}
              style={{ background: 'none', border: 'none', padding: 0, font: 'inherit', cursor: 'pointer' }}
            >
              ↩ Переслано от{' '}
              {message.forwardedFrom.sender.displayName || message.forwardedFrom.sender.username || 'неизвестного'}
              {message.forwardedFrom.chatName ? ` · ${message.forwardedFrom.chatName}` : ''}
            </button>
          ) : (
            message.forwarded && (
              <span className="message__header-tag message__header-tag--forwarded">↩ Переслано</span>
            )
          )}
          {message.ai && <span className="message__header-tag message__header-tag--ai">🤖 ИИ</span>}
          {message.autoReply && (
            <span className="message__header-tag message__header-tag--auto">⚙ Автоответ</span>
          )}
          {isEdited && (
            <span
              className="message__header-tag"
              style={{ cursor: 'pointer' }}
              title="История изменений"
              onClick={() => setShowEditHistory(!showEditHistory)}
            >
              ✏ Изменено
            </span>
          )}
        </div>

        {/* Подробности пересылки (тик. 1796458062 B4, решение Q4) */}
        {showForwardDetails && message.forwardedFrom && (
          <div
            className="text-xs text-muted"
            style={{
              padding: '6px 8px',
              margin: '4px 0',
              background: 'var(--bg-tertiary)',
              borderRadius: 6,
            }}
          >
            <div>
              От: {message.forwardedFrom.sender.displayName || message.forwardedFrom.sender.username || 'неизвестный'}
              {message.forwardedFrom.sender.username ? ` (@${message.forwardedFrom.sender.username})` : ''}
            </div>
            <div>Из чата: {message.forwardedFrom.chatName || 'недоступен'}</div>
            {message.forwardedFrom.at ? (
              <div>
                Когда: {new Date(Number(message.forwardedFrom.at) * 1000).toLocaleString('ru-RU')}
              </div>
            ) : null}
          </div>
        )}

        {/* Reply quote */}
        {message.replyTo && (
          <div className="message__reply">
            <div className="message__reply-author">
              {message.replyTo.sender?.displayName || message.replyTo.sender?.username || 'Пользователь'}
            </div>
            <div>{message.replyTo.content}</div>
          </div>
        )}

        {/* Body */}
        <div className="message__body">{renderContent()}</div>

        {/* Reactions — chips с эмодзи и счётчиком */}
        {Object.keys(reactionCounts).length > 0 && (
          <div className="message__reactions">
            {Object.entries(reactionCounts).map(([emoji, count]) => (
              <span
                key={emoji}
                className={`message__reaction${reactions.some((r) => r.emoji === emoji && r.userId === currentUserId) ? ' message__reaction--mine' : ''}`}
                onClick={() => onReact?.(message.id, emoji)}
              >
                {emoji} <span>{count}</span>
              </span>
            ))}
          </div>
        )}

        {/* Actions — на противоположном от среза углу (CSS-классы) */}
        {showActions && !isDeleted && (
          <div className="message__actions">
            <button className="message__action-btn" title="Ответить" onClick={() => onReply?.(message)}>↩</button>
            <button
              className="message__action-btn"
              title="Копировать"
              onClick={() => navigator.clipboard.writeText(message.content || '')}
            >
              📋
            </button>
            <button
              className="message__action-btn"
              title="Реакция"
              onClick={(e) => onOpenReactionPicker?.(message.id, e.currentTarget)}
            >
              😊
            </button>
            {!isOwn && (
              <button className="message__action-btn" title="Переслать" onClick={() => onForward?.(message)}>📤</button>
            )}
            {!isOwn && chatType === 'group' && onCreateChat && message.sender?.id && (
              <button
                className="message__action-btn"
                title="Написать"
                onClick={() => onCreateChat({ userId: message.sender!.id })}
              >
                💬
              </button>
            )}
            {/* Тик. 1796583994 пункт 4: «Ответить лично» — исходное сообщение
                пересылается автору в личную переписку, чат создаётся, если его
                нет, и ответ печатается уже там (с цитатой на копию). */}
            {!isOwn && chatType === 'group' && onReplyPrivately && message.sender?.id && (
              <button
                className="message__action-btn"
                title="Ответить лично"
                onClick={() => onReplyPrivately(message)}
              >
                ↩️
              </button>
            )}
            {/* Тик. 1797603513 п.4: модерация чужих сообщений админом чата
                (право messages.moderate): закрепить. Серверный guard —
                messageService.pinMessage через hasChatPermission. */}
            {!isOwn && canModerate && onPin && (
              <button
                className="message__action-btn"
                title={message.pinned ? 'Сообщение закреплено' : 'Закрепить'}
                onClick={() => onPin(message.id)}
                style={message.pinned ? { opacity: 1, background: 'var(--bg-tertiary)' } : undefined}
              >
                📌
              </button>
            )}
            {/* Тик. 1798401124 (модель А, вопрос 24): удалить чужое сообщение
                может только owner/admin чата (не модератор) — сервер отвечает
                403 на широкий messages.moderate-guard. */}
            {!isOwn && canManage && (
              <button
                className="message__action-btn"
                title="Удалить"
                onClick={() => onDelete?.(message.id)}
              >
                🗑
              </button>
            )}
            {isOwn && (
              <button
                className="message__action-btn"
                title="Изменить"
                onClick={() => {
                  const newContent = prompt('Редактировать:', message.content);
                  if (newContent && newContent !== message.content) onEdit?.(message.id, newContent);
                }}
              >
                ✏
              </button>
            )}
            {isOwn && (
              <button className="message__action-btn" title="Удалить" onClick={() => onDelete?.(message.id)}>🗑</button>
            )}
          </div>
        )}

        {/* Тик. 1798401124: у удалённого сообщения остаётся одно действие —
            «Восстановить» (автор/owner/admin, модель А). */}
        {showActions && isDeleted && canManage && onRestore && (
          <div className="message__actions">
            <button
              className="message__action-btn"
              title="Восстановить"
              data-testid="restore-message-btn"
              onClick={() => onRestore(message.id)}
            >
              🔄
            </button>
          </div>
        )}

        {/* Edit history — diff (old/new) */}
        {isEdited && message.editHistory && (
          <div className={`message__edit-history${showEditHistory ? ' message__edit-history--open' : ''}`}>
            <div className="text-xs text-muted mb-2">История изменений:</div>
            <div className="mb-2">
              <span className="diff-old">{message.editHistory.old}</span> →{' '}
              <span className="diff-new">{message.editHistory.new}</span>
            </div>
            <div className="text-xs text-muted">Изменено: {time}</div>
          </div>
        )}
      </div>

      {/* Read ticks — только свои сообщения (✓✓ delivered / read) */}
      {isOwn && message.status && (
        <div className={`msg-ticks msg-ticks--${message.status === 'read' ? 'read' : 'delivered'}`}>
          ✓✓
        </div>
      )}
    </div>
  );
}); // React.memo

// Utilities
function formatMarkdown(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/~~(.+?)~~/g, '<del>$1</del>')
    .replace(/\n/g, '<br/>');
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Б';
  const k = 1024;
  const sizes = ['Б', 'КБ', 'МБ', 'ГБ'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}
