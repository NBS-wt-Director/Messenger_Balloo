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

  // Тик. 1797841120: вёрстка пунктов — классы `.admin-nav-item` (admin.css,
  // порт mockups/assets/common.css `.list__item`); hover/active рисует CSS,
  // а не JS-обработчики мыши.
  const renderNavItem = (item: NavItem) => {
    const active = isActive(item);
    return (
      <button
        key={item.path}
        data-testid={`nav-item-${item.path}`}
        onClick={() => navigate(item.path)}
        className={active ? 'admin-nav-item admin-nav-item--active' : 'admin-nav-item'}
        aria-current={active ? 'page' : undefined}
      >
        <span className="admin-nav-item__icon">{item.icon}</span>
        <span>{item.label}</span>
      </button>
    );
  };

  return (
    <div className="admin-shell">
      {/* Sidebar (макет: .sidebar--narrow) */}
      <div className="admin-sidebar">
        {/* Logo (макет: «A» на warning-цвете) */}
        <div className="admin-sidebar__logo">
          <div className="admin-sidebar__logo-mark">A</div>
          <span className="admin-sidebar__logo-text">Admin</span>
        </div>

        {/* Navigation */}
        <div className="admin-sidebar__nav">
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
                className="admin-sidebar__group"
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
        <div className="admin-sidebar__user">
          <div className="admin-sidebar__avatar">
            {(user?.displayName || user?.username || 'A').charAt(0).toUpperCase()}
          </div>
          <div className="admin-sidebar__user-info">
            <div className="admin-sidebar__user-name">
              {user?.displayName || user?.username || 'Admin'}
            </div>
            <div className="admin-sidebar__user-role">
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
            className="admin-sidebar__action"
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
            className="admin-sidebar__action"
          >
            🚪
          </button>
        </div>
      </div>

      {/* Main content */}
      <div className="admin-main">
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
        <div className="admin-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}