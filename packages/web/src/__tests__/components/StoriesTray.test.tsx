// StoriesTray — лента историй над списком чатов (тик. 1797663653, B-4).
//
// Проверяем поведение ленты, а не вёрстку: группировку по авторам с
// индикатором «не просматрено», отсутствие ленты при пустом ответе и переход
// в просмотр (`#/story-view?story=<id>`, роут StoryViewerWindow).
//
// Формат ответа воспроизводится как на сервере: GET /api/stories отдаёт
// объект { stories, nextCursor } с плоскими историями и вложенным `user`
// (storyService.getStories).

import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

const get = vi.fn();

vi.mock('@/services/api', () => ({
  api: {
    get: (...args: unknown[]) => get(...args),
  },
}));

import { StoriesTray } from '../../components/stories/StoriesTray';

function renderTray(props: { onOpenStory?: (id: string) => void } = {}) {
  return render(
    <MemoryRouter initialEntries={['/chat']}>
      <StoriesTray {...props} />
      <Routes>
        <Route path="/story-view" element={<div data-testid="viewer">VIEWER</div>} />
        <Route path="/stories/create" element={<div data-testid="create">CREATE</div>} />
        <Route path="*" element={<div data-testid="chat">CHAT</div>} />
      </Routes>
    </MemoryRouter>
  );
}

const trayResponse = {
  stories: [
    {
      id: 's2',
      userId: 'u2',
      createdAt: 200,
      hasViewed: true,
      user: { id: 'u2', username: 'dmitry', displayName: 'Дмитрий Петров', avatarUrl: null },
    },
    {
      id: 's1',
      userId: 'u1',
      createdAt: 300,
      hasViewed: false,
      user: { id: 'u1', username: 'maria', displayName: 'Мария Андреева', avatarUrl: 'https://cdn.balloo.su/a.jpg' },
    },
    {
      id: 's3',
      userId: 'u1',
      createdAt: 100,
      hasViewed: false,
      user: { id: 'u1', username: 'maria', displayName: 'Мария Андреева', avatarUrl: 'https://cdn.balloo.su/a.jpg' },
    },
  ],
  nextCursor: 100,
};

describe('StoriesTray (тик. 1797663653, B-4)', () => {
  let openSpy: MockInstance;

  beforeEach(() => {
    get.mockReset();
    // Подокн просмотрщика в jsdom не открывается — эмулируем блокировку,
    // чтобы проверить фолбэк-навигацию в этой же вкладке.
    openSpy = vi.spyOn(window, 'open').mockReturnValue(null);
  });

  afterEach(() => {
    openSpy.mockRestore();
  });

  it('показывает авторов, непросмотренные — первыми, с индикатором ринга', async () => {
    get.mockResolvedValue(trayResponse);
    const { container } = renderTray();

    await waitFor(() => expect(screen.getByTestId('stories-tray')).toBeInTheDocument());

    // Одна аватарка на автора + «Моя история»
    const items = container.querySelectorAll('.stories-tray__item');
    expect(items.length).toBe(3);
    expect(screen.getByText('Мария')).toBeInTheDocument();
    expect(screen.getByText('Дмитрий')).toBeInTheDocument();

    // Непросмотренный автор — первым, с градиентным рингом
    const avatars = container.querySelectorAll('.stories-tray__avatar');
    expect(avatars[1].className).toContain('stories-tray__avatar--unviewed');
    expect(avatars[2].className).toContain('stories-tray__avatar--viewed');
  });

  it('не рендерит ленту, когда историй нет', async () => {
    get.mockResolvedValue({ stories: [], nextCursor: null });
    const { container } = renderTray();

    await waitFor(() => expect(get).toHaveBeenCalledWith('/api/stories'));
    expect(container.querySelector('.stories-tray')).toBeNull();
  });

  it('клик по аватарке открывает просмотр самой свежей истории автора', async () => {
    get.mockResolvedValue(trayResponse);
    renderTray();

    await waitFor(() => expect(screen.getByText('Мария')).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('Мария Андреева — новая история'));

    // Десктоп: сначала попытка открыть подокн (здесь он заблокирован)…
    expect(openSpy).toHaveBeenCalledWith(
      expect.stringContaining('#/story-view?story=s1'),
      'balloo-story-view',
      expect.any(String)
    );
    // …и фолбэк: тот же роут просмотрщика в этой вкладке
    expect(screen.getByTestId('viewer')).toBeInTheDocument();
  });

  it('«Моя история» ведёт на создание истории', async () => {
    get.mockResolvedValue(trayResponse);
    renderTray();

    await waitFor(() => expect(screen.getByText('Моя история')).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText('Моя история'));

    expect(screen.getByTestId('create')).toBeInTheDocument();
  });
});