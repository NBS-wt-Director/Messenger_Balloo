// AdminLayout — лейаут админ-панели
// Sidebar + breadcrumbs + user info + outlet
// P35: единая шапка (@balloo/ui) — Topbar с лого-меню и breadcrumb в title

import { useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useSessionStore } from '../sessionStore';
import { clearAuthCookies } from '@/services/api';
import { AppTopbar } from '@/components/chrome/AppTopbar';
import { AppFooter } from '@/components/chrome/AppFooter';

/**
 * Пункты меню сайдбара (тик. 1797603517 — группировка по блокам
 * «Пользователи / Клиент / Контент / Система»; тик. 1797603519 — моки скрыты).
 *
 * `hidden: true` — экран на моках/без API: маршрут остаётся достижимым по
 * URL, но из меню не рекламируется (ответ 20 «моки — позже»).
 */
interface NavItem {
  path: string;
  label: string;
  icon: string;
  exact?: boolean;
  hidden?: boolean;
  /** Тик. 1797603518: пункт виден только суперадминистратору. */
  superadminOnly?: boolean;
}

const DASHBOARD_ITEM: NavItem = { path: '/', label: 'Дашборд', icon: '📊', exact: true };

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: 'Пользователи',
    items: [
      { path: '/users', label: 'Пользователи', icon: '👤' },
      // Тик. 1795888510: заявки в команду — сразу после пользователей
      { path: '/team-applications', label: 'Заявки в команду', icon: '📨' },
      { path: '/reports', label: 'Жалобы', icon: '🚩' },
      { path: '/bans', label: 'Баны', icon: '🔨' },
      { path: '/support', label: 'Поддержка', icon: '🛠️' },
      // Отчёты «Сообщить о баге» (тик. 1796805236)
      { path: '/bug-reports', label: 'Баги', icon: '🐞' },
    ],
  },
  {
    title: 'Клиент',
    items: [
      { path: '/versions', label: 'Версии', icon: '📜' },
      { path: '/features', label: 'Фичи (модерация)', icon: '💡' },
      { path: '/donations', label: 'Донаты', icon: '💚' },
      { path: '/announcements', label: 'Объявления', icon: '📢' },
      { path: '/downloads', label: 'Файлы', icon: '📁' },
      { path: '/texts', label: 'Тексты', icon: '📝' },
      { path: '/groups', label: 'Группы', icon: '👥', hidden: true },
      { path: '/bots', label: 'Боты', icon: '🤖', hidden: true },
      { path: '/files-stats', label: 'Файлы (стат)', icon: '📁', hidden: true },
    ],
  },
  {
    title: 'Контент',
    items: [
      { path: '/departments', label: 'Отделы', icon: '🏢' },
      { path: '/employees', label: 'Сотрудники', icon: '👤' },
      { path: '/vacancies', label: 'Вакансии', icon: '💼' },
      { path: '/blog/queue', label: 'Блог: Очередь', icon: '📝', hidden: true },
      { path: '/blog/channels', label: 'Блог: Каналы', icon: '📡', hidden: true },
      { path: '/blog/categories', label: 'Блог: Категории', icon: '🏷️', hidden: true },
    ],
  },
  {
    title: 'Система',
    items: [
      { path: '/feature-flags', label: 'Feature Flags', icon: '🎛️' },
      { path: '/audit-logs', label: 'Логи действий', icon: '📋' },
      // Тик. 1797603515: чаты и сообщения (права chats.read / chats.moderate).
      // Порядок разделов — ответ 19: чаты → истории → звонки → платежи →
      // приглашения → устройства → уведомления (тик. 1797603520).
      { path: '/chats', label: 'Чаты и сообщения', icon: '💬' },
      { path: '/stories', label: 'Истории', icon: '🖼' },
      // Тик. 1797603516: звонки (право calls.read).
      { path: '/calls', label: 'Звонки', icon: '📞' },
      // Тик. 1797603520: платежи и баллы (payments.read), приглашения
      // (invites.read), устройства (devices.read), уведомления (settings.manage).
      { path: '/payments', label: 'Платежи и баллы', icon: '💳' },
      { path: '/invites', label: 'Приглашения', icon: '🔗' },
      { path: '/devices', label: 'Устройства', icon: '📱' },
      { path: '/notifications', label: 'Уведомления', icon: '🔔' },
      // Тик. 1797324754: реакции и права администраторов узла «Админ»
      { path: '/reactions', label: 'Реакции', icon: '😊' },
      { path: '/admin-permissions', label: 'Права админов', icon: '🔑' },
      { path: '/system-settings', label: 'Настройки системы', icon: '⚙️' },
      // Тик. 1797603518: «Метрики» — реальный экран (GET /api/admin/metrics +
      // плитки Prometheus/Grafana); ранее скрыт как мок. Только superadmin.
      { path: '/analytics', label: 'Метрики', icon: '📈', superadminOnly: true },
      { path: '/service-status', label: 'Статус сервиса', icon: '🚦', hidden: true },
    ],
  },
];

