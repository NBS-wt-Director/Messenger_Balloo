// ChatInfoPanel — панель информации о чате (справа)
//
// Тик. 1796379696 S2 (требования 1 и 4 тик. 1796296946): панель получает
// РЕАЛЬНЫЕ данные — участники пагинируются по 20 кнопкой «…», показаны
// последние вложения, для личного чата есть ссылка на профиль собеседника.
// Раньше `members` не передавался никогда (ChatViewScreen:745), поэтому блок
// «Участники» не рендерился, а кнопки внизу были декорацией без onClick.

import React, { useState } from 'react';
import type { UserChat } from '@/store/chatStore';
import { api } from '@/services/api';
import { attachmentTypeIcon } from './attachmentTypes';

/** Сколько участников показываем до нажатия «…» (требование 4: «догружает следующие 20»). */
export const MEMBERS_PAGE = 20;
/** Сколько вложений показываем в панели («список последних вложений»). */
const ATTACHMENTS_PREVIEW = 5;

export interface ChatInfoMember {
  id: string;
  username: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  role?: string;
  status?: string;
  /** presence из серверного roomManager (getChatInfo → members[].online) */
  online?: boolean;
}

export interface ChatInfoAttachment {
  id: string;
  type: string;
  url: string;
  name?: string | null;
  createdAt: number;
  /** payload не-файлового вложения (poll/quiz/list): question, title… */
  data?: Record<string, unknown> | null;
}

interface ChatInfoPanelProps {
  chat: UserChat;
  isOpen: boolean;
  onClose?: () => void;
  members?: ChatInfoMember[];
  onMemberClick?: (userId: string) => void;
  /** Всего участников в чате — больше members.length, когда есть ещё страницы. */
  membersTotal?: number;
  /** Серверный признак «есть ещё участники» (getChatInfo → membersHasMore). */
  membersHasMore?: boolean;
  /** Догрузить следующую страницу участников (offset = уже показанные). */
  onLoadMoreMembers?: (offset: number) => void;
  loadingMoreMembers?: boolean;
  /** Последние вложения чата (getChatAttachments type=all). */
  attachments?: ChatInfoAttachment[];
  /** Клик по вложению — окно подробностей (тик. 1796027870 A). */
  onAttachmentClick?: (attachment: ChatInfoAttachment) => void;
  /** Открыть экран «Вложения чата» целиком. */
  onOpenAllAttachments?: () => void;
  /** Требование 1 (Q1): ссылка на профиль собеседника для direct. */
  onOpenPeerProfile?: () => void;
  /** Реальные действия вместо декоративных кнопок. */
  onPin?: () => void;
  onMute?: () => void;
  onArchive?: () => void;
}

