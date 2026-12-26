// Тик. 1797603508 — экран группового звонка (сигнализация): список
// участников, «Покинуть звонок», «Завершить звонок» и мьют участника
// для инициатора/админа (решение 37.6). Медиа-транспорт не проверяется.

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const leaveGroupCall = vi.fn();
const endGroupCall = vi.fn();
const muteParticipant = vi.fn();
const refreshGroupCall = vi.fn();

// Медиастек (тик. 1798282000): движок подменён — экран проверяется на
// вызовы join/leave и на кнопки микрофон/камера/демонстрация.
const joinGroupCallMedia = vi.fn();
const leaveGroupCallMedia = vi.fn();
const setAudioEnabled = vi.fn();
const setVideoEnabled = vi.fn();
const toggleScreenShare = vi.fn();

vi.mock('@/services/groupCallService', () => ({
  leaveGroupCall: (...args: unknown[]) => leaveGroupCall(...args),
  endGroupCall: (...args: unknown[]) => endGroupCall(...args),
  muteParticipant: (...args: unknown[]) => muteParticipant(...args),
  refreshGroupCall: (...args: unknown[]) => refreshGroupCall(...args),
}));

vi.mock('@/services/groupCallEngine', () => ({
  joinGroupCallMedia: (...args: unknown[]) => joinGroupCallMedia(...args),
  leaveGroupCallMedia: (...args: unknown[]) => leaveGroupCallMedia(...args),
  setAudioEnabled: (...args: unknown[]) => setAudioEnabled(...args),
  setVideoEnabled: (...args: unknown[]) => setVideoEnabled(...args),
  toggleScreenShare: (...args: unknown[]) => toggleScreenShare(...args),
}));

vi.mock('@/services/api', () => ({
  api: {
    getChatInfo: vi.fn(() => Promise.resolve({ name: 'Команда', role: 'member' })),
  },
}));

