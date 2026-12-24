// MyGroupsPanel — «Мои группы» во вкладке «Группы» экрана контактов
// (тик. 1797663651 B-2). Макет: mockups/balloo-su/contacts.md —
// «Вкладка «Группы» — обычные группы (private), не СМИ и не каналы».
//
// Решение владельца 23.12.2026 (тик. 1798026591, ответ 13): вкладка показывает
// обычные группы, НЕ СМИ и НЕ каналы. Сервер GET /api/chats отдаёт поле
// groupType ('ordinary' | 'public' | 'media' | 'corporate' | null), поэтому
// фильтр: type === 'group' && groupType !== 'media' (null = обычная группа).
// Каналы (type === 'channel') и лички отсекаются по type.

import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';

interface MyGroup {
  id: string;
  name: string;
  description?: string | null;
  avatarUrl?: string | null;
  memberCount: number;
  unreadCount?: number;
  groupType?: string | null;
}

function getInitials(name: string): string {
  return name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function MyGroupsPanel() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchGroups = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getChats();
      const chats = Array.isArray(data?.chats) ? data.chats : [];
      setGroups(
        chats
          // Решение 13: обычные группы; СМИ (groupType='media') не показываем,
          // groupType=null/'ordinary' — обычная группа, показываем.
          .filter((c: any) => c?.type === 'group' && c?.groupType !== 'media')
          .map((c: any) => ({
            id: c.id,
            name: c.name || 'Без названия',
            description: c.description ?? null,
            avatarUrl: c.avatarUrl ?? null,
            memberCount: Number(c.memberCount ?? 0),
            unreadCount: Number(c.unreadCount ?? c.unread ?? 0),
            groupType: c.groupType ?? null,
          })),
      );
      setError(null);
    } catch {
      setGroups([]);
      setError('Не удалось загрузить группы');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchGroups();
  }, [fetchGroups]);

  if (loading) {
    return <div className="text-center text-secondary py-8">Загрузка...</div>;
  }

  if (error) {
    return (
      <div className="card" style={{ borderColor: 'var(--danger)', padding: '12px' }}>
        <p style={{ color: 'var(--danger)', fontSize: '14px' }}>{error}</p>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="card text-center py-8" style={{ padding: '2rem' }}>
        <p className="text-secondary" style={{ marginBottom: '1rem' }}>
          Вы не состоите в группах
        </p>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => navigate('/group/create')}
        >
          ➕ Создать группу
        </button>
      </div>
    );
  }

  return (
    <div className="list">
      {groups.map((group) => (
        <div
          key={group.id}
          role="button"
          tabIndex={0}
          className="list__item card"
          style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}
          onClick={() => navigate(`/chat/${group.id}`)}
          onKeyDown={(e) => e.key === 'Enter' && navigate(`/chat/${group.id}`)}
        >
          <div className="avatar avatar--md avatar--bordered avatar--ctx-contact">
            <div className="avatar__inner">
              {group.avatarUrl ? (
                <img src={group.avatarUrl} alt={group.name} />
              ) : (
                <span>{getInitials(group.name)}</span>
              )}
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              👥 {group.name}
            </div>
            <div className="text-sm text-secondary">
              {group.memberCount} участн.
              {group.description ? ` · ${group.description}` : ''}
            </div>
          </div>
          {!!group.unreadCount && (
            <span className="chip chip--accent">{group.unreadCount}</span>
          )}
          <span className="text-xs text-muted">Открыть →</span>
        </div>
      ))}
    </div>
  );
}

export default MyGroupsPanel;
