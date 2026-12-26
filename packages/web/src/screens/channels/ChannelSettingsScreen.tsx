// Channel Settings Screen — настройки канала
// Макет: основан на group-settings.html, адаптирован для каналов
// Функция: 0_01_06 — Управление каналами
// Тик. 1796458062 G1/G2: администраторы — из GET /api/chats/:id, добавление —
// POST /:id/members + PUT /:id/members/:userId/role, настройки — GET/PATCH
// /:id/settings. «Боты» — окно-заглушка MVP3 (сущности бота в чате нет).

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { ContactPickerModal } from '@/components/chat/ContactPickerModal';
import { ChatReactionsSection } from '@/components/chat/ChatReactionsSection';
import '@/styles/group-settings.css';

type ChannelSettingsTab = 'general' | 'admins' | 'reactions' | 'bots' | 'discussion' | 'danger';

interface ChannelAdmin {
  id: string;
  user: {
    id: string;
    username: string;
    displayName?: string;
    avatarUrl?: string;
  };
  role: 'owner' | 'admin' | 'moderator' | 'writer';
}

interface ChannelChatSettings {
  whoCanWrite: string;
  editPosts: string;
  allowForward: boolean;
  hideSubscribers: boolean;
  enableDiscussion: boolean;
  // Групповые звонки в канале (тик. 1797603508, решения 37.2/37.3).
  whoCanStartCall: string;
  callVisibility: string;
}

const ROLE_LABELS: Record<ChannelAdmin['role'], string> = {
  owner: 'владелец',
  admin: 'администратор',
  moderator: 'модератор',
  writer: 'писатель',
};

const TABS: Array<{ id: ChannelSettingsTab; label: string; icon: string }> = [
  { id: 'general', label: 'Основное', icon: '⚙️' },
  { id: 'admins', label: 'Администраторы', icon: '👥' },
  { id: 'reactions', label: 'Реакции', icon: '😊' },
  { id: 'bots', label: 'Боты', icon: '🤖' },
  { id: 'discussion', label: 'Обсуждение', icon: '💬' },
  { id: 'danger', label: 'Удалить', icon: '🗑️' },
];

export interface ChannelSettingsScreenProps {
  /** Канал, который настраиваем. Без пропса — из маршрута /channel/:chatId/settings. */
  chatId?: string;
  /** Задано → экран рендерится модалкой (портал в body) поверх чата (тик. 1798268485). */
  onClose?: () => void;
}

