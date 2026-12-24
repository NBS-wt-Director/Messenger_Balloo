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

// writer — legacy-подроль из решения Q14 (тик. 1796458062 G3).
// Решение владельца 23.12.2026 (тик. 1798026591, ответ 3): 6 ролей —
// owner/admin/moderator/author/member/reader (writer = legacy author).
type MemberRole = 'owner' | 'admin' | 'moderator' | 'author' | 'writer' | 'member' | 'reader';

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
  // PDF-экспорт (тик. 1798026591, решение 32.2 от 23.12.2026):
  // all — все члены группы (по умолчанию), mods — только owner/admin/moderator.
  exportAccess: string;
}

// Категории шаблонов сообщений (тик. 1798055600, макет group-settings Tab 3).
const TEMPLATE_CATEGORY_LABELS: Record<string, string> = {
  greeting: 'Приветствие',
  rules: 'Правила',
  info: 'Инфо',
  custom: 'Своя',
};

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
  // Срок ссылки-приглашения (решение 32.1, тик. 1798026591):
  // permanent / timed (1–90 дней) / onetime.
  const [inviteTtlType, setInviteTtlType] = useState<'permanent' | 'timed' | 'onetime'>('permanent');
  const [inviteDurationDays, setInviteDurationDays] = useState(7);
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
    exportAccess: 'all',
  });
  const [settingsSaving, setSettingsSaving] = useState(false);

  // Join requests (решение 5, тик. 1798026591).
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const [joinRequestsLoading, setJoinRequestsLoading] = useState(false);

  // Правила: текст (до 5000) + кто ознакомился (решение 14).
  const [rulesText, setRulesText] = useState('');
  const [requireRules, setRequireRules] = useState(false);
  const [rulesAcceptances, setRulesAcceptances] = useState<any[] | null>(null);

  // Экспорт/импорт (решения 7 и 32.2).
  const [exportFormat, setExportFormat] = useState<'json' | 'csv' | 'html' | 'pdf'>('json');
  const [exportBusy, setExportBusy] = useState(false);
  const [importData, setImportData] = useState('');
  const [importBusy, setImportBusy] = useState(false);

  // Шаблоны сообщений (тик. 1798055600, решение владельца §31 п.9).
  const [templates, setTemplates] = useState<any[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  // Форма шаблона: null — закрыта, id === null — создание.
  const [templateForm, setTemplateForm] = useState<{
    id: string | null;
    title: string;
    category: string;
    content: string;
  } | null>(null);
  const [templateBusy, setTemplateBusy] = useState(false);

  const canManage = myRole === 'owner' || myRole === 'admin';
  // Шаблоны создают/правят owner/admin/moderator (тик. 1798055600, В-3 по аналогии).
  const canManageTemplates =
    myRole === 'owner' || myRole === 'admin' || myRole === 'moderator';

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
        exportAccess: s.settings?.exportAccess ?? 'all',
      });
      if (s.role) setMyRole(s.role);
      // Правила и заявки — только для управляющих (иначе 403).
      if (['owner', 'admin', 'moderator'].includes(s.role ?? '')) {
        setRulesText(s.settings?.rulesText ?? '');
        setRequireRules(!!s.settings?.requireRules);
        void loadJoinRequests();
      }
    } catch (err: any) {
      setLoadError(err.message || 'Не удалось загрузить группу');
    } finally {
      setLoading(false);
    }
  }, [chatId]);

  const loadJoinRequests = useCallback(async () => {
    if (!chatId) return;
    setJoinRequestsLoading(true);
    try {
      const list = await api.listJoinRequests(chatId);
      setJoinRequests(Array.isArray(list) ? list : []);
    } catch {
      setJoinRequests([]);
    } finally {
      setJoinRequestsLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    load();
  }, [load]);

  // Шаблоны (тик. 1798055600): список доступен любому участнику группы.
  const loadTemplates = useCallback(async () => {
    if (!chatId) return;
    setTemplatesLoading(true);
    try {
      const list = await api.listTemplates(chatId);
      setTemplates(Array.isArray(list) ? list : []);
    } catch {
      setTemplates([]);
    } finally {
      setTemplatesLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    if (activeTab === 'templates') void loadTemplates();
  }, [activeTab, loadTemplates]);

  const handleSaveTemplate = async () => {
    if (!templateForm || !chatId) return;
    setTemplateBusy(true);
    try {
      if (templateForm.id) {
        await api.updateTemplate(chatId, templateForm.id, {
          title: templateForm.title,
          category: templateForm.category,
          content: templateForm.content,
        });
      } else {
        await api.createTemplate(chatId, {
          title: templateForm.title,
          category: templateForm.category,
          content: templateForm.content,
        });
      }
      setTemplateForm(null);
      await loadTemplates();
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения шаблона');
    } finally {
      setTemplateBusy(false);
    }
  };

  const handleDeleteTemplate = async (templateId: string) => {
    if (!chatId) return;
    if (!confirm('Удалить шаблон?')) return;
    try {
      await api.deleteTemplate(chatId, templateId);
      await loadTemplates();
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления шаблона');
    }
  };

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
        exportAccess: res.settings?.exportAccess ?? prev.exportAccess,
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
      // Решение 32.1 (тик. 1798026591): 3 типа срока ссылки.
      const res = await api.createInviteLinkV2(chatId!, {
        ttlType: inviteTtlType,
        durationDays: inviteTtlType === 'timed' ? inviteDurationDays : undefined,
        addToContacts: inviteAddToContacts,
      });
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

  // Join requests (решение 5, тик. 1798026591).
  const handleJoinRequestDecision = async (requestId: string, action: 'approve' | 'reject') => {
    try {
      if (action === 'approve') {
        await api.approveJoinRequest(chatId!, requestId);
      } else {
        const comment = prompt('Причина отказа (необязательно):') || undefined;
        await api.rejectJoinRequest(chatId!, requestId, comment);
      }
      await loadJoinRequests();
    } catch (err: any) {
      alert(err.message || 'Ошибка обработки заявки');
    }
  };

  // Правила (решение 14, тик. 1798026591): лимит 5000 символов.
  const handleSaveRules = async () => {
    try {
      await api.updateChatSettings(chatId!, { requireRules, rulesText });
      alert('Правила сохранены');
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения правил');
    }
  };

  const handleShowRulesAcceptances = async () => {
    try {
      const list = await api.listRulesAcceptances(chatId!);
      setRulesAcceptances(Array.isArray(list) ? list : []);
    } catch (err: any) {
      alert(err.message || 'Не удалось загрузить список ознакомившихся');
    }
  };

  // Экспорт/импорт (решения 7 и 32.2, тик. 1798026591). PDF — puppeteer.
  const handleExport = async (kind: 'chat' | 'members', format: 'json' | 'csv' | 'html' | 'pdf') => {
    setExportBusy(true);
    try {
      const url =
        kind === 'chat'
          ? api.exportChatUrl(chatId!, format)
          : api.exportChatMembersUrl(chatId!, format === 'pdf' ? 'json' : (format as 'json' | 'csv'));
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error((body as any).message || `Ошибка экспорта (${res.status})`);
      }
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = `${kind === 'chat' ? 'chat' : 'members'}-${chatId}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err: any) {
      alert(err.message || 'Ошибка экспорта');
    } finally {
      setExportBusy(false);
    }
  };

  const handleImportMembers = async () => {
    if (!importData.trim()) return;
    setImportBusy(true);
    try {
      // Автоопределение формата: CSV (заголовок содержит userId) или JSON.
      const isCsv = importData.trimStart().startsWith('userId,') || importData.includes('\n') && !importData.trimStart().startsWith('[');
      const payload = isCsv
        ? { format: 'csv' as const, data: importData }
        : { format: 'json' as const, data: JSON.parse(importData) };
      const res = await api.importChatMembers(chatId!, payload);
      alert(`Импортировано участников: ${res?.imported ?? 0}`);
      setImportData('');
      await load();
    } catch (err: any) {
      alert(err.message || 'Ошибка импорта участников');
    } finally {
      setImportBusy(false);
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
                {/* Срок ссылки (решение 32.1, тик. 1798026591): настраивается
                    в «Приглашениях» и в настройках группы — 3 типа срока. */}
                <div className="flex gap-2 mb-2" style={{ flexWrap: 'wrap' }}>
                  {(
                    [
                      { v: 'permanent', l: '♾ Бессрочный' },
                      { v: 'timed', l: '⏳ Срочный (1–90 дней)' },
                      { v: 'onetime', l: '1️⃣ Единоразовый' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      className={`btn btn--sm ${inviteTtlType === opt.v ? 'btn--primary' : 'btn--tertiary'}`}
                      onClick={() => setInviteTtlType(opt.v)}
                    >
                      {opt.l}
                    </button>
                  ))}
                </div>
                {inviteTtlType === 'timed' && (
                  <div className="form-group mb-2">
                    <label className="form-label">Срок, дней (1–90)</label>
                    <input
                      type="number"
                      className="form-input"
                      min={1}
                      max={90}
                      value={inviteDurationDays}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isNaN(n)) return;
                        setInviteDurationDays(Math.min(90, Math.max(1, Math.trunc(n))));
                      }}
                    />
                  </div>
                )}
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

              {/* PDF-экспорт (решение 32.2, тик. 1798026591): по умолчанию
                  доступен всем членам группы; mods — только owner/admin/moderator. */}
              <div className="form-group">
                <label className="form-label">Кто может скачивать PDF-экспорт</label>
                <select
                  className="form-input"
                  value={settings.exportAccess}
                  disabled={!canManage}
                  onChange={(e) => setSettings({ ...settings, exportAccess: e.target.value })}
                >
                  <option value="all">Все участники</option>
                  <option value="mods">Только владелец, админ и модератор</option>
                </select>
              </div>

              {/* Правила группы (решение 14, тик. 1798026591): максимум 5000
                  символов; факт ознакомления хранится. */}
              <div className="form-group">
                <label className="form-label">Правила группы (максимум 5000 символов)</label>
                <div className="form-group form-group--flex mb-2">
                  <div className="flex-1">
                    <span className="text-sm">Обязательное ознакомление с правилами</span>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={requireRules}
                      disabled={!canManage}
                      onChange={(e) => setRequireRules(e.target.checked)}
                    />
                    <span className="switch__slider" />
                  </label>
                </div>
                <textarea
                  className="form-input form-input--textarea"
                  rows={4}
                  maxLength={5000}
                  value={rulesText}
                  disabled={!canManage}
                  onChange={(e) => setRulesText(e.target.value)}
                />
                <div className="text-xs text-muted" style={{ marginTop: 4 }}>
                  {rulesText.length}/5000 символов
                </div>
                {canManage && (
                  <div className="flex gap-2 mt-2">
                    <button className="btn btn--secondary btn--sm" onClick={handleSaveRules}>
                      💾 Сохранить правила
                    </button>
                    <button className="btn btn--tertiary btn--sm" onClick={handleShowRulesAcceptances}>
                      👁 Кто ознакомился
                    </button>
                  </div>
                )}
                {rulesAcceptances !== null && (
                  <div className="card mt-2" style={{ padding: 12 }}>
                    {rulesAcceptances.length === 0 ? (
                      <p className="text-sm text-muted">Никто ещё не подтвердил ознакомление</p>
                    ) : (
                      rulesAcceptances.map((a: any) => (
                        <div key={a.userId} className="text-sm" style={{ padding: '4px 0' }}>
                          {a.user?.displayName || a.user?.username || a.userId} —{' '}
                          {new Date(Number(a.acceptedAt ?? a.createdAt ?? 0) * 1000).toLocaleString('ru-RU')}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Заявки на вступление (решение 5, тик. 1798026591). */}
              {canManage && (
                <div className="form-group">
                  <label className="form-label">Заявки на вступление</label>
                  {joinRequestsLoading ? (
                    <p className="text-sm text-muted">Загрузка…</p>
                  ) : joinRequests.filter((r) => r.status === 'pending').length === 0 ? (
                    <p className="text-sm text-muted">Новых заявок нет</p>
                  ) : (
                    joinRequests
                      .filter((r) => r.status === 'pending')
                      .map((r) => (
                        <div key={r.id} className="card mb-2" style={{ padding: 12 }}>
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-semibold text-sm">
                                {r.user?.displayName || r.user?.username || r.userId}
                              </div>
                              {r.comment && (
                                <div className="text-xs text-muted">«{r.comment}»</div>
                              )}
                            </div>
                            <div className="flex gap-2">
                              <button
                                className="btn btn--primary btn--sm"
                                onClick={() => handleJoinRequestDecision(r.id, 'approve')}
                              >
                                ✓ Одобрить
                              </button>
                              <button
                                className="btn btn--danger btn--sm"
                                onClick={() => handleJoinRequestDecision(r.id, 'reject')}
                              >
                                ✕ Отклонить
                              </button>
                            </div>
                          </div>
                        </div>
                      ))
                  )}
                </div>
              )}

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
                        <option value="author">✍️ Автор</option>
                        <option value="writer">📝 Писатель (legacy)</option>
                        <option value="member">👤 Участник</option>
                        <option value="reader">👁️ Читатель</option>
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

        {/* --- Templates (тик. 1798055600) --- */}
        {activeTab === 'templates' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-2xl font-bold">Шаблоны сообщений</h1>
              {canManageTemplates && (
                <button
                  className="btn btn--primary btn--sm"
                  onClick={() =>
                    setTemplateForm({ id: null, title: '', category: 'custom', content: '' })
                  }
                >
                  ➕ Создать шаблон
                </button>
              )}
            </div>

            {/* Статистика (макет: Всего / Использовано / Категории) */}
            <div className="flex gap-3 mb-4" style={{ flexWrap: 'wrap' }}>
              <div className="card flex-1" style={{ minWidth: 100 }}>
                <div className="text-xs text-muted">Всего</div>
                <div style={{ fontSize: 20, fontWeight: 800 }}>{templates.length}</div>
              </div>
              <div className="card flex-1" style={{ minWidth: 100 }}>
                <div className="text-xs text-muted">Использовано</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--accent)' }}>
                  {templates.reduce((sum, t) => sum + (Number(t.usageCount) || 0), 0)}
                </div>
              </div>
              <div className="card flex-1" style={{ minWidth: 100 }}>
                <div className="text-xs text-muted">Категории</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: 'var(--info)' }}>
                  {new Set(templates.map((t) => t.category)).size}
                </div>
              </div>
            </div>

            {templatesLoading ? (
              <div className="card text-center py-8 text-muted">Загрузка…</div>
            ) : templates.length === 0 ? (
              <div className="card">
                <div className="text-center py-8 text-muted">
                  <p className="text-lg mb-2">📝</p>
                  <p>Шаблоны сообщений пока не созданы</p>
                  <p className="text-sm mt-2">
                    Используйте шаблоны для быстрых ответов и стандартных сообщений
                  </p>
                </div>
              </div>
            ) : (
              templates.map((t) => (
                <div
                  key={t.id}
                  className="card mb-2"
                  style={canManageTemplates ? { cursor: 'pointer' } : undefined}
                  onClick={
                    canManageTemplates
                      ? () =>
                          setTemplateForm({
                            id: t.id,
                            title: t.title,
                            category: t.category,
                            content: t.content,
                          })
                      : undefined
                  }
                >
                  <div className="flex items-center justify-between mb-1">
                    <strong>{t.title}</strong>
                    <span className="chip chip--info">{TEMPLATE_CATEGORY_LABELS[t.category] ?? t.category}</span>
                  </div>
                  <p className="text-sm text-secondary" style={{ whiteSpace: 'pre-wrap' }}>
                    {t.content}
                  </p>
                  <div className="flex gap-2 mt-2 items-center">
                    <span className="text-xs text-muted">
                      Использовано: {Number(t.usageCount) || 0}
                    </span>
                    {canManageTemplates && (
                      <button
                        className="btn btn--tertiary btn--sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteTemplate(t.id);
                        }}
                      >
                        🗑️ Удалить
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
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

        {/* --- Export/Import (решения 7 и 32.2, тик. 1798026591) --- */}
        {activeTab === 'export' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Экспорт / Импорт</h1>

            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">Экспорт чата</h3>
              <p className="text-sm text-muted mb-4">
                JSON / CSV / HTML — история сообщений; PDF — рендер через puppeteer
                (по умолчанию доступен всем участникам; при настройке
                «только модераторы» — 403 для остальных).
              </p>
              <div className="flex gap-3" style={{ flexWrap: 'wrap' }}>
                <select
                  className="form-input"
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as typeof exportFormat)}
                  style={{ width: 140 }}
                >
                  <option value="json">JSON</option>
                  <option value="csv">CSV</option>
                  <option value="html">HTML</option>
                  <option value="pdf">PDF</option>
                </select>
                <button
                  className="btn btn--secondary"
                  disabled={exportBusy}
                  onClick={() => handleExport('chat', exportFormat)}
                >
                  {exportBusy ? 'Экспорт…' : '📄 Экспорт чата'}
                </button>
                <button
                  className="btn btn--secondary"
                  disabled={exportBusy}
                  onClick={() => handleExport('members', exportFormat === 'pdf' ? 'json' : exportFormat)}
                >
                  👥 Экспорт участников
                </button>
              </div>
            </div>

            <div className="card">
              <h3 className="text-lg font-semibold mb-4">Импорт участников</h3>
              <p className="text-sm text-muted mb-4">
                JSON-массив или CSV (заголовок: userId,username,displayName,role,joinedAt).
                Роль по умолчанию — участник. Только владелец, админ и модератор.
              </p>
              <textarea
                className="form-input form-input--textarea"
                rows={6}
                placeholder='[{"username":"ivan","role":"member"}]'
                value={importData}
                onChange={(e) => setImportData(e.target.value)}
              />
              <button
                className="btn btn--primary mt-2"
                disabled={importBusy || !importData.trim()}
                onClick={handleImportMembers}
              >
                {importBusy ? 'Импорт…' : '📤 Импортировать участников'}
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

    {/* Модалка шаблона (тик. 1798055600, макет group-settings: modal-new-template) */}
    {templateForm && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={templateForm.id ? 'Редактировать шаблон' : 'Новый шаблон'}
        onClick={() => setTemplateForm(null)}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: 480, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
        >
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>
            {templateForm.id ? '✏️ Редактировать шаблон' : '💬 Новый шаблон'}
          </h3>

          <div className="form-group">
            <label className="form-label">Название</label>
            <input
              className="form-input"
              maxLength={120}
              value={templateForm.title}
              onChange={(e) => setTemplateForm({ ...templateForm, title: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Категория</label>
            <select
              className="form-input"
              value={templateForm.category}
              onChange={(e) => setTemplateForm({ ...templateForm, category: e.target.value })}
            >
              {Object.entries(TEMPLATE_CATEGORY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Текст шаблона</label>
            <textarea
              className="form-input form-input--textarea"
              rows={6}
              maxLength={4000}
              value={templateForm.content}
              onChange={(e) => setTemplateForm({ ...templateForm, content: e.target.value })}
            />
            <div className="text-xs text-muted" style={{ textAlign: 'right' }}>
              {templateForm.content.length} / 4000
            </div>
          </div>

          <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn--tertiary" onClick={() => setTemplateForm(null)}>
              Отмена
            </button>
            <button
              className="btn btn--primary"
              disabled={templateBusy || !templateForm.title.trim() || !templateForm.content.trim()}
              onClick={handleSaveTemplate}
            >
              {templateBusy ? 'Сохранение…' : templateForm.id ? 'Сохранить' : 'Создать'}
            </button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

export default GroupSettingsScreen;
