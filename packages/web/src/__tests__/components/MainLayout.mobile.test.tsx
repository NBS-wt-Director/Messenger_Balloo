// Тик. 1796029272 B6: мобильная левая панель.
//
// Требование владельца: панель всегда отображается тонкой полоской с
// иконками; по клику по иконкам она раскрывается, а список чатов
// сворачивается (скрывается).
//
// Ширины (48px / 100%) живут в CSS (@media 768px, chat.css) — их проверяет
// браузерный прогон; здесь — поведение: панель в DOM всегда, переключение
// раскрытия и видимость соседних колонок.

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { I18nProvider } from '@balloo/ui';
import MainLayout from '@/layouts/MainLayout';
import { useAuthStore } from '@/store/authStore';
import { useUIStore, useThemeLanguageStore } from '@/store/uiStore';
import { useChatStore } from '@/store/chatStore';

// Истории/чаты в шапке и сайдбаре дёргают API — тест идёт без сервера:
// любой метод клиента отдаёт пустой ответ.
vi.mock('@/services/api', () => {
  class ApiError extends Error {}
  const api = new Proxy(
    {},
    { get: () => vi.fn(async () => ({})) }
  );
  return { api, ApiError, clearAuthCookies: async () => {} };
});

const user = {
  id: 'u1',
  email: 'u@test.balloo.ru',
  username: 'tester',
  displayName: 'Tester',
  status: 'online',
  language: 'ru',
  theme: 'dark',
  isAdmin: false,
  isTwoFAEnabled: false,
};

function setViewport(width: number) {
  Object.defineProperty(window, 'innerWidth', {
    writable: true,
    configurable: true,
    value: width,
  });
}

function renderLayout(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <I18nProvider>
      <Routes>
        {/* Layout-роут: MainLayout живёт на любом маршруте — как в App.tsx */}
        <Route element={<MainLayout />}>
          <Route path="/chat" element={<div data-testid="outlet">CHAT SCREEN</div>} />
          <Route path="/chat/:chatId" element={<div data-testid="outlet">CHAT VIEW</div>} />
          <Route path="/settings" element={<div data-testid="outlet">SETTINGS</div>} />
          <Route path="*" element={<div data-testid="outlet">OTHER</div>} />
        </Route>
      </Routes>
      </I18nProvider>
    </MemoryRouter>
  );
}

const sidebar = () => document.querySelector('#app-sidebar');
const navIcons = () => Array.from(document.querySelectorAll('.sidebar-nav-item'));

