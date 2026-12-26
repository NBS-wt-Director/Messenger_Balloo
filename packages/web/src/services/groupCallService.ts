// groupCallService.ts — клиентская сигнализация групповых звонков
// (тик. 1797603508, решения 37.1–37.6 от 19.12.2026).
//
// Тонкая обёртка над REST `/api/calls/group*`: обновляет groupCallStore и
// возвращает результат без исключений, чтобы экраны и оверлеи могли показать
// текст ошибки. Медиа-транспорт (mediasoup + coturn) — отдельный батч после
// шага владельца R3; здесь только сигнализация и состояние.

import { api } from './api';
import {
  useGroupCallStore,
  type GroupCallState,
  type GroupCallParticipant,
} from '@/store/groupCallStore';

export interface GroupCallActionResult {
  ok: boolean;
  error?: string;
  /** callId — для навигации на экран звонка. */
  callId?: string;
}

interface GroupCallViewParticipant {
  userId: string;
  displayName?: string;
  isMuted?: boolean;
  videoOn?: boolean;
  isScreenSharing?: boolean;
  joinedAt?: number;
}

interface GroupCallView {
  id: string;
  chatId: string;
  type?: string;
  status?: string;
  initiatorId?: string;
  startedAt?: number;
  participants?: GroupCallViewParticipant[];
}

const toState = (view: GroupCallView): GroupCallState => ({
  callId: view.id,
  chatId: view.chatId,
  type: view.type === 'video' ? 'video' : 'audio',
  status: view.status === 'ended' ? 'ended' : 'ongoing',
  initiatorId: view.initiatorId ?? '',
  // Тик. 1798281147: сервер отдаёт startedAt в unix-СЕКундах (Call.startedAt —
  // BigInt, см. groupCallService.toGroupCallView), а таймер экрана считает
  // разницу с Date.now() (миллисекунды). Без перевода таймер показывал
  // абсурдные значения («499023:…»). Та же convention, что у истории звонков
  // (CallsScreen: new Date(Number(timestamp) * 1000)).
  startedAt: view.startedAt ? view.startedAt * 1000 : Date.now(),
  participants: (view.participants ?? []).map((p): GroupCallParticipant => ({
    userId: p.userId,
    displayName: p.displayName || p.userId,
    isMuted: !!p.isMuted,
    videoOn: !!p.videoOn,
    isScreenSharing: !!p.isScreenSharing,
    joinedAt: Number(p.joinedAt ?? 0),
  })),
});

const errText = (err: unknown): string => {
  const message = (err as { message?: string })?.message;
  return message && message !== 'Failed to fetch'
    ? message
    : 'Не удалось выполнить действие. Проверьте соединение и попробуйте снова.';
};

/** Начать групповой звонок в чате (37.2). При активном звонке — 37.6. */
export async function startGroupCall(
  chatId: string,
  type: 'audio' | 'video' = 'audio'
): Promise<GroupCallActionResult> {
  try {
    const res = await api.startGroupCall(chatId, type);
    const view = res?.call as GroupCallView | undefined;
    if (!view?.id) return { ok: false, error: 'Сервер не вернул звонок' };
    useGroupCallStore.getState().setActive(toState(view));
    return { ok: true, callId: view.id };
  } catch (err) {
    const apiErr = err as { code?: string; callId?: string; message?: string };
    // 409 GROUP_CALL_ACTIVE: админ/инициатор решает — заменить текущий звонок.
    if (apiErr?.code === 'GROUP_CALL_ACTIVE' && apiErr.callId) {
      const confirmed = window.confirm(
        'В группе уже идёт звонок. Завершить текущий и начать новый?'
      );
      if (!confirmed) return { ok: false, error: 'Звонок не начат' };
      try {
        const res = await api.startGroupCall(chatId, type, true);
        const view = res?.call as GroupCallView | undefined;
        if (!view?.id) return { ok: false, error: 'Сервер не вернул звонок' };
        useGroupCallStore.getState().setActive(toState(view));
        return { ok: true, callId: view.id };
      } catch (err2) {
        return { ok: false, error: errText(err2) };
      }
    }
    return { ok: false, error: errText(err) };
  }
}

/** Войти в звонок по приглашению (37.3/37.5). */
export async function joinGroupCall(callId: string): Promise<GroupCallActionResult> {
  try {
    const res = await api.joinGroupCall(callId);
    const view = res?.call as GroupCallView | undefined;
    const store = useGroupCallStore.getState();
    store.setInvite(null);
    if (!view?.id) return { ok: false, error: 'Сервер не вернул звонок' };
    store.setActive(toState(view));
    return { ok: true, callId: view.id };
  } catch (err) {
    useGroupCallStore.getState().setInvite(null);
    return { ok: false, error: errText(err) };
  }
}

/** Выйти из звонка; если звонка больше нет — сбросить состояние. */
export async function leaveGroupCall(callId: string): Promise<GroupCallActionResult> {
  try {
    const res = await api.leaveGroupCall(callId);
    const view = res?.call as GroupCallView | undefined;
    if (!view?.id) return { ok: false, error: 'Сервер не вернул звонок' };
    if (view.status === 'ended') {
      useGroupCallStore.getState().setActive(null);
    } else {
      useGroupCallStore.getState().setActive(toState(view));
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errText(err) };
  }
}

/** Завершить звонок (37.6: инициатор или админ). */
export async function endGroupCall(callId: string): Promise<GroupCallActionResult> {
  try {
    await api.endGroupCall(callId);
    useGroupCallStore.getState().setActive(null);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errText(err) };
  }
}

/** Отключить/включить микрофон участника (37.6). */
export async function muteParticipant(
  callId: string,
  userId: string,
  muted = true
): Promise<GroupCallActionResult> {
  try {
    const res = await api.muteGroupParticipant(callId, userId, muted);
    const view = res?.call as GroupCallView | undefined;
    if (view?.id) useGroupCallStore.getState().setActive(toState(view));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errText(err) };
  }
}

/** Синхронизация активного звонка с сервером (WS-события/возврат на экран). */
export async function refreshGroupCall(callId: string): Promise<void> {
  try {
    const res = await api.getGroupCall(callId);
    const view = res?.call as GroupCallView | undefined;
    if (!view?.id) return;
    useGroupCallStore.getState().setActive(toState(view));
  } catch {
    /* сеть/404 — оставим текущее состояние */
  }
}
