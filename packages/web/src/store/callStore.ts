// Call Store — Zustand (тик. 1797603501, экраны 1_01_10/1_01_11)
//
// Состояние звонка 1-на-1 для web-клиента:
//  - `incoming` — входящий звонок (экран входящего, тик. 1797603503);
//  - `active` — текущий/завершённый звонок с конкретным статусом (ответ 39:
//    звонящему показывается статус — «не онлайн», «отменён», «пропущен» и т.д.);
//  - `localStream`/`remoteStream` — медиапотоки WebRTC (callEngine).
//
// Источники событий: WS-кадры call.* (PresenceProvider → callSignaling) и
// REST-ответы startCall/cancelCall.

import { create } from 'zustand';

export type CallStatus =
  | 'ringing' // вызываемый набирает номер
  | 'connecting' // локальный клиент строит PeerConnection
  | 'ongoing' // разговор идёт
  | 'ended' // кто-то положил трубку
  | 'missed' // нет ответа 90 с (ответ 39)
  | 'declined' // вызываемый отклонил
  | 'cancelled' // инициатор отменил до ответа (ответ 39)
  | 'failed' // сбой/зависание — 3 попытки и полный сброс (тик. 1797603504)
  | 'offline'; // вызываемый не онлайн (ответ 39)

export interface IncomingCall {
  callId: string;
  callerId: string;
  callerName: string;
  callType: 'audio' | 'video';
  receivedAt: number;
}

export interface ActiveCall {
  callId: string;
  peerId: string;
  peerName: string;
  callType: 'audio' | 'video';
  direction: 'outgoing' | 'incoming';
  status: CallStatus;
  /** Unix-ms начала разговона (для таймераongoing). */
  startedAt: number | null;
  /** Конкретная причина для звонящего (статусы ответа 39). */
  statusMessage: string | null;
}

interface CallState {
  incoming: IncomingCall | null;
  active: ActiveCall | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  /** Тик. 1797603505 п.2: индикатор говорящего (audio level обеих сторон). */
  selfSpeaking: boolean;
  peerSpeaking: boolean;
  /** Тик. 1797603505 п.5: пауза/перевод звонка (hold). */
  hold: boolean;
  peerHold: boolean;
  /** Тик. 1797603505 п.1: демонстрация экрана активна. */
  screenSharing: boolean;
  setIncoming: (incoming: IncomingCall | null) => void;
  setActive: (active: ActiveCall | null) => void;
  patchActive: (patch: Partial<ActiveCall>) => void;
  setLocalStream: (stream: MediaStream | null) => void;
  setRemoteStream: (stream: MediaStream | null) => void;
  setSpeaking: (who: 'self' | 'peer', speaking: boolean) => void;
  setHold: (hold: boolean, peerHold?: boolean) => void;
  setScreenSharing: (on: boolean) => void;
  reset: () => void;
}

export const useCallStore = create<CallState>((set) => ({
  incoming: null,
  active: null,
  localStream: null,
  remoteStream: null,
  selfSpeaking: false,
  peerSpeaking: false,
  hold: false,
  peerHold: false,
  screenSharing: false,
  setIncoming: (incoming) => set({ incoming }),
  setActive: (active) => set({ active }),
  patchActive: (patch) =>
    set((s) => (s.active ? { active: { ...s.active, ...patch } } : s)),
  setLocalStream: (localStream) => set({ localStream }),
  setRemoteStream: (remoteStream) => set({ remoteStream }),
  setSpeaking: (who, speaking) =>
    set(who === 'self' ? { selfSpeaking: speaking } : { peerSpeaking: speaking }),
  setHold: (hold, peerHold) =>
    set(peerHold === undefined ? { hold } : { hold, peerHold }),
  setScreenSharing: (on) => set({ screenSharing: on }),
  reset: () =>
    set({
      incoming: null,
      active: null,
      localStream: null,
      remoteStream: null,
      selfSpeaking: false,
      peerSpeaking: false,
      hold: false,
      peerHold: false,
      screenSharing: false,
    }),
}));

/** Человекочитаемый статус для звонящего (ответ 39: показывать конкретный). */
export const callStatusText = (status: CallStatus): string => {
  switch (status) {
    case 'ringing':
      return 'Вызов…';
    case 'connecting':
      return 'Соединение…';
    case 'ongoing':
      return 'Идёт звонок';
    case 'ended':
      return 'Звонок завершён';
    case 'missed':
      return 'Нет ответа';
    case 'declined':
      return 'Абонент отклонил звонок';
    case 'cancelled':
      return 'Звонок отменён';
    case 'failed':
      return 'Сбой соединения';
    case 'offline':
      return 'Абонент не в сети';
    default:
      return '';
  }
};