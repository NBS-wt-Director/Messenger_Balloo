// UserCard — карточка пользователя в сайдбаре
// Аватар + имя + статус
//
// Тик. 1797186282: клик по карточке (аватарке/имени) открывает личный профиль.
// Раньше карточка была некликабельной — владелец на приёмке прямо попросил:
// «по левой панельки — аватарка тоже кликабельна. клик по ней открывает
// личный профиль». Сделано кнопкой (доступность: фокус, Enter/Space).

import React from 'react';
import type { AuthUser } from '@/store/authStore';
import { useI18n } from '@/components/providers/I18nProvider';

interface UserCardProps {
  user: AuthUser;
  collapsed?: boolean;
  /** Тик. 1797186282: переход в личный профиль. */
  onClick?: () => void;
}

export function UserCard({ user, collapsed = false, onClick }: UserCardProps) {
  const displayName = user.displayName || user.username || 'User';
  const { t } = useI18n();
  const initials = displayName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <button
      type="button"
      className="sidebar-user-card"
      onClick={onClick}
      title={collapsed ? displayName : undefined}
      aria-label={t('sidebar.userProfile', { name: displayName })}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '12px 16px',
        borderBottom: '1px solid var(--border-color)',
        background: 'none',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        width: '100%',
        flexShrink: 0,
        cursor: onClick ? 'pointer' : 'default',
      }}
    >
      {/* Avatar */}
      <div
        style={{
          position: 'relative',
          width: collapsed ? '36px' : '40px',
          height: collapsed ? '36px' : '40px',
          flexShrink: 0,
        }}
      >
        {user.avatarUrl ? (
          <img
            src={user.avatarUrl}
            alt={displayName}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              clipPath: 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
              border: '2px solid var(--accent)',
              boxSizing: 'border-box',
            }}
          />
        ) : (
          <div
            style={{
              width: '100%',
              height: '100%',
              background: 'var(--accent)',
              clipPath: 'polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              fontWeight: 700,
              fontSize: collapsed ? '14px' : '16px',
              border: '2px solid var(--accent)',
              boxSizing: 'border-box',
            }}
          >
            {initials}
          </div>
        )}
        {/* Online indicator */}
        <div
          style={{
            position: 'absolute',
            bottom: '-1px',
            right: '-1px',
            width: '12px',
            height: '12px',
            background: 'var(--status-online)',
            border: '2px solid var(--bg-primary)',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Name */}
      {!collapsed && (
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: '14px',
              fontWeight: 600,
              color: 'var(--text-primary)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {displayName}
          </div>
          <div
            style={{
              fontSize: '12px',
              color: 'var(--text-muted)',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            @{user.username}
          </div>
        </div>
      )}
    </button>
  );
}
