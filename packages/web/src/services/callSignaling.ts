// callSignaling.ts — обработка WS-событий звонков (тик. 1797603501 п.3/п.5)
//
// PresenceProvider держит единственный WS-сокет приложения (на сервере
// roomManager хранит по одному соединению на пользователя). Здесь кадры
// `call.*` раскладываются по callStore и передаются в callEngine:
//  - call.incoming  → экран входящего звонка (тик. 1797603503);
//  - call.answered  → ongoing + таймер разговора;
//  - call.declined  → «абонент отклонил звонок» (звонящему);
//  - call.ended     → «звонок завершён»;
//  - call.cancelled → «звонящий отменил звонок» (ответ 39);
//  - call.missed    → «нет ответа» (90 с, ответ 39);
//  - call.failed    → сбой/зависание (тик. 1797603504);
//  - call.signal    → SDP/ICE в callEngine.

import { useCallStore } from '@/store/callStore';
import { useGroupCallStore } from '@/store/groupCallStore';
import { handleCallSignal, resetEngine } from './callEngine';
import { refreshGroupCall } from './groupCallService';
import {
  handleProducerClosed,
  handleProducerNew,
  leaveGroupCallMedia as teardownGroupCallMedia,
} from './groupCallEngine';

export function handleCallWsEvent(data: any): void {
  const store = useCallStore.getState();
  const callId = typeof data.callId === 'string' ? data.callId : null;

  switch (data.type) {
    case 'call.incoming': {
      // Входящий звонок показываем только если сейчас нет активного звонка.
      if (!store.active && callId) {
        store.setIncoming({
          callId,
          callerId: String(data.callerId ?? ''),
          callerName: String(data.callerName ?? 'Абонент'),
          callType: data.callType === 'video' ? 'video' : 'audio',
          receivedAt: Date.now(),
        });
      }
      break;
    }

    case 'call.answered': {
      if (store.active && callId === store.active.callId) {
        store.patchActive({ status: 'ongoing', startedAt: Date.now() });
      }
      break;
    }

    case 'call.declined': {
      if (store.active && callId === store.active.callId) {
        store.patchActive({
          status: 'declined',
          statusMessage: 'Абонент отклонил звонок',
        });
      }
      break;
    }

    case 'call.ended': {
      if (store.active && callId === store.active.callId) {
        store.patchActive({ status: 'ended', statusMessage: 'Звонок завершён' });
      }
      if (store.incoming && callId === store.incoming.callId) {
        store.setIncoming(null);
      }
      break;
    }

    case 'call.cancelled': {
      // Вторая сторона: входящий экран закрывается, «звонящий отменил звонок».
      if (store.incoming && callId === store.incoming.callId) {
        store.setIncoming(null);
      }
      if (store.active && callId === store.active.callId) {
        store.patchActive({
          status: 'cancelled',
          statusMessage: 'Звонящий отменил звонок',
        });
      }
      break;
    }

    case 'call.missed': {
      // Нет ответа 90 с (ответ 39): обе стороны получают конкретный статус.
      if (store.incoming && callId === store.incoming.callId) {
        store.setIncoming(null);
      }
      if (store.active && callId === store.active.callId) {
        store.patchActive({ status: 'missed', statusMessage: 'Нет ответа' });
      }
      break;
    }

    case 'call.failed': {
      if (store.active && callId === store.active.callId) {
        store.patchActive({
          status: 'failed',
          statusMessage:
            typeof data.reason === 'string' && data.reason
              ? data.reason
              : 'Сбой соединения',
        });
      }
      if (store.incoming && callId === store.incoming.callId) {
        store.setIncoming(null);
      }
      break;
    }

    case 'call.signal': {
      if (callId && data.from && data.data) {
        void handleCallSignal(callId, String(data.from), data.data);
      }
      break;
    }

    // ---- Групповые звонки (тик. 1797603508) ----

    case 'call.group.incoming': {
      // Приглашение показываем, только если сейчас нет активного звонка.
      const groupStore = useGroupCallStore.getState();
      if (!groupStore.active && callId) {
        groupStore.setInvite({
          callId,
          chatId: String(data.chatId ?? ''),
          initiatorId: String(data.initiatorId ?? ''),
          initiatorName: String(data.initiatorName ?? 'Участник'),
          callType: data.callType === 'video' ? 'video' : 'audio',
          participantLimit: Number(data.participantLimit ?? 30),
        });
      }
      break;
    }

    case 'call.group.joined': {
      const groupStore = useGroupCallStore.getState();
      if (groupStore.active && callId === groupStore.active.callId) {
        void refreshGroupCall(callId);
      }
      break;
    }

    case 'call.group.left': {
      const groupStore = useGroupCallStore.getState();
      if (groupStore.active && callId === groupStore.active.callId) {
        void refreshGroupCall(callId);
      }
      break;
    }

    case 'call.group.muted': {
      const groupStore = useGroupCallStore.getState();
      if (groupStore.active && callId === groupStore.active.callId) {
        void refreshGroupCall(callId);
      }
      break;
    }

    case 'call.group.ended': {
      const groupStore = useGroupCallStore.getState();
      if (groupStore.active && callId === groupStore.active.callId) {
        groupStore.patchActive({ status: 'ended' });
      }
      groupStore.setInvite(null);
      // Тик. 1798282000: звонок завершён — снимаем медиа (транспорты, треки).
      void teardownGroupCallMedia();
      break;
    }

    // ---- Медиастек группового звонка (тик. 1798282000) ----

    case 'call.group.producer.new': {
      // Участник опубликовал поток — подписываемся на него.
      if (callId && typeof data.producerId === 'string') {
        void handleProducerNew(callId, {
          producerId: data.producerId,
          userId: String(data.userId ?? ''),
          kind: data.kind === 'video' ? 'video' : 'audio',
          displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
          source: typeof data.source === 'string' ? data.source : null,
        });
      }
      break;
    }

    case 'call.group.producer.closed': {
      if (callId && typeof data.producerId === 'string') {
        void handleProducerClosed(callId, data.producerId);
      }
      break;
    }

    default:
      break;
  }
}

/** Сброс после терминального статуса (UI закрывает экран звонка). */
export function teardownCall(): void {
  resetEngine();
}