function ChannelSettingsScreen({ chatId: chatIdProp, onClose }: ChannelSettingsScreenProps = {}) {
  const params = useParams<{ chatId: string }>();
  const chatId = chatIdProp ?? params.chatId;
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<ChannelSettingsTab>('general');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [channelName, setChannelName] = useState('');
  const [channelDescription, setChannelDescription] = useState('');
  const [channelAvatar, setChannelAvatar] = useState<string | undefined>(undefined);
  const [subscribers, setSubscribers] = useState(0);
  const [myRole, setMyRole] = useState('');
  // Администраторы = участники с ролью owner/admin/moderator/writer
  // (writer показываем: пишет всегда — смысл подрольи Q14).
  const [admins, setAdmins] = useState<ChannelAdmin[]>([]);
  const [showAddAdmin, setShowAddAdmin] = useState(false);
  const [addAdminRole, setAddAdminRole] = useState<'admin' | 'moderator'>('admin');
  const [showAdminPicker, setShowAdminPicker] = useState(false);
  const [showMvp3, setShowMvp3] = useState(false);
  const [settings, setSettings] = useState<ChannelChatSettings>({
    whoCanWrite: 'admin',
    editPosts: '24h',
    allowForward: true,
    hideSubscribers: false,
    enableDiscussion: false,
    whoCanStartCall: 'admins',
    callVisibility: 'initiator_admins',
  });
  const [settingsSaving, setSettingsSaving] = useState(false);

  const canManage = myRole === 'owner' || myRole === 'admin';

  const load = useCallback(async () => {
    if (!chatId) return;
    try {
      const info = await api.getChatInfo(chatId);
      setChannelName(info.name ?? '');
      setChannelDescription(info.description ?? '');
      setChannelAvatar(info.avatarUrl ?? undefined);
      setSubscribers(info.memberCount ?? (info.members ?? []).length);
      setMyRole(info.role ?? '');
      setAdmins(
        (info.members ?? [])
          .filter((m: any) => ['owner', 'admin', 'moderator', 'writer'].includes(m.role))
          // Сервер отдаёт участников ПЛОСКО (chatService.getChatInfo):
          // { id, username, displayName, ... } — вложенного `user` нет.
          // (тик. 1798268485, тот же дефект что в 1798236500.)
          .map((m: any) => {
            const u = m.user ?? m;
            return { id: u.id, user: u, role: m.role };
          })
      );
      const s = await api.getChatSettings(chatId);
      setSettings({
        whoCanWrite: s.settings?.whoCanWrite ?? 'admin',
        editPosts: s.settings?.editPosts ?? '24h',
        allowForward: s.settings?.allowForward ?? true,
        hideSubscribers: s.settings?.hideSubscribers ?? false,
        enableDiscussion: s.settings?.enableDiscussion ?? false,
        whoCanStartCall: s.settings?.whoCanStartCall ?? 'admins',
        callVisibility: s.settings?.callVisibility ?? 'initiator_admins',
      });
      if (s.role) setMyRole(s.role);
    } catch (err: any) {
      setLoadError(err.message || 'Не удалось загрузить канал');
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveGeneral = async () => {
    try {
      await api.updateChannel(chatId!, {
        name: channelName,
        description: channelDescription,
      });
      alert('Настройки сохранены');
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения');
    }
  };

  const handleSaveSettings = async () => {
    setSettingsSaving(true);
    try {
      await api.updateChatSettings(chatId!, settings as unknown as Record<string, unknown>);
      alert('Настройки канала сохранены');
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения настроек');
    } finally {
      setSettingsSaving(false);
    }
  };

  // Ticket 1796458062 G1: contact → member (POST) → role (PUT). If the
  // contact is already a subscriber, addMember 409s and we only change role.
  const handlePickAdmin = async (contact: { userId: string }) => {
    setShowAdminPicker(false);
    setShowAddAdmin(false);
    try {
      try {
        await api.addMember(chatId!, contact.userId);
      } catch (err: any) {
        if (!String(err.message).toLowerCase().includes('уже')) throw err;
      }
      await api.updateChannelAdminRole(chatId!, contact.userId, addAdminRole);
      await load();
    } catch (err: any) {
      alert(err.message || 'Не удалось добавить администратора');
    }
  };

  const handleRemoveAdmin = async (adminId: string) => {
    if (!confirm('Удалить администратора?')) return;
    try {
      await api.removeChannelAdmin(chatId!, adminId);
      setAdmins(admins.filter((a) => a.id !== adminId));
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления');
    }
  };

  const handleRoleChange = async (adminId: string, newRole: ChannelAdmin['role']) => {
    try {
      await api.updateChannelAdminRole(chatId!, adminId, newRole);
      setAdmins(
        admins.map((a) => (a.id === adminId ? { ...a, role: newRole } : a))
      );
    } catch (err: any) {
      alert(err.message || 'Ошибка изменения роли');
    }
  };

  const handleDeleteChannel = async () => {
    if (!confirm('Вы уверены? Канал будет удалён навсегда.')) return;
    try {
      await api.deleteChannel(chatId!);
      navigate('/chat', { replace: true });
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления канала');
    }
  };

  // Escape-закрытие модалки (тик. 1798268485).
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Модалка (тик. 1798268485): портал в body + оверлей + заголовок с крестиком.
  // Без onClose — прежний экранный рендер (маршрут /channel/:chatId/settings).
  const portal = (node: React.ReactNode) =>
    typeof document !== 'undefined'
      ? createPortal(
          <div className="gs-overlay" onClick={() => onClose?.()}>
            <div
              className="gs-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Настройки канала"
              data-testid="channel-settings-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="gs-header">
                <span className="gs-title">📢 Настройки канала</span>
                <button className="gs-close" onClick={() => onClose?.()} aria-label="Закрыть">
                  ✕
                </button>
              </div>
              <div className="gs-body">{node}</div>
            </div>
          </div>,
          document.body,
        )
      : node;

  if (loading) {
    const spinner = (
      <div className="gs-loading">
        <div className="spinner" />
      </div>
    );
    return onClose ? portal(spinner) : spinner;
  }

  if (loadError) {
    const errBox = (
      <div className="gs-loading">
        <p style={{ color: 'var(--danger)' }}>{loadError}</p>
      </div>
    );
    return onClose ? portal(errBox) : errBox;
  }

  const content = (
    <>
    <div className="gs-layout">
      {/* Sidebar → в модалке это горизонтальная лента вкладок */}
      <aside className="gs-sidebar">
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            {channelAvatar ? (
              <img
                src={channelAvatar}
                alt=""
                className="w-12 h-12"
                style={{
                  clipPath: 'var(--octagon-clip)',
                  border: '2px solid #ffd700',
                }}
              />
            ) : (
              <div
                className="w-12 h-12 flex items-center justify-center"
                style={{
                  background: 'linear-gradient(135deg, #ffd700, #ffaa00)',
                  clipPath: 'var(--octagon-clip)',
                  border: '2px solid #ffd700',
                  fontSize: '18px',
                }}
              >
                📢
              </div>
            )}
            <div>
              <h2 className="font-semibold">{channelName}</h2>
              <span className="text-xs text-muted">👥 {subscribers} подписчиков</span>
            </div>
          </div>
        </div>

        <nav className="gs-tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`gs-tab ${activeTab === tab.id ? 'gs-tab--active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="gs-tab__icon">{tab.icon}</span>
              <span className="gs-tab__label">{tab.label}</span>
            </button>
          ))}
        </nav>
      </aside>

      {/* Content */}
      <main className="gs-content">
        {/* --- General --- */}
        {activeTab === 'general' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Основное</h1>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Информация о канале</h3>

              <div className="form-group">
                <label className="form-label">Название</label>
                <input
                  type="text"
                  className="form-input"
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  maxLength={70}
                />
                <span className="text-xs text-muted">{channelName.length}/70</span>
              </div>

              <div className="form-group">
                <label className="form-label">Описание</label>
                <textarea
                  className="form-input form-input--textarea"
                  value={channelDescription}
                  onChange={(e) => setChannelDescription(e.target.value)}
                  rows={3}
                  maxLength={500}
                />
                <span className="text-xs text-muted">{channelDescription.length}/500</span>
              </div>

              <button className="btn btn--primary" onClick={handleSaveGeneral}>
                Сохранить
              </button>
            </div>

            {/* ChatSettings (тик. 1796458062 G2): GET/PATCH /api/chats/:id/settings */}
            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Настройки канала</h3>

              <div className="form-group">
                <label className="form-label">Кто может писать</label>
                <select
                  className="form-input"
                  value={settings.whoCanWrite}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, whoCanWrite: e.target.value })}
                >
                  <option value="admin">Только администраторы</option>
                  <option value="admin_moderators">Админы и модераторы</option>
                  <option value="all">Все подписчики</option>
                </select>
                {!canManage && (
                  <span className="text-xs text-muted">Менять может только владелец или админ</span>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">Сколько можно редактировать пост</label>
                <select
                  className="form-input"
                  value={settings.editPosts}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, editPosts: e.target.value })}
                >
                  <option value="24h">24 часа</option>
                  <option value="forever">Всегда</option>
                  <option value="never">Нельзя</option>
                </select>
              </div>

              <div className="form-group form-group--flex">
                <div className="flex-1">
                  <label className="form-label">Разрешить пересылку постов</label>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.allowForward}
                    disabled={!canManage}
                    onChange={(e) => setSettings({ ...settings, allowForward: e.target.checked })}
                  />
                  <span className="switch__slider" />
                </label>
              </div>

              <div className="form-group form-group--flex">
                <div className="flex-1">
                  <label className="form-label">Скрывать список подписчиков</label>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.hideSubscribers}
                    disabled={!canManage}
                    onChange={(e) =>
                      setSettings({ ...settings, hideSubscribers: e.target.checked })
                    }
                  />
                  <span className="switch__slider" />
                </label>
              </div>

              <button
                className="btn btn--primary"
                onClick={handleSaveSettings}
                disabled={!canManage || settingsSaving}
              >
                {settingsSaving ? 'Сохранение…' : 'Сохранить настройки'}
              </button>
            </div>

            {/* Statistics: подписчики — реальные, посты/охват без источника (MVP3) */}
            <div className="card" style={{ opacity: 0.7 }}>
              <h3 className="text-lg font-semibold mb-4">Статистика</h3>
              <div className="grid grid--3">
                <div className="stat-card">
                  <span className="stat-card__value">{subscribers}</span>
                  <span className="stat-card__label">Подписчиков</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- Admins --- */}
        {activeTab === 'admins' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-2xl font-bold">Администраторы</h1>
              <button
                className="btn btn--primary btn--sm"
                onClick={() => setShowAddAdmin(true)}
              >
                ➕ Добавить
              </button>
            </div>

            <div className="card mb-6">
              <p className="text-sm text-muted mb-4">
                Администраторы могут управлять каналом в зависимости от назначенных прав.
              </p>

              {admins.map((admin) => (
                <div key={admin.id} className="member-row">
                  <div className="flex items-center gap-3">
                    {admin.user.avatarUrl ? (
                      <img
                        src={admin.user.avatarUrl}
                        alt=""
                        className="w-10 h-10"
                        style={{
                          clipPath: 'var(--octagon-clip)',
                          border: '2px solid var(--border)',
                        }}
                      />
                    ) : (
                      <div
                        className="w-10 h-10 flex items-center justify-center"
                        style={{
                          background: 'var(--surface)',
                          clipPath: 'var(--octagon-clip)',
                          border: '2px solid var(--border)',
                          fontSize: '16px',
                        }}
                      >
                        👤
                      </div>
                    )}
                    <div>
                      <div className="font-semibold">
                        {admin.user.displayName || admin.user.username}
                      </div>
                      <div className="text-xs text-muted">
                        @{admin.user.username} · {ROLE_LABELS[admin.role] ?? admin.role}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {admin.role !== 'owner' ? (
                      <>
                        <select
                          className="form-input form-input--sm"
                          value={admin.role}
                          disabled={!canManage}
                          onChange={(e) =>
                            handleRoleChange(admin.id, e.target.value as ChannelAdmin['role'])
                          }
                          style={{ minWidth: '120px' }}
                        >
                          <option value="admin">🔧 Администратор</option>
                          <option value="moderator">🛡️ Модератор</option>
                          <option value="writer">📝 Писатель</option>
                        </select>
                        <button
                          className="btn btn--danger btn--sm"
                          onClick={() => handleRemoveAdmin(admin.id)}
                        >
                          Удалить
                        </button>
                      </>
                    ) : (
                      <span className="chip chip--accent">Создатель</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Add admin modal: роль + выбор контакта (G1) */}
            {showAddAdmin && (
              <>
                <div className="modal-overlay" onClick={() => setShowAddAdmin(false)} />
                <div className="modal modal--sm">
                  <div className="modal__header">
                    <span className="modal__title">Добавить администратора</span>
                    <div
                      className="modal__close"
                      onClick={() => setShowAddAdmin(false)}
                    >
                      ✕
                    </div>
                  </div>
                  <div className="modal__body">
                    <p className="text-muted mb-4">
                      Выберите роль и контакт — он станет подписчиком канала с этой ролью.
                    </p>
                    <div className="form-group">
                      <label className="form-label">Роль</label>
                      <select
                        className="form-input"
                        value={addAdminRole}
                        onChange={(e) =>
                          setAddAdminRole(e.target.value as 'admin' | 'moderator')
                        }
                      >
                        <option value="admin">Администратор</option>
                        <option value="moderator">Модератор</option>
                      </select>
                    </div>
                  </div>
                  <div className="modal__footer">
                    <button
                      className="btn btn--secondary"
                      onClick={() => setShowAddAdmin(false)}
                    >
                      Отмена
                    </button>
                    <button
                      className="btn btn--primary"
                      onClick={() => setShowAdminPicker(true)}
                    >
                      👥 Выбрать контакт
                    </button>
                  </div>
                </div>
              </>
            )}
            {showAdminPicker && (
              <ContactPickerModal
                onClose={() => setShowAdminPicker(false)}
                onPick={handlePickAdmin}
                title="Выберите администратора"
              />
            )}
          </div>
        )}

        {/* --- Bots --- */}
        {activeTab === 'bots' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-2xl font-bold">Бот-команды</h1>
              <button className="btn btn--primary btn--sm" onClick={() => setShowMvp3(true)}>
                ➕ Добавить бота
              </button>
            </div>

            <div className="card mb-6">
              <p className="text-sm text-muted mb-4">
                Привяжите бота для автоматической публикации. Бот будет отправлять посты
                по команде, например: `@botname /publish`.
              </p>
              <div className="text-center py-8 text-muted">
                <p className="text-lg mb-2">🤖</p>
                <p>Боты появятся в MVP3</p>
              </div>
            </div>
          </div>
        )}

        {/* --- Discussion --- */}
        {activeTab === 'discussion' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Обсуждение</h1>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Группа для комментариев</h3>
              <p className="text-sm text-muted mb-4">
                Если включено, к посту автоматически прикрепляется группа-чат для комментариев.
              </p>

              <div className="form-group form-group--flex">
                <div className="flex-1">
                  <label className="form-label">Включить обсуждение</label>
                  <p className="text-xs text-muted">
                    Подписчики смогут комментировать посты в привязанной группе
                  </p>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.enableDiscussion}
                    onChange={(e) =>
                      setSettings({ ...settings, enableDiscussion: e.target.checked })
                    }
                  />
                  <span className="switch__slider" />
                </label>
              </div>

              <button
                className="btn btn--primary"
                onClick={handleSaveSettings}
                disabled={!canManage || settingsSaving}
              >
                {settingsSaving ? 'Сохранение…' : 'Сохранить настройки'}
              </button>
            </div>

            <div className="card">
              <h3 className="text-lg font-semibold mb-4">Настройки комментариев</h3>
              <div className="form-group form-group--flex">
                <div className="flex-1">
                  <label className="form-label">Модерация комментариев</label>
                  <p className="text-xs text-muted">
                    Все комментарии проходят модерацию перед публикацией
                  </p>
                </div>
                <label className="switch" title="Появится в MVP3">
                  <input type="checkbox" disabled />
                  <span className="switch__slider" />
                </label>
              </div>

              <div className="form-group form-group--flex mt-4">
                <div className="flex-1">
                  <label className="form-label">Разрешить ссылки</label>
                  <p className="text-xs text-muted">
                    Разрешить подписчикам добавлять ссылки в комментариях
                  </p>
                </div>
                <label className="switch" title="Появится в MVP3">
                  <input type="checkbox" disabled />
                  <span className="switch__slider" />
                </label>
              </div>
            </div>
          </div>
        )}

        {/* --- Reactions (тик. 1797324754) --- */}
        {activeTab === 'reactions' && chatId && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Реакции</h1>
            <ChatReactionsSection chatId={chatId} />
          </div>
        )}

        {/* --- Danger (Delete) --- */}
        {activeTab === 'danger' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Удалить канал</h1>

            <div className="card" style={{ borderColor: 'var(--danger)' }}>
              <h3 className="text-lg font-semibold mb-4" style={{ color: 'var(--danger)' }}>
                ⚠️ Опасная зона
              </h3>
              <p className="text-muted mb-4">
                Удаление канала необратимо. Все посты, подписчики и настройки будут удалены.
              </p>

              <button
                className="btn btn--danger"
                onClick={handleDeleteChannel}
              >
                🗑️ Удалить канал навсегда
              </button>
            </div>
          </div>
        )}
      </main>
    </div>

    {/* MVP3 stub modal (G4) */}
    {showMvp3 && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Окно"
        onClick={() => setShowMvp3(false)}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: 380, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
        >
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>Функция скоро появится</h3>
          <p className="text-muted" style={{ margin: '0 0 16px', fontSize: 14 }}>
            Эта функция появится в MVP3.
          </p>
              {/* Групповые звонки/трансляция (тик. 1797603508, решения 37.2/37.3) */}
              <div className="form-group">
                <label className="form-label">Кто может начинать звонок</label>
                <select
                  className="form-input"
                  value={settings.whoCanStartCall}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, whoCanStartCall: e.target.value })}
                >
                  <option value="admins">Только владелец и администраторы</option>
                  <option value="all">Любой подписчик</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Кто видит звонок и может в него войти</label>
                <select
                  className="form-input"
                  value={settings.callVisibility}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, callVisibility: e.target.value })}
                >
                  <option value="initiator_admins">Инициатор и администраторы</option>
                  <option value="self_only">Только инициатор</option>
                  <option value="all">Все подписчики</option>
                </select>
              </div>

              <button
                className="btn btn--primary"
                onClick={handleSaveSettings}
                disabled={!canManage || settingsSaving}
              >
                {settingsSaving ? 'Сохранение…' : 'Сохранить настройки'}
              </button>
            </div>
      </div>
    )}
    </>
  );

  // Тик. 1798268485: задан onClose → рендер модалкой (портал в body).
  return onClose ? portal(content) : content;
}

export default ChannelSettingsScreen;
