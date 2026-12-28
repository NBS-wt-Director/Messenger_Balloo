// Тик. 1798401132 (шаг 5) — экран «Боты» (/bots): форма создания с обязательной
// группой (бот = группа, 1:1), обработка 409/403, карточка бота и удаление.
//
// Макет: mockups/balloo-su/bots.html. Каркас (PageChrome) замокан — экран
// тестируется без сайдбара/шапки.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const getBots = vi.fn();
const createBot = vi.fn();
const deleteBot = vi.fn();
const getChats = vi.fn();

vi.mock('@/services/api', () => ({
  api: {
    getBots: (...args: unknown[]) => getBots(...args),
    createBot: (...args: unknown[]) => createBot(...args),
    deleteBot: (...args: unknown[]) => deleteBot(...args),
    getChats: (...args: unknown[]) => getChats(...args),
  },
}));

vi.mock('@/components/chrome/PageChrome', () => ({
  PageChrome: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import BotsScreen from '../../screens/bots/BotsScreen';
import { useAuthStore } from '@/store/authStore';

const me = {
  id: 'u1',
  email: 'me@test.balloo.ru',
  username: 'me',
  displayName: 'Я',
  status: 'online' as never,
  language: 'ru',
  theme: 'dark',
  isAdmin: false,
  isTwoFAEnabled: false,
};

/** GET /api/chats: группа с правами owner, чужая группа (member), direct-чат. */
const CHATS = {
  chats: [
    { id: 'g1', name: 'Отдел', type: 'group', role: 'owner' },
    { id: 'g2', name: 'Проект', type: 'group', role: 'admin' },
    { id: 'g3', name: 'Чужая', type: 'group', role: 'member' },
    { id: 'd1', name: 'Личка', type: 'direct', role: 'owner' },
  ],
  pagination: {},
};

const BOT = {
  id: 'b1',
  name: 'NotifyBot',
  description: 'Уведомления',
  webhookUrl: 'https://example.com/hook',
  groupId: 'g1',
  creatorId: 'u1',
  createdAt: 1,
};

/** Ответ 201 на создание: токен есть только здесь (тик. 1798401121). */
const CREATED = {
  id: 'b2',
  name: 'Bot',
  description: 'Тест',
  webhookUrl: 'https://example.com/hook',
  groupId: 'g2',
  creatorId: 'u1',
  createdAt: 2,
  token: 'tok-secret',
};

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/bots']}>
      <BotsScreen />
    </MemoryRouter>
  );
}

const groupSelect = () => screen.getByTestId('bots-group-select') as HTMLSelectElement;
const createButton = () =>
  screen.getByRole('button', { name: 'Создать бота' }) as HTMLButtonElement;

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({ user: me, isAuthenticated: true });
  getBots.mockResolvedValue([]);
  getChats.mockResolvedValue(CHATS);
  createBot.mockResolvedValue(CREATED);
  deleteBot.mockResolvedValue({ message: 'Бот удалён' });
});

