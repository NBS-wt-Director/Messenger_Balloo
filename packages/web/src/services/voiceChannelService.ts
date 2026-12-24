// voiceChannelService.ts — клиентская обёртка голосовых каналов группы
// (тик. 1798055407, решения владельца 24.12.2026 §33 В-1…В-5).
//
// Тонкая обёртка над REST `/api/v1/groups/:id/voice-channels*`: обновляет
// voiceChannelStore и возвращает результат без исключений. Медиа-транспорт
// (mediasoup + coturn) — отдельный батч после шага владельца R3.

import { api } from './api';
import { useVoiceChannelStore, type VoiceChannelState } from '@/store/voiceChannelStore';

export interface VoiceChannelActionResult {
  ok: boolean;
  error?: string;
}

const errText = (err: unknown): string => {
  const message = (err as { message?: string })?.message;
  return message && message !== 'Failed to fetch'
    ? message
    : 'Не удалось выполнить действие. Проверьте соединение и попробуйте снова.';
};

const applyChannel = (channel: VoiceChannelState): void => {
  const store = useVoiceChannelStore.getState();
  if (!channel?.id) return;
  const exists = store.channels.some((c) => c.id === channel.id);
  store.setChannels(
    exists
      ? store.channels.map((c) => (c.id === channel.id ? channel : c))
      : [...store.channels, channel]
  );
};

/** Загрузить список каналов группы + присутствие. */
export async function loadVoiceChannels(chatId: string, myRole = ''): Promise<VoiceChannelActionResult> {
  const store = useVoiceChannelStore.getState();
  store.setChatId(chatId);
  if (myRole) store.setMyRole(myRole);
  store.setLoading(true);
  store.setError(null);
  try {
    const channels = (await api.listVoiceChannels(chatId)) as VoiceChannelState[];
    useVoiceChannelStore.getState().setChannels(channels ?? []);
    return { ok: true };
  } catch (err) {
    const text = errText(err);
    useVoiceChannelStore.getState().setError(text);
    return { ok: false, error: text };
  } finally {
    useVoiceChannelStore.getState().setLoading(false);
  }
}

const runChannelAction = async (
  action: () => Promise<VoiceChannelState>,
  fallbackError: string
): Promise<VoiceChannelActionResult> => {
  try {
    const channel = await action();
    applyChannel(channel);
    useVoiceChannelStore.getState().setError(null);
    return { ok: true };
  } catch (err) {
    const text = errText(err) || fallbackError;
    useVoiceChannelStore.getState().setError(text);
    return { ok: false, error: text };
  }
};

/** Войти в канал (В-1: лимит min(300, размер группы)). */
export function joinVoiceChannel(chatId: string, channelId: string): Promise<VoiceChannelActionResult> {
  return runChannelAction(() => api.joinVoiceChannel(chatId, channelId), 'Не удалось войти в канал');
}

/** Выйти из канала (выбор микрофона сохраняется, В-4). */
export function leaveVoiceChannel(chatId: string, channelId: string): Promise<VoiceChannelActionResult> {
  return runChannelAction(() => api.leaveVoiceChannel(chatId, channelId), 'Не удалось выйти из канала');
}

/** Свой микрофон (В-4). */
export function setVoiceMic(
  chatId: string,
  channelId: string,
  micMuted: boolean
): Promise<VoiceChannelActionResult> {
  return runChannelAction(
    () => api.setVoiceMic(chatId, channelId, micMuted),
    'Не удалось изменить микрофон'
  );
}

/** Модерация (В-3): выключить/включить микрофон участника. */
export function muteVoiceUser(
  chatId: string,
  channelId: string,
  userId: string,
  micMuted = true
): Promise<VoiceChannelActionResult> {
  return runChannelAction(
    () => api.muteVoiceUser(chatId, channelId, userId, micMuted),
    'Не удалось изменить микрофон участника'
  );
}

/** В-5: «трибуна» (pin). */
export function pinVoiceUser(
  chatId: string,
  channelId: string,
  userId: string
): Promise<VoiceChannelActionResult> {
  return runChannelAction(
    () => api.pinVoiceUser(chatId, channelId, userId),
    'Не удалось поставить на трибуну'
  );
}

export function unpinVoiceUser(
  chatId: string,
  channelId: string,
  userId: string
): Promise<VoiceChannelActionResult> {
  return runChannelAction(
    () => api.unpinVoiceUser(chatId, channelId, userId),
    'Не удалось снять с трибуны'
  );
}

/** В-3: выгнать участника из канала. */
export function kickVoiceUser(
  chatId: string,
  channelId: string,
  userId: string
): Promise<VoiceChannelActionResult> {
  return runChannelAction(
    () => api.kickVoiceUser(chatId, channelId, userId),
    'Не удалось выгнать участника'
  );
}

/** Переименовать канал (owner/admin). */
export function renameVoiceChannel(
  chatId: string,
  channelId: string,
  name: string
): Promise<VoiceChannelActionResult> {
  return runChannelAction(
    () => api.renameVoiceChannel(chatId, channelId, name),
    'Не удалось переименовать канал'
  );
}

/** Удалить канал (owner/admin). */
export async function deleteVoiceChannel(
  chatId: string,
  channelId: string
): Promise<VoiceChannelActionResult> {
  try {
    await api.deleteVoiceChannel(chatId, channelId);
    const store = useVoiceChannelStore.getState();
    store.setChannels(store.channels.filter((c) => c.id !== channelId));
    return { ok: true };
  } catch (err) {
    const text = errText(err);
    useVoiceChannelStore.getState().setError(text);
    return { ok: false, error: text };
  }
}

/**
 * WS-события `voice.*` (PresenceProvider → сюда): перечитываем список каналов
 * текущего чата — источник правды остаётся сервер.
 */
export function handleVoiceWsEvent(data: any): void {
  const store = useVoiceChannelStore.getState();
  if (!store.chatId) return;
  if (typeof data?.chatId === 'string' && data.chatId !== store.chatId) return;
  void loadVoiceChannels(store.chatId, store.myRole);
}
