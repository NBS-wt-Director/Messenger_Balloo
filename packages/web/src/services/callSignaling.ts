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
import { handleCallSignal, resetEngine } from './callEngine';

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

    default:
      break;
  }
}

/** Сброс после терминального статуса (UI закрывает экран звонка). */
export function teardownCall(): void {
  resetEngine();
}