// Breadcrumb mapping
const BREADCRUMBS: Record<string, string> = {
  '/': 'Дашборд',
  '/users': 'Пользователи',
  '/team-applications': 'Заявки в команду',
  '/reports': 'Жалобы',
  '/support': 'Поддержка',
  '/bug-reports': 'Баги',
  '/bans': 'Баны и обжалования',
  '/analytics': 'Метрики',
  '/feature-flags': 'Feature Flags',
  '/announcements': 'Объявления',
  '/downloads': 'Файлы',
  '/texts': 'Тексты',
  '/departments': 'Отделы',
  '/employees': 'Сотрудники',
  '/vacancies': 'Вакансии',
  '/versions': 'Версии',
  '/features': 'Фичи (модерация)',
  '/donations': 'Донаты',
  '/blog/queue': 'Блог: Очередь',
  '/blog/channels': 'Блог: Каналы',
  '/blog/categories': 'Блог: Категории',
  '/bots': 'Боты',
  '/groups': 'Группы',
  '/files-stats': 'Файлы (статистика)',
  '/service-status': 'Статус сервиса',
  '/audit-logs': 'Логи действий',
  '/calls': 'Звонки',
  '/chats': 'Чаты и сообщения',
  // Тик. 1797603520: разделы по порядку ответа 19
  '/stories': 'Истории',
  '/payments': 'Платежи и баллы',
  '/invites': 'Приглашения',
  '/devices': 'Устройства',
  '/notifications': 'Уведомления',
  '/reactions': 'Реакции',
  '/admin-permissions': 'Права администраторов',
  '/system-settings': 'Настройки системы',
  '/install': 'Установка',
};

export function AdminLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useSessionStore((s) => s.user);
  const clearSession = useSessionStore((s) => s.logout);
  // Тик. 1797841100: перечитать /api/users/me без выхода из аккаунта — снимает
  // класс «роль/права выдали, а панель видит старую сессию до перезагрузки».
  const loadSession = useSessionStore((s) => s.loadSession);
  const sessionStatus = useSessionStore((s) => s.status);

  // Доступ проверяет AdminGuard (обёртка в App.tsx). Дублировать проверку
  // здесь не нужно: прежний navigate('/login') вёл на несуществующий маршрут
  // и давал 404 (тикет 1793259599).

  const currentPath = location.pathname;

  // Determine breadcrumb — handle dynamic routes
  let breadcrumb = BREADCRUMBS[currentPath] || 'Админ-панель';
  if (currentPath.match(/^\/users\/[^/]+$/)) {
    breadcrumb = 'Профиль пользователя';
  }

  // Determine if a nav item is active
  const isActive = (item: NavItem) => {
    if (item.exact) {
      return currentPath === item.path;
    }
    return currentPath.startsWith(item.path);
  };

  // Тик. 1797603517: блоки меню сворачиваются; по умолчанию — развёрнуты.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const toggleGroup = (title: string) =>
    setCollapsed((prev) => ({ ...prev, [title]: !prev[title] }));

  const renderNavItem = (item: NavItem) => {
    const active = isActive(item);
    return (
      <button
        key={item.path}
        data-testid={`nav-item-${item.path}`}
        onClick={() => navigate(item.path)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          padding: '10px 20px',
          border: 'none',
          background: active ? 'var(--bg-tertiary)' : 'transparent',
          color: active ? 'var(--accent)' : 'var(--text-secondary)',
          cursor: 'pointer',
          fontSize: 13,
          fontWeight: active ? 600 : 400,
          fontFamily: 'var(--font-primary)',
          transition: 'all 0.15s ease',
          textAlign: 'left',
          borderLeft: active ? '3px solid var(--accent)' : '3px solid transparent',
        }}
        onMouseEnter={(e) => {
          if (!active) e.currentTarget.style.background = 'var(--bg-tertiary)';
        }}
        onMouseLeave={(e) => {
          if (!active) e.currentTarget.style.background = 'transparent';
        }}
      >
        <span style={{ fontSize: 14, width: 20, textAlign: 'center' }}>{item.icon}</span>
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <div
      style={{
        display: 'flex',
        height: '100vh',
        width: '100vw',
        overflow: 'hidden',
        background: 'var(--app-bg)',
      }}
    >
      {/* Sidebar */}
      <div
        style={{
          width: 220,
          minWidth: 220,
          height: '100%',
          background: 'var(--bg-secondary)',
          borderRight: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Logo */}
        <div
          style={{
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: 4,
              background: 'var(--warning)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: 16,
              color: '#fff',
              flexShrink: 0,
            }}
          >
            A
          </div>
          <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--text-primary)' }}>
            Admin
          </span>
        </div>

        {/* Navigation */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '8px 0',
          }}
        >
          {/* Дашборд — вне блоков (верхний пункт, тик. 1797603517). */}
          {renderNavItem(DASHBOARD_ITEM)}

          {/* Тик. 1797603517: меню сгруппировано по блокам; заголовки сворачиваются. */}
          {NAV_GROUPS.map((group) => (
            <div key={group.title}>
              <button
                type="button"
                data-testid={`nav-group-${group.title}`}
                aria-expanded={!collapsed[group.title]}
                onClick={() => toggleGroup(group.title)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  width: '100%',
                  padding: '8px 20px 4px',
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  textTransform: 'uppercase',
                  fontFamily: 'var(--font-primary)',
                }}
              >
                <span>{group.title}</span>
                <span aria-hidden="true">{collapsed[group.title] ? '▸' : '▾'}</span>
              </button>

              {!collapsed[group.title] &&
                group.items
                  .filter((item) => !item.hidden && (!item.superadminOnly || user?.role === 'superadmin'))
                  .map((item) => renderNavItem(item))}
            </div>
          ))}
        </div>

        {/* User info */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              width: 32,
              height: 32,
              borderRadius: '50%',
              background: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: 12,
              color: '#fff',
              flexShrink: 0,
            }}
          >
            {(user?.displayName || user?.username || 'A').charAt(0).toUpperCase()}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--text-primary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {user?.displayName || user?.username || 'Admin'}
            </div>
            <div
              style={{
                fontSize: 11,
                color: 'var(--text-muted)',
              }}
            >
              {user?.role === 'superadmin' ? '👑 Суперадминистратор' : '🛡️ Администратор'}
            </div>
          </div>
          <button
            data-testid="refresh-session"
            onClick={() => {
              // Тик. 1797841100: force=true — повторный GET /api/users/me,
              // даже если сессия уже загружена (иначе loadSession ничего не делает).
              loadSession(true).catch(() => {});
            }}
            disabled={sessionStatus === 'loading'}
            title="Обновить сессию"
            aria-label="Обновить сессию"
            style={{
              background: 'none',
              border: 'none',
              cursor: sessionStatus === 'loading' ? 'default' : 'pointer',
              fontSize: 14,
              color: 'var(--text-muted)',
              padding: 4,
              opacity: sessionStatus === 'loading' ? 0.5 : 1,
            }}
          >
            🔄
          </button>
          <button
            onClick={() => {
              // Тик. 1795888510: выход чистит cookie основного домена
              // (/api/auth/clear-cookie), затем guard перепроверит сессию и
              // покажет экран отказа — без перехода на чужой домен.
              clearAuthCookies().catch(() => {});
              clearSession();
            }}
            title="Выйти"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontSize: 16,
              color: 'var(--text-muted)',
              padding: 4,
            }}
          >
            🚪
          </button>
        </div>
      </div>

      {/* Main content */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          overflow: 'hidden',
        }}
      >
        {/* P35: единая шапка (@balloo/ui) — лого-меню + breadcrumb в title.
            Тик. 1795888510: авторизация передаётся явно из sessionStore —
            web-стор в админке пуст, без этого правое меню выглядело гостевым. */}
        <AppTopbar
          title={`Admin / ${breadcrumb}`}
          auth={{
            isAuthenticated: true,
            isAdmin: true,
            initials: (user?.displayName || user?.username || 'A').slice(0, 2).toUpperCase(),
            avatarUrl: user?.avatarUrl ?? null,
            onLogout: () => {
              clearAuthCookies().catch(() => {});
              clearSession();
            },
          }}
        />

        {/* Page content */}
        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: 24,
          }}
        >
          <Outlet />
        </div>
      </div>
    </div>
  );
}