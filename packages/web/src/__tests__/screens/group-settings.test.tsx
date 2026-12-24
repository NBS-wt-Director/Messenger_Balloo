// Тик. 1796458062 G — настройки группы на клиенте.
// Покрывает: участники из GET /api/chats/:id (без мока), настройки из
// GET/PATCH /:id/settings, приглашение контакта через POST /:id/members и
// ссылка-приглашение через POST /:id/invite.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import GroupSettingsScreen from '@/screens/groups/GroupSettingsScreen';

const h = vi.hoisted(() => ({
  members: [
    {
      id: 'm1',
      role: 'owner',
      joinedAt: 1700000000000,
      user: { id: 'u1', username: 'petr', displayName: 'Пётр', avatarUrl: null },
    },
    {
      id: 'm2',
      role: 'writer',
      joinedAt: 1700000001000,
      user: { id: 'u2', username: 'anna', displayName: 'Анна', avatarUrl: null },
    },
  ],
  getChatInfo: vi.fn(),
  getChatSettings: vi.fn(),
  updateChatSettings: vi.fn(),
  updateGroup: vi.fn(),
  createInviteLink: vi.fn(),
  createInviteLinkV2: vi.fn(),
  addMember: vi.fn(),
  removeMember: vi.fn(),
  updateMemberRole: vi.fn(),
  deleteGroup: vi.fn(),
  getContacts: vi.fn(),
  // Тик. 1798055900 — «Инагент»: локализация группы.
  listLocalizations: vi.fn(),
  updateLocalizations: vi.fn(),
  listPrRequests: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    getChatInfo: (...a: any[]) => h.getChatInfo(...a),
    getChatSettings: (...a: any[]) => h.getChatSettings(...a),
    updateChatSettings: (...a: any[]) => h.updateChatSettings(...a),
    updateGroup: (...a: any[]) => h.updateGroup(...a),
    createInviteLink: (...a: any[]) => h.createInviteLink(...a),
    createInviteLinkV2: (...a: any[]) => h.createInviteLinkV2(...a),
    addMember: (...a: any[]) => h.addMember(...a),
    removeMember: (...a: any[]) => h.removeMember(...a),
    updateMemberRole: (...a: any[]) => h.updateMemberRole(...a),
    deleteGroup: (...a: any[]) => h.deleteGroup(...a),
    getContacts: (...a: any[]) => h.getContacts(...a),
    listLocalizations: (...a: any[]) => h.listLocalizations(...a),
    updateLocalizations: (...a: any[]) => h.updateLocalizations(...a),
    listPrRequests: (...a: any[]) => h.listPrRequests(...a),
  },
}));

