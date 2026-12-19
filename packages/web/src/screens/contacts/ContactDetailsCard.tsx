// ContactDetailsCard — полная карточка контакта (тик. 1797663651 B-9).
// Макет: mockups/balloo-su/contacts.html (аватар lg, био, дата рождения, действия).
//
// Короткая строка списка раскрывается в эту карточку: вся информация
// (аватар, статус, био, дата рождения) + 6 рабочих действий и 3 слота-заглушки
// «позже» (ответ владельца 19.12.2026 §10 п.3).
//
// Новых серверных роутов не добавляли — используем существующие:
//   GET  /api/users/:username     — био/аватар/онлайн (api.getUserPublicProfile)
//   POST /api/users/contacts/:id  — «в контакты» (api.addContact / api.removeContact)
//   POST /api/calls               — «позвонить» (api.startCall)
//   POST /api/admin/users/:id/ban — «забанить» (api.banUser, только админ)
//   POST /api/reports             — «пожаловаться» (api.createReport)
//   POST /api/users/:id/block     — «заблокировать» (api.blockUser / api.unblockUser)

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';

export interface ContactCardUser {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  status: string;
  lastSeen?: string;
  online?: boolean;
}

interface FullProfile {
  displayName?: string;
  avatarUrl?: string | null;
  bio?: string | null;
  birthDate?: string | null;
  statusText?: string | null;
  website?: string | null;
  registrationDate?: string | null;
  createdAt?: string | number | null;
  online?: boolean;
  profile?: {
    bio?: string | null;
    website?: string | null;
  } | null;
}

interface ContactDetailsCardProps {
  contact: ContactCardUser;
  online: boolean;
  /** Состоит ли пользователь в контактах (для кнопки «в контакты»). */
  isContact: boolean;
  /** Заблокирован ли пользователь (для кнопки «заблокировать»). */
  isBlocked: boolean;
  onCollapse: () => void;
  /** Перерисовать список контактов после «в контакты» / «убрать». */
  onContactsChanged?: () => void;
  /** Перерисовать чёрный список после блокировки / разблокировки. */
  onBlockedChanged?: () => void;
}

/** Ответ 19.12.2026 §10 п.3: остальные 3 действия пока не придуманы. */
const LATER_SLOTS = [0, 1, 2];

const REPORT_REASONS = [
  { id: 'spam', title: '📢 Спам / Реклама' },
  { id: 'insults', title: '🤬 Оскорбления / Травля' },
  { id: 'adult_content', title: '🔞 Неприемлемый контент' },
  { id: 'misinformation', title: '⚠️ Дезинформация' },
  { id: 'privacy', title: '🔐 Нарушение приватности' },
  { id: 'illegal', title: '⚖️ Нарушение закона' },
  { id: 'other', title: '📋 Другое' },
];

const MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

