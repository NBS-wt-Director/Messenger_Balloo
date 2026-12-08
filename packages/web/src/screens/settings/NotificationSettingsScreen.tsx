// Notification Settings — детальные настройки уведомлений (MVP0.5)
// Макет: mockups/balloo-su/notification-settings.html
//
// Тик. 1796458062 C:
// - загрузка prefs с сервера, partial-merge при сохранении;
// - mute-список из реальных чатов (➕ / разглушить);
// - вкладки «Звонки» и «Отложенные» скрыты до MVP1.

import { useEffect, useState, Dispatch, SetStateAction } from 'react';
import { api } from '@/services/api';
import { useChatStore, type UserChat } from '@/store/chatStore';

type NotifTab = 'general' | 'chats' | 'groups' | 'channels' | 'mute';

/** Поля, которые хранит сервер в NOTIFICATION_PREF_DEFAULTS (C1). */
const PREF_KEYS = [
  'pushEnabled',
  'showSenderName',
  'showPreview',
  'previewChars',
  'sound',
  'vibration',
  'groupMentionsOnly',
] as const;

export default function NotificationSettingsScreen() {
  const [activeTab, setActiveTab] = useState<NotifTab>('general');
  const [prefs, setPrefs] = useState({
    pushEnabled: true,
    showSenderName: true,
    showPreview: true,
    previewChars: 20,
    sound: 'standard1',
    vibration: 'weak',
    groupMentionsOnly: false,
  });
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  // Загрузка prefs с сервера при монтировании
  useEffect(() => {
    api
      .getNotificationPrefs()
      .then((res) => {
        if (res.prefs) {
          setPrefs((prev) => {
            const next = { ...prev };
            for (const k of PREF_KEYS) {
              if (res.prefs![k] !== undefined) (next as any)[k] = res.prefs![k];
            }
            return next;
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  // Вкладки: DND и звонки — до MVP1 (C2)
  const tabs: { key: NotifTab; label: string; icon: string }[] = [
    { key: 'general', label: 'Общие', icon: '🔔' },
    { key: 'chats', label: 'Чаты', icon: '💬' },
    { key: 'groups', label: 'Группы', icon: '👥' },
    { key: 'channels', label: 'Каналы', icon: '📢' },
    { key: 'mute', label: 'Mute-список', icon: '🔕' },
  ];

  const handleSave = async () => {
    try {
      setSaving(true);
      // Partial-merge в серверный endpoint (C1)
      const patch: Record<string, unknown> = {};
      for (const k of PREF_KEYS) {
        patch[k] = prefs[k];
      }
      await api.updateNotificationPrefs(patch);
      // legacy: обновить enabled для колокольчика в подвале (тикет 1795677854)
      await api.updateNotificationSettings({ enabled: prefs.pushEnabled });
    } catch {
      // error toast
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
      {/* Sidebar */}
      <aside
        style={{
          width: 260,
          background: 'var(--bg-secondary)',
          borderRight: '1px solid var(--border-color)',
          overflowY: 'auto',
          flexShrink: 0,
        }}
      >
        <div style={{ padding: '16px 8px' }}>
          {tabs.map((tab) => (
            <div
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '10px 12px',
                margin: '2px 0',
                borderRadius: 6,
                cursor: 'pointer',
                fontSize: 14,
                fontWeight: 500,
                color: activeTab === tab.key ? 'var(--accent)' : 'var(--text-secondary)',
                background: activeTab === tab.key ? 'rgba(45,184,77,0.1)' : 'transparent',
                transition: 'all 0.15s',
              }}
            >
              <span style={{ fontSize: 18 }}>{tab.icon}</span>
              <span>{tab.label}</span>
            </div>
          ))}
        </div>
      </aside>

      {/* Content */}
      <main style={{ flex: 1, overflowY: 'auto', padding: 24 }}>
        <div style={{ maxWidth: 720 }}>
          {activeTab === 'general' && (
            <GeneralTab
              prefs={prefs}
              setPrefs={setPrefs as any}
              loading={loading}
            />
          )}
          {activeTab === 'chats' && (
            <ChatsTab prefs={prefs} setPrefs={setPrefs as any} />
          )}
          {activeTab === 'groups' && (
            <GroupsTab prefs={prefs} setPrefs={setPrefs as any} />
          )}
          {activeTab === 'channels' && (
            <ChannelsTab prefs={prefs} setPrefs={setPrefs as any} />
          )}
          {activeTab === 'mute' && <MuteTab />}
        </div>

        {/* Save button */}
        <div style={{ marginTop: 24, display: 'flex', gap: 12 }}>
          <button
            className="btn btn--primary"
            onClick={handleSave}
            disabled={saving || loading}
            style={{ minWidth: 160 }}
          >
            {saving ? 'Сохранение...' : '💾 Сохранить'}
          </button>
        </div>
      </main>
    </div>
  );
}

// ============================================================
// Вкладки (сохраняем UI, скрываем DND/звонки)
// ============================================================

function GeneralTab({
  prefs,
  setPrefs,
  loading,
}: {
  prefs: Record<string, unknown>;
  setPrefs: Dispatch<SetStateAction<Record<string, unknown>>>;
  loading: boolean;
}) {
  const u = (key: string, value: unknown) => setPrefs((prev) => ({ ...prev, [key]: value }));

  if (loading) {
    return <div className="text-sm text-muted" style={{ padding: 16 }}>Загрузка настроек…</div>;
  }

  return (
    <>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>🔔 Уведомления</h1>

      {/* Push notifications */}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 className="card__title" style={{ marginBottom: 16 }}>Push-уведомления</h3>

        <SettingRow>
          <span className="flex-1">Включить push-уведомления</span>
          <Switch
            checked={Boolean(prefs.pushEnabled)}
            onChange={(e) => u('pushEnabled', e.target.checked)}
          />
        </SettingRow>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Превью текста</span>
          <select
            value={Number(prefs.previewChars) || 20}
            onChange={(e) => u('previewChars', Number(e.target.value))}
            className="form-select"
            style={{ width: 'auto' }}
          >
            <option value={20}>20 символов</option>
            <option value={50}>50 символов</option>
            <option value={100}>100 символов</option>
            <option value={0}>Скрыть текст</option>
          </select>
        </div>

        <SettingRow>
          <span className="flex-1">Показывать имя отправителя</span>
          <Switch
            checked={Boolean(prefs.showSenderName)}
            onChange={(e) => u('showSenderName', e.target.checked)}
          />
        </SettingRow>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Звук уведомлений</span>
          <select
            value={String(prefs.sound) || 'standard1'}
            onChange={(e) => u('sound', e.target.value)}
            className="form-select"
            style={{ width: 'auto' }}
          >
            <option value="standard1">Стандартный 1</option>
            <option value="standard2">Стандартный 2</option>
            <option value="standard3">Стандартный 3</option>
            <option value="custom">Свой звук...</option>
            <option value="none">Без звука</option>
          </select>
        </div>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Вибрация</span>
          <select
            value={String(prefs.vibration) || 'weak'}
            onChange={(e) => u('vibration', e.target.value)}
            className="form-select"
            style={{ width: 'auto' }}
          >
            <option value="weak">Слабая</option>
            <option value="medium">Средняя</option>
            <option value="strong">Сильная</option>
            <option value="none">Без вибрации</option>
          </select>
        </div>
      </div>

      {/* Grouping */}
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 className="card__title" style={{ marginBottom: 16 }}>Группировка уведомлений</h3>

        <SettingRow>
          <span className="flex-1">Группировать по чатам</span>
          <Switch checked={true} onChange={() => {}} />
        </SettingRow>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Макс. сообщений в группе</span>
          <select className="form-select" style={{ width: 'auto' }} defaultValue={5}>
            <option value={3}>3</option>
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={20}>20</option>
          </select>
        </div>
      </div>

      {/* DND — скрыт до MVP1 */}
      {/* <div className="card" style={{ marginBottom: 16 }}> */}
      {/*   <h3 className="card__title" style={{ marginBottom: 16 }}>Не беспокоить (DND)</h3> */}
      {/*   ... (код сохранён, но закомментирован) */}
      {/* </div> */}

      {/* Calls — скрыт до MVP1 */}
      {/* <div className="card"> */}
      {/*   <h3 className="card__title" style={{ marginBottom: 16 }}>Звонки</h3> */}
      {/* </div> */}
    </>
  );
}

function ChatsTab({
  prefs,
  setPrefs,
}: {
  prefs: Record<string, unknown>;
  setPrefs: (p: Record<string, unknown>) => void;
}) {
  return (
    <>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>💬 Уведомления чатов</h1>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 className="card__title" style={{ marginBottom: 16 }}>По умолчанию для всех чатов</h3>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Звук</span>
          <Switch checked={true} onChange={() => {}} />
        </div>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Вибрация</span>
          <Switch checked={true} onChange={() => {}} />
        </div>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Превью</span>
          <select className="form-select" style={{ width: 'auto' }} defaultValue="20">
            <option value="20">20 символов</option>
            <option value="hidden">Скрыть текст</option>
          </select>
        </div>
      </div>

      <div className="card">
        <h3 className="card__title" style={{ marginBottom: 16 }}>Индивидуальные настройки</h3>
        <p className="text-sm text-secondary">Функция появится в MVP1.</p>
      </div>
    </>
  );
}

function GroupsTab({
  prefs,
  setPrefs,
}: {
  prefs: Record<string, unknown>;
  setPrefs: Dispatch<SetStateAction<Record<string, unknown>>>;
}) {
  return (
    <>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>👥 Уведомления групп</h1>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 className="card__title" style={{ marginBottom: 16 }}>Поведение по умолчанию</h3>

        <SettingRow>
          <span className="flex-1">Тихие уведомления (без звука)</span>
          <Switch checked={false} onChange={() => {}} />
        </SettingRow>

        <SettingRow>
          <span className="flex-1">Только @упоминания</span>
          <Switch
            checked={Boolean(prefs.groupMentionsOnly)}
            onChange={(e) => setPrefs((prev) => ({ ...prev, groupMentionsOnly: e.target.checked }))}
          />
        </SettingRow>
      </div>
    </>
  );
}

function ChannelsTab({
  prefs,
  setPrefs,
}: {
  prefs: Record<string, unknown>;
  setPrefs: (p: Record<string, unknown>) => void;
}) {
  return (
    <>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>📢 Уведомления каналов</h1>

      <div className="card">
        <h3 className="card__title" style={{ marginBottom: 16 }}>По умолчанию</h3>

        <SettingRow>
          <span className="flex-1">Звук при новом посте</span>
          <Switch checked={true} onChange={() => {}} />
        </SettingRow>

        <SettingRow>
          <span className="flex-1">Push-уведомление</span>
          <Switch checked={true} onChange={() => {}} />
        </SettingRow>

        <div style={{ padding: '8px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="flex-1">Превью текста</span>
          <select className="form-select" style={{ width: 'auto' }} defaultValue="50">
            <option value="50">50 символов</option>
            <option value="100">100 символов</option>
            <option value="hidden">Скрыть текст</option>
          </select>
        </div>
      </div>
    </>
  );
}

// ============================================================
// Mute-список (C3): реальные замьюченные чаты, ➕, разглушить
// ============================================================

function MuteTab() {
  const [chats, setChats] = useState<UserChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerChats, setPickerChats] = useState<UserChat[]>([]);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerSelected, setPickerSelected] = useState<Set<string>>(new Set());

  // Загрузка всех чатов (чтобы знать muted)
  useEffect(() => {
    api.getChats().then((res) => {
      setChats(res.chats.filter((c: any) => c.muted) as UserChat[]);
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });
  }, []);

  // Открыть picker: показать все НЕ-muted чаты
  const openPicker = () => {
    api.getChats().then((res) => {
      setPickerChats(res.chats.filter((c: any) => !c.muted) as UserChat[]);
      setPickerSearch('');
      setPickerSelected(new Set());
      setPickerOpen(true);
    }).catch(() => {});
  };

  const togglePicker = (chatId: string) => {
    setPickerSelected((prev) => {
      const next = new Set(prev);
      if (next.has(chatId)) next.delete(chatId);
      else next.add(chatId);
      return next;
    });
  };

  const muteSelected = async () => {
    for (const chatId of pickerSelected) {
      try {
        await api.setChatMuted(chatId, true);
      } catch {
        // ignore individual failures
      }
    }
    setPickerOpen(false);
    // Перезагрузить muted-чаты
    api.getChats().then((res) => {
      setChats(res.chats.filter((c: any) => c.muted) as UserChat[]);
    }).catch(() => {});
  };

  const unmute = async (chatId: string) => {
    try {
      await api.setChatMuted(chatId, false);
    } catch {
      // ignore
    }
    // Обновить локально: обновить чат в списке и в чат-сторах
    setChats((prev) => prev.filter((c) => c.id !== chatId));
    useChatStore.getState().updateChat(chatId, { muted: false });
  };

  const filteredPicker = pickerChats.filter(
    (c) => !pickerSearch || chatTitle(c).toLowerCase().includes(pickerSearch.toLowerCase()),
  );

  if (loading) {
    return <div className="text-sm text-muted" style={{ padding: 16 }}>Загрузка…</div>;
  }

  return (
    <>
      <h1 style={{ fontSize: 24, fontWeight: 700, marginBottom: 24 }}>🔕 Mute-список</h1>

      <div className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <h3 className="card__title" style={{ marginBottom: 0 }}>
            Заглушённые чаты ({chats.length})
          </h3>
          <button className="btn btn--primary btn--sm" onClick={openPicker}>
            ➕ Добавить
          </button>
        </div>

        {chats.length === 0 && (
          <p className="text-sm text-secondary" style={{ padding: '12px 0' }}>
            Нет заглушённых чатов. Нажмите «Добавить», чтобы выбрать чат.
          </p>
        )}

        {chats.map((c) => (
          <MutedChatItem
            key={c.id}
            avatar={c.peer ? c.peer.displayName || c.name || '' : c.name || ''}
            initials={c.peer ? c.peer.displayName || c.name || '' : c.name || ''}
            name={c.peer?.displayName || c.name || 'Без названия'}
            subtitle={c.peer?.username ? `@${c.peer.username}` : c.type === 'channel' ? 'Канал' : 'Группа'}
            onUnmute={() => unmute(c.id)}
          />
        ))}
      </div>

      {/* Picker modal */}
      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Добавить в mute-список"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 16,
          }}
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 440,
              maxWidth: '100%',
              maxHeight: '80vh',
              display: 'flex',
              flexDirection: 'column',
              background: 'var(--bg-secondary)',
              padding: 0,
            }}
          >
            <div style={{ padding: '16px 16px 8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <h2 style={{ fontSize: 17, fontWeight: 600, margin: 0 }}>Добавить в mute-список</h2>
                <button
                  className="btn btn--secondary btn--sm"
                  onClick={() => setPickerOpen(false)}
                  aria-label="Закрыть"
                  style={{ minWidth: 28, padding: '2px 8px' }}
                >
                  ✕
                </button>
              </div>
              <input
                className="form-input"
                placeholder="Поиск по чатам…"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                autoFocus
                style={{ width: '100%', marginTop: 12, padding: '8px 12px', background: 'var(--bg-tertiary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
              />
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '4px 8px' }}>
              {filteredPicker.map((chat) => {
                const checked = pickerSelected.has(chat.id);
                const title = chatTitle(chat);
                return (
                  <label
                    key={chat.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '8px 8px',
                      borderRadius: 6,
                      cursor: 'pointer',
                      background: checked ? 'rgba(45,184,77,0.1)' : 'transparent',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePicker(chat.id)}
                      style={{ width: 16, height: 16, flexShrink: 0 }}
                    />
                    <span
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: 'var(--bg-tertiary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 13,
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      {chatInitials(title)}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span
                        style={{
                          display: 'block',
                          fontSize: 14,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {title}
                      </span>
                      {chat.peer && (
                        <span className="text-xs text-muted">
                          {chat.peer.username ? `@${chat.peer.username}` : 'личный чат'}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            <div
              style={{
                display: 'flex',
                gap: 8,
                justifyContent: 'flex-end',
                padding: 12,
                borderTop: '1px solid var(--border-color)',
              }}
            >
              <button className="btn btn--secondary btn--sm" onClick={() => setPickerOpen(false)}>
                Отмена
              </button>
              <button
                className="btn btn--primary btn--sm"
                onClick={muteSelected}
                disabled={pickerSelected.size === 0}
              >
                Добавить ({pickerSelected.size})
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================
// Вспомогательные функции и компоненты
// ============================================================

function chatTitle(chat: UserChat): string {
  return chat.peer?.displayName || chat.name || 'Без названия';
}

function chatInitials(title: string): string {
  return title
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

function MutedChatItem({
  avatar,
  initials,
  name,
  subtitle,
  onUnmute,
}: {
  avatar: string;
  initials: string;
  name: string;
  subtitle: string;
  onUnmute: () => void;
}) {
  return (
    <div
      style={{
        padding: '12px 0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '1px solid var(--border-color)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div
          className="avatar avatar--sm avatar--bordered"
          style={{
            background: 'var(--bg-tertiary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 13,
            fontWeight: 600,
            flexShrink: 0,
          }}
        >
          <span>{initials.split(' ').map((w) => w[0] || '').join('').slice(0, 2).toUpperCase()}</span>
        </div>
        <div>
          <div className="text-sm font-bold">{name}</div>
          <div className="text-xs text-muted">{subtitle}</div>
        </div>
      </div>
      <button className="btn btn--secondary btn--sm" onClick={onUnmute}>
        Разглушить
      </button>
    </div>
  );
}

function SettingRow({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        padding: '8px 0',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        borderBottom: '1px solid var(--border-color)',
      }}
    >
      {children}
    </div>
  );
}

function Switch({ checked, onChange }: { checked: boolean; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) {
  return (
    <label className="switch">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className="switch__slider" />
    </label>
  );
}
