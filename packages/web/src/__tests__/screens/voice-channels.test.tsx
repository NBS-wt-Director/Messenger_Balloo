// Тик. 1798055407 — экран голосовых каналов группы (MVP1): список каналов,
// вход/выход, микрофон, список участников и модерация (В-3).

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const loadVoiceChannels = vi.fn();
const joinVoiceChannel = vi.fn();
const leaveVoiceChannel = vi.fn();
const setVoiceMic = vi.fn();
const muteVoiceUser = vi.fn();
const pinVoiceUser = vi.fn();
const unpinVoiceUser = vi.fn();
const kickVoiceUser = vi.fn();

vi.mock('@/services/voiceChannelService', () => ({
  loadVoiceChannels: (...args: unknown[]) => loadVoiceChannels(...args),
  joinVoiceChannel: (...args: unknown[]) => joinVoiceChannel(...args),
  leaveVoiceChannel: (...args: unknown[]) => leaveVoiceChannel(...args),
  setVoiceMic: (...args: unknown[]) => setVoiceMic(...args),
  muteVoiceUser: (...args: unknown[]) => muteVoiceUser(...args),
  pinVoiceUser: (...args: unknown[]) => pinVoiceUser(...args),
  unpinVoiceUser: (...args: unknown[]) => unpinVoiceUser(...args),
  kickVoiceUser: (...args: unknown[]) => kickVoiceUser(...args),
}));

const getChatInfo = vi.fn();

vi.mock('@/services/api', () => ({
  api: {
    getChatInfo: (...args: unknown[]) => getChatInfo(...args),
  },
}));

vi.mock('@/components/chrome/PageChrome', () => ({
  PageChrome: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import VoiceChannelsScreen from '../../screens/voice/VoiceChannelsScreen';
import { useVoiceChannelStore } from '@/store/voiceChannelStore';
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

const channelEmpty = {
  id: 'ch1',
  chatId: 'chat-1',
  name: 'Общий',
  position: 0,
  isDefault: true,
  limit: 10,
  activeCount: 0,
  members: [],
};

const channelWithMember = {
  ...channelEmpty,
  activeCount: 2,
  members: [
    { userId: 'u2', displayName: 'Мария', micMuted: false, pinned: false, joinedAt: 1, active: true },
    { userId: 'u1', displayName: 'Я', micMuted: true, pinned: false, joinedAt: 2, active: true },
  ],
};

function renderScreen() {
  return render(
    <MemoryRouter initialEntries={['/group/chat-1/voice']}>
      <Routes>
        <Route path="/group/:chatId/voice" element={<VoiceChannelsScreen />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useVoiceChannelStore.getState().reset();
  useAuthStore.setState({ user: me, isAuthenticated: true });
  getChatInfo.mockResolvedValue({ name: 'Команда', role: 'member' });
  loadVoiceChannels.mockResolvedValue({ ok: true });
  joinVoiceChannel.mockResolvedValue({ ok: true });
  leaveVoiceChannel.mockResolvedValue({ ok: true });
  setVoiceMic.mockResolvedValue({ ok: true });
  muteVoiceUser.mockResolvedValue({ ok: true });
  pinVoiceUser.mockResolvedValue({ ok: true });
  unpinVoiceUser.mockResolvedValue({ ok: true });
  kickVoiceUser.mockResolvedValue({ ok: true });
});

describe('VoiceChannelsScreen — голосовые каналы (тик. 1798055407)', () => {
  it('список каналов и «Войти в канал» вызывают joinVoiceChannel', async () => {
    useVoiceChannelStore.getState().setChannels([channelEmpty]);
    useVoiceChannelStore.getState().setChatId('chat-1');

    renderScreen();

    expect(screen.getByText('🔊 Общий')).toBeInTheDocument();
    expect(screen.getByText('👥 0/10')).toBeInTheDocument();
    expect(screen.getByText('В канале пока никого')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Войти в канал' }));
    await waitFor(() => {
      expect(joinVoiceChannel).toHaveBeenCalledWith('chat-1', 'ch1');
    });
    expect(loadVoiceChannels).toHaveBeenCalledWith('chat-1', 'member');
  });

  it('в канале: участники, микрофон и «Отключиться»', async () => {
    useVoiceChannelStore.getState().setChannels([channelWithMember]);
    useVoiceChannelStore.getState().setChatId('chat-1');

    renderScreen();

    expect(screen.getByText('Мария')).toBeInTheDocument();
    expect(screen.getByText('Я (вы)')).toBeInTheDocument();
    expect(screen.getByText('🎤 говорит')).toBeInTheDocument();
    expect(screen.getByText('🔇 микрофон выключен')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Включить микрофон'));
    await waitFor(() => {
      expect(setVoiceMic).toHaveBeenCalledWith('chat-1', 'ch1', false);
    });

    fireEvent.click(screen.getByTitle('Отключиться от канала'));
    await waitFor(() => {
      expect(leaveVoiceChannel).toHaveBeenCalledWith('chat-1', 'ch1');
    });
  });

  it('модератор видит кнопки mute/pin/kick и мьютит участника (В-3)', async () => {
    useVoiceChannelStore.getState().setChannels([channelWithMember]);
    useVoiceChannelStore.getState().setChatId('chat-1');
    useVoiceChannelStore.getState().setMyRole('moderator');
    getChatInfo.mockResolvedValue({ name: 'Команда', role: 'moderator' });

    renderScreen();

    await waitFor(() => {
      expect(loadVoiceChannels).toHaveBeenCalledWith('chat-1', 'moderator');
    });

    fireEvent.click(screen.getByRole('button', { name: '🔇 Микрофон' }));
    await waitFor(() => {
      expect(muteVoiceUser).toHaveBeenCalledWith('chat-1', 'ch1', 'u2', true);
    });

    fireEvent.click(screen.getByRole('button', { name: '📌 На трибуну' }));
    await waitFor(() => {
      expect(pinVoiceUser).toHaveBeenCalledWith('chat-1', 'ch1', 'u2');
    });

    fireEvent.click(screen.getByRole('button', { name: '🚪 Выгнать' }));
    await waitFor(() => {
      expect(kickVoiceUser).toHaveBeenCalledWith('chat-1', 'ch1', 'u2');
    });
  });

  it('участник не видит кнопок модерации', async () => {
    useVoiceChannelStore.getState().setChannels([channelWithMember]);
    useVoiceChannelStore.getState().setChatId('chat-1');
    useVoiceChannelStore.getState().setMyRole('member');

    renderScreen();

    await waitFor(() => {
      expect(loadVoiceChannels).toHaveBeenCalledWith('chat-1', 'member');
    });
    expect(screen.queryByRole('button', { name: '🔇 Микрофон' })).toBeNull();
    expect(screen.queryByRole('button', { name: '🚪 Выгнать' })).toBeNull();
  });
});