/** «1995-03-15» → «15 марта 1995» (без Date — чтобы не плясать по TZ). */
export function formatBirthDate(value?: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const month = MONTHS_GENITIVE[Number(match[2]) - 1];
  if (!month) return value;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function ContactDetailsCard({
  contact,
  online,
  isContact,
  isBlocked,
  onCollapse,
  onContactsChanged,
  onBlockedChanged,
}: ContactDetailsCardProps) {
  const navigate = useNavigate();
  const isAdmin = useAuthStore((s) => Boolean(s.user?.isAdmin));

  const [profile, setProfile] = useState<FullProfile | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportComment, setReportComment] = useState('');

  // Догружаем публичный профиль: список контактов отдаёт только id/username/
  // displayName/avatarUrl/status, а карточке нужны био, ДР и т.п.
  useEffect(() => {
    let cancelled = false;
    if (!contact.username) return;
    api
      .getUserPublicProfile(contact.username)
      .then((data: FullProfile) => {
        if (!cancelled) setProfile(data || null);
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      });
    return () => {
      cancelled = true;
    };
  }, [contact.username]);

  const displayName = contact.displayName || contact.username;
  const avatarUrl = profile?.avatarUrl || contact.avatarUrl;
  const bio = profile?.bio || profile?.profile?.bio || contact.bio || null;
  const birthDate = formatBirthDate(profile?.birthDate);
  const statusText = profile?.statusText || null;
  const website = profile?.website || profile?.profile?.website || null;
  const isOnlineNow = online || profile?.online === true;

  const handleWrite = useCallback(() => {
    // Тот же путь, что у кнопки 💬 в списке: ChatViewScreen сам создаёт direct-чат.
    navigate(`/chat?userId=${contact.id}`);
  }, [contact.id, navigate]);

  const handleCall = useCallback(async () => {
    try {
      setBusy('call');
      setFeedback(null);
      const call = await api.startCall(contact.id, 'audio');
      navigate('/active-call', {
        state: {
          callId: call?.id,
          peerId: contact.id,
          peerName: displayName,
          callType: 'audio',
        },
      });
    } catch {
      setFeedback('Не удалось начать звонок');
    } finally {
      setBusy(null);
    }
  }, [contact.id, displayName, navigate]);

  const handleToggleContact = useCallback(async () => {
    try {
      setBusy('contact');
      setFeedback(null);
      if (isContact) {
        await api.removeContact(contact.id);
        setFeedback('Удалён из контактов');
      } else {
        await api.addContact(contact.id);
        setFeedback('Добавлен в контакты');
      }
      onContactsChanged?.();
    } catch {
      setFeedback(isContact ? 'Не удалось удалить из контактов' : 'Не удалось добавить в контакты');
    } finally {
      setBusy(null);
    }
  }, [contact.id, isContact, onContactsChanged]);

  const handleBan = useCallback(async () => {
    // POST /api/admin/users/:id/ban — только для админов (adminOnly на сервере).
    if (!isAdmin) {
      setFeedback('Забанить может только администратор');
      return;
    }
    if (!window.confirm(`Забанить пользователя ${displayName}?`)) return;
    try {
      setBusy('ban');
      setFeedback(null);
      await api.banUser(contact.id, { reason: 'Бан из карточки контакта' });
      setFeedback('Пользователь забанен');
    } catch {
      setFeedback('Не удалось забанить');
    } finally {
      setBusy(null);
    }
  }, [contact.id, displayName, isAdmin]);

  const handleBlock = useCallback(async () => {
    try {
      setBusy('block');
      setFeedback(null);
      if (isBlocked) {
        await api.unblockUser(contact.id);
        setFeedback('Пользователь разблокирован');
      } else {
        await api.blockUser(contact.id);
        setFeedback('Пользователь заблокирован');
      }
      onBlockedChanged?.();
    } catch {
      setFeedback(isBlocked ? 'Не удалось разблокировать' : 'Не удалось заблокировать');
    } finally {
      setBusy(null);
    }
  }, [contact.id, isBlocked, onBlockedChanged]);

  const submitReport = useCallback(async () => {
    if (!reportReason) return;
    try {
      setBusy('report');
      setFeedback(null);
      await api.createReport({
        reportedUserId: contact.id,
        reason: reportReason,
        comment: reportComment.trim() || undefined,
      });
      setShowReport(false);
      setReportReason('');
      setReportComment('');
      setFeedback('Жалоба отправлена');
    } catch {
      setFeedback('Не удалось отправить жалобу');
    } finally {
      setBusy(null);
    }
  }, [contact.id, reportReason, reportComment]);

  return (
    <div
      className="card contact-card"
      data-testid={`contact-card-${contact.id}`}
      style={{ padding: '16px', marginBottom: '12px' }}
    >
      {/* Шапка: аватар, имя, статус, свернуть */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
        <div
          className={`avatar avatar--lg avatar--bordered avatar--status-${
            isOnlineNow ? 'online' : 'offline'
          } avatar--ctx-contact`}
        >
          <div className="avatar__inner">
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} />
            ) : (
              <span>{getInitials(displayName)}</span>
            )}
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)' }}>
            {displayName}
          </div>
          <div className="text-sm text-secondary">@{contact.username}</div>
          <div className="text-sm text-secondary" style={{ marginTop: 4 }}>
            {isOnlineNow
              ? '🟢 В сети'
              : contact.lastSeen
              ? `был ${contact.lastSeen}`
              : 'не в сети'}
            {statusText ? ` • Статус: ${statusText}` : ''}
          </div>
        </div>

        <button
          type="button"
          className="btn btn--tertiary btn--sm"
          onClick={onCollapse}
          title="Свернуть карточку"
          aria-label="Свернуть карточку"
        >
          ✕
        </button>
      </div>

      <div className="divider" style={{ margin: '12px 0' }} />

      {/* Полная информация */}
      <div className="text-sm text-secondary">
        <p style={{ marginBottom: 6 }}>
          <strong style={{ color: 'var(--text-primary)' }}>Био:</strong>{' '}
          {bio || 'Не указано'}
        </p>
        <p style={{ marginBottom: 6 }}>
          <strong style={{ color: 'var(--text-primary)' }}>Дата рождения:</strong>{' '}
          {birthDate || 'Не указано'}
        </p>
        {website && (
          <p style={{ marginBottom: 6 }}>
            <strong style={{ color: 'var(--text-primary)' }}>Сайт:</strong>{' '}
            <a
              href={website}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--accent)' }}
            >
              {website}
            </a>
          </p>
        )}
      </div>

      {/* Действия: 6 рабочих + 3 слота «позже» */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px',
          marginTop: '12px',
        }}
      >
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={handleWrite}
        >
          💬 Написать
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={handleCall}
          disabled={busy !== null}
        >
          📞 Позвонить
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={handleToggleContact}
          disabled={busy !== null}
        >
          {isContact ? '➖ Убрать из контактов' : '➕ В контакты'}
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={handleBan}
          disabled={busy !== null}
          title={isAdmin ? 'Забанить пользователя' : 'Только для администраторов'}
        >
          🚫 Забанить
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => setShowReport((v) => !v)}
          disabled={busy !== null}
        >
          🚩 Пожаловаться
        </button>
        <button
          type="button"
          className="btn btn--danger btn--sm"
          onClick={handleBlock}
          disabled={busy !== null}
        >
          {isBlocked ? '🔓 Разблокировать' : '⛔ Заблокировать'}
        </button>
        {LATER_SLOTS.map((slot) => (
          <button
            key={slot}
            type="button"
            className="btn btn--tertiary btn--sm"
            disabled
            title="Действие появится позже"
          >
            позже
          </button>
        ))}
      </div>

      {feedback && (
        <p
          className="text-sm"
          style={{ color: 'var(--accent)', marginTop: 8 }}
          role="status"
        >
          {feedback}
        </p>
      )}

      {/* Форма жалобы (POST /api/reports) */}
      {showReport && (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            border: '1px solid var(--border-color)',
            borderRadius: 8,
          }}
        >
          <div className="form-group">
            <label className="form-label">Причина жалобы</label>
            <select
              className="form-select"
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
            >
              <option value="">Выберите причину…</option>
              {REPORT_REASONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.title}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Комментарий (необязательно)</label>
            <textarea
              className="form-input"
              rows={2}
              value={reportComment}
              onChange={(e) => setReportComment(e.target.value)}
              placeholder="Опишите подробнее..."
            />
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={submitReport}
              disabled={!reportReason || busy !== null}
            >
              🚩 Отправить жалобу
            </button>
            <button
              type="button"
              className="btn btn--tertiary btn--sm"
              onClick={() => setShowReport(false)}
            >
              Отмена
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default ContactDetailsCard;
