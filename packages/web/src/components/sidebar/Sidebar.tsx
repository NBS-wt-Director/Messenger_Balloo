// Sidebar — навигация: чаты, контакты, настройки + юридические ссылки (правила, конфиденциальность, cookies)
// Command-пункты (Знания/Вакансии — узел у_03) убраны по решению владельца 24.11.2026 (тик. 1795497139-removable-command-sidebar).
//
// Тик. 1796029272 B (мобильная раскладка ≤768px): панель не исчезает —
// свёрнутая она рейл 48px с одними иконками (на десктопе/планшете — 64px).
// Клик по иконке в свёрнутом мобильном состоянии РАСКРЫВАЕТ панель на весь
// экран; клик по пункту в раскрытой панели ведёт по маршруту и сворачивает
// её обратно в рейл. Ширины заданы и здесь (inline), и в styles/chat.css
// (@media 768px, !important) — CSS держит рейл при любом inline-стиле.

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import { useUIStore } from '@/store/uiStore';
import { useStoriesStore } from '@/store/storiesStore';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useI18n } from '@/components/providers/I18nProvider';
import { UserCard } from './UserCard';
import { NavItem } from './NavItem';
import { SearchBar } from './SearchBar';

/** Ширина мобильного рейла (решение владельца 30.11.2026: 48px, не 64px). */
export const MOBILE_RAIL_WIDTH = 48;

export function Sidebar() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const isSidebarOpen = useUIStore((s) => s.isSidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  // Тик. 1796029272 B: поведение панели на мобиле отличается от десктопа
  const isMobile = useIsMobile();
  // U10: бейдж новых историй
  const hasUnviewedStories = useStoriesStore((s) => s.hasUnviewed);
  const refreshStories = useStoriesStore((s) => s.refresh);
  // i18n (тик. 1798401130 Ф1): метки навигации — ключи словаря
  const { t } = useI18n();

  React.useEffect(() => { void refreshStories(); }, [refreshStories]);

  if (!user) return null;

  /**
   * Мобильный рейл (тикет 1796029272 B): клик по иконке свёрнутой панели
   * раскрывает её; клик по пункту раскрытой панели переходит и сворачивает.
   * На десктопе/планшете — прежнее поведение (переход, состояние не трогаем).
   */
  const handleNavClick = (path: string) => {
    if (isMobile && !isSidebarOpen) {
      setSidebarOpen(true);
      return;
    }
    navigate(path);
    if (isMobile) setSidebarOpen(false);
  };

  const navItems = [
    { icon: '💬', label: t('section.chats'), path: '/chat' },
    { icon: '👥', label: t('menu.contacts'), path: '/contacts' },
    // Истории и Приглашения — по запросу владельца (тик. 1795282577)
    // U10: бейдж, если есть непросмотренные истории.
    { icon: '📷', label: t('menu.stories'), path: '/stories', badge: hasUnviewedStories ? '•' : undefined },
    { icon: '📨', label: t('menu.invites'), path: '/invites' },
    { icon: '📞', label: t('section.calls'), path: '/calls' },
    // Боты (тик. 1798401132, шаг 4): управление ботами группы
    { icon: '🤖', label: t('bots'), path: '/bots' },
    { icon: '🎧', label: t('menu.support'), path: '/support' },
    { icon: '⚙️', label: t('menu.settings'), path: '/settings' },
  ];

  // Админка в левой панели НЕ показывается (U9, тик. 1795683301): она живёт
  // только в правом меню (@balloo/ui ecosystem.ts → menu.admin), иначе
  // получается дублирующая навигация.

  // Legal nav items (visible only when sidebar is expanded)
  const legalItems = [
    { icon: '📜', label: t('footer.rules'), path: '/rules' },
    { icon: '🔒', label: t('footer.privacy'), path: '/privacy' },
    { icon: '🍪', label: t('footer.cookies'), path: '/cookies' },
  ];

  // Ширины: десктоп/планшет — 280px / 64px (как раньше), мобиле —
  // весь экран в раскрытом виде и рейл 48px в свёрнутом (тик. 1796029272 B).
  const railWidth = isMobile ? MOBILE_RAIL_WIDTH : 64;
  const width = isSidebarOpen ? (isMobile ? '100%' : '280px') : `${railWidth}px`;

  return (
    <div
      id="app-sidebar"
      className={`sidebar${isSidebarOpen ? ' sidebar--open' : ' sidebar--rail'}`}
      data-testid="app-sidebar"
      data-mobile={isMobile ? 'true' : 'false'}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        width,
        minWidth: width,
        background: isSidebarOpen || !isMobile ? 'var(--bg-primary)' : 'var(--bg-secondary)',
        borderRight: isSidebarOpen ? '1px solid var(--border-color)' : 'none',
        transition: 'width 0.2s ease, min-width 0.2s ease',
        overflow: 'hidden',
        flexShrink: 0,
      }}
    >
      {/* Top bar: toggle + user */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: isSidebarOpen ? 'space-between' : 'center',
          padding: isSidebarOpen ? '12px 8px 8px' : '8px',
          flexShrink: 0,
        }}
      >
        {/* Logo / brand */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: isSidebarOpen ? '0 8px' : 0,
            fontWeight: 700,
            fontSize: '16px',
            color: 'var(--accent)',
            cursor: 'pointer',
            flex: 1,
            overflow: 'hidden',
          }}
          onClick={() => handleNavClick('/chat')}
        >
          <img
            src="/assets/logos/product-logo.png"
            alt="Balloo"
            style={{ width: 24, height: 24, objectFit: 'contain', flexShrink: 0 }}
          />
          {!isSidebarOpen || <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Balloo</span>}
        </div>

        {/* Toggle sidebar: показываем когда раскрыта (на десктопе — также в шапке чата).
            На мобиле — кнопка «закрыть» раскрытой панели. */}
        {isSidebarOpen && (
        <button
          onClick={toggleSidebar}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            fontSize: '18px',
            padding: '4px 8px',
            flexShrink: 0,
          }}
        >
          ◀
        </button>
        )}
      </div>

      {/* User card: клик открывает личный профиль (тик. 1797186282) */}
      <UserCard
        user={user}
        collapsed={!isSidebarOpen}
        onClick={() => {
          navigate('/profile');
          if (isMobile) setSidebarOpen(false);
        }}
      />

      {/* Search */}
      {isSidebarOpen && <SearchBar onSearch={() => handleNavClick('/search')} />}

      {/* Navigation */}
      <div style={{ flex: 1, overflowY: 'auto', paddingTop: '4px' }}>
        {navItems.map((item) => (
          <NavItem
            key={item.path}
            icon={item.icon}
            label={item.label}
            active={false}
            badge={item.badge}
            onClick={() => handleNavClick(item.path)}
          />
        ))}
      </div>

      {/* Bottom: Legal links + Collapse indicator */}
      <div
        style={{
          borderTop: '1px solid var(--border-color)',
          padding: '8px 0',
          flexShrink: 0,
        }}
      >
        {isSidebarOpen ? (
          // Expanded: show legal links as items
          <>
            {legalItems.map((item) => (
              <NavItem
                key={item.path}
                icon={item.icon}
                label={item.label}
                active={false}
                onClick={() => handleNavClick(item.path)}
              />
            ))}
          </>
        ) : (
          // Collapsed: show legal icons as tooltip items
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
              padding: '4px 0',
            }}
          >
            {legalItems.map((item) => (
              <div
                key={item.path}
                onClick={() => handleNavClick(item.path)}
                style={{
                  fontSize: '16px',
                  cursor: 'pointer',
                  padding: '4px',
                  opacity: 0.6,
                  transition: 'opacity 0.15s',
                  position: 'relative',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.opacity = '1')}
                onMouseLeave={(e) => (e.currentTarget.style.opacity = '0.6')}
                title={item.label}
              >
                {item.icon}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
