// ChatHeader — шапка окна чата (P34: по макету chats.html)
// Аватар-октагон с двойной рамкой, имя + статус, кнопки 📎 📞 📹 ⋮,
// dropdown-меню чата: вложения, закрепить, заглушить, архив, экспорт PDF, блокировка.

import React, { useState, useRef, useEffect } from 'react';
import type { UserChat } from '@/store/chatStore';
import { usePresenceStore } from '@/store/presenceStore';

interface ChatHeaderProps {
  chat: UserChat;
  onlineStatus?: string;
  /** Назад к списку чатов (мобильные ≤768px) */
  onBack?: () => void;
  onCall?: (type: 'audio' | 'video') => void;
  /**
   * Тик. 1797603506: групповые звонки ещё не реализованы (тик. 1797603508) —
   * в групповом/канальном чате кнопки 📞/📹 показываются как «Скоро» и неактивны.
   */
  callDisabled?: boolean;
  /**
   * 📎 в шапке — панель прикрепления нового вложения (тик. 1795677071).
   * Не путать с onViewAttachments: скрепка в меню чата — просмотр вложений.
   */
  onAttachments?: () => void;
  onMenu?: () => void;
  onPin?: () => void;
  onMute?: () => void;
  onArchive?: () => void;
  onExport?: () => void;
  onBlock?: () => void;
  /**
   * Тик. 1797663652 B-3: генератора PDF в проекте нет (сервер отдаёт только
   * HTML-выгрузку GET /api/chats/:id/export) — пункт помечен «позже» и
   * неактивен. Решение зафиксировано в тикете.
   */
  exportDisabled?: boolean;
  /**
   * Тик. 1797663652 B-3: сервер знает только блокировку user↔user
   * (POST/DELETE /api/users/:id/block) — в группе/канале пункт неактивен.
   */
  blockDisabled?: boolean;
  /** Собеседник direct-чата уже заблокирован → пункт «Разблокировать». */
  peerBlocked?: boolean | null;
  /**
   * Требование 1 (тик. 1796296946): клик по названию чата открывает правую
   * панель (информация о чате).
   */
  onNameClick?: () => void;
  /**
   * Требование 2 (тик. 1796296946): «📎 Прикреплённые вложения этого чата» —
   * переход на экран вложений (/chats/:id/attachments).
   */
  onViewAttachments?: () => void;
  /** Тик. 1796458062 B3: включить режим выделения сообщений для пересылки. */
  onSelectMessages?: () => void;
  /** Тик. 1798055407: голосовые каналы группы (экран `/group/:chatId/voice`). */
  onVoiceChannels?: () => void;
  /**
   * Тик. 1798197418: меню администратора — переход в настройки группы/канала
   * (`/group/:chatId/settings`, `/channel/:chatId/settings`). Передаётся только
   * owner/admin чата.
   */
  onSettings?: () => void;
  /**
   * Тик. 1798208484 (п.6): «Пригласить» — модалка приглашений с QR.
   * Показываетя только в группе/канале.
   */
  onInvite?: () => void;
}

function getInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || '?'
  );
}

