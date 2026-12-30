// Main Layout — основной лейаут приложения (P35: единая шапка/подвал)
// Структура по макету mockups/balloo-su/chats.html:
//   Topbar (на всю ширину, @balloo/ui) → main (sidebar | chat list | chat view) → Footer (@balloo/ui)
// Responsive: mobile (1 col: на /chat — список чатов, на /chat/:id — чат),
//             tablet (2 col), desktop (3 col)

import { useEffect, useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useUIStore } from '@/store/uiStore';
import { useStoriesStore } from '@/store/storiesStore';
import { Sidebar } from '@/components/sidebar/Sidebar';
import { ChatList } from '@/components/chat/ChatList';
import { StoriesTray } from '@/components/stories/StoriesTray';
import { AppTopbar } from '@/components/chrome/AppTopbar';
import { AppFooter } from '@/components/chrome/AppFooter';
import { sectionTitleForPath } from '@/components/chrome/sectionTitles';
import { useI18n } from '@/components/providers/I18nProvider';

function MainLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useI18n();
  const isSidebarOpen = useUIStore((s) => s.isSidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  // U10: индикация новых историй на кнопке шапки
  const hasUnviewedStories = useStoriesStore((s) => s.hasUnviewed);

  // Responsive handling — реактивно (state), чтобы поворот/ресайз перерисовывал колонки
  const [viewport, setViewport] = useState<'mobile' | 'tablet' | 'desktop'>(() =>
    typeof window === 'undefined' ? 'desktop' : window.innerWidth <= 768 ? 'mobile' : window.innerWidth <= 1024 ? 'tablet' : 'desktop'
  );

  useEffect(() => {
    function handleResize() {
      const w = window.innerWidth;
      if (w <= 768) {
        setViewport('mobile');
        setSidebarOpen(false);
      } else if (w <= 1024) {
        setViewport('tablet');
        setSidebarOpen(true);
      } else {
        setViewport('desktop');
      }
    }

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [setSidebarOpen]);

  const isMobile = viewport === 'mobile';

  // Мобильный чат по макету mockups/mobile/chat.html:
  //   /chat (без id)   → список чатов
  //   /chat/:chatId    → чат (в шапке чата кнопка «←»)
  // Прочие маршруты (/profile, /settings, ...) — как обычно, контент в Outlet.
  //
  // Тик. 1796029272 B: сайдбар на мобиле НЕ исчезает — свёрнутый, он рейл
  // 48px с иконками. Пока он свёрнут, показываем список чатов (на /chat)
  // или контент. При раскрытии панель идёт на весь экран, поэтому обе
  // соседние колонки скрываются.
  //
  // Тик. 1796727426: `/chat?userId=<id>` — заявка на открытие direct-чата
  // (кнопки «Написать» в контактах, публичном профиле и карточке контакта).
  // Такой маршрут обязан смонтировать ChatViewScreen: именно его эффект
  // создаёт чат и делает replace на `/chat/:id`. Пока он считался индексом
  // списка, на мобиле Outlet не рендерился, чат не создавался вовсе.
  const pendingDirectUserId = new URLSearchParams(location.search).get('userId');
  const isChatIndex = /^\/chat\/?$/.test(location.pathname) && !pendingDirectUserId;
  const showChatList = !isMobile || (!isSidebarOpen && isChatIndex);
  const showOutlet = !isMobile || (!isSidebarOpen && !isChatIndex);

  // Раскрытая мобильная панель занимает весь экран: при заявке на direct-чат
  // сворачиваем её, иначе Outlet (и создание чата) останутся скрытыми.
  useEffect(() => {
    if (isMobile && pendingDirectUserId) setSidebarOpen(false);
  }, [isMobile, pendingDirectUserId, setSidebarOpen]);

  // Аватар пользователя в шапке (клик → профиль) теперь строит AppTopbar
  // по состоянию авторизации (тик. 1795292000) — здесь дублировать не нужно.

  return (
    <div
      className="main-layout"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100vh',
        width: '100%',
        overflow: 'hidden',
        background: 'var(--app-bg)',
      }}
    >
      {/* Единая шапка (@balloo/ui) — на всю ширину, как в макете.
          Заголовок — раздел текущего маршрута (тик. 1795292000);
          правый блок (колокольчик + аватар / «Войти») строит AppTopbar. */}
      <AppTopbar
        title={sectionTitleForPath(location.pathname, t)}
        onToggleSidebar={() => setSidebarOpen(!isSidebarOpen)}
        sidebarOpen={isSidebarOpen}
        actions={
          <>
            {/* Быстрый доступ к историям и приглашениям (тик. 1795282577) */}
            <button
              type="button"
              className="topbar__actions-btn"
              title={hasUnviewedStories ? 'Истории — есть новые' : 'Истории'}
              onClick={() => navigate('/stories')}
              style={{ position: 'relative' }}
            >
              📷
              {hasUnviewedStories && (
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: 2,
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: '#e53e3e',
                  }}
                />
              )}
            </button>
            <button
              type="button"
              className="topbar__actions-btn"
              title="Приглашения"
              onClick={() => navigate('/invites')}
            >
              📨
            </button>
          </>
        }
      />

      {/* Main: sidebar | chat list | chat view */}
      <div className="main" style={{ display: 'flex', flex: 1, overflow: 'hidden', minHeight: 0 }}>
        {/* Column 1: Sidebar.
            Тик. 1795721513: на десктопе/планшете панель рендерится ВСЕГДА —
            свёрнутая в рейл 64px. Раньше при `isSidebarOpen=false` она
            исчезала вместе с кнопкой возврата, и открыть её было нечем.
            Тик. 1796029272 B: то же на мобиле — панель не исчезает никогда,
            свёрнутая она рейл 48px (раскрытие — клик по иконке в Sidebar). */}
        <Sidebar />

        {/* Column 2: Stories tray + Chat list.
            Тик. 1797663653 (B-4): лента историй — над списком чатов
            (макет mockups/balloo-su/stories.html: «Stories Tray (above chat
            list)»). Пустая лента ничего не рендерит. */}
        {showChatList && (
          <div className="main__chat-column">
            <StoriesTray />
            <ChatList onChatSelect={(chatId) => navigate(`/chat/${chatId}`)} />
          </div>
        )}

        {/* Column 3: Chat view / content */}
        {showOutlet && (
          <main
            className="main-content"
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              height: '100%',
              overflow: 'hidden',
              minWidth: 0,
            }}
          >
            {/* Outlet for child routes */}
            <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <Outlet />
            </div>
          </main>
        )}
      </div>

      {/* Единый подвал (@balloo/ui). Клик по copyright открывает меню подвала
          (тик. 1795507295) — onCopyrightClick не передаём. */}
      <AppFooter />
    </div>
  );
}

export default MainLayout;
