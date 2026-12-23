// Group Settings Screen — настройки группы
// Макет: mockups/balloo-su/group-settings.html
// Функция: 0_01_05 — Управление группами
// Тик. 1796458062 G1/G2: участники, ссылка-приглашение и настройки — с сервера
// (GET /api/chats/:id, POST /:id/invite, GET/PATCH /:id/settings), «Пригласить»
// добавляет контакт через POST /:id/members. Отложенное (MVP3) — окно-заглушка.

import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { ContactPickerModal } from '@/components/chat/ContactPickerModal';
import { ChatReactionsSection } from '@/components/chat/ChatReactionsSection';

type SettingsTab =
  | 'general'
  | 'members'
  | 'roles'
  | 'reactions'
  | 'templates'
  | 'media'
  | 'corporate'
  | 'export'
  | 'danger';

// writer — подроль из решения Q14 (тик. 1796458062 G3)
type MemberRole = 'owner' | 'admin' | 'moderator' | 'writer' | 'member';

interface GroupMember {
  id: string;
  user: {
    id: string;
    username: string;
    displayName?: string;
    avatarUrl?: string;
  };
  role: MemberRole;
  joinedAt: number;
}

interface GroupChatSettings {
  whoCanWrite: string;
  allowForward: boolean;
  // Групповые звонки (тик. 1797603508, решения 37.2/37.3 от 19.12.2026).
  whoCanStartCall: string;
  callVisibility: string;
}

const TABS: Array<{ id: SettingsTab; label: string; icon: string }> = [
  { id: 'general', label: 'Основное', icon: '⚙️' },
  { id: 'members', label: 'Участники', icon: '👥' },
  { id: 'roles', label: 'Роли', icon: '🔑' },
  { id: 'reactions', label: 'Реакции', icon: '😊' },
  { id: 'templates', label: 'Шаблоны', icon: '📝' },
  { id: 'media', label: 'СМИ', icon: '📰' },
  { id: 'corporate', label: 'Корпоративные', icon: '🏢' },
  { id: 'export', label: 'Экспорт/импорт', icon: '💾' },
  { id: 'danger', label: 'Удалить', icon: '🗑️' },
];

function GroupSettingsScreen() {
  const { chatId } = useParams<{ chatId: string }>();
  const navigate = useNavigate();
  const me = useAuthStore((s) => s.user);

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupAvatar, setGroupAvatar] = useState<string | null>(null);
  const [memberCount, setMemberCount] = useState(0);
  // Ссылка не генерируется при монтировании — POST /:id/invite создаёт новую
  // запись InviteLink на каждый вызов, поэтому кнопка «Создать ссылку».
  const [inviteLink, setInviteLink] = useState('');
  const [inviteLoading, setInviteLoading] = useState(false);
  // Тик. 1796646000 J2: флаг «в контакты» для ссылки из настроек группы.
  const [inviteAddToContacts, setInviteAddToContacts] = useState(true);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [myRole, setMyRole] = useState<string>('');
  const [memberSearch, setMemberSearch] = useState('');
  const [showAddMember, setShowAddMember] = useState(false);
  const [showMvp3, setShowMvp3] = useState(false);
  // ChatSettings (G2): группа использует whoCanWrite и allowForward.
  const [settings, setSettings] = useState<GroupChatSettings>({
    whoCanWrite: 'all',
    allowForward: true,
    whoCanStartCall: 'admins',
    callVisibility: 'initiator_admins',
  });
  const [settingsSaving, setSettingsSaving] = useState(false);

  const canManage = myRole === 'owner' || myRole === 'admin';

  const load = useCallback(async () => {
    if (!chatId) return;
    try {
      const info = await api.getChatInfo(chatId);
      setGroupName(info.name ?? '');
      setGroupDescription(info.description ?? '');
      setGroupAvatar(info.avatarUrl ?? null);
      const list: GroupMember[] = (info.members ?? []).map((m: any) => ({
        id: m.user.id,
        user: m.user,
        role: m.role,
        joinedAt: Number(m.joinedAt ?? 0),
      }));
      setMembers(list);
      setMemberCount(info.memberCount ?? list.length);
      setMyRole(info.role ?? '');
      const s = await api.getChatSettings(chatId);
      setSettings({
        whoCanWrite: s.settings?.whoCanWrite ?? 'all',
        allowForward: s.settings?.allowForward ?? true,
        whoCanStartCall: s.settings?.whoCanStartCall ?? 'admins',
        callVisibility: s.settings?.callVisibility ?? 'initiator_admins',
      });
      if (s.role) setMyRole(s.role);
    } catch (err: any) {
      setLoadError(err.message || 'Не удалось загрузить группу');
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredMembers = members.filter(
    (m) =>
      m.user.username.toLowerCase().includes(memberSearch.toLowerCase()) ||
      m.user.displayName?.toLowerCase().includes(memberSearch.toLowerCase())
  );

  const handleSaveGeneral = async () => {
    try {
      await api.updateGroup(chatId!, {
        name: groupName,
        description: groupDescription,
      });
      alert('Настройки сохранены');
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения');
    }
  };

  const handleSaveSettings = async () => {
    setSettingsSaving(true);
    try {
      const res = await api.updateChatSettings(chatId!, settings as unknown as Record<string, unknown>);
      setSettings((prev) => ({
        whoCanWrite: res.settings?.whoCanWrite ?? prev.whoCanWrite,
        allowForward: res.settings?.allowForward ?? prev.allowForward,
        whoCanStartCall: res.settings?.whoCanStartCall ?? prev.whoCanStartCall,
        callVisibility: res.settings?.callVisibility ?? prev.callVisibility,
      }));
      alert('Настройки группы сохранены');
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения настроек');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleInviteContact = async (contact: { userId: string }) => {
    try {
      await api.addMember(chatId!, contact.userId);
      await load();
    } catch (err: any) {
      alert(err.message || 'Не удалось добавить участника');
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    if (!confirm('Удалить участника из группы?')) return;
    try {
      await api.removeMember(chatId!, memberId);
      setMembers(members.filter((m) => m.id !== memberId));
      setMemberCount((c) => Math.max(0, c - 1));
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления');
    }
  };

  const handleRoleChange = async (memberId: string, newRole: MemberRole) => {
    try {
      await api.updateMemberRole(chatId!, memberId, newRole);
      setMembers(
        members.map((m) => (m.id === memberId ? { ...m, role: newRole } : m))
      );
    } catch (err: any) {
      alert(err.message || 'Ошибка изменения роли');
    }
  };

  const handleCreateInviteLink = async () => {
    setInviteLoading(true);
    try {
      const res = await api.createInviteLink(chatId!, undefined, undefined, inviteAddToContacts);
      setInviteLink(res.url);
    } catch (err: any) {
      alert(err.message || 'Не удалось создать ссылку');
    } finally {
      setInviteLoading(false);
    }
  };

  const handleCopyInviteLink = () => {
    navigator.clipboard.writeText(inviteLink);
    alert('Ссылка скопирована');
  };

  const handleDeleteGroup = async () => {
    if (!confirm('Вы уверены? Группа будет удалена навсегда.')) return;
    try {
      await api.deleteGroup(chatId!);
      navigate('/chat', { replace: true });
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления группы');
    }
  };

  if (loading) {
    return (
      <div className="page-container" style={{ textAlign: 'center', padding: '3rem' }}>
        <div className="spinner" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="page-container" style={{ textAlign: 'center', padding: '3rem' }}>
        <p style={{ color: 'var(--danger)' }}>{loadError}</p>
      </div>
    );
  }

  return (
    <>
    <div className="page-layout">
      {/* Sidebar */}
      <aside className="settings-sidebar">
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            {groupAvatar ? (
              <img
                src={groupAvatar}
                alt=""
                className="w-12 h-12"
                style={{ clipPath: 'var(--octagon-clip)', border: '2px solid var(--accent)' }}
              />
            ) : (
              <div
                className="w-12 h-12 flex items-center justify-center"
                style={{
                  background: 'var(--surface)',
                  clipPath: 'var(--octagon-clip)',
                  border: '2px solid var(--border)',
                  fontSize: '20px',
                }}
              >
                👥
              </div>
            )}
            <div>
              <h2 className="font-semibold">{groupName}</h2>
                <span className="text-xs text-muted">{memberCount} участников</span>
            </div>
          </div>
        </div>

        <nav className="settings-nav">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`settings-nav__item ${activeTab === tab.id ? 'settings-nav__item--active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className="settings-nav__icon">{tab.icon}</span>
              <span className="settings-nav__label">{tab.label}</span>
            </button>
          ))}
        </nav>
      </aside>

      {/* Content */}
      <main className="settings-content">
        {/* --- General --- */}
        {activeTab === 'general' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Основное</h1>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Информация о группе</h3>

              <div className="form-group">
                <label className="form-label">Название</label>
                <input
                  type="text"
                  className="form-input"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  maxLength={64}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Описание</label>
                <textarea
                  className="form-input form-input--textarea"
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  rows={3}
                  maxLength={500}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Ссылка-приглашение</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="form-input flex-1"
                    value={inviteLink}
                    readOnly
                    placeholder="Ссылка ещё не создана"
                    style={{ background: 'var(--surface)' }}
                  />
                  {!inviteLink ? (
                    <button
                      className="btn btn--secondary"
                      onClick={handleCreateInviteLink}
                      disabled={inviteLoading}
                    >
                      {inviteLoading ? 'Создание…' : '🔗 Создать ссылку'}
                    </button>
                  ) : (
                    <button className="btn btn--secondary" onClick={handleCopyInviteLink}>
                      📋 Копировать
                    </button>
                  )}
                </div>
                {/* Тик. 1796646000 J2: флаг «в контакты» для ссылки из настроек группы.
                    По умолчанию включён — как в макете invites.html (#modal-create-invite). */}
                {!inviteLink && (
                  <label className="form-checkbox" style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={inviteAddToContacts}
                      onChange={(e) => setInviteAddToContacts(e.target.checked)}
                    />
                    <span className="text-sm">Добавлять приглашённых в мои контакты</span>
                  </label>
                )}
              </div>

              <button className="btn btn--primary" onClick={handleSaveGeneral}>
                Сохранить
              </button>
            </div>

            {/* ChatSettings (тик. 1796458062 G2): GET/PATCH /api/chats/:id/settings */}
            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Права и возможности</h3>

              <div className="form-group">
                <label className="form-label">Кто может писать</label>
                <select
                  className="form-input"
                  value={settings.whoCanWrite}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, whoCanWrite: e.target.value })}
                >
                  <option value="all">Все участники</option>
                  <option value="admin_moderators">Админы и модераторы</option>
                  <option value="admin">Только администраторы</option>
                </select>
                {!canManage && (
                  <span className="text-xs text-muted">Менять может только владелец или админ</span>
                )}
              </div>

              <div className="form-group form-group--flex">
                <div className="flex-1">
                  <label className="form-label">Разрешить пересылку сообщений</label>
                  <p className="text-xs text-muted">
                    Если выключено, переслать сообщения из группы наружу нельзя
                  </p>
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

              {/* Групповые звонки (тик. 1797603508, решения 37.2/37.3) */}
              <div className="form-group">
                <label className="form-label">Кто может начинать звонок</label>
                <select
                  className="form-input"
                  value={settings.whoCanStartCall}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, whoCanStartCall: e.target.value })}
                >
                  <option value="admins">Только владелец и администраторы</option>
                  <option value="all">Любой участник</option>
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
                  <option value="all">Все участники</option>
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

            {/* Statistics (read-only). Сообщения/дни — источника на сервере нет,
                мок-цифры убраны (тик. 1796458062 G1). */}
            <div className="card" style={{ opacity: 0.7 }}>
              <h3 className="text-lg font-semibold mb-4">Статистика</h3>
              <div className="grid grid--3">
                <div className="stat-card">
                  <span className="stat-card__value">{memberCount}</span>
                  <span className="stat-card__label">Участников</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- Members --- */}
        {activeTab === 'members' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-2xl font-bold">Участники</h1>
              <button
                className="btn btn--primary btn--sm"
                onClick={() => setShowAddMember(true)}
              >
                ➕ Добавить
              </button>
            </div>

            {/* Search */}
            <div className="card mb-6">
              <input
                type="text"
                className="form-input"
                placeholder="🔍 Поиск участников..."
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
              />
            </div>

            {/* Members list */}
            <div className="card">
              {filteredMembers.length === 0 ? (
                <p className="text-muted" style={{ padding: 16, textAlign: 'center' }}>
                  {members.length === 0 ? 'Участников пока нет' : 'Ничего не найдено'}
                </p>
              ) : (
                filteredMembers.map((member) => (
                  <div key={member.id} className="member-row">
                    <div className="flex items-center gap-3">
                      {member.user.avatarUrl ? (
                        <img
                          src={member.user.avatarUrl}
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
                          😊
                        </div>
                      )}
                      <div>
                        <div className="font-semibold">
                          {member.user.displayName || member.user.username}
                        </div>
                        <div className="text-xs text-muted">@{member.user.username}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <select
                        className="form-input form-input--sm"
                        value={member.role}
                        disabled={!canManage || member.id === me?.id}
                        onChange={(e) =>
                          handleRoleChange(member.id, e.target.value as MemberRole)
                        }
                        style={{ minWidth: '140px' }}
                      >
                        <option value="owner">👑 Владелец</option>
                        <option value="admin">🔧 Администратор</option>
                        <option value="moderator">🛡️ Модератор</option>
                        <option value="writer">📝 Писатель</option>
                        <option value="member">👤 Участник</option>
                      </select>

                      {member.role !== 'owner' && (
                        <button
                          className="btn btn--danger btn--sm"
                          onClick={() => handleRemoveMember(member.id)}
                        >
                          Удалить
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Add member via contact picker */}
            {showAddMember && (
              <ContactPickerModal
                onClose={() => setShowAddMember(false)}
                onPick={handleInviteContact}
                title="Пригласить в группу"
              />
            )}
          </div>
        )}

        {/* --- Roles --- */}
        {activeTab === 'roles' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Роли и права</h1>

            <div className="card mb-6">
              <p className="text-muted mb-4">
                Определите, что может делать каждая роль в группе.
              </p>

              <div className="roles-table">
                <table className="w-full">
                  <thead>
                    <tr className="text-left text-sm text-muted">
                      <th className="pb-3 pr-4">Действие</th>
                      <th className="pb-3 pr-4 text-center">👑 Владелец</th>
                      <th className="pb-3 pr-4 text-center">🔧 Админ</th>
                      <th className="pb-3 pr-4 text-center">🛡️ Модератор</th>
                      <th className="pb-3 text-center">👤 Участник</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { action: 'Управление группой', levels: [true, true, false, false] },
                      { action: 'Удаление сообщений', levels: [true, true, true, false] },
                      { action: 'Закрепление сообщений', levels: [true, true, true, false] },
                      { action: 'Приглашение ссылок', levels: [true, true, true, false] },
                      { action: 'Редактирование группы', levels: [true, true, false, false] },
                      { action: 'Назначение ролей', levels: [true, false, false, false] },
                    ].map((perm) => (
                      <tr key={perm.action} className="border-t border-border">
                        <td className="py-3 pr-4">{perm.action}</td>
                        {perm.levels.map((allowed, i) => (
                          <td key={i} className="py-3 text-center text-xl">
                            {allowed ? '✅' : '❌'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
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

        {/* --- Templates --- */}
        {activeTab === 'templates' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-2xl font-bold">Шаблоны сообщений</h1>
              <button className="btn btn--primary btn--sm">➕ Создать шаблон</button>
            </div>

            {/* Sub-tabs */}
            <div className="sub-tabs mb-6">
              <button className="sub-tabs__item sub-tabs__item--active">Текст</button>
              <button className="sub-tabs__item">Вложение</button>
              <button className="sub-tabs__item">Интерактив</button>
            </div>

            <div className="card">
              <div className="text-center py-8 text-muted">
                <p className="text-lg mb-2">📝</p>
                <p>Шаблоны сообщений пока не созданы</p>
                <p className="text-sm mt-2">
                  Используйте шаблоны для быстрых ответов и стандартных сообщений
                </p>
              </div>
            </div>
          </div>
        )}

        {/* --- Media --- */}
        {activeTab === 'media' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">СМИ</h1>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Статус верификации</h3>
              <div className="flex items-center gap-3 mb-4">
                <span className="chip chip--outline">Не верифицировано</span>
                <span className="text-sm text-muted">
                  Для СМИ-групп требуется подтверждение документами
                </span>
              </div>
              <p className="text-sm text-muted">
                Для получения статуса СМИ отправьте подтверждающие документы при создании группы.
              </p>
            </div>

            <div className="card" style={{ opacity: 0.6 }}>
              <h3 className="text-lg font-semibold mb-4">Реклама</h3>
              <p className="text-sm text-muted">
                Размещение рекламы в группе — v2
                <span className="chip chip--outline" style={{ marginLeft: '8px' }}>
                  в разработке
                </span>
              </p>
            </div>
          </div>
        )}

        {/* --- Corporate --- */}
        {activeTab === 'corporate' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Корпоративные настройки</h1>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Витрина</h3>
              <p className="text-sm text-muted mb-4">
                Показывайте товары и услуги вашей корпорации
              </p>
              {/* MVP3 (тик. 1796458062 G4): окно-заглушка вместо мёртвой кнопки */}
              <button
                className="btn btn--secondary btn--sm mb-4"
                onClick={() => setShowMvp3(true)}
              >
                🏪 Открыть витрину
              </button>
            </div>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Расписание офисов</h3>
              <p className="text-sm text-muted mb-4">
                Добавьте адреса и часы работы ваших офисов
              </p>
              <button
                className="btn btn--secondary btn--sm mb-4"
                onClick={() => setShowMvp3(true)}
              >
                📍 Добавить офис
              </button>
            </div>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Чаты</h3>
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold">Чат клиентов</div>
                    <div className="text-xs text-muted">Для поддержки клиентов</div>
                  </div>
                  <button
                    className="btn btn--secondary btn--sm"
                    onClick={() => setShowMvp3(true)}
                  >
                    ⚙️ Настроить
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold">Чат сотрудников</div>
                    <div className="text-xs text-muted">Внутренний чат для сотрудников</div>
                  </div>
                  <button
                    className="btn btn--secondary btn--sm"
                    onClick={() => setShowMvp3(true)}
                  >
                    ⚙️ Настроить
                  </button>
                </div>
              </div>
            </div>

            <div className="card" style={{ opacity: 0.6 }}>
              <h3 className="text-lg font-semibold mb-4">Реклама</h3>
              <p className="text-sm text-muted">
                Настройка рекламных кампаний — v2
                <span className="chip chip--outline" style={{ marginLeft: '8px' }}>
                  в разработке
                </span>
              </p>
            </div>
          </div>
        )}

        {/* --- Export --- */}
        {activeTab === 'export' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Экспорт / Импорт</h1>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Экспорт настроек</h3>
              <p className="text-sm text-muted mb-4">
                Скачайте все настройки и данные группы в выбранном формате.
              </p>
              {/* MVP3 (тик. 1796458062 G4): экспорт на сервере есть только как
                  HTML-выгрузка чата, файловые форматы — в MVP3 */}
              <div className="flex gap-3">
                <button
                  className="btn btn--secondary"
                  onClick={() => setShowMvp3(true)}
                >
                  📄 JSON
                </button>
                <button
                  className="btn btn--secondary"
                  onClick={() => setShowMvp3(true)}
                >
                  📊 CSV
                </button>
                <button
                  className="btn btn--secondary"
                  onClick={() => setShowMvp3(true)}
                >
                  📋 PDF
                </button>
              </div>
            </div>

            <div className="card">
              <h3 className="text-lg font-semibold mb-4">Импорт настроек</h3>
              <p className="text-sm text-muted mb-4">
                Загрузите ранее экспортированный файл для восстановления настроек.
              </p>
              <button className="btn btn--secondary" onClick={() => setShowMvp3(true)}>
                📤 Выбрать файл
              </button>
            </div>
          </div>
        )}

        {/* --- Danger (Delete) --- */}
        {activeTab === 'danger' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Удалить группу</h1>

            <div className="card" style={{ borderColor: 'var(--danger)' }}>
              <h3 className="text-lg font-semibold mb-4" style={{ color: 'var(--danger)' }}>
                ⚠️ Опасная зона
              </h3>
              <p className="text-muted mb-4">
                Удаление группы необратимо. Все сообщения, файлы и настройки будут удалены.
              </p>

              {memberCount > 0 ? (
                <div
                  className="p-4 rounded"
                  style={{ background: 'var(--surface)', opacity: 0.6 }}
                >
                  <p className="text-sm text-muted">
                    🚫 Группа не может быть удалена, пока в ней есть участники.
                    Удалите или переназначьте всех участников.
                  </p>
                </div>
              ) : (
                <button
                  className="btn btn--danger"
                  onClick={handleDeleteGroup}
                >
                  🗑️ Удалить группу навсегда
                </button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>

    {/* MVP3 stub modal (G4): заглушка вместо alert/мёртвых кнопок */}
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
          <button
            className="btn btn--primary"
            onClick={() => setShowMvp3(false)}
            style={{ width: '100%' }}
          >
            Понятно
          </button>
        </div>
      </div>
    )}
    </>
  );
}

export default GroupSettingsScreen;