vi.mock('@/store/authStore', async () => {
  const actual = await vi.importActual<any>('@/store/authStore');
  const state = { user: { id: 'u1', username: 'petr' } };
  return {
    ...actual,
    useAuthStore: (selector?: (s: any) => any) => (selector ? selector(state) : state),
  };
});

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/groups/settings/c1']}>
      <Routes>
        <Route path="/groups/settings/:chatId" element={<GroupSettingsScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('GroupSettingsScreen: реальные данные вместо мока (G1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.getChatInfo.mockResolvedValue({
      id: 'c1',
      name: 'Рабочая группа',
      description: 'Описание из сервера',
      avatarUrl: null,
      memberCount: 2,
      role: 'owner',
      members: h.members,
    });
    h.getChatSettings.mockResolvedValue({
      settings: { whoCanWrite: 'admin', editPosts: '24h', allowForward: false },
      role: 'owner',
    });
    h.updateChatSettings.mockResolvedValue({
      settings: { whoCanWrite: 'admin', allowForward: false },
    });
    h.updateGroup.mockResolvedValue({});
    h.createInviteLink.mockResolvedValue({ url: 'https://balloo.su/#/join/xyz789' });
    h.createInviteLinkV2.mockResolvedValue({ url: 'https://balloo.su/#/join/xyz789' });
    h.addMember.mockResolvedValue({});
    h.updateMemberRole.mockResolvedValue({});
    h.getContacts.mockResolvedValue([
      { id: 'u9', username: 'sergey', displayName: 'Сергей', avatarUrl: null },
    ]);
    h.listLocalizations.mockResolvedValue([{ country: 'ru', isForeignAgent: true }]);
    h.updateLocalizations.mockResolvedValue([]);
    h.listPrRequests.mockResolvedValue([]);
  });

  it('рендерит участников из GET /api/chats/:id (не мок «иван/анна/сергей»)', async () => {
    const { container } = renderScreen();
    // Sidebar показывает имя группы из сервера
    await waitFor(() => expect(h.getChatInfo).toHaveBeenCalledWith('c1'));
    expect(container.textContent).toContain('Рабочая группа');
    // Включить вкладку «Участники»
    fireEvent.click(container.querySelector('.settings-nav__item:nth-child(2)')!);
    await waitFor(() => expect(container.textContent).toContain('Пётр'));
    expect(container.textContent).toContain('@petr');
    // Мок-заглушки из старого экрана отсутствуют
    expect(container.textContent).not.toContain('Иван Иванов');
    expect(container.textContent).not.toContain('Сергей Сидоров');
  });

  it('настройки группы читаются с сервера и сохраняются PATCH-ем (G2)', async () => {
    const { container } = renderScreen();
    // Дождаться загрузки — тогда canManage = true (myRole = 'owner')
    await waitFor(() => expect(container.textContent).toContain('Рабочая группа'));
    expect(h.getChatSettings).toHaveBeenCalledWith('c1');
    const select = container.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('admin');
    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Сохранить настройки'),
    );
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn!);
    await waitFor(() => expect(h.updateChatSettings).toHaveBeenCalled());
    const patch = h.updateChatSettings.mock.calls[0][1];
    expect(patch).toMatchObject({ whoCanWrite: 'admin', allowForward: false });
  });

  it('приглашение контакта шлёт POST /:id/members (G1)', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(h.getChatInfo).toHaveBeenCalled());
    // Вкладка «Участники»
    fireEvent.click(container.querySelector('.settings-nav__item:nth-child(2)')!);
    const addBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Добавить'),
    )!;
    fireEvent.click(addBtn);
    // ContactPickerModal тянет контакты
    await waitFor(() => expect(h.getContacts).toHaveBeenCalled());
    const pick = await waitFor(() => {
      const el = Array.from(document.querySelectorAll('[role="button"]')).find((e) =>
        e.textContent?.includes('Сергей'),
      );
      if (!el) throw new Error('contact not rendered');
      return el as HTMLElement;
    });
    fireEvent.click(pick);
    await waitFor(() => expect(h.addMember).toHaveBeenCalledWith('c1', 'u9'));
  });

  it('ссылка-приглашение создаётся POST /:id/invite (G1)', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(h.getChatInfo).toHaveBeenCalled());
    const linkBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Создать ссылку'),
    )!;
    fireEvent.click(linkBtn);
    // Тик. 1796646000 J2: флаг «в контакты» по умолчанию true.
    // Тик. 1798026591 (решение 32.1): экран использует createInviteLinkV2
    // с 3 типами срока (по умолчанию permanent).
    await waitFor(() =>
      expect(h.createInviteLinkV2).toHaveBeenCalledWith('c1', {
        ttlType: 'permanent',
        durationDays: undefined,
        addToContacts: true,
      }),
    );
    const input = container.querySelector(
      'input[placeholder="Ссылка ещё не создана"], input[readonly]',
    ) as HTMLInputElement;
    expect(input.value).toBe('https://balloo.su/#/join/xyz789');
  });

  it('«Инагент»: чекбоксы стран и сохранение PUT (тик. 1798055900)', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(h.getChatInfo).toHaveBeenCalled());
    // Вкладка «СМИ» — 6-я в TABS.
    fireEvent.click(container.querySelector('.settings-nav__item:nth-child(6)')!);
    await waitFor(() => expect(h.listLocalizations).toHaveBeenCalledWith('c1'));
    await waitFor(() => expect(container.textContent).toContain('🌍 Локализация — Инагент'));

    // Отметка «Россия» загружена с сервера.
    const ruCheckbox = Array.from(container.querySelectorAll('input[type="checkbox"]')).find((c) => {
      const label = c.closest('label');
      return label?.textContent?.includes('Россия');
    }) as HTMLInputElement | undefined;
    expect(ruCheckbox).toBeTruthy();
    expect(ruCheckbox!.checked).toBe(true);

    // Снять «Россия», поставить «Литва», сохранить.
    fireEvent.click(ruCheckbox!);
    expect(ruCheckbox!.checked).toBe(false);
    const ltCheckbox = Array.from(container.querySelectorAll('input[type="checkbox"]')).find((c) => {
      const label = c.closest('label');
      return label?.textContent?.includes('Литва');
    }) as HTMLInputElement | undefined;
    expect(ltCheckbox).toBeTruthy();
    fireEvent.click(ltCheckbox!);

    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Сохранить'),
    )!;
    fireEvent.click(saveBtn);
    await waitFor(() => expect(h.updateLocalizations).toHaveBeenCalled());
    const payload = h.updateLocalizations.mock.calls[0][1];
    expect(payload).toEqual(
      expect.arrayContaining([
        { country: 'ru', isForeignAgent: false },
        { country: 'lt', isForeignAgent: true },
      ]),
    );
  });

  it('галочка «в контакты» передаётся в createInviteLink (J2)', async () => {
    const { container } = renderScreen();
    await waitFor(() => expect(h.getChatInfo).toHaveBeenCalled());
    // Снять галочку «Добавлять приглашённых в мои контакты»
    const checkbox = Array.from(container.querySelectorAll('input[type="checkbox"]')).find((c) => {
      const label = c.closest('label');
      return label?.textContent?.includes('в мои контакты');
    }) as HTMLInputElement | undefined;
    expect(checkbox).toBeTruthy();
    expect(checkbox!.checked).toBe(true);
    fireEvent.click(checkbox!);
    expect(checkbox!.checked).toBe(false);

    const linkBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Создать ссылку'),
    )!;
    fireEvent.click(linkBtn);
    await waitFor(() =>
      expect(h.createInviteLinkV2).toHaveBeenCalledWith('c1', {
        ttlType: 'permanent',
        durationDays: undefined,
        addToContacts: false,
      }),
    );
  });
});
