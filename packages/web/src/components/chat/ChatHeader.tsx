// ChatHeader — шапка окна чата (P34: по макету chats.html)
// Аватар-октагон с двойной рамкой, имя + статус, кнопки 📎 📞 📹 ⋮,
// dropdown-меню чата: вложения, закрепить, заглушить, архив, снимок чата (PNG), блокировка.
//
// Меню чата — сетка 4×4 (вопрос 22, тик. 1798401126, решение владельца
// 28.12.2026): p2p-чаты и админы групп/каналов видят все 16 ячеек
// (действия + «⋯ Скоро»), остальные участники — только «вложения» 2×2
// в центре (колонки 2–3, строки 2–3), остальные ячейки скрыты.
// Сигнал админа — onSettings: ChatViewScreen передаёт его только owner/admin
// (тик. 1798197418). Позиции ячеек задаются инлайн grid-column/grid-row
// (по образцу ThemePickerGrid/LanguagePickerGrid из @balloo/ui), внешний
// вид — chat.css (.grid4, .chat-menu-grid).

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
  /**
   * Тик. 1798401127 (вопрос 28): «📸 Снимок чата (PNG)» — серверный PNG-снимок
   * (GET /api/chats/:id/export?format=png) вместо заглушки «· позже». Клик
   * открывает диалог снимка (опция анонимизации + предупреждение при отключении).
   * Без колбэка пункт помечен «позже» и неактивен.
   */
  onSnapshot?: () => void;
  onBlock?: () => void;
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
  onSnapshot,
  onBlock,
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
    // Тик. 1798401127 (вопрос 28): «Снимок чата» — серверный PNG-снимок
    // (format=png, та же вёрстка, что и PDF) вместо заглушки «· позже».
    {
      label: onSnapshot ? '📸 Снимок чата (PNG)' : '📸 Снимок чата · позже',
      action: onSnapshot,
      disabled: !onSnapshot,
      hint: onSnapshot
        ? 'PNG-снимок чата (анонимизация по умолчанию включена)'
        : 'Снимок чата пока недоступен',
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

  // Вопрос 22: полный набор ячеек — p2p и админы групп/каналов; для остальных
  // участников меню сокращено до «вложения» 2×2 в центре.
  const fullMenu = chat.type === 'direct' || Boolean(onSettings);

  type MenuCell =
    | { kind: 'item'; cell: number; item: (typeof menuItems)[number] }
    | { kind: 'soon'; cell: number };

  // Ячейки 1…16: пункты меню по порядку, остаток сетки — «⋯ Скоро»
  // (заглушки, как в сетке тем и панели ввода).
  const menuCells: MenuCell[] = fullMenu
    ? [
        ...menuItems.slice(0, 16).map((item, i) => ({ kind: 'item' as const, cell: i + 1, item })),
        ...Array.from({ length: Math.max(0, 16 - menuItems.length) }, (_, i) => ({
          kind: 'soon' as const,
          cell: menuItems.length + i + 1,
        })),
      ]
    : [];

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

        {/* Dropdown-меню чата — сетка 4×4 (вопрос 22): все 16 ячеек для p2p и
            админов групп/каналов; для остальных участников — «вложения» 2×2
            в центре (колонки 2–3, строки 2–3), остальные ячейки скрыты. */}
        <div
          className="topbar__dropdown"
          style={{
            display: menuOpen ? 'block' : 'none',
            top: '100%',
            right: 0,
            left: 'auto',
            width: 'min(360px, calc(100vw - 24px))',
            padding: '8px 0 0',
          }}
        >
          <div className="grid4 chat-menu-grid" data-testid="chat-menu-grid">
            {fullMenu ? (
              menuCells.map((c) => {
                const style = {
                  gridColumn: ((c.cell - 1) % 4) + 1,
                  gridRow: Math.ceil(c.cell / 4),
                };
                if (c.kind === 'soon') {
                  return (
                    <button
                      key={c.cell}
                      type="button"
                      className="grid4__cell grid4__cell--soon"
                      style={style}
                      disabled
                      title="Скоро"
                      data-testid={`chat-menu-cell-${c.cell}`}
                    >
                      ⋯
                    </button>
                  );
                }
                const { item } = c;
                return (
                  <button
                    key={c.cell}
                    type="button"
                    className={`grid4__cell${item.danger ? ' grid4__cell--danger text-danger' : ''}`}
                    style={style}
                    disabled={item.disabled}
                    title={item.hint}
                    aria-disabled={item.disabled ? true : undefined}
                    data-testid={`chat-menu-cell-${c.cell}`}
                    onClick={() => {
                      if (item.disabled) return;
                      item.action?.();
                      setMenuOpen(false);
                    }}
                  >
                    {item.label}
                  </button>
                );
              })
            ) : (
              // Вопрос 22: участник без прав админа — одна кнопка «вложения»
              // 2×2 в центре сетки (колонки 2–3, строки 2–3), остальные
              // ячейки скрыты.
              <button
                type="button"
                className="grid4__cell grid4__cell--wide"
                style={{ gridColumn: '2 / span 2', gridRow: '2 / span 2' }}
                title="Прикреплённые вложения этого чата"
                data-testid="chat-menu-cell-attachments"
                onClick={() => {
                  onViewAttachments?.();
                  setMenuOpen(false);
                }}
              >
                📎 Прикреплённые вложения
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
