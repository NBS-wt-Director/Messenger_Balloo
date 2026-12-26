// groupCallStore.ts — состояние группового звонка (тик. 1797603508)
//
// Сигнализация группового звонка на web-клиенте:
//  - `invite` — входящее приглашение (WS-кадр `call.group.incoming`);
//  - `active` — текущий групповой звонок: участники, статус, инициатор.
//
// Медиастек SFU mediasoup (тик. 1798282000) — `localStream` (мой микрофон/
// камера), `remoteStreams`/`remoteProducers` (потоки участников, ключ —
// producerId), `mediaReady`/`mediaError`. Пишет их `groupCallEngine`.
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

/** Метаданные чужого потока (producer) в звонке. */
export interface GroupCallRemoteProducer {
  producerId: string;
  userId: string;
  kind: 'audio' | 'video';
  displayName: string;
  /** 'camera' | 'screen' (appData клиента-публикатора). */
  source: string | null;
}

interface GroupCallStoreState {
  invite: GroupCallInvite | null;
  active: GroupCallState | null;
  setInvite: (invite: GroupCallInvite | null) => void;
  setActive: (active: GroupCallState | null) => void;
  patchActive: (patch: Partial<GroupCallState>) => void;
  reset: () => void;
  // ── Медиастек (тик. 1798282000) ──
  /** Транспорты подняты, подписки созданы — экран может показывать видео. */
  mediaReady: boolean;
  /** Понятная текст ошибки медиа (нет доступа к камере, медиастек выключен). */
  mediaError: string | null;
  /** Мой локальный поток (микрофон/камера) — превью на экране. */
  localStream: MediaStream | null;
  /** producerId → MediaStream участника (трек consumer). */
  remoteStreams: Record<string, MediaStream>;
  /** producerId → метаданные потока участника. */
  remoteProducers: Record<string, GroupCallRemoteProducer>;
  setMediaReady: (ready: boolean) => void;
  setMediaError: (error: string | null) => void;
  setLocalStream: (stream: MediaStream | null) => void;
  addRemoteProducer: (
    info: GroupCallRemoteProducer,
    stream: MediaStream
  ) => void;
  removeRemoteProducer: (producerId: string) => void;
  resetMedia: () => void;
}

const EMPTY_MEDIA = {
  mediaReady: false,
  mediaError: null,
  localStream: null,
  remoteStreams: {},
  remoteProducers: {},
} as const;

export const useGroupCallStore = create<GroupCallStoreState>((set) => ({
  invite: null,
  active: null,
  ...EMPTY_MEDIA,
  setInvite: (invite) => set({ invite }),
  setActive: (active) => set({ active }),
  patchActive: (patch) =>
    set((s) => (s.active ? { active: { ...s.active, ...patch } } : s)),
  reset: () => set({ invite: null, active: null, ...EMPTY_MEDIA }),
  setMediaReady: (mediaReady) => set({ mediaReady }),
  setMediaError: (mediaError) => set({ mediaError }),
  setLocalStream: (localStream) => set({ localStream }),
  addRemoteProducer: (info, stream) =>
    set((s) => ({
      remoteProducers: { ...s.remoteProducers, [info.producerId]: info },
      remoteStreams: { ...s.remoteStreams, [info.producerId]: stream },
    })),
  removeRemoteProducer: (producerId) =>
    set((s) => {
      const remoteStreams = { ...s.remoteStreams };
      const remoteProducers = { ...s.remoteProducers };
      delete remoteStreams[producerId];
      delete remoteProducers[producerId];
      return { remoteStreams, remoteProducers };
    }),
  resetMedia: () => set({ ...EMPTY_MEDIA }),
}));
