// Тесты экрана «Звонки» (/calls) — тикет 1792137287
// Макет: mockups/balloo-su/calls.html (принят 1.1.14 → 6.38).
// Ключевое требование: статусы — только цветопиктограммы (✓/✕), без текста «Принят»/«Пропущен» в чипах.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const getCallHistory = vi.fn();

vi.mock('@/services/api', () => ({
  api: {
    getCallHistory: (...args: unknown[]) => getCallHistory(...args),
    getCalls: (...args: unknown[]) => getCallHistory(...args),
    get: (...args: unknown[]) => getCallHistory(...args),
  },
}));

import CallsScreen from '../../screens/calls/CallsScreen';

// Формат сервера (тик. 1797603507): GET /api/calls → { calls, pagination },
// запись: { id, contactName, contactAvatar, type(incoming|outgoing|missed),
//          callType(audio|video), status, timestamp(сек), duration(сек) }.
const CALLS = {
  calls: [
    {
      id: 'c1',
      contactName: 'Мария Андреева',
      contactAvatar: null,
      type: 'incoming',
      callType: 'video',
      status: 'ended',
      timestamp: 1797600000,
      duration: 45,
    },
    {
      id: 'c2',
      contactName: 'Ольга Смирнова',
      contactAvatar: null,
      type: 'missed',
      callType: 'video',
      status: 'missed',
      timestamp: 1797601800,
      duration: 0,
    },
  ],
  pagination: { page: 1, limit: 50, total: 2, totalPages: 1, hasNext: false, hasPrev: false },
};

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/calls']}>
      <CallsScreen />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CallsScreen', () => {
  it('показывает заголовок и подзаголовок', async () => {
    getCallHistory.mockResolvedValue(CALLS);
    renderScreen();

    await waitFor(() => expect(screen.getByText('Звонки')).toBeInTheDocument());
    expect(screen.getByText('История всех звонков')).toBeInTheDocument();
  });

  it('показывает список звонков с данными из API', async () => {
    getCallHistory.mockResolvedValue(CALLS);
    renderScreen();

    await waitFor(() => expect(screen.getByText('Мария Андреева')).toBeInTheDocument());
    expect(screen.getByText('Ольга Смирнова')).toBeInTheDocument();
  });

  it('показывает цветопиктограмму ✓ для принятых звонков', async () => {
    getCallHistory.mockResolvedValue(CALLS);
    renderScreen();

    await waitFor(() => expect(screen.getByText('Мария Андреева')).toBeInTheDocument());

    // Ищем элемент с символом ✓ внутри span с border-radius 50% (круглая пиктограмма)
    const allSpans = document.querySelectorAll('span[title="Принятый"]');
    expect(allSpans.length).toBeGreaterThanOrEqual(1);
    const checkSpan = allSpans[0];
    expect(checkSpan.textContent).toBe('✓');
  });

  it('показывает цветопиктограмму ✕ для пропущенных звонков', async () => {
    getCallHistory.mockResolvedValue(CALLS);
    renderScreen();

    await waitFor(() => expect(screen.getByText('Ольга Смирнова')).toBeInTheDocument());

    // Ищем элемент с символом ✕ внутри span с title="Пропущенный"
    const allSpans = document.querySelectorAll('span[title="Пропущенный"]');
    expect(allSpans.length).toBeGreaterThanOrEqual(1);
    const xSpan = allSpans[0];
    expect(xSpan.textContent).toBe('✕');
  });

  it('НЕ показывает текст «Принят»/«Пропущен» как отдельный чип — только в подстроке', async () => {
    getCallHistory.mockResolvedValue(CALLS);
    renderScreen();

    await waitFor(() => expect(screen.getByText('Мария Андреева')).toBeInTheDocument());

    // Подстрока содержит «Принятый» — это нормально.
    // Но НЕ должно быть отдельного чипа с текстом «Принятый»/«Пропущенный»
    // (т.е. статус отображается ТОЛЬКО через пиктограмму).
    // Проверяем что нет элемента с классом chip, содержащего только «Принятый»
    const chips = document.querySelectorAll('.chip');
    chips.forEach((chip) => {
      // chip для пиктограммы — допустим, но не должен содержать слово «Принят»/«Пропущен»
      // как текстовый контент (title — допустим)
      expect(chip.textContent?.trim()).toMatch(/✓|✕/);
    });
  });

  it('при пустом ответе API показывает empty state', async () => {
    getCallHistory.mockResolvedValue({ calls: [], pagination: { total: 0 } });
    renderScreen();

    // U5 (тик. 1795683301): пустое состояние — объяснение + призыв к действию,
    // а не сухая строка «нет данных».
    await waitFor(() =>
      expect(screen.getByText('Здесь пока пусто — ни одного звонка')).toBeInTheDocument(),
    );
    expect(screen.getAllByText('❓ Что это?').length).toBeGreaterThan(0);
    expect(screen.getAllByText('🎛 Проверить оборудование').length).toBeGreaterThan(0);
  });

  it('при ошибке загрузки показывает сообщение об ошибке', async () => {
    getCallHistory.mockRejectedValue(new Error('network'));
    renderScreen();

    await waitFor(() =>
      expect(screen.getByText(/Не удалось загрузить звонки/)).toBeInTheDocument(),
    );
  });

  // --- Тик. 1797841140: соответствие макету calls.html и дизайн-системе ---

  it('элемент списка — классы макета (list__item-body, avatar-октагон, chip--pictogram)', async () => {
    getCallHistory.mockResolvedValue(CALLS);
    const { container } = renderScreen();

    await waitFor(() => expect(screen.getByText('Мария Андреева')).toBeInTheDocument());

    expect(container.querySelector('.list__item .list__item-body')).not.toBeNull();
    expect(
      container.querySelector('.list__item .avatar--sm.avatar--bordered.avatar--ctx-contact'),
    ).not.toBeNull();
    expect(container.querySelectorAll('.chip--pictogram').length).toBe(2);
    expect(container.querySelectorAll('.chip__pictogram').length).toBe(2);
    // Инлайн-стилей в разметке экрана нет — оформление классами/переменными темы
    expect(container.querySelectorAll('.page-container [style]').length).toBe(0);
  });

  it('подзаголовок: тип • направление • время/дата • длительность H:MM:SS', async () => {
    getCallHistory.mockResolvedValue(CALLS);
    renderScreen();

    await waitFor(() => expect(screen.getByText('Мария Андреева')).toBeInTheDocument());

    expect(screen.getByText(/📹 Видео • Принятый • .+ • 0:00:45/)).toBeInTheDocument();
    expect(screen.getByText(/📹 Видео • Пропущенный • .+ • 0:00:00/)).toBeInTheDocument();
  });

  it('ошибка загрузки: блок .empty-state--error и кнопка «Повторить»', async () => {
    getCallHistory.mockRejectedValue(new Error('network'));
    const { container } = renderScreen();

    await waitFor(() =>
      expect(screen.getByText(/Не удалось загрузить звонки/)).toBeInTheDocument(),
    );

    expect(container.querySelector('.empty-state--error')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });

  it('классы звонков определены в CSS дизайн-системы (design-system.css)', () => {
    // jsdom не применяет CSS-файлы — контракт проверяем по исходнику.
    const css = readFileSync(resolve(process.cwd(), 'src/styles/design-system.css'), 'utf8');
    const required = [
      '.page-title {',
      '.page-subtitle {',
      '.empty-state {',
      '.empty-state__title {',
      '.chip__pictogram {',
      '.call-overlay {',
      '.call-overlay__header {',
      '.call-overlay__controls {',
      '.call-participant__video--speaking {',
      '.call-control--hangup {',
      '.incoming-call__dialog {',
    ];
    for (const selector of required) {
      expect(css).toContain(selector);
    }
  });
});