describe('MainLayout — мобильная левая панель (тик. 1796029272 B)', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: user as never, isAuthenticated: true });
    useChatStore.setState({ chats: [], messages: {}, typingUsers: {} } as never);
    useUIStore.getState().setSidebarOpen(false);
    // i18n (тик. 1798401130 Ф1): метки сайдбара — через t(); в тестах фиксируем ru
    // Язык живёт в @balloo/ui useUIStore (web uiStore реэкспортирует его как useThemeLanguageStore)
    useThemeLanguageStore.getState().setLanguage('ru');
    setViewport(375);
  });

  afterEach(() => {
    cleanup();
    setViewport(1280);
  });

  it('свёрнутая панель рендерится всегда (не исчезает) и это рейл', () => {
    renderLayout('/chat');
    const el = sidebar();
    expect(el).not.toBeNull();
    expect(el!.className).toContain('sidebar--rail');
    expect(el!.getAttribute('data-mobile')).toBe('true');
    // Список чатов на /chat показан рядом с рейлом
    expect(screen.getByPlaceholderText('🔍 Поиск чатов и людей...')).toBeInTheDocument();
  });

  it('клик по иконке в рейле раскрывает панель, список чатов скрывается', () => {
    renderLayout('/chat');
    expect(useUIStore.getState().isSidebarOpen).toBe(false);

    fireEvent.click(navIcons()[0]); // «Чаты»

    expect(useUIStore.getState().isSidebarOpen).toBe(true);
    expect(sidebar()!.className).toContain('sidebar--open');
    expect(screen.queryByPlaceholderText('🔍 Поиск чатов и людей...')).toBeNull();
  });

  it('клик по ◀ сворачивает панель обратно в рейл и возвращает список чатов', () => {
    renderLayout('/chat');
    fireEvent.click(navIcons()[0]);
    expect(useUIStore.getState().isSidebarOpen).toBe(true);

    fireEvent.click(screen.getByText('◀'));

    expect(useUIStore.getState().isSidebarOpen).toBe(false);
    expect(sidebar()!.className).toContain('sidebar--rail');
    expect(screen.getByPlaceholderText('🔍 Поиск чатов и людей...')).toBeInTheDocument();
  });

  it('в свёрнутом состоянии иконки не ведут по маршруту (только раскрытие)', () => {
    renderLayout('/settings');
    expect(screen.getByTestId('outlet').textContent).toBe('SETTINGS');

    // Пункт «Настройки» в рейле → панель раскрылась (контент под ней скрыт)…
    const settingsItem = navIcons().find((n) => n.textContent?.includes('⚙️'));
    fireEvent.click(settingsItem!);
    expect(useUIStore.getState().isSidebarOpen).toBe(true);
    expect(screen.queryByTestId('outlet')).toBeNull();

    // …и свернулась обратно на том же маршруте: клик не был переходом.
    fireEvent.click(screen.getByText('◀'));
    expect(screen.getByTestId('outlet').textContent).toBe('SETTINGS');
  });

  it('в раскрытой мобильной панели клик по пункту ведёт по маршруту и сворачивает', () => {
    renderLayout('/settings');
    fireEvent.click(navIcons()[0]); // раскрыть
    expect(useUIStore.getState().isSidebarOpen).toBe(true);

    const contacts = navIcons().find((n) => n.textContent?.includes('Контакты'));
    fireEvent.click(contacts!);

    expect(useUIStore.getState().isSidebarOpen).toBe(false);
    expect(sidebar()!.className).toContain('sidebar--rail');
    // Маршрут сменился на /contacts (catch-all маршрут теста)
    expect(screen.getByTestId('outlet').textContent).toBe('OTHER');
  });

  it('на мобиле вне /chat контент показан, а список чатов — нет', () => {
    renderLayout('/settings');
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('🔍 Поиск чатов и людей...')).toBeNull();
  });

  // Тик. 1796727426: кнопки «Написать» (контакты/профиль/карточка контакта)
  // ведут на /chat?userId=<id>. Эффект авто-создания direct-чата живёт в
  // ChatViewScreen, поэтому на мобиле Outlet обязан монтироваться, иначе чат
  // не создаётся и остаётся список чатов.
  it('/chat?userId=… монтирует окно чата, а не список чатов', () => {
    renderLayout('/chat?userId=u2');
    expect(screen.getByTestId('outlet').textContent).toBe('CHAT SCREEN');
    expect(screen.queryByPlaceholderText('🔍 Поиск чатов и людей...')).toBeNull();
  });

  it('/chat?userId=… сворачивает раскрытую мобильную панель', () => {
    useUIStore.getState().setSidebarOpen(true);
    renderLayout('/chat?userId=u2');
    expect(useUIStore.getState().isSidebarOpen).toBe(false);
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
  });
});

describe('MainLayout — десктоп не затронут (тик. 1796029272 B)', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: user as never, isAuthenticated: true });
    useChatStore.setState({ chats: [], messages: {}, typingUsers: {} } as never);
    setViewport(1280);
  });

  afterEach(() => cleanup());

  it('панель раскрыта 280px, список чатов и контент показаны одновременно', () => {
    useUIStore.getState().setSidebarOpen(true);
    renderLayout('/settings');

    const el = sidebar();
    expect(el).not.toBeNull();
    expect(el!.getAttribute('data-mobile')).toBe('false');
    expect((el as HTMLElement).style.width).toBe('280px');
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('🔍 Поиск чатов и людей...')).toBeInTheDocument();
  });

  it('свёрнутая панель на десктопе — рейл 64px (как раньше), контент на месте', () => {
    useUIStore.getState().setSidebarOpen(false);
    renderLayout('/settings');

    const el = sidebar() as HTMLElement;
    expect(el.style.width).toBe('64px');
    expect(screen.getByTestId('outlet')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('🔍 Поиск чатов и людей...')).toBeInTheDocument();
  });
});
