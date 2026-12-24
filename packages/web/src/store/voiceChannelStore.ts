// voiceChannelStore.ts — состояние голосовых каналов группы (тик. 1798055407)
//
// Сигнализация MVP1 (решения владельца 24.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §33):
//  - список каналов группы (в MVP1 один «Общий»);
//  - присутствие: участники канала, микрофон, «трибуна» (pin);
//  - медиа-транспорт (mediasoup + coturn) подключается отдельным батчем
//    после шага владельца R3 (тик. 1797603502).

import { create } from 'zustand';

export interface VoiceChannelMember {
  userId: string;
  displayName: string;
  micMuted: boolean;
  pinned: boolean;
  joinedAt: number;
  active: boolean;
}

export interface VoiceChannelState {
  id: string;
  chatId: string;
  name: string;
  position: number;
  isDefault: boolean;
  limit: number;
  activeCount: number;
  members: VoiceChannelMember[];
}

interface VoiceChannelStoreState {
  chatId: string | null;
  myRole: string;
  channels: VoiceChannelState[];
  loading: boolean;
  error: string | null;
  setChatId: (chatId: string | null) => void;
  setMyRole: (role: string) => void;
  setChannels: (channels: VoiceChannelState[]) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  reset: () => void;
}

export const useVoiceChannelStore = create<VoiceChannelStoreState>((set) => ({
  chatId: null,
  myRole: '',
  channels: [],
  loading: false,
  error: null,
  setChatId: (chatId) => set({ chatId }),
  setMyRole: (myRole) => set({ myRole }),
  setChannels: (channels) => set({ channels }),
  setLoading: (loading) => set({ loading }),
  setError: (error) => set({ error }),
  reset: () => set({ chatId: null, myRole: '', channels: [], loading: false, error: null }),
}));