// Каркас (шапка/подвал/левая панель) в этом тесте не интересует.
vi.mock('@/components/chrome/PageChrome', () => ({
  PageChrome: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import GroupCallScreen from '../../screens/group-call/GroupCallScreen';
import { useGroupCallStore } from '@/store/groupCallStore';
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

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/group-call']}>
      <GroupCallScreen />
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useGroupCallStore.getState().reset();
  useAuthStore.setState({ user: me, isAuthenticated: true });
  leaveGroupCall.mockResolvedValue({ ok: true });
  endGroupCall.mockResolvedValue({ ok: true });
  muteParticipant.mockResolvedValue({ ok: true });
  refreshGroupCall.mockResolvedValue(undefined);
  joinGroupCallMedia.mockResolvedValue({ ok: true });
  leaveGroupCallMedia.mockResolvedValue(undefined);
  setVideoEnabled.mockResolvedValue({ ok: true });
  toggleScreenShare.mockResolvedValue({ ok: true });
});

describe('GroupCallScreen — экран группового звонка (тик. 1797603508)', () => {
  it('без активного звонка — пустое состояние', () => {
    renderScreen();
    expect(screen.getByText('Активного группового звонка нет')).toBeInTheDocument();
  });

  it('активный звонок: участники, чипы и «Покинуть звонок»', async () => {
    useGroupCallStore.getState().setActive({
      callId: 'g1',
      chatId: 'chat-1',
      type: 'audio',
      status: 'ongoing',
      initiatorId: 'u9',
      startedAt: Date.now(),
      participants: [
        { userId: 'u2', displayName: 'Мария', isMuted: false, videoOn: false, isScreenSharing: false, joinedAt: 0 },
        { userId: 'u1', displayName: 'Я', isMuted: true, videoOn: false, isScreenSharing: false, joinedAt: 0 },
      ],
    });

    const { container } = renderScreen();

    expect(container.querySelector('.group-call__grid')).not.toBeNull();
    expect(screen.getByText('Мария')).toBeInTheDocument();
    expect(screen.getByText('Я (вы)')).toBeInTheDocument();
    expect(screen.getByText('🎤 микрофон включён')).toBeInTheDocument();
    expect(screen.getByText('🔇 микрофон выключен')).toBeInTheDocument();
    expect(screen.getByText('👥 2')).toBeInTheDocument();
    expect(screen.getByTitle('Покинуть звонок')).toBeInTheDocument();
    // Инициатор — не я, роль member → «Завершить звонок» скрыто
    await waitFor(() => {
      expect(refreshGroupCall).toHaveBeenCalledWith('g1');
    });
  });

  it('«Покинуть звонок» вызывает leaveGroupCall', () => {
    useGroupCallStore.getState().setActive({
      callId: 'g1',
      chatId: 'chat-1',
      type: 'audio',
      status: 'ongoing',
      initiatorId: 'u2',
      startedAt: Date.now(),
      participants: [
        { userId: 'u2', displayName: 'Мария', isMuted: false, videoOn: false, isScreenSharing: false, joinedAt: 0 },
      ],
    });

    renderScreen();
    fireEvent.click(screen.getByTitle('Покинуть звонок'));

    expect(leaveGroupCall).toHaveBeenCalledWith('g1');
  });

  it('инициатор видит «Завершить звонок» и мьют участников (37.6)', async () => {
    useAuthStore.setState({ user: me, isAuthenticated: true });
    useGroupCallStore.getState().setActive({
      callId: 'g1',
      chatId: 'chat-1',
      type: 'audio',
      status: 'ongoing',
      initiatorId: 'u1', // я — инициатор
      startedAt: Date.now(),
      participants: [
        { userId: 'u1', displayName: 'Я', isMuted: false, videoOn: false, isScreenSharing: false, joinedAt: 0 },
        { userId: 'u2', displayName: 'Мария', isMuted: false, videoOn: false, isScreenSharing: false, joinedAt: 0 },
      ],
    });

    renderScreen();

    expect(screen.getByRole('button', { name: 'Завершить звонок' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отключить микрофон' }));

    await waitFor(() => {
      expect(muteParticipant).toHaveBeenCalledWith('g1', 'u2', true);
    });
  });

  // ── Медиастек (тик. 1798282000) ──

  const activeCall = (overrides: Record<string, unknown> = {}) =>
    useGroupCallStore.getState().setActive({
      callId: 'g1',
      chatId: 'chat-1',
      type: 'audio',
      status: 'ongoing',
      initiatorId: 'u9',
      startedAt: Date.now(),
      participants: [
        { userId: 'u2', displayName: 'Мария', isMuted: false, videoOn: false, isScreenSharing: false, joinedAt: 0 },
        { userId: 'u1', displayName: 'Я', isMuted: false, videoOn: false, isScreenSharing: false, joinedAt: 0 },
      ],
      ...overrides,
    });

  it('вход на экран поднимает медиастек, уход — освобождает', async () => {
    activeCall();
    const { unmount } = renderScreen();

    await waitFor(() => {
      expect(joinGroupCallMedia).toHaveBeenCalledWith('g1', 'audio');
    });

    unmount();
    expect(leaveGroupCallMedia).toHaveBeenCalled();
  });

  it('видео-плитки: локальный поток и поток участника', () => {
    activeCall();
    useGroupCallStore.setState({
      localStream: {} as MediaStream,
      remoteProducers: {
        'p-1': { producerId: 'p-1', userId: 'u2', kind: 'video', displayName: 'Мария', source: 'camera' },
      },
      remoteStreams: { 'p-1': {} as MediaStream },
      mediaReady: true,
    });

    const { container } = renderScreen();

    expect(container.querySelector('[data-testid="group-call-local-video"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="group-call-video-u2"]')).not.toBeNull();
    expect(screen.getByTestId('group-call-media-status')).toHaveTextContent('🟢 медиа');
  });

  it('кнопки микрофон / камера / демонстрация экрана зовут движок', async () => {
    activeCall();
    renderScreen();

    fireEvent.click(screen.getByTitle('Выключить микрофон'));
    expect(setAudioEnabled).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByTitle('Включить камеру'));
    await waitFor(() => {
      expect(setVideoEnabled).toHaveBeenCalledWith(true);
    });

    fireEvent.click(screen.getByTitle('Демонстрация экрана'));
    await waitFor(() => {
      expect(toggleScreenShare).toHaveBeenCalled();
    });
  });

  it('ошибка медиа показывается на экране', () => {
    activeCall();
    useGroupCallStore.getState().setMediaError('Нет доступа к микрофону/камере — разрешите доступ в браузере');

    renderScreen();

    expect(screen.getByTestId('group-call-media-error')).toHaveTextContent('Нет доступа к микрофону/камере');
    expect(screen.getByTestId('group-call-media-status')).toHaveTextContent('⚠️ медиа');
  });
});