export const ChatInfoPanel: React.FC<ChatInfoPanelProps> = ({
  chat,
  isOpen,
  onClose,
  members = [],
  onMemberClick,
  membersTotal,
  membersHasMore,
  onLoadMoreMembers,
  loadingMoreMembers,
  attachments = [],
  onAttachmentClick,
  onOpenAllAttachments,
  onOpenPeerProfile,
  onPin,
  onMute,
  onArchive,
}) => {
  const [inviteUrl, setInviteUrl] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  // Тик. 1796646000 J2: «в контакты» для ссылок из панели чата
  const [inviteAddToContacts, setInviteAddToContacts] = useState(true);

  const handleCreateInvite = async () => {
    setInviteBusy(true);
    try {
      const res = await api.createInviteLink(chat.id, undefined, undefined, inviteAddToContacts);
      setInviteUrl(res.url || `https://balloo.su/#/join/${res.code}`);
    } catch {
      /* ошибка показана не будет — кнопка останется «Создать ссылку» */
    } finally {
      setInviteBusy(false);
    }
  };

  if (!isOpen) return null;

  const displayName = chat.name || chat.peer?.displayName || chat.peer?.username || 'Чат';
  // Сервер отдаёт total в memberCount; если он не пришёл — считаем по списку.
  const total = membersTotal ?? members.length;
  // Приоритет у серверного флага: он знает, есть ли строки за страницей, даже
  // когда memberCount не пришёл.
  const hasMoreMembers = membersHasMore ?? members.length < total;

  return (
    <div
      style={{
        width: '90vw', maxWidth: 320,
        borderLeft: '1px solid var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        background: 'var(--bg-secondary)',
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid var(--border-color)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <span style={{ fontWeight: 600, fontSize: '14px' }}>Информация о чате</span>
        <button
          onClick={onClose}
          style={{ fontSize: '18px', padding: '4px 8px', color: 'var(--text-muted)' }}
        >
          ✕
        </button>
      </div>

      {/* Scrollable content */}
      <div style={{ flex: 1, overflowY: 'auto' }}>
        {/* Chat avatar & name */}
        <div style={{ padding: '24px 16px', textAlign: 'center' }}>
          {chat.avatarUrl ? (
            <img
              src={chat.avatarUrl}
              alt={displayName}
              style={{
                width: '80px',
                height: '80px',
                objectFit: 'cover',
                clipPath: 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
                border: '3px solid var(--border-color)',
                boxSizing: 'border-box',
                marginBottom: '12px',
              }}
            />
          ) : (
            <div
              style={{
                width: '80px',
                height: '80px',
                margin: '0 auto 12px',
                background: 'var(--bg-tertiary)',
                clipPath: 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-muted)',
                fontSize: '28px',
                fontWeight: 700,
                border: '3px solid var(--border-color)',
                boxSizing: 'border-box',
              }}
            >
              {(displayName[0] || '?').toUpperCase()}
            </div>
          )}
          <div style={{ fontSize: '16px', fontWeight: 600, marginBottom: '4px' }}>
            {displayName}
          </div>
          <div style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
            {chat.type === 'direct' ? 'Личный чат' : chat.type === 'group' ? 'Группа' : 'Канал'}
            {total > 0 && ` • ${total} участников`}
          </div>
          {/* Требование 1 (Q1): профиль собеседника — переход ИЗ информации о
              чате, а не вместо неё. Только для личного чата. */}
          {chat.type === 'direct' && onOpenPeerProfile && (
            <button
              className="btn btn--secondary"
              style={{ marginTop: '10px', fontSize: '13px' }}
              onClick={onOpenPeerProfile}
            >
              👤 Открыть профиль
            </button>
          )}
        </div>

        <div className="divider" />

        {/* Description / Bio */}
        {chat.description && (
          <div style={{ padding: '16px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Описание
            </div>
            <div style={{ fontSize: '14px', lineHeight: '1.5' }}>
              {chat.description}
            </div>
          </div>
        )}

        <div className="divider" />

        {/* Invite link (тик. 1795369071): ссылка создаётся реальным запросом —
            статичный chat.inviteCode не резолвится preview/accept (они ищут
            таблицу InviteLink) и вёл на URL без hash-роутера. */}
        {chat.type !== 'direct' && (
          <div style={{ padding: '16px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Ссылка для приглашения
            </div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 12px',
                background: 'var(--bg-tertiary)',
                fontSize: '12px',
                color: 'var(--text-muted)',
              }}
            >
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {inviteUrl || 'нажмите «Создать ссылку»'}
              </span>
              {!inviteUrl ? (
                <button
                  style={{ fontSize: '12px', color: 'var(--accent)', whiteSpace: 'nowrap' }}
                  disabled={inviteBusy}
                  onClick={handleCreateInvite}
                >
                  {inviteBusy ? '…' : 'Создать ссылку'}
                </button>
              ) : (
                <button
                  style={{ fontSize: '12px', color: 'var(--accent)', whiteSpace: 'nowrap' }}
                  onClick={() => navigator.clipboard.writeText(inviteUrl)}
                >
                  Копировать
                </button>
              )}
            </div>
            {/* Тик. 1796646000 J2: флаг «в контакты» для ссылки из панели чата.
                По умолчанию включён — как в макете invites.html (#modal-create-invite). */}
            {!inviteUrl && (
              <label
                className="form-checkbox"
                style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px', cursor: 'pointer', fontSize: '12px' }}
              >
                <input
                  type="checkbox"
                  checked={inviteAddToContacts}
                  onChange={(e) => setInviteAddToContacts(e.target.checked)}
                />
                <span>Добавлять приглашённых в мои контакты</span>
              </label>
            )}
          </div>
        )}

        <div className="divider" />

        {/* Последние вложения (требование 2: «список вложений чата» в правой
            панели — превью; полное — по кнопке или переходу на экран вложений). */}
        {attachments.length > 0 && (
          <div style={{ padding: '16px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.5px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Последние вложения</span>
              {onOpenAllAttachments && (
                <button
                  className="btn btn--secondary"
                  style={{ fontSize: '11px', padding: '2px 8px' }}
                  onClick={onOpenAllAttachments}
                >
                  Все вложения
                </button>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {attachments.slice(0, ATTACHMENTS_PREVIEW).map((att) => (
                <div
                  key={att.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '8px',
                    padding: '6px 8px', background: 'var(--bg-tertiary)',
                    borderRadius: '4px', cursor: onAttachmentClick ? 'pointer' : 'default',
                    fontSize: '12px',
                  }}
                  onClick={() => onAttachmentClick?.(att)}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--bg-tertiary)')}
                >
                  <span style={{ fontSize: '16px' }}>{attachmentTypeIcon(att.type)}</span>
                  <div style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {att.name || (att.data?.question as string) || (att.data?.title as string) || att.type}
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>
                    {formatRelativeDate(att.createdAt)}
                  </span>
                </div>
              ))}
              {attachments.length > ATTACHMENTS_PREVIEW && (
                <div style={{ fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center', paddingTop: '2px' }}>
                  ещё {attachments.length - ATTACHMENTS_PREVIEW}…
                </div>
              )}
            </div>
          </div>
        )}

        <div className="divider" />

        {/* Участники */}
        {(members.length > 0 || total > 0) && (
          <div style={{ padding: '16px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '12px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Участники ({total})
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {members.map((member) => (
                <div
                  key={member.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '8px',
                    cursor: onMemberClick ? 'pointer' : 'default',
                    borderRadius: '4px',
                    transition: 'background 0.15s',
                  }}
                  onClick={() => onMemberClick?.(member.id)}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  {/* Member avatar */}
                  <div style={{ position: 'relative', flexShrink: 0 }}>
                    {member.avatarUrl ? (
                      <img
                        src={member.avatarUrl}
                        alt={member.displayName || member.username}
                        style={{
                          width: '36px',
                          height: '36px',
                          objectFit: 'cover',
                          clipPath: 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
                          border: '2px solid var(--border-color)',
                          boxSizing: 'border-box',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          background: 'var(--bg-tertiary)',
                          clipPath: 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--text-muted)',
                          fontSize: '14px',
                          fontWeight: 700,
                          border: '2px solid var(--border-color)',
                          boxSizing: 'border-box',
                        }}
                      >
                        {(member.displayName || member.username || '?')[0].toUpperCase()}
                      </div>
                    )}
                    {/* Online status */}
                    {member.online && (
                      <div
                        style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          border: '2px solid var(--bg-secondary)',
                          position: 'absolute',
                          bottom: 0,
                          right: 0,
                          background: 'var(--success)',
                        }}
                      />
                    )}
                  </div>

                  {/* Member info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {member.displayName || member.username}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {member.role && (
                        <span>
                          {member.role === 'owner' && '👑 Владелец'}
                          {member.role === 'admin' && '🛡 Админ'}
                          {member.role === 'moderator' && '📋 Модератор'}
                          {member.role === 'member' && '👤 Участник'}
                        </span>
                      )}
                      {member.role && <span>{'· '}</span>}
                      {/* Подроль и статус — отдельные узлы: раньше они
                          склеивались в «👑 Владелецв сети». Статус берётся из
                          presence (roomManager), а не из флага аккаунта. */}
                      <span>{member.online ? 'в сети' : 'не в сети'}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Кнопка догрузки (требование 4: «если > 20 → догрузка по 20») */}
            {hasMoreMembers && onLoadMoreMembers && (
              <button
                className="btn btn--secondary btn--block"
                style={{ fontSize: '13px', marginTop: '12px' }}
                onClick={() => onLoadMoreMembers(members.length)}
                disabled={loadingMoreMembers}
                title="Показать ещё 20"
              >
                …
              </button>
            )}
          </div>
        )}

        <div className="divider" />

        {/* Действия: подключены к реальным обработчикам (тик. 1796296946
            требование 3.1: «существующие пункты должны работать»).
            «Заблокировать» убрано до отдельного тикета (сложнее — нужен
            эндпоинт блокировки + бан). */}
        <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <button
            className="btn btn--secondary btn--block"
            style={{ fontSize: '13px' }}
            disabled={!onPin}
            onClick={onPin}
          >
            📌 Закрепить чат
          </button>
          <button
            className="btn btn--secondary btn--block"
            style={{ fontSize: '13px' }}
            disabled={!onMute}
            onClick={onMute}
          >
            🔇 Заглушить
          </button>
          <button
            className="btn btn--secondary btn--block"
            style={{ fontSize: '13px' }}
            disabled={!onArchive}
            onClick={onArchive}
          >
            📦 В архив
          </button>
        </div>
      </div>
    </div>
  );
};

/** Относительная дата (1 мин, 2 ч, 3 дн.) — без i18n. */
function formatRelativeDate(unixSeconds: number): string {
  const diff = Date.now() - unixSeconds * 1000;
  if (diff < 60_000) return 'только что';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} мин`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} ч`;
  if (diff < 259_200_000) return `${Math.floor(diff / 86_400_000)} дн`;
  return new Date(unixSeconds * 1000).toLocaleDateString('ru-RU');
}
