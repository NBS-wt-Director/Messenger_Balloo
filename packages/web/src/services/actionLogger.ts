// Логгер действий пользователя с платформой (тик. 1798105300, решение
// владельца 24.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §35).
//
// Best-effort: ошибка логирования никогда не должна ломать само действие.
// Список действий синхронизирован с USER_ACTIONS на сервере
// (packages/server/src/services/actionLogService.ts).
import { detectPlatform } from './platform';
import { getDeviceId } from '../utils/deviceId';

export type UserAction =
  | 'chat_created'
  | 'invite_created'
  | 'login'
  | 'message_sent'
  | 'register'
  | 'file_upload'
  | 'call_started'
  | 'reaction_added';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:3100';

export function logUserAction(action: UserAction): void {
  try {
    if (typeof fetch !== 'function') return;
    void fetch(`${API_BASE}/api/v1/actions/log`, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        'X-Device-Id': getDeviceId(),
      },
      body: JSON.stringify({ action, platform: detectPlatform() }),
    }).catch(() => {
      // Логирование — best-effort.
    });
  } catch {
    // Логирование — best-effort.
  }
}
