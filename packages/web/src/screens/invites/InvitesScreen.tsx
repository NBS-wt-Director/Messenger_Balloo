// InvitesScreen — управление приглашениями по ссылке.
// Макет: mockups/balloo-su/invites.html (+ invites.md).
// Тик. 1792160016, 1795270823.
//
// Табы: «Мои приглашения» / «Создать» / «Я присоединил к Balloo» (рефералы).
// Приглашение — ссылка на страницу /join/:code (письма не отправляются).

import { useState, useEffect, useCallback } from 'react';
import { api, type InviteQrSettings } from '@/services/api';
import { PageChrome } from '@/components/chrome/PageChrome';
import InviteQrModal, { type InviteQrInviteData } from '@/components/invite/InviteQrModal';
import { downloadInviteQrPdf } from '@/components/invite/qrPdf';

interface Invite {
  id: string;
  chatId: string;
  chatName?: string;
  chatType?: string;
  groupIds?: string[];
  code: string;
  url?: string;
  status: string;
  ttlType: string;
  maxUses?: number | null;
  usedCount: number;
  addToContacts?: boolean;
  message?: string | null;
  /** Настройки QR-оформления (тик. 1798208484); есть → у ссылки есть QR */
  qrSettings?: InviteQrSettings | null;
  expiresAt: number | null;
  createdAt: number;
}

interface Referral {
  id: string;
  userId: string;
  username?: string | null;
  displayName?: string | null;
  avatarUrl?: string | null;
  code: string;
  joinedAt: number;
}

interface ChatOption {
  id: string;
  name?: string;
  type?: string;
  avatarUrl?: string | null;
  role?: string;
}

type ActiveTab = 'my' | 'create' | 'referrals';

