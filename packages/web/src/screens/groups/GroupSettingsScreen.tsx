// Group Settings Screen — настройки группы
// Макет: mockups/balloo-su/group-settings.html
// Функция: 0_01_05 — Управление группами
// Тик. 1796458062 G1/G2: участники, ссылка-приглашение и настройки — с сервера
// (GET /api/chats/:id, POST /:id/invite, GET/PATCH /:id/settings), «Пригласить»
// добавляет контакт через POST /:id/members. Отложенное (MVP3) — окно-заглушка.

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { ContactPickerModal } from '@/components/chat/ContactPickerModal';
import { ChatReactionsSection } from '@/components/chat/ChatReactionsSection';
import InviteQrModal from '@/components/invite/InviteQrModal';
import '@/styles/group-settings.css';

type SettingsTab =
  | 'general'
  | 'members'
  | 'roles'
  | 'reactions'
  | 'templates'
  | 'media'
  | 'voice'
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

// Страны для блока «🌍 Локализация — Инагент» (тик. 1798055900, макет
// group-settings Tab 4 — чекбоксы).
const LOCALIZATION_COUNTRIES: { code: string; flag: string; label: string }[] = [
  { code: 'ru', flag: '🇷🇺', label: 'Россия' },
  { code: 'ua', flag: '🇺🇦', label: 'Украина' },
  { code: 'lt', flag: '🇱🇹', label: 'Литва' },
  { code: 'pl', flag: '🇵🇱', label: 'Польша' },
  { code: 'lv', flag: '🇱🇻', label: 'Латвия' },
  { code: 'ee', flag: '🇪🇪', label: 'Эстония' },
];

const TABS: Array<{ id: SettingsTab; label: string; icon: string }> = [
  { id: 'general', label: 'Основное', icon: '⚙️' },
  { id: 'members', label: 'Участники', icon: '👥' },
  { id: 'roles', label: 'Роли', icon: '🔑' },
  { id: 'reactions', label: 'Реакции', icon: '😊' },
  { id: 'templates', label: 'Шаблоны', icon: '📝' },
  { id: 'media', label: 'СМИ', icon: '📰' },
  { id: 'voice', label: 'Голосовые', icon: '🔊' },
  { id: 'corporate', label: 'Корпоративные', icon: '🏢' },
  { id: 'export', label: 'Экспорт/импорт', icon: '💾' },
  { id: 'danger', label: 'Удалить', icon: '🗑️' },
];

export interface GroupSettingsScreenProps {
  /** Чат, который настраиваем. Без пропса — из маршрута /group/:chatId/settings. */
  chatId?: string;
  /** Задано → экран рендерится модалкой (портал в body) поверх чата (тик. 1798268485). */
  onClose?: () => void;
}

