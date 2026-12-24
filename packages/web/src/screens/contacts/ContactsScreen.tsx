// Contacts Screen — список контактов, поиск, блокировка
// Макет: mockups/balloo-su/contacts.html

import { useState, useEffect, useCallback } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { usePresenceStore, seedPresenceFromRest } from '@/store/presenceStore';
import { ContactGroupsPanel } from './ContactGroupsScreen';
import { ContactDetailsCard } from './ContactDetailsCard';
import { MyGroupsPanel } from './MyGroupsPanel';

interface Contact {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  status: string;
  lastSeen?: string;
  mutualChats?: number;
  /** Тикет 1795560001: реальный online из roomManager. */
  online?: boolean;
}

export default function ContactsScreen() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'contacts' | 'groups' | 'blocked'>('contacts');
  const [blockedUsers, setBlockedUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Тик. 1797663651 B-9: раскрытая (полная) карточка контакта.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // Тик. 1797663651 B-9: в списке результатов поиска пользователь может не
  // состоять в контактах — кнопка «в контакты» должна быть «Добавить».
  const [searchResults, setSearchResults] = useState(false);

  // Тикет 1795560001: presence из presenceStore (WS) либо из REST-ответа (поле online).
  // Раньше сравнивали contact.status === 'online', но сервер отдаёт lifecycle-enum
  // (active/banned/...), поэтому сравнение всегда было false.
  const presenceByUser = usePresenceStore((s) => s.byUser);
  const isContactOnline = (c: Contact): boolean => {
    const ws = presenceByUser[c.id];
    if (ws !== undefined) return ws === 'online' || ws === 'away';
    return c.online === true;
  };

  const fetchContacts = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getContacts();
      setContacts(data || []);
      setSearchResults(false);
      // Тикет 1795560001: засеиваем presence из REST-ответа,
      // пока WS-события не пришли.
      seedPresenceFromRest(data || []);
    } catch (err) {
      setError('Не удалось загрузить контакты');
      setContacts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchBlocked = useCallback(async () => {
    try {
      const data = await api.getBlockedUsers();
      setBlockedUsers(data?.blocked ?? []);
    } catch {
      setBlockedUsers([]);
    }
  }, []);

  useEffect(() => {
    fetchContacts();
    fetchBlocked();
  }, [fetchContacts, fetchBlocked]);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.length < 2) {
      fetchContacts();
      return;
    }
    try {
      // Сервер отдаёт { profiles, pagination } (userService.searchUsers),
      // а не массив — раньше сюда попадал объект и .filter падал.
      const results: any = await api.searchUsers(query);
      const list: any[] = Array.isArray(results) ? results : results?.profiles ?? [];
      setContacts(list);
      setSearchResults(true);
    } catch {
      // fallback
    }
  };

  const handleAddContact = async (userId: string) => {
    try {
      await api.addContact(userId);
      await fetchContacts();
    } catch {
      setError('Не удалось добавить контакт');
    }
  };

  const handleRemoveContact = async (userId: string) => {
    try {
      await api.removeContact(userId);
      setContacts(prev => prev.filter(c => c.id !== userId));
    } catch {
      setError('Не удалось удалить контакт');
    }
  };

  const handleBlock = async (userId: string) => {
    try {
      await api.blockUser(userId);
      await fetchBlocked();
    } catch {
      setError('Не удалось заблокировать');
    }
  };

  const handleUnblock = async (userId: string) => {
    try {
      await api.unblockUser(userId);
      setBlockedUsers(prev => prev.filter(u => u.id !== userId));
    } catch {
      setError('Не удалось разблокировать');
    }
  };

  // Тик. 1796458062 F2: «Добавить в группу контактов» из карточки контакта.
  // Группы тянутся один раз при первом открытии пикера.
  const [groupPickerFor, setGroupPickerFor] = useState<Contact | null>(null);
  const [contactGroups, setContactGroups] = useState<any[]>([]);
  const [groupFeedback, setGroupFeedback] = useState('');

  const openGroupPicker = async (contact: Contact) => {
    setGroupPickerFor(contact);
    setGroupFeedback('');
    try {
      setContactGroups((await api.getContactGroups()) || []);
    } catch {
      setContactGroups([]);
    }
  };

  const addToGroup = async (groupId: string) => {
    if (!groupPickerFor) return;
    try {
      await api.addMemberToGroup(groupId, groupPickerFor.id);
      setGroupFeedback('Добавлено');
    } catch {
      setGroupFeedback('Не удалось добавить');
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  const filteredContacts = contacts.filter(c =>
    c.displayName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.username?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="page-container">
      <h1 className="page-title" style={{ marginBottom: '1rem' }}>Контакты</h1>

      {/* Tabs */}
      <div className="flex gap-2 mb-4" style={{ gap: '8px', marginBottom: '1rem', display: 'flex' }}>
        <button
          className={`btn btn--sm ${activeTab === 'contacts' ? 'btn--primary' : 'btn--tertiary'}`}
          onClick={() => setActiveTab('contacts')}
        >
          Контакты
        </button>
        <button
          className={`btn btn--sm ${activeTab === 'groups' ? 'btn--primary' : 'btn--tertiary'}`}
          onClick={() => setActiveTab('groups')}
        >
          👥 Группы
        </button>
        <button
          className={`btn btn--sm ${activeTab === 'blocked' ? 'btn--primary' : 'btn--tertiary'}`}
          onClick={() => setActiveTab('blocked')}
        >
          🚫 Чёрный список
        </button>
      </div>

      {error && (
        <div className="card mb-4" style={{ borderColor: 'var(--danger)', padding: '12px' }}>
          <p style={{ color: 'var(--danger)', fontSize: '14px' }}>{error}</p>
        </div>
      )}

      {/* Search */}
      {activeTab === 'contacts' && (
        <div style={{ marginBottom: '1rem' }}>
          <input
            type="text"
            className="form-input"
            placeholder="🔍 Поиск контактов..."
            value={searchQuery}
            onChange={e => handleSearch(e.target.value)}
          />
        </div>
      )}

      {/* Contacts tab */}
      {activeTab === 'contacts' && (
        <>
          {loading ? (
            <div className="text-center text-secondary py-8">Загрузка...</div>
          ) : filteredContacts.length === 0 ? (
            <div className="card text-center py-8" style={{ padding: '2rem' }}>
              <p className="text-secondary" style={{ marginBottom: '1rem' }}>
                {searchQuery ? 'Ничего не найдено' : 'Нет контактов'}
              </p>
              <p className="text-muted text-sm">
                Пригласите друзей в Balloo, чтобы добавить их в контакты
              </p>
            </div>
          ) : (
            <div>
              <p className="page-subtitle" style={{ marginBottom: '0.75rem' }}>
                {filteredContacts.length} контактов
              </p>
              <div className="list">
                {filteredContacts.map(contact => {
                  // Тик. 1797663651 B-9: клик по короткой карточке раскрывает
                  // полную (ContactDetailsCard) вместо строки списка.
                  if (expandedId === contact.id) {
                    return (
                      <ContactDetailsCard
                        key={contact.id}
                        contact={contact}
                        online={isContactOnline(contact)}
                        isContact={!searchResults}
                        isBlocked={blockedUsers.some((u: any) => u.id === contact.id)}
                        onCollapse={() => setExpandedId(null)}
                        onContactsChanged={fetchContacts}
                        onBlockedChanged={fetchBlocked}
                      />
                    );
                  }
                  return (
                  <div
                    key={contact.id}
                    className="card mb-3"
                    style={{
                      padding: '12px 16px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                    }}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label={`Открыть карточку: ${contact.displayName || contact.username}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '12px',
                        flex: 1,
                        minWidth: 0,
                        cursor: 'pointer',
                      }}
                      onClick={() => setExpandedId(contact.id)}
                      onKeyDown={(e) => e.key === 'Enter' && setExpandedId(contact.id)}
                    >
                      <div
                        className={`avatar avatar--md avatar--bordered avatar--status-${
                          isContactOnline(contact) ? 'online' : 'offline'
                        } avatar--ctx-contact`}
                      >
                        <div className="avatar__inner">
                          {contact.avatarUrl ? (
                            <img src={contact.avatarUrl} alt={contact.displayName || contact.username} />
                          ) : (
                            <span>{getInitials(contact.displayName || contact.username)}</span>
                          )}
                        </div>
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {contact.displayName || contact.username}
                        </div>
                        <div className="text-sm text-secondary">
                          {isContactOnline(contact)
                            ? 'в сети'
                            : contact.lastSeen
                            ? `был ${contact.lastSeen}`
                            : 'не в сети'}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2" style={{ display: 'flex', gap: '8px' }}>
                      <button
                        className="btn btn--secondary btn--sm"
                        onClick={() => (window.location.hash = `#/chat?userId=${contact.id}`)}
                        title="Написать"
                      >
                        💬
                      </button>
                      <button
                        className="btn btn--secondary btn--sm"
                        onClick={() => openGroupPicker(contact)}
                        title="Добавить в группу контактов"
                      >
                        👥
                      </button>
                      <button
                        className="btn btn--secondary btn--sm"
                        onClick={() => handleBlock(contact.id)}
                        title="Заблокировать"
                      >
                        🚫
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          <button
            className="btn btn--primary btn--block"
            style={{ marginTop: '1rem' }}
            onClick={() => (window.location.hash = '#/invites')}
          >
            📨 Пригласить друга
          </button>
        </>
      )}

      {/* Тик. 1797663651 B-2: «Мои группы» — реальные группы, в которых состоит
           пользователь (GET /api/chats, type=group), с переходом в группу.
           Решение владельца 23.12.2026 (тик. 1798026591, ответ 13): вкладка
           показывает обычные группы — не СМИ и не каналы. */}
      {activeTab === 'groups' && (
        <>
          <p className="page-subtitle" style={{ marginBottom: '0.75rem' }}>
            Обычные группы, в которых вы состоите (СМИ и каналы не показываются)
          </p>
          <MyGroupsPanel />
          <h2 className="card__title" style={{ marginTop: '1.5rem', marginBottom: '0.75rem' }}>
            👥 Группы контактов
          </h2>
          {/* Группы контактов (тик. 1796458062 F1, решение Q12): та же панель,
              что на роуте /contact-groups, — реальные данные, без заглушки. */}
          <ContactGroupsPanel embedded />
        </>
      )}

      {/* Blocked tab */}
      {activeTab === 'blocked' && (
        <>
          {blockedUsers.length === 0 ? (
            <div className="card text-center py-8" style={{ padding: '2rem' }}>
              <p className="text-secondary">Нет заблокированных пользователей</p>
            </div>
          ) : (
            <div className="list">
              {blockedUsers.map((user: any) => (
                <div
                  key={user.id}
                  className="card mb-3"
                  style={{
                    padding: '12px 16px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <div className="avatar avatar--sm avatar--bordered avatar--status-offline avatar--ctx-blocked">
                    <div className="avatar__inner">
                      {user.avatarUrl ? (
                        <img src={user.avatarUrl} alt={user.displayName || user.username || '??'} />
                      ) : (
                        <span>{getInitials(user.displayName || user.username || '??')}</span>
                      )}
                    </div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ color: 'var(--text-muted)', fontSize: '14px' }}>
                      {user.displayName || user.username || 'Заблокированный пользователь'}
                    </div>
                    {user.reason && (
                      <div className="text-xs text-muted">Причина: {user.reason}</div>
                    )}
                  </div>
                  <button
                    className="btn btn--tertiary btn--sm"
                    onClick={() => handleUnblock(user.id)}
                  >
                    Разблокировать
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Тик. 1796458062 F2: выбор группы контактов для добавления */}
      {groupPickerFor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Добавить в группу контактов"
          className="modal-overlay"
          onClick={() => setGroupPickerFor(null)}
        >
          <div className="modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal__header">
              <span className="modal__title">
                👥 В группу: {groupPickerFor.displayName || groupPickerFor.username}
              </span>
              <span className="modal__close" onClick={() => setGroupPickerFor(null)}>✕</span>
            </div>
            <div className="modal__body">
              {contactGroups.length === 0 ? (
                <p className="text-sm text-secondary">
                  Групп контактов пока нет — создайте их во вкладке «Группы».
                </p>
              ) : (
                contactGroups.map((g: any) => (
                  <div
                    key={g.id}
                    role="button"
                    tabIndex={0}
                    className="list__item"
                    style={{ border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '8px 0' }}
                    onClick={() => addToGroup(g.id)}
                    onKeyDown={(e) => e.key === 'Enter' && addToGroup(g.id)}
                  >
                    <span style={{ flex: 1 }}>
                      {g.emoji} {g.name}
                    </span>
                    <span className="text-xs text-muted">{g.memberCount} уч.</span>
                  </div>
                ))
              )}
              {groupFeedback && (
                <p className="text-sm" style={{ color: 'var(--accent)', marginTop: 8 }}>
                  {groupFeedback}
                </p>
              )}
            </div>
            <div className="modal__footer">
              <button className="btn btn--tertiary" onClick={() => setGroupPickerFor(null)}>
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}