export default function InvitesScreen() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('my');
  const [invites, setInvites] = useState<Invite[]>([]);
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [chats, setChats] = useState<ChatOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Модалка приглашений с QR (тик. 1798208484, п.6)
  const [modalOpen, setModalOpen] = useState(false);
  const [modalChat, setModalChat] = useState<{
    id: string;
    name?: string;
    type?: string;
    avatarUrl?: string | null;
  } | null>(null);
  const [modalInvite, setModalInvite] = useState<InviteQrInviteData | null>(null);
  /** Дополнительные группы для модалки (где я owner/admin, кроме текущей). */
  const [modalGroups, setModalGroups] = useState<ChatOption[]>([]);
  const [qrDownloading, setQrDownloading] = useState<string | null>(null);

  const fetchInvites = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getInvites();
      setInvites(Array.isArray(data) ? data : []);
    } catch {
      setInvites([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchReferrals = useCallback(async () => {
    try {
      const data = await api.getReferrals();
      setReferrals(data?.referrals ?? []);
    } catch {
      setReferrals([]);
    }
  }, []);

  const fetchChats = useCallback(async () => {
    try {
      const data: any = await api.getChats();
      const list: ChatOption[] = Array.isArray(data) ? data : data?.chats ?? [];
      // Тик. 1798208484 (п.6): для приглашений доступны только группы,
      // где я owner/admin (клиентская фильтрация; серверные проверки не
      // меняются — они остаются на POST /api/invites).
      setChats(
        list.filter(
          (c) =>
            (c.type === 'group' || c.type === 'channel') &&
            ['owner', 'admin'].includes(c.role ?? '')
        )
      );
    } catch {
      setChats([]);
    }
  }, []);

  useEffect(() => {
    fetchInvites();
    fetchReferrals();
    fetchChats();
  }, [fetchInvites, fetchReferrals, fetchChats]);

  const cancelInvite = useCallback(async (inviteId: string) => {
    try {
      await api.deleteInvite(inviteId);
      await fetchInvites();
    } catch {
      // ошибка
    }
  }, [fetchInvites]);

  const copyLink = useCallback(async (invite: Invite) => {
    const url = invite.url || `https://balloo.su/#/join/${invite.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(invite.code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // clipboard недоступен
    }
  }, []);

  // Тик. 1798208484 (п.6): создание приглашения перенесено в модалку
  // (вкладки «Текст» и «QR»). На экране остаётся кнопка «Создать приглашение».
  const openCreateModal = useCallback(() => {
    if (chats.length === 0) return;
    const [primary, ...rest] = chats;
    setModalChat({ id: primary.id, name: primary.name, type: primary.type, avatarUrl: primary.avatarUrl });
    setModalInvite(null);
    setModalGroups(rest);
    setModalOpen(true);
  }, [chats]);

  /** Открыть существующее приглашение (просмотр/редактирование QR). */
  const openInviteModal = useCallback(
    (invite: Invite) => {
      setModalChat({
        id: invite.chatId,
        name: invite.chatName,
        type: invite.chatType,
        avatarUrl: null,
      });
      setModalGroups(chats.filter((c) => c.id !== invite.chatId));
      setModalInvite({
        id: invite.id,
        code: invite.code,
        url: invite.url || `https://balloo.su/#/join/${invite.code}`,
        qrSettings: invite.qrSettings ?? null,
        message: invite.message ?? null,
        addToContacts: invite.addToContacts ?? false,
      });
      setModalOpen(true);
    },
    [chats]
  );

  /** Скачать PDF A4 для ссылки, у которой уже сохранены настройки QR. */
  const downloadQr = useCallback(async (invite: Invite) => {
    if (!invite.qrSettings) return;
    try {
      setQrDownloading(invite.id);
      await downloadInviteQrPdf({
        url: invite.url || `https://balloo.su/#/join/${invite.code}`,
        settings: invite.qrSettings,
        groupName: invite.chatName,
        groupAvatarUrl: null,
        fileName: `balloo-invite-${invite.code}.pdf`,
      });
    } catch {
      // ошибка скачивания — тихо
    } finally {
      setQrDownloading(null);
    }
  }, []);

  const formatDate = (ts: number | null) => {
    if (!ts) return '—';
    return new Date(ts * 1000).toLocaleDateString('ru-RU');
  };

  const statusChip = (status: string) => {
    switch (status) {
      case 'accepted':
        return <span className="chip chip--accent">✅ Принято</span>;
      case 'pending':
        return <span className="chip chip--warning">⏳ Ожидает</span>;
      case 'expired':
        return <span className="chip">⌛ Истекло</span>;
      default:
        return <span className="chip">{status}</span>;
    }
  };

  return (
    <PageChrome title="Приглашения">
      <div className="page-container">
        <h1 className="page-title">Приглашения</h1>
        <p className="page-subtitle">Создавайте ссылки-приглашения для групп</p>

      {/* Табы */}
      <div className="tabs">
        <button
          className={`tab ${activeTab === 'my' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('my')}
        >
          Мои приглашения
        </button>
        <button
          className={`tab ${activeTab === 'create' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('create')}
        >
          Создать
        </button>
        <button
          className={`tab ${activeTab === 'referrals' ? 'tab--active' : ''}`}
          onClick={() => setActiveTab('referrals')}
        >
          Я присоединил к Balloo{referrals.length > 0 ? ` (${referrals.length})` : ''}
        </button>
      </div>

      {/* Tab: Мои приглашения */}
      {activeTab === 'my' && (
        <div className="invite-list">
          {loading ? (
            <p>Загрузка...</p>
          ) : invites.length === 0 ? (
            <p className="empty-state">Приглашений нет</p>
          ) : (
            invites.map((invite) => (
              <div key={invite.id} className="invite-card">
                <div className="invite-card__header">
                  <span className="invite-card__code">Код: {invite.code}</span>
                  {statusChip(invite.status)}
                </div>
                <div className="invite-card__chat">
                  <span className="invite-card__chat-label">Группа:</span>
                  <span className="invite-card__chat-name">
                    {invite.chatName || invite.chatId}
                    {invite.groupIds && invite.groupIds.length > 1
                      ? ` + ещё ${invite.groupIds.length - 1}`
                      : ''}
                  </span>
                </div>
                <div className="invite-card__dates">
                  <span>Создано: {formatDate(invite.createdAt)}</span>
                  <span>Истекает: {formatDate(invite.expiresAt)}</span>
                  <span>
                    Использовано: {invite.usedCount}
                    {invite.maxUses ? `/${invite.maxUses}` : ''}
                  </span>
                  <span>В контакты: {invite.addToContacts ? '✅' : '❌'}</span>
                </div>
                <div className="flex gap-2" style={{ marginTop: '8px' }}>
                  <button className="btn btn--secondary btn--sm" onClick={() => copyLink(invite)}>
                    {copiedCode === invite.code ? '✓ Скопировано' : '📋 Копировать ссылку'}
                  </button>
                  {/* Тик. 1798208484 (п.6): если у ссылки есть QR (сохранены
                      настройки) — просмотр и скачивание PDF. */}
                  {invite.qrSettings && (
                    <>
                      <button
                        className="btn btn--secondary btn--sm"
                        data-testid="invite-qr-view"
                        onClick={() => openInviteModal(invite)}
                      >
                        👁 Просмотреть
                      </button>
                      <button
                        className="btn btn--secondary btn--sm"
                        data-testid="invite-qr-download"
                        disabled={qrDownloading === invite.id}
                        onClick={() => void downloadQr(invite)}
                      >
                        {qrDownloading === invite.id ? 'PDF…' : '⬇ Скачать'}
                      </button>
                    </>
                  )}
                  {invite.status === 'pending' && (
                    <button
                      className="btn btn--tertiary btn--sm"
                      onClick={() => cancelInvite(invite.id)}
                    >
                      Отменить
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab: Создать (тик. 1798208484, п.6): форма создания перенесена в
          модалку приглашений — вкладки «Текст» (срок, «в контакты», текст,
          группы) и «QR» (оформление, предпросмотр, PDF A4). */}
      {activeTab === 'create' && (
        <div className="create-invite-form">
          {chats.length === 0 ? (
            <p className="form-hint">
              У вас нет групп, где вы владелец или администратор. Сначала создайте группу.
            </p>
          ) : (
            <>
              <p className="form-hint">
                Создание приглашения — в одном окне: текст ссылки и QR-оформление.
              </p>
              <button
                className="btn btn--primary"
                data-testid="invites-open-create"
                onClick={openCreateModal}
              >
                📨 Создать приглашение (текст + QR)
              </button>
            </>
          )}
        </div>
      )}

      {/* Tab: Я присоединил к Balloo (рефералы) */}
      {activeTab === 'referrals' && (
        <div className="invite-list">
          <div
            className="card mb-4"
            style={{ background: 'linear-gradient(135deg, rgba(45,184,77,0.08), rgba(45,184,77,0.02))' }}
          >
            <div className="flex items-center gap-3">
              <span style={{ fontSize: '24px' }}>🚀</span>
              <div>
                <div className="text-sm font-bold">Я присоединил к Balloo</div>
                <div className="text-xs text-secondary">
                  Приглашено: {referrals.length}. В MVP2/3 за рефералов будут бонусы.
                </div>
              </div>
            </div>
          </div>

          {referrals.length === 0 ? (
            <p className="empty-state">Пока никто не присоединился по вашей ссылке</p>
          ) : (
            referrals.map((r) => {
              const name = r.displayName || r.username || 'Пользователь';
              return (
                <div key={r.id} className="invite-card">
                  <div className="flex items-center gap-3">
                    <div className="avatar avatar--sm avatar--bordered avatar--ctx-contact">
                      <div className="avatar__inner">
                        {r.avatarUrl ? (
                          <img src={r.avatarUrl} alt={name} />
                        ) : (
                          <span>{name.slice(0, 2).toUpperCase()}</span>
                        )}
                      </div>
                    </div>
                    <div>
                      <div style={{ fontWeight: 600 }}>{name}</div>
                      <div className="text-xs text-muted">
                        Присоединился: {formatDate(r.joinedAt)} · код {r.code}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
      </div>

      {/* Тик. 1798208484 (п.6): модалка приглашений с QR */}
      {modalOpen && modalChat && (
        <InviteQrModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          chat={modalChat}
          groups={modalGroups}
          invite={modalInvite}
          onSaved={async () => {
            await fetchInvites();
            setActiveTab('my');
          }}
        />
      )}
    </PageChrome>
  );
}