describe('BotsScreen — форма создания (тик. 1798401132, шаг 4)', () => {
  it('селект групп показывает только не-direct группы с правами owner/admin', async () => {
    renderScreen();

    await waitFor(() => expect(getChats).toHaveBeenCalled());

    const options = Array.from(groupSelect().options).map((o) => o.value);
    expect(options).toEqual(['', 'g1', 'g2']);
    // Чужая группа (member) и direct-чат не предлагаются
    expect(groupSelect().querySelector('option[value="g3"]')).toBeNull();
    expect(groupSelect().querySelector('option[value="d1"]')).toBeNull();
  });

  it('без выбранной группы кнопка заблокирована и запрос не уходит', async () => {
    renderScreen();
    await waitFor(() => expect(getChats).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Имя бота *'), { target: { value: 'Bot' } });

    expect(createButton().disabled).toBe(true);
    fireEvent.click(createButton());
    expect(createBot).not.toHaveBeenCalled();
  });

  it('создаёт бота с groupId и показывает токен только что созданного', async () => {
    renderScreen();
    await waitFor(() => expect(getChats).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Имя бота *'), { target: { value: 'Bot' } });
    fireEvent.change(screen.getByLabelText('Описание'), { target: { value: 'Тест' } });
    fireEvent.change(screen.getByLabelText('Webhook URL'), {
      target: { value: 'https://example.com/hook' },
    });
    fireEvent.change(groupSelect(), { target: { value: 'g2' } });
    expect(createButton().disabled).toBe(false);

    fireEvent.click(createButton());

    await waitFor(() =>
      expect(createBot).toHaveBeenCalledWith({
        name: 'Bot',
        description: 'Тест',
        webhookUrl: 'https://example.com/hook',
        groupId: 'g2',
      })
    );
    // Токен виден сразу (маскированный) и группа подтянута из списка чатов
    await waitFor(() => expect(screen.getByText(/Токен: •+cret/)).toBeTruthy());
    expect(screen.getByText(/Группа: Проект/)).toBeTruthy();
  });

  it('409 → «К этой группе уже привязан бот»', async () => {
    createBot.mockRejectedValueOnce(
      Object.assign(new Error('К этой группе уже привязан бот'), { status: 409 })
    );
    renderScreen();
    await waitFor(() => expect(getChats).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Имя бота *'), { target: { value: 'Bot' } });
    fireEvent.change(groupSelect(), { target: { value: 'g1' } });
    fireEvent.click(createButton());

    await waitFor(() =>
      expect(screen.getByTestId('bots-error').textContent).toBe('К этой группе уже привязан бот')
    );
  });

  it('403 → «Создать бота может только администратор группы»', async () => {
    createBot.mockRejectedValueOnce(
      Object.assign(new Error('Создать бота может только администратор группы'), { status: 403 })
    );
    renderScreen();
    await waitFor(() => expect(getChats).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Имя бота *'), { target: { value: 'Bot' } });
    fireEvent.change(groupSelect(), { target: { value: 'g1' } });
    fireEvent.click(createButton());

    await waitFor(() =>
      expect(screen.getByTestId('bots-error').textContent).toBe(
        'Создать бота может только администратор группы'
      )
    );
  });

  it('группа, к которой уже привязан бот, исчезает из селекта (1:1)', async () => {
    getBots.mockResolvedValue([BOT]);
    renderScreen();

    await waitFor(() => expect(getBots).toHaveBeenCalled());

    expect(groupSelect().querySelector('option[value="g1"]')).toBeNull();
    expect(groupSelect().querySelector('option[value="g2"]')).toBeTruthy();
  });
});

describe('BotsScreen — карточка бота', () => {
  it('показывает описание, webhook и группу; удаление — только создателю', async () => {
    getBots.mockResolvedValue([BOT]);
    renderScreen();

    await waitFor(() => expect(screen.getByText('NotifyBot')).toBeTruthy());
    expect(screen.getByText(/Уведомления · Группа: Отдел/)).toBeTruthy();
    expect(screen.getByText('Webhook: https://example.com/hook')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Удалить/ }));
    await waitFor(() => expect(deleteBot).toHaveBeenCalledWith('b1'));
    await waitFor(() => expect(screen.queryByText('NotifyBot')).toBeNull());
  });

  it('чужой бот — без кнопки удаления', async () => {
    getBots.mockResolvedValue([{ ...BOT, creatorId: 'other' }]);
    renderScreen();

    await waitFor(() => expect(screen.getByText('NotifyBot')).toBeTruthy());
    expect(screen.queryByRole('button', { name: /Удалить/ })).toBeNull();
  });

  it('пустой список — empty state', async () => {
    renderScreen();
    await waitFor(() =>
      expect(screen.getByText('Ботов нет. Создайте первого.')).toBeTruthy()
    );
  });
});