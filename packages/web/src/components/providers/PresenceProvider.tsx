// PresenceProvider — глобальный слушатель WS presence (тикет 1795560001)
//
// Сервер рассылает `presence.update.broadcast` всем подключённым
// (packages/server/src/ws/handlers.ts:362-378). ChatViewScreen слушает WS
// только пока открыт конкретный чат, а статус «онлайн» нужен и на /contacts,
// и в шапке, и в публичном профиле. Поэтому держим отдельный сокет на всё
// приложение и пишем presence в usePresenceStore.
//
// Сокет не отправляет chat.join — только слушает broadcast-события.

import { useEffect } from 'react';
import { useAuth } from './AuthProvider';
import { usePresenceStore } from '@/store/presenceStore';
import { useFooterTickerStore } from '@balloo/ui';
import { attachCallSocket } from '@/services/callEngine';
import { handleCallWsEvent } from '@/services/callSignaling';
import { handleVoiceWsEvent } from '@/services/voiceChannelService';

export function PresenceProvider({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuth().isAuthenticated;

  useEffect(() => {
    if (!isAuthenticated) return;

    const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3100';
    let ws: WebSocket | null = null;
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    // Тик. 1796646000 S14: push в фоне. Пока вкладка скрыта, пользователь не
    // видит приложение, но открытый WS сервер считал его «онлайн» и не слал
    // VAPID-push (messageService отбирает получателей по !isUserOnline).
    // presence.update(away) переводит статус в неактивный → push уходит; при
    // возврате на вкладку — снова online, push снова молчит. Тот же статус
    // значит «отошёл» в списке контактов, отдельный протокол не нужен.
    //
    // Слушатель регистрируется ОДИН раз на эффект, а не внутри connect:
    // connect вызывается на каждое переподключение, и слушателей накопилось бы
    // по одному на обрыв сокета (дубли кадров presence в онлайне).
    const onVisibility = () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(
        JSON.stringify({
          type: 'presence.update',
          status: document.visibilityState === 'hidden' ? 'away' : 'online',
        })
      );
    };
    document.addEventListener('visibilitychange', onVisibility);

    const connect = async () => {
      if (cancelled) return;
      try {
        const response = await fetch(`${API_BASE}/api/auth/ws-token`, {
          method: 'GET',
          credentials: 'include',
        });
        if (!response.ok || cancelled) return;
        const { token } = await response.json();
        const wsUrl = `${API_BASE.replace('http', 'ws')}/ws/?token=${token}`;
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
          // Тик. 1796646000 S14: страница могла уйти в фон раньше, чем сокет
          // поднялся (переподключение при скрытой вкладке) — сразу сообщаем
          // актуальное состояние, иначе сервер считает пользователя активным.
          if (document.visibilityState === 'hidden') {
            ws?.send(JSON.stringify({ type: 'presence.update', status: 'away' }));
          }
          // Тик. 1797603501: тот же сокет — сигнализация звонков (на сервере
          // roomManager хранит по одному соединению на пользователя, второй
          // сокет для звонков затирал бы presence).
          attachCallSocket(ws);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'presence.update.broadcast' && data.userId) {
              const status =
                data.status === 'online' ? 'online'
                : data.status === 'away' ? 'away'
                : 'offline';
              usePresenceStore.getState().setPresence(data.userId, status);
            }

            // Тик. 1797603501: кадры звонков (call.*) — в callStore/callEngine.
            if (typeof data.type === 'string' && data.type.startsWith('call.')) {
              handleCallWsEvent(data);
            }

            // Тик. 1798055407: кадры голосовых каналов (voice.*).
            if (typeof data.type === 'string' && data.type.startsWith('voice.')) {
              handleVoiceWsEvent(data);
            }

            // Уведомление → морзе-тикер подвала (тик. 1795677854).
            // Приоритеты (emergency > update > notification) — в store.
            if (data.type === 'notification.new' && data.source && data.body) {
              const ticker = useFooterTickerStore.getState();
              if (data.priority === 'emergency') {
                ticker.setEmergency({ left: data.source, right: data.body });
              } else if (data.priority === 'update') {
                ticker.setUpdate({ left: data.source, right: data.body });
              } else {
                ticker.setNotification({ source: data.source, body: data.body });
              }
            }
          } catch {
            /* игнорируем битые кадры */
          }
        };

        ws.onclose = () => {
          // Тик. 1797603501: сокет закрыт — сигнализация звонков недоступна.
          attachCallSocket(null);
          // Переподключение с экспоненциальной задержкой (max 30 с)
          if (!cancelled) {
            reconnectTimer = setTimeout(connect, Math.min(30_000, 2_000));
          }
        };
      } catch {
        /* нет токена / сети — молча выходим, presence останется из REST */
      }
    };

    connect();

    return () => {
      cancelled = true;
      attachCallSocket(null);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      if (ws) ws.close();
    };
  }, [isAuthenticated]);

  return <>{children}</>;
}
