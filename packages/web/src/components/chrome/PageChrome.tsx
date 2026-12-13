// PageChrome — P35: единая шапка/подвал для одиночных страниц-маршрутов
// (features/history/download детальные экраны, landing, 404).
// Структура: AppTopbar → (Sidebar | скролл-контент flex:1) → AppFooter.
// footer={false} — для экранов без подвала по макету (например, 404).
//
// Тик. DBG___-web-chrome-scroll-regress (приёмка 13.12.2026): требование
// владельца — «шапка, подвал, левая панель меню на всех экранах узла».
// Раньше PageChrome рисовал только шапку/подвал, поэтому на публичных
// экранах узла (stories, features, history, download, docs, legal…) не было
// левой панели. Теперь она часть общего каркаса.
//
// Sidebar сам возвращает null без авторизации (в нём чаты/контакты/настройки) —
// гость видит шапку и подвал, авторизованный — шапку, панель и подвал.

import React from 'react';
import { AppTopbar } from './AppTopbar';
import { AppFooter } from './AppFooter';
import { Sidebar } from '@/components/sidebar/Sidebar';
import { useUIStore } from '@/store/uiStore';
import { useIsMobile } from '@/hooks/useIsMobile';

interface PageChromeProps {
  /** Заголовок раздела (.topbar__title) */
  title?: string;
  /** Доп. контент справа (маскот, аватар) */
  right?: React.ReactNode;
  /** Показывать подвал (default: true; 404 по макету — без подвала) */
  footer?: boolean;
  /** Показывать левую панель меню (default: true) */
  sidebar?: boolean;
  children: React.ReactNode;
}

export function PageChrome({
  title,
  right,
  footer = true,
  sidebar: withSidebar = true,
  children,
}: PageChromeProps) {
  const isSidebarOpen = useUIStore((s) => s.isSidebarOpen);
  const setSidebarOpen = useUIStore((s) => s.setSidebarOpen);
  const isMobile = useIsMobile();
  // На мобиле раскрытая панель занимает весь экран (см. Sidebar) — контент
  // прячем, иначе он остаётся под панелью.
  const hideContent = isMobile && isSidebarOpen;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden' }}>
      <AppTopbar
        title={title}
        right={right}
        onToggleSidebar={withSidebar ? () => setSidebarOpen(!isSidebarOpen) : undefined}
        sidebarOpen={isSidebarOpen}
      />
      {/* position:relative — чтобы экраны-оверлеи (например, обжалование бана)
          позиционировались внутри контентной области, не перекрывая шапку/подвал
          (тик. 1795292000). */}
      <div
        style={{
          position: 'relative',
          display: 'flex',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {withSidebar && <Sidebar />}
        {!hideContent && (
          <div
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {children}
          </div>
        )}
      </div>
      {footer && <AppFooter />}
    </div>
  );
}