function getAvatarCtx(type: string): string {
  if (type === 'group' || type === 'channel') return 'avatar--ctx-new';
  if (type === 'family') return 'avatar--ctx-family';
  return 'avatar--ctx-contact';
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  chat,
  onlineStatus,
  onBack,
  onCall,
  callDisabled,
  onAttachments,
  onMenu,
  onPin,
  onMute,
  onArchive,
  onExport,
  onBlock,
  exportDisabled,
  blockDisabled,
  peerBlocked,
  onNameClick,
  onViewAttachments,
  onSelectMessages,
  onVoiceChannels,
  onSettings,
  onInvite,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Тикет 1795560001: presence собеседника direct-чата из presenceStore.
  // Раньше здесь был захардкоженный avatar--status-online + onlineStatus="в сети"
  // — все чаты выглядели «онлайн», даже когда собеседник офлайн.
  const peerId = chat.type === 'direct' ? chat.peer?.id ?? null : null;
  const peerPresence = usePresenceStore((s) => (peerId ? s.byUser[peerId] : undefined));
  const peerOnline = peerPresence === 'online' || peerPresence === 'away';
  const statusClass = peerOnline ? 'avatar--status-online' : 'avatar--status-offline';

  // Закрытие меню по клику вне
  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  const displayName = chat.name || (chat.peer
    ? (chat.peer.displayName || chat.peer.username || 'Чат')
    : 'Чат');
  const initials = getInitials(displayName);
  const avatarCtx = getAvatarCtx(chat.type);

  // Подпись статуса: для direct — presence собеседника;
  // для групп/каналов — количество участников (presence суммарно не показываем).
  const statusText = onlineStatus ?? (
    chat.type === 'direct'
      ? (peerOnline ? 'в сети' : 'не в сети')
      : `${(chat as any).memberCount ?? 0} участников`
  );

  const menuItems: {
    label: string;
    action?: () => void;
    danger?: boolean;
    /** Неактивный пункт: клик ничего не делает, подпись — «позже». */
    disabled?: boolean;
    /** Пояснение в title (для неактивных пунктов — причина). */
    hint?: string;
  }[] = [
    // Требование 2 (тик. 1796296946): скрепка в меню чата = «прикреплённые
    // вложения ЭТОГО ЧАТА», а не «прикрепить вложение». Панель прикрепления
    // остаётся на кнопке 📎 в шапке (onAttachments).
    { label: '📎 Прикреплённые вложения', action: onViewAttachments },
    // Тик. 1796458062 B3: режим выделения — пересылка нескольких сообщений (Q5).
    { label: '☑️ Выделить сообщения', action: onSelectMessages },
    // Тик. 1798055407: голосовые каналы — только в группе/канале.
    ...(chat.type === 'group' || chat.type === 'channel'
      ? [{ label: '🔊 Голосовые каналы', action: onVoiceChannels }]
      : []),
    // Тик. 1798208484 (п.6): приглашения (текст + QR) — только в группе/канале.
    ...(onInvite && (chat.type === 'group' || chat.type === 'channel')
      ? [{ label: '📨 Пригласить', action: onInvite }]
      : []),
    // Тик. 1798197418: меню администратора — настройки группы/канала
    // (только owner/admin; для остальных пункт не показывается).
    ...(onSettings && (chat.type === 'group' || chat.type === 'channel')
      ? [
          {
            label: chat.type === 'group' ? '⚙️ Настройки группы' : '⚙️ Настройки канала',
            action: onSettings,
          },
        ]
      : []),
    { label: chat.pinned ? '📌 Открепить чат' : '📌 Закрепить чат', action: onPin },
    { label: chat.muted ? '🔇 Включить уведомления' : '🔇 Заглушить', action: onMute },
    { label: '📦 В архив', action: onArchive },
    // Тик. 1797663652 B-3: PDF-экспорта нет — пункт честно помечен «позже».
    {
      label: exportDisabled ? '📤 Экспорт в PDF · позже' : '📤 Экспорт в PDF',
      action: onExport,
      disabled: exportDisabled,
      hint: exportDisabled ? 'Экспорт в PDF пока не реализован' : undefined,
    },
    // Тик. 1797663652 B-3: блокировка собеседника — реальное действие
    // (POST/DELETE /api/users/:id/block) в личном чате; в группе/канале
    // такой блокировки на сервере нет, поэтому пункт «позже».
    {
      label: `${peerBlocked ? '✅ Разблокировать' : '🚫 Заблокировать'}${
        blockDisabled ? ' · позже' : ''
      }`,
      action: onBlock,
      danger: !peerBlocked,
      disabled: blockDisabled,
      hint: blockDisabled ? 'Блокировка доступна только в личном чате' : undefined,
    },
  ];

  return (
    <div className="chat-header">
      {/* Назад к списку чатов — только мобильные (≤768px, макет mockups/mobile/chat.html) */}
      <button
        className="topbar__actions-btn chat-header__back"
        title="Назад к чатам"
        aria-label="Назад к чатам"
        onClick={onBack}
      >
        ←
      </button>

      {/* Аватар-октагон с двойной рамкой (контекст + статус) */}
      <div className={`avatar avatar--sm avatar--bordered ${statusClass} ${avatarCtx}`}>
        <div className="avatar__inner">
          {chat.avatarUrl ? <img src={chat.avatarUrl} alt={displayName} /> : <span>{initials}</span>}
        </div>
      </div>

      {/* Имя + статус. Требование 1 (тик. 1796296946): название — активный
          элемент, клик открывает правую панель (информация о чате). */}
      <div className="flex-1" style={{ minWidth: 0 }}>
        <div
          className="chat-header__name"
          role={onNameClick ? 'button' : undefined}
          tabIndex={onNameClick ? 0 : undefined}
          title={onNameClick ? 'Информация о чате' : undefined}
          style={onNameClick ? { cursor: 'pointer' } : undefined}
          onClick={onNameClick}
          onKeyDown={(e) => {
            if (onNameClick && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onNameClick();
            }
          }}
        >
          {displayName}
          {chat.type === 'channel' && (
            <span className="chip chip--info" style={{ fontSize: '9px', marginLeft: '6px' }}>КАНАЛ</span>
          )}
          {chat.type === 'group' && (
            <span className="chip chip--warning" style={{ fontSize: '9px', marginLeft: '6px' }}>ГРУППА</span>
          )}
        </div>
        <div className="chat-header__status">
          {statusText}
          {chat.unreadCount > 0 && (
            <span style={{ marginLeft: '8px', color: 'var(--accent)' }}>
              {chat.unreadCount} новых
            </span>
          )}
        </div>
      </div>

      {/* Кнопки: вложения, звонки, меню */}
      <div ref={menuRef} style={{ position: 'relative', display: 'flex', gap: '4px' }}>
        <button className="topbar__actions-btn" title="Прикрепить вложение" onClick={onAttachments}>
          📎
        </button>
        <button
          className="topbar__actions-btn"
          title={callDisabled ? 'Звонок недоступен' : 'Аудиозвонок'}
          disabled={callDisabled}
          onClick={() => onCall?.('audio')}
        >
          📞
        </button>
        <button
          className="topbar__actions-btn"
          title={callDisabled ? 'Звонок недоступен' : 'Видеозвонок'}
          disabled={callDisabled}
          onClick={() => onCall?.('video')}
        >
          📹
        </button>
        <button
          className="topbar__actions-btn"
          title="Меню чата"
          onClick={() => {
            setMenuOpen(!menuOpen);
            onMenu?.();
          }}
        >
          ⋮
        </button>

        {/* Dropdown-меню чата (как в макете: topbar__dropdown справа) */}
        <div
          className="topbar__dropdown"
          style={{
            display: menuOpen ? 'block' : 'none',
            top: '100%',
            right: 0,
            left: 'auto',
          }}
        >
          {menuItems.map((item, i) => (
            <React.Fragment key={i}>
              {item.danger && <div className="topbar__dropdown-divider" />}
              <div
                className={`topbar__dropdown-item${item.danger ? ' text-danger' : ''}`}
                title={item.hint}
                aria-disabled={item.disabled ? true : undefined}
                style={item.disabled ? { opacity: 0.5, cursor: 'default' } : undefined}
                onClick={() => {
                  if (item.disabled) return;
                  item.action?.();
                  setMenuOpen(false);
                }}
              >
                {item.label}
              </div>
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
};
