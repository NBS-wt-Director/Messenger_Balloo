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
  onNameClick,
  onViewAttachments,
  onSelectMessages,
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

  const menuItems: { label: string; action?: () => void; danger?: boolean }[] = [
    // Требование 2 (тик. 1796296946): скрепка в меню чата = «прикреплённые
    // вложения ЭТОГО ЧАТА», а не «прикрепить вложение». Панель прикрепления
    // остаётся на кнопке 📎 в шапке (onAttachments).
    { label: '📎 Прикреплённые вложения', action: onViewAttachments },
    // Тик. 1796458062 B3: режим выделения — пересылка нескольких сообщений (Q5).
    { label: '☑️ Выделить сообщения', action: onSelectMessages },
    { label: chat.pinned ? '📌 Открепить чат' : '📌 Закрепить чат', action: onPin },
    { label: chat.muted ? '🔇 Включить уведомления' : '🔇 Заглушить', action: onMute },
    { label: '📦 В архив', action: onArchive },
    { label: '📤 Экспорт в PDF', action: onExport },
    { label: '🚫 Заблокировать', action: onBlock, danger: true },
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
          title={callDisabled ? 'Групповой звонок — скоро' : 'Аудиозвонок'}
          disabled={callDisabled}
          onClick={() => onCall?.('audio')}
        >
          📞
        </button>
        <button
          className="topbar__actions-btn"
          title={callDisabled ? 'Групповой видеозвонок — скоро' : 'Видеозвонок'}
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
                onClick={() => {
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
