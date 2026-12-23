// groupCallStore.ts — состояние группового звонка (тик. 1797603508)
//
// Сигнализация группового звонка на web-клиенте (медиа-транспорт — mediasoup,
// отдельный батч после coturn):
//  - `invite` — входящее приглашение (WS-кадр `call.group.incoming`);
//  - `active` — текущий групповой звонок: участники, статус, инициатор.
//
// Источники: REST (`/api/calls/group*`) и WS-кадры `call.group.*`
// (PresenceProvider → callSignaling.handleGroupCallWsEvent).

import { create } from 'zustand';

export interface GroupCallParticipant {
  userId: string;
  displayName: string;
  isMuted: boolean;
  videoOn: boolean;
  isScreenSharing: boolean;
  joinedAt: number;
}

export interface GroupCallInvite {
  callId: string;
  chatId: string;
  initiatorId: string;
  initiatorName: string;
  callType: 'audio' | 'video';
  participantLimit: number;
}

export interface GroupCallState {
  callId: string;
  chatId: string;
  type: 'audio' | 'video';
  status: 'ongoing' | 'ended';
  initiatorId: string;
  startedAt: number;
  participants: GroupCallParticipant[];
}

interface GroupCallStoreState {
  invite: GroupCallInvite | null;
  active: GroupCallState | null;
  setInvite: (invite: GroupCallInvite | null) => void;
  setActive: (active: GroupCallState | null) => void;
  patchActive: (patch: Partial<GroupCallState>) => void;
  reset: () => void;
}

export const useGroupCallStore = create<GroupCallStoreState>((set) => ({
  invite: null,
  active: null,
  setInvite: (invite) => set({ invite }),
  setActive: (active) => set({ active }),
  patchActive: (patch) =>
    set((s) => (s.active ? { active: { ...s.active, ...patch } } : s)),
  reset: () => set({ invite: null, active: null }),
}));
