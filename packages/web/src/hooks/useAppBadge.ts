// useAppBadge — бейдж непрочитанных на иконке PWA (тик. 1797663660, H-6).
//
// Что доступно в PWA: `navigator.setAppBadge(count)` / `clearAppBadge()`
// (Chrome/Edge, Android, установленное PWA). Statusbar и глобальные хоткеи —
// это возможности desktop-сборки (Electron), они отложены (ответы 45–49,
// §10 п.5) и здесь не реализуются.
//
// Сумма непрочитанных берётся из `useChatStore.chats[].unreadCount`; при
// недоступности API бейдж сбрасывается, чтобы не показывать устаревшее число.

import { useEffect } from 'react';
import { useChatStore } from '@/store/chatStore';

export function useAppBadge(): void {
  const chats = useChatStore((s) => s.chats);

  useEffect(() => {
    const total = chats.reduce((sum, chat) => sum + (chat.unreadCount || 0), 0);

    if (typeof navigator.setAppBadge !== 'function') return;

    if (total > 0) {
      navigator.setAppBadge(total).catch(() => {
        /* бейдж не критичен — молча игнорируем */
      });
    } else if (typeof navigator.clearAppBadge === 'function') {
      navigator.clearAppBadge().catch(() => {});
    }
  }, [chats]);
}