function GroupSettingsScreen({ chatId: chatIdProp, onClose }: GroupSettingsScreenProps = {}) {
  const params = useParams<{ chatId: string }>();
  const chatId = chatIdProp ?? params.chatId;
  const navigate = useNavigate();
  const me = useAuthStore((s) => s.user);

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupAvatar, setGroupAvatar] = useState<string | null>(null);
  const [memberCount, setMemberCount] = useState(0);
  // Ссылка создаётся в модалке приглашений (тик. 1798208484 п.6): она отдаёт
  // готовый url, который показываем здесь для копирования.
  const [inviteLink, setInviteLink] = useState('');
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  /** Группы, где я owner/admin — доступны для выбора в модалке (тик. 1798208484). */
  const [invitableGroups, setInvitableGroups] = useState<
    { id: string; name?: string; type?: string; avatarUrl?: string | null }[]
  >([]);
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

  // Корпоративные настройки (тик. 1798055700, решение владельца §31 п.9).
  const [offices, setOffices] = useState<any[]>([]);
  const [showcase, setShowcase] = useState<any[]>([]);
  const [chatAdmins, setChatAdmins] = useState<any[]>([]);
  const [advertisingOrders, setAdvertisingOrders] = useState<any[]>([]);
  const [corporateLoading, setCorporateLoading] = useState(false);
  const [officeForm, setOfficeForm] = useState<{
    id: string | null;
    name: string;
    address: string;
    scheduleWeekdays: string;
    scheduleWeekend: string;
  } | null>(null);
  const [showcaseForm, setShowcaseForm] = useState<{
    title: string;
    type: 'product' | 'service';
    description: string;
  } | null>(null);
  const [advertisingForm, setAdvertisingForm] = useState<{
    advertiserContact: string;
    message: string;
  } | null>(null);
  const [chatAdminForm, setChatAdminForm] = useState<{
    kind: 'client' | 'employee';
    targetChatId: string;
    adminUserId: string;
  } | null>(null);
  const [myGroupsForAdmin, setMyGroupsForAdmin] = useState<any[]>([]);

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

  // Входящие PR-заявки СМИ (тик. 1798055800, макет group-settings Tab 4).
  const [prRequests, setPrRequests] = useState<any[]>([]);
  const [prRequestsLoading, setPrRequestsLoading] = useState(false);
  // Модалка ответа: accept — принять, reject — отклонить.
  const [prResponseForm, setPrResponseForm] = useState<{
    requestId: string;
    action: 'accept' | 'reject';
    subject: string;
    text: string;
  } | null>(null);

  // «Инагент»: отметки стран (тик. 1798055900).
  const [localizationCountries, setLocalizationCountries] = useState<Record<string, boolean>>({});
  const [localizationSaving, setLocalizationSaving] = useState(false);

  // Голосовые каналы (тик. 1798055407, макет group-settings Tab «Голосовые»).
  const [voiceChannels, setVoiceChannels] = useState<any[]>([]);
  const [voiceLoading, setVoiceLoading] = useState(false);
  // Переименование: id канала + черновик названия.
  const [voiceRenameId, setVoiceRenameId] = useState<string | null>(null);
  const [voiceRenameValue, setVoiceRenameValue] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);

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
      // Сервер (chatService.getChatInfo) отдаёт участников ПЛОСКО: { id,
      // username, displayName, avatarUrl, role, ... } — вложенного `user` нет.
      // Подстраховка `m.user ?? m` покрывает старые моки/другие источники.
      // (тикет 1798236500: было m.user.id → «Cannot read properties of
      // undefined (reading 'id')» на реальном проде.)
      const list: GroupMember[] = (info.members ?? []).map((m: any) => {
        const u = m.user ?? m;
        return {
          id: u.id,
          user: u,
          role: m.role,
          joinedAt: Number(m.joinedAt ?? 0),
        };
      });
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

  // Голосовые каналы (тик. 1798055407): список доступен участнику группы,
  // переименование/удаление — owner/admin (В-3).
  const loadVoiceChannels = useCallback(async () => {
    if (!chatId) return;
    setVoiceLoading(true);
    try {
      const list = await api.listVoiceChannels(chatId);
      setVoiceChannels(Array.isArray(list) ? list : []);
    } catch {
      setVoiceChannels([]);
    } finally {
      setVoiceLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    if (activeTab === 'voice') void loadVoiceChannels();
  }, [activeTab, loadVoiceChannels]);

  const handleRenameVoiceChannel = useCallback(
    async (channelId: string) => {
      if (!chatId || !voiceRenameValue.trim()) return;
      setVoiceBusy(true);
      try {
        await api.renameVoiceChannel(chatId, channelId, voiceRenameValue.trim());
        setVoiceRenameId(null);
        setVoiceRenameValue('');
        await loadVoiceChannels();
      } finally {
        setVoiceBusy(false);
      }
    },
    [chatId, voiceRenameValue, loadVoiceChannels]
  );

  const handleDeleteVoiceChannel = useCallback(
    async (channelId: string) => {
      if (!chatId) return;
      if (!window.confirm('Удалить голосовой канал? Участники выйдут из него.')) return;
      setVoiceBusy(true);
      try {
        await api.deleteVoiceChannel(chatId, channelId);
        await loadVoiceChannels();
      } finally {
        setVoiceBusy(false);
      }
    },
    [chatId, loadVoiceChannels]
  );

  // PR-заявки СМИ (тик. 1798055800): список доступен управляющим группы.
  const loadPrRequests = useCallback(async () => {
    if (!chatId) return;
    setPrRequestsLoading(true);
    try {
      const list = await api.listPrRequests(chatId);
      setPrRequests(Array.isArray(list) ? list : []);
    } catch {
      setPrRequests([]);
    } finally {
      setPrRequestsLoading(false);
    }
  }, [chatId]);

  // «Инагент»: загрузка отметок стран при открытии вкладки «СМИ».
  const loadLocalizations = useCallback(async () => {
    if (!chatId) return;
    try {
      const list = await api.listLocalizations(chatId);
      const map: Record<string, boolean> = {};
      for (const c of LOCALIZATION_COUNTRIES) map[c.code] = false;
      for (const item of Array.isArray(list) ? list : []) {
        if (item.country in map) map[item.country] = !!item.isForeignAgent;
      }
      setLocalizationCountries(map);
    } catch {
      // 403 (рядовой участник) — блок остаётся неактивным
    }
  }, [chatId]);

  useEffect(() => {
    if (activeTab === 'media') {
      void loadPrRequests();
      void loadLocalizations();
    }
  }, [activeTab, loadPrRequests, loadLocalizations]);

  // Корпоративные настройки (тик. 1798055700): списки офисов/витрины/чатов/рекламы.
  const loadCorporate = useCallback(async () => {
    if (!chatId) return;
    setCorporateLoading(true);
    try {
      const [o, s, c, a] = await Promise.all([
        api.listOffices(chatId).catch(() => []),
        api.listShowcase(chatId).catch(() => []),
        api.listAdditionalChats(chatId).catch(() => []),
        api.listAdvertising(chatId).catch(() => []),
      ]);
      setOffices(Array.isArray(o) ? o : []);
      setShowcase(Array.isArray(s) ? s : []);
      setChatAdmins(Array.isArray(c) ? c : []);
      setAdvertisingOrders(Array.isArray(a) ? a : []);
    } finally {
      setCorporateLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    if (activeTab === 'corporate') void loadCorporate();
  }, [activeTab, loadCorporate]);

  // Мои группы — для выбора целевого чата при назначении админа.
  useEffect(() => {
    if (activeTab !== 'corporate') return;
    void api
      .getChats()
      .then((res: any) => {
        const list = res?.chats ?? (Array.isArray(res) ? res : []);
        setMyGroupsForAdmin(list.filter((c: any) => c.type === 'group' && c.id !== chatId));
      })
      .catch(() => setMyGroupsForAdmin([]));
  }, [activeTab, chatId]);

  const handleSaveOffice = async () => {
    if (!officeForm || !chatId) return;
    try {
      if (officeForm.id) {
        await api.updateOffice(chatId, officeForm.id, {
          name: officeForm.name,
          address: officeForm.address,
          scheduleWeekdays: officeForm.scheduleWeekdays,
          scheduleWeekend: officeForm.scheduleWeekend,
        });
      } else {
        await api.createOffice(chatId, {
          name: officeForm.name,
          address: officeForm.address,
          scheduleWeekdays: officeForm.scheduleWeekdays || undefined,
          scheduleWeekend: officeForm.scheduleWeekend || undefined,
        });
      }
      setOfficeForm(null);
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения офиса');
    }
  };

  const handleDeleteOffice = async (officeId: string) => {
    if (!chatId) return;
    if (!confirm('Удалить офис?')) return;
    try {
      await api.deleteOffice(chatId, officeId);
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления офиса');
    }
  };

  const handleSaveShowcase = async () => {
    if (!showcaseForm || !chatId) return;
    try {
      await api.createShowcaseItem(chatId, {
        title: showcaseForm.title,
        type: showcaseForm.type,
        description: showcaseForm.description || undefined,
      });
      setShowcaseForm(null);
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения позиции витрины');
    }
  };

  const handleToggleShowcase = async (item: any) => {
    if (!chatId) return;
    try {
      await api.updateShowcaseItem(chatId, item.id, { isActive: !item.isActive });
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка обновления витрины');
    }
  };

  const handleDeleteShowcase = async (itemId: string) => {
    if (!chatId) return;
    if (!confirm('Удалить позицию витрины?')) return;
    try {
      await api.deleteShowcaseItem(chatId, itemId);
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка удаления позиции витрины');
    }
  };

  const handleSaveChatAdmin = async () => {
    if (!chatAdminForm || !chatId) return;
    if (!chatAdminForm.targetChatId || !chatAdminForm.adminUserId) return;
    try {
      const data = {
        targetChatId: chatAdminForm.targetChatId,
        adminUserId: chatAdminForm.adminUserId,
        action: 'add' as const,
      };
      if (chatAdminForm.kind === 'client') {
        await api.setClientChatAdmin(chatId, data);
      } else {
        await api.setEmployeeChatAdmin(chatId, data);
      }
      setChatAdminForm(null);
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка назначения админа');
    }
  };

  const handleRemoveChatAdmin = async (row: any) => {
    if (!chatId) return;
    try {
      const data = {
        targetChatId: row.targetChatId,
        adminUserId: row.adminUserId,
        action: 'remove' as const,
      };
      if (row.kind === 'client') {
        await api.setClientChatAdmin(chatId, data);
      } else {
        await api.setEmployeeChatAdmin(chatId, data);
      }
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка снятия админа');
    }
  };

  const handleSaveAdvertising = async () => {
    if (!advertisingForm || !chatId) return;
    try {
      await api.createAdvertisingOrder(chatId, {
        advertiserContact: advertisingForm.advertiserContact,
        message: advertisingForm.message,
      });
      setAdvertisingForm(null);
      await loadCorporate();
    } catch (err: any) {
      alert(err.message || 'Ошибка заказа рекламы');
    }
  };

  const handleSaveLocalizations = async () => {
    if (!chatId) return;
    setLocalizationSaving(true);
    try {
      await api.updateLocalizations(
        chatId,
        LOCALIZATION_COUNTRIES.map((c) => ({
          country: c.code,
          isForeignAgent: !!localizationCountries[c.code],
        }))
      );
    } catch (err: any) {
      alert(err.message || 'Ошибка сохранения отметок');
    } finally {
      setLocalizationSaving(false);
    }
  };

  const handleRespondPr = async () => {
    if (!prResponseForm || !chatId) return;
    try {
      await api.respondPrRequest(
        chatId,
        prResponseForm.requestId,
        prResponseForm.action,
        prResponseForm.text.trim() || undefined
      );
      setPrResponseForm(null);
      await loadPrRequests();
    } catch (err: any) {
      alert(err.message || 'Ошибка обработки PR-заявки');
    }
  };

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

  // Тик. 1798208484 (п.6): список групп, где я owner/admin — для выбора в
  // модалке приглашений (текущая группа предвыбрана и заблокирована).
  const loadInvitableGroups = async () => {
    try {
      const data: any = await api.getChats();
      const list: any[] = Array.isArray(data) ? data : data?.chats ?? [];
      setInvitableGroups(
        list
          .filter(
            (c) =>
              (c.type === 'group' || c.type === 'channel') &&
              ['owner', 'admin'].includes(c.role ?? '') &&
              c.id !== chatId
          )
          .map((c) => ({ id: c.id, name: c.name, type: c.type, avatarUrl: c.avatarUrl ?? null }))
      );
    } catch {
      setInvitableGroups([]);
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
  // Без onClose — прежний экранный рендер (маршрут /group/:chatId/settings).
  const portal = (node: React.ReactNode) =>
    typeof document !== 'undefined'
      ? createPortal(
          <div className="gs-overlay" onClick={() => onClose?.()}>
            <div
              className="gs-modal"
              role="dialog"
              aria-modal="true"
              aria-label="Настройки группы"
              data-testid="group-settings-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="gs-header">
                <span className="gs-title">⚙️ Настройки группы</span>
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
                {/* Тик. 1798208484 (п.6): инлайн-форма создания ссылки заменена
                    модалкой приглашений (вкладки «Текст» и «QR»): срок действия,
                    «в контакты», текст, выбор групп и QR-оформление — в одном месте. */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    className="form-input flex-1"
                    value={inviteLink}
                    readOnly
                    placeholder="Ссылка ещё не создана"
                    style={{ background: 'var(--surface)' }}
                  />
                  {inviteLink ? (
                    <button className="btn btn--secondary" onClick={handleCopyInviteLink}>
                      📋 Копировать
                    </button>
                  ) : null}
                  <button
                    className="btn btn--secondary"
                    data-testid="group-invite-open"
                    onClick={() => {
                      void loadInvitableGroups();
                      setInviteModalOpen(true);
                    }}
                  >
                    📨 Пригласить (текст + QR)
                  </button>
                </div>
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

        {/* --- Голосовые каналы (тик. 1798055407) --- */}
        {activeTab === 'voice' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h1 className="text-2xl font-bold">Голосовые каналы</h1>
              <button
                className="btn btn--secondary btn--sm"
                disabled
                title="Создание дополнительных каналов — v2 (в MVP1 один канал «Общий»)"
              >
                ➕ Создать канал · v2
              </button>
            </div>

            <p className="text-sm text-secondary mb-4">
              Канал «Общий» — постоянная голосовая комната группы: заходят и
              выходят в любой момент. Лимит — min(300, размер группы). Аудио-поток
              подключается после поднятия медиастека (mediasoup + coturn).
            </p>

            {voiceLoading ? (
              <div className="card text-center py-8 text-muted">Загрузка…</div>
            ) : voiceChannels.length === 0 ? (
              <div className="card">
                <div className="text-center py-8 text-muted">
                  <p className="text-lg mb-2">🔊</p>
                  <p>Канал появится при первом входе в него из чата группы</p>
                </div>
              </div>
            ) : (
              voiceChannels.map((c: any) => (
                <div key={c.id} className="card mb-3">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex-1">
                      {voiceRenameId === c.id ? (
                        <div className="flex gap-2 items-center">
                          <input
                            className="input"
                            value={voiceRenameValue}
                            maxLength={120}
                            onChange={(e) => setVoiceRenameValue(e.target.value)}
                            aria-label="Название канала"
                          />
                          <button
                            className="btn btn--primary btn--sm"
                            disabled={voiceBusy || !voiceRenameValue.trim()}
                            onClick={() => void handleRenameVoiceChannel(c.id)}
                          >
                            Сохранить
                          </button>
                          <button
                            className="btn btn--tertiary btn--sm"
                            onClick={() => setVoiceRenameId(null)}
                          >
                            Отмена
                          </button>
                        </div>
                      ) : (
                        <>
                          <strong>🔊 {c.name}</strong>
                          {c.isDefault ? (
                            <span className="chip chip--info" style={{ marginLeft: 8 }}>
                              По умолчанию
                            </span>
                          ) : null}
                        </>
                      )}
                    </div>
                    <span className="chip">
                      👥 {c.activeCount}/{c.limit}
                    </span>
                  </div>

                  <div className="flex gap-2 mt-2 items-center">
                    <span className="text-xs text-muted">
                      В канале: {(c.members ?? []).length}
                    </span>
                    {canManage && (
                      <>
                        <button
                          className="btn btn--tertiary btn--sm"
                          disabled={voiceBusy}
                          onClick={() => {
                            setVoiceRenameId(c.id);
                            setVoiceRenameValue(c.name ?? '');
                          }}
                        >
                          ✏️ Переименовать
                        </button>
                        <button
                          className="btn btn--tertiary btn--sm"
                          disabled={voiceBusy}
                          onClick={() => void handleDeleteVoiceChannel(c.id)}
                        >
                          🗑️ Удалить
                        </button>
                      </>
                    )}
                  </div>

                  {(c.members ?? []).length > 0 && (
                    <div className="mt-2 text-xs text-muted">
                      {(c.members ?? []).map((m: any) => m.displayName).join(', ')}
                    </div>
                  )}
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

            {/* Входящие PR-заявки СМИ (тик. 1798055800, макет group-settings Tab 4) */}
            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">📨 PR-заявки (входящие)</h3>
              {prRequestsLoading && <p className="text-sm text-muted">Загрузка…</p>}
              {!prRequestsLoading && prRequests.length === 0 && (
                <p className="text-sm text-muted">PR-заявок пока нет</p>
              )}
              {!prRequestsLoading &&
                prRequests.map((r: any) => (
                  <div
                    key={r.id}
                    className="card mb-2"
                    style={{
                      borderLeft:
                        r.status === 'pending'
                          ? '3px solid var(--warning)'
                          : r.status === 'accepted'
                            ? '3px solid var(--accent)'
                            : '3px solid var(--danger, #ef4444)',
                    }}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <strong>{r.subject}</strong>
                      <span
                        className={
                          r.status === 'pending'
                            ? 'chip chip--warning'
                            : r.status === 'accepted'
                              ? 'chip chip--accent'
                              : 'chip chip--outline'
                        }
                      >
                        {r.status === 'pending'
                          ? 'Ожидает'
                          : r.status === 'accepted'
                            ? 'Принята'
                            : 'Отклонена'}
                      </span>
                    </div>
                    <p className="text-sm text-secondary">
                      От: {r.fromName} ({r.fromContact}) ·{' '}
                      {new Date(Number(r.createdAt) * 1000).toLocaleDateString('ru-RU')}
                    </p>
                    {r.message && (
                      <p className="text-sm text-secondary" style={{ whiteSpace: 'pre-wrap' }}>
                        {r.message}
                      </p>
                    )}
                    {r.responseText && (
                      <p className="text-xs text-muted">Ответ: {r.responseText}</p>
                    )}
                    {r.status === 'pending' && canManageTemplates && (
                      <div className="flex gap-2 mt-2">
                        <button
                          className="btn btn--primary btn--sm"
                          onClick={() =>
                            setPrResponseForm({
                              requestId: r.id,
                              action: 'accept',
                              subject: r.subject,
                              text: '',
                            })
                          }
                        >
                          Ответить
                        </button>
                        <button
                          className="btn btn--tertiary btn--sm"
                          onClick={() =>
                            setPrResponseForm({
                              requestId: r.id,
                              action: 'reject',
                              subject: r.subject,
                              text: '',
                            })
                          }
                        >
                          Отклонить
                        </button>
                      </div>
                    )}
                  </div>
                ))}
            </div>

            {/* «Инагент»: локализация (тик. 1798055900, макет group-settings Tab 4) */}
            <div className="card mb-6">
              <h3 className="text-lg font-semibold mb-4">🌍 Локализация — Инагент</h3>
              <p className="text-sm text-secondary mb-3">
                Отметьте страны, где группа зарегистрирована как иноагент:
              </p>
              <div className="flex gap-2 flex-wrap mb-4">
                {LOCALIZATION_COUNTRIES.map((c) => (
                  <label key={c.code} className="form-checkbox">
                    <input
                      type="checkbox"
                      checked={!!localizationCountries[c.code]}
                      disabled={!canManageTemplates}
                      onChange={(e) =>
                        setLocalizationCountries({
                          ...localizationCountries,
                          [c.code]: e.target.checked,
                        })
                      }
                    />{' '}
                    {c.flag} {c.label}
                  </label>
                ))}
              </div>
              {canManageTemplates && (
                <button
                  className="btn btn--primary btn--sm"
                  disabled={localizationSaving}
                  onClick={handleSaveLocalizations}
                >
                  {localizationSaving ? 'Сохранение…' : 'Сохранить'}
                </button>
              )}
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

        {/* --- Corporate (тик. 1798055700) --- */}
        {activeTab === 'corporate' && (
          <div>
            <h1 className="text-2xl font-bold mb-6">Корпоративные настройки</h1>

            {corporateLoading && <div className="card text-center py-4 text-muted mb-4">Загрузка…</div>}

            {/* Офисы и расписание */}
            <div className="card mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">📍 Адреса и расписание</h3>
                {canManageTemplates && (
                  <button
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      setOfficeForm({
                        id: null,
                        name: '',
                        address: '',
                        scheduleWeekdays: '',
                        scheduleWeekend: '',
                      })
                    }
                  >
                    ➕ Добавить адрес
                  </button>
                )}
              </div>
              {offices.length === 0 ? (
                <p className="text-sm text-muted">Офисы пока не добавлены</p>
              ) : (
                offices.map((o) => (
                  <div key={o.id} className="card mb-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <strong>{o.name}</strong> — {o.address}
                        <div className="text-xs text-muted">
                          Пн–Пт: {o.scheduleWeekdays || '—'} · Сб–Вс: {o.scheduleWeekend || '—'}
                        </div>
                      </div>
                      {canManageTemplates && (
                        <div className="flex gap-1">
                          <button
                            className="btn btn--tertiary btn--sm"
                            title="Редактировать"
                            onClick={() =>
                              setOfficeForm({
                                id: o.id,
                                name: o.name,
                                address: o.address,
                                scheduleWeekdays: o.scheduleWeekdays ?? '',
                                scheduleWeekend: o.scheduleWeekend ?? '',
                              })
                            }
                          >
                            ✎
                          </button>
                          <button
                            className="btn btn--danger btn--sm"
                            title="Удалить"
                            onClick={() => void handleDeleteOffice(o.id)}
                          >
                            🗑
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Витрина */}
            <div className="card mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">🏪 Витрина</h3>
                {canManageTemplates && (
                  <button
                    className="btn btn--primary btn--sm"
                    onClick={() =>
                      setShowcaseForm({ title: '', type: 'product', description: '' })
                    }
                  >
                    ➕ Добавить товар
                  </button>
                )}
              </div>
              {showcase.length === 0 ? (
                <p className="text-sm text-muted">Позиции витрины пока не добавлены</p>
              ) : (
                showcase.map((s) => (
                  <div key={s.id} className="card mb-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <strong>{s.title}</strong>
                        <span className="chip chip--info" style={{ marginLeft: 8 }}>
                          {s.type === 'service' ? 'Услуга' : 'Товар'}
                        </span>
                        {s.description && (
                          <div className="text-xs text-muted">{s.description}</div>
                        )}
                      </div>
                      {canManageTemplates && (
                        <div className="flex gap-1 items-center">
                          <span className={`chip ${s.isActive ? 'chip--accent' : 'chip--outline'}`}>
                            {s.isActive ? 'Активен' : 'Скрыт'}
                          </span>
                          <button
                            className="btn btn--tertiary btn--sm"
                            onClick={() => void handleToggleShowcase(s)}
                          >
                            {s.isActive ? 'Скрыть' : 'Показать'}
                          </button>
                          <button
                            className="btn btn--danger btn--sm"
                            onClick={() => void handleDeleteShowcase(s.id)}
                          >
                            🗑
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Чаты клиентов/сотрудников */}
            <div className="card mb-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">💬 Чаты</h3>
                {canManageTemplates && (
                  <button
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      setChatAdminForm({
                        kind: 'client',
                        targetChatId: '',
                        adminUserId: '',
                      })
                    }
                  >
                    ⚙️ Настроить
                  </button>
                )}
              </div>
              {chatAdmins.length === 0 ? (
                <p className="text-sm text-muted">Админы чатов пока не назначены</p>
              ) : (
                chatAdmins.map((row) => (
                  <div key={row.id} className="flex items-center justify-between mb-2">
                    <div>
                      <span className="chip chip--info" style={{ marginRight: 8 }}>
                        {row.kind === 'employee' ? 'Сотрудники' : 'Клиенты'}
                      </span>
                      <strong>{row.targetChat?.name || row.targetChatId}</strong>
                      <span className="text-sm text-muted"> — {row.adminUser?.displayName || row.adminUser?.username}</span>
                    </div>
                    {canManageTemplates && (
                      <button
                        className="btn btn--danger btn--sm"
                        onClick={() => void handleRemoveChatAdmin(row)}
                      >
                        🗑
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Реклама */}
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold">📣 Реклама</h3>
                {canManage && (
                  <button
                    className="btn btn--secondary btn--sm"
                    onClick={() => setAdvertisingForm({ advertiserContact: '', message: '' })}
                  >
                    ➕ Заказать рекламу
                  </button>
                )}
              </div>
              {advertisingOrders.length === 0 ? (
                <p className="text-sm text-muted">Заказов рекламы пока нет</p>
              ) : (
                advertisingOrders.map((a) => (
                  <div key={a.id} className="card mb-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <strong>{a.advertiserContact}</strong>
                        <div className="text-xs text-muted">{a.message}</div>
                      </div>
                      <span className="chip chip--outline">{a.status}</span>
                    </div>
                  </div>
                ))
              )}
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

    {/* Модалки корпоративных настроек (тик. 1798055700, макет group-settings Tab 5) */}
    {officeForm && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Адрес офиса"
        onClick={() => setOfficeForm(null)}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: 460, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
        >
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>
            {officeForm.id ? '✏️ Редактировать офис' : '📍 Добавить адрес офиса'}
          </h3>
          <div className="form-group">
            <label className="form-label">Название</label>
            <input
              className="form-input"
              value={officeForm.name}
              onChange={(e) => setOfficeForm({ ...officeForm, name: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Адрес</label>
            <input
              className="form-input"
              value={officeForm.address}
              onChange={(e) => setOfficeForm({ ...officeForm, address: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Расписание Пн–Пт</label>
            <input
              className="form-input"
              placeholder="09:00-18:00"
              value={officeForm.scheduleWeekdays}
              onChange={(e) => setOfficeForm({ ...officeForm, scheduleWeekdays: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Расписание Сб–Вс</label>
            <input
              className="form-input"
              placeholder="выходной"
              value={officeForm.scheduleWeekend}
              onChange={(e) => setOfficeForm({ ...officeForm, scheduleWeekend: e.target.value })}
            />
          </div>
          <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn--tertiary" onClick={() => setOfficeForm(null)}>
              Отмена
            </button>
            <button
              className="btn btn--primary"
              disabled={!officeForm.name.trim() || !officeForm.address.trim()}
              onClick={handleSaveOffice}
            >
              {officeForm.id ? 'Сохранить' : 'Добавить'}
            </button>
          </div>
        </div>
      </div>
    )}

    {showcaseForm && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Товар или услуга витрины"
        onClick={() => setShowcaseForm(null)}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: 460, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
        >
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>🛒 Добавить товар / услугу</h3>
          <div className="form-group">
            <label className="form-label">Название</label>
            <input
              className="form-input"
              value={showcaseForm.title}
              onChange={(e) => setShowcaseForm({ ...showcaseForm, title: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Тип</label>
            <select
              className="form-input"
              value={showcaseForm.type}
              onChange={(e) =>
                setShowcaseForm({ ...showcaseForm, type: e.target.value as 'product' | 'service' })
              }
            >
              <option value="product">Товар</option>
              <option value="service">Услуга</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Описание</label>
            <textarea
              className="form-input form-input--textarea"
              rows={3}
              value={showcaseForm.description}
              onChange={(e) => setShowcaseForm({ ...showcaseForm, description: e.target.value })}
            />
          </div>
          <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn--tertiary" onClick={() => setShowcaseForm(null)}>
              Отмена
            </button>
            <button
              className="btn btn--primary"
              disabled={!showcaseForm.title.trim()}
              onClick={handleSaveShowcase}
            >
              Добавить
            </button>
          </div>
        </div>
      </div>
    )}

    {chatAdminForm && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Назначение админа чата"
        onClick={() => setChatAdminForm(null)}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: 460, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
        >
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>💬 Назначить админа чата</h3>
          <div className="form-group">
            <label className="form-label">Тип чата</label>
            <select
              className="form-input"
              value={chatAdminForm.kind}
              onChange={(e) =>
                setChatAdminForm({ ...chatAdminForm, kind: e.target.value as 'client' | 'employee' })
              }
            >
              <option value="client">Чат клиентов</option>
              <option value="employee">Чат сотрудников</option>
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Целевой чат</label>
            <select
              className="form-input"
              value={chatAdminForm.targetChatId}
              onChange={(e) => setChatAdminForm({ ...chatAdminForm, targetChatId: e.target.value })}
            >
              <option value="">— выберите группу —</option>
              {myGroupsForAdmin.map((g: any) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label className="form-label">Админ (участник этой группы)</label>
            <select
              className="form-input"
              value={chatAdminForm.adminUserId}
              onChange={(e) => setChatAdminForm({ ...chatAdminForm, adminUserId: e.target.value })}
            >
              <option value="">— выберите участника —</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.user.displayName || m.user.username}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn--tertiary" onClick={() => setChatAdminForm(null)}>
              Отмена
            </button>
            <button
              className="btn btn--primary"
              disabled={!chatAdminForm.targetChatId || !chatAdminForm.adminUserId}
              onClick={handleSaveChatAdmin}
            >
              Назначить
            </button>
          </div>
        </div>
      </div>
    )}

    {advertisingForm && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Заказ рекламы"
        onClick={() => setAdvertisingForm(null)}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: 460, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
        >
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>📣 Заказать рекламу</h3>
          <div className="form-group">
            <label className="form-label">Контакт рекламодателя</label>
            <input
              className="form-input"
              placeholder="email или телефон"
              value={advertisingForm.advertiserContact}
              onChange={(e) =>
                setAdvertisingForm({ ...advertisingForm, advertiserContact: e.target.value })
              }
            />
          </div>
          <div className="form-group">
            <label className="form-label">Сообщение</label>
            <textarea
              className="form-input form-input--textarea"
              rows={4}
              value={advertisingForm.message}
              onChange={(e) => setAdvertisingForm({ ...advertisingForm, message: e.target.value })}
            />
          </div>
          <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn--tertiary" onClick={() => setAdvertisingForm(null)}>
              Отмена
            </button>
            <button
              className="btn btn--primary"
              disabled={
                !advertisingForm.advertiserContact.trim() || !advertisingForm.message.trim()
              }
              onClick={handleSaveAdvertising}
            >
              Отправить заказ
            </button>
          </div>
        </div>
      </div>
    )}

    {/* Модалка ответа на PR-заявку СМИ (тик. 1798055800) */}
    {prResponseForm && (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={prResponseForm.action === 'accept' ? 'Ответ на PR-заявку' : 'Отклонить PR-заявку'}
        onClick={() => setPrResponseForm(null)}
        style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: 16,
        }}
      >
        <div
          className="card"
          onClick={(e) => e.stopPropagation()}
          style={{ width: 460, maxWidth: '100%', background: 'var(--bg-secondary)', padding: 24 }}
        >
          <h3 style={{ margin: '0 0 12px', fontSize: 16 }}>
            {prResponseForm.action === 'accept' ? '✉️ Ответ на заявку' : '🚫 Отклонить заявку'}
          </h3>
          <p className="text-sm text-muted mb-4">«{prResponseForm.subject}»</p>
          <div className="form-group">
            <label className="form-label">
              {prResponseForm.action === 'accept' ? 'Текст ответа' : 'Причина отклонения (необязательно)'}
            </label>
            <textarea
              className="form-input form-input--textarea"
              rows={4}
              maxLength={5000}
              value={prResponseForm.text}
              onChange={(e) => setPrResponseForm({ ...prResponseForm, text: e.target.value })}
            />
          </div>
          <div className="flex gap-2" style={{ justifyContent: 'flex-end' }}>
            <button className="btn btn--tertiary" onClick={() => setPrResponseForm(null)}>
              Отмена
            </button>
            <button className="btn btn--primary" onClick={handleRespondPr}>
              {prResponseForm.action === 'accept' ? 'Принять и ответить' : 'Отклонить'}
            </button>
          </div>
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

    {/* Тик. 1798208484 (п.6): модалка приглашений с QR */}
    {inviteModalOpen && (
      <InviteQrModal
        open={inviteModalOpen}
        onClose={() => setInviteModalOpen(false)}
        chat={{ id: chatId!, name: groupName, type: 'group', avatarUrl: groupAvatar }}
        groups={invitableGroups}
        onSaved={(inv) => {
          if (inv?.url) setInviteLink(inv.url);
        }}
      />
    )}
    </>
  );

  // Тик. 1798268485: задан onClose → рендер модалкой (портал в body).
  return onClose ? portal(content) : content;
}

export default GroupSettingsScreen;
