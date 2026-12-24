// VoiceChannelsScreen — голосовые каналы группы (MVP1)
// (тик. 1798055407, решения владельца 24.12.2026 — РЕШЕНИЯ_ВЛАДЕЛЬЦА.md §33).
//
// Макет: mockups/mobile/voice-channel.html, mockups/desktop/voice-channel.html.
// Канал — постоянная «голосовая комната» (в отличие от звонка-события):
// заходят/выходят в любой момент без инициатора.
//  - В-1: лимит = min(300, размер группы);
//  - В-2: в MVP1 один канал «Общий» (создание дополнительных — v2);
//  - В-3: модерация (mute/pin/kick) — owner/admin/moderator;
//  - В-4: микрофон при входе = последний выбор пользователя;
//  - В-5: «трибуна» (pin) — закреплённый всегда получает subscription от SFU.
//
// Медиа-транспорт (mediasoup + coturn) поднимается после шага владельца R3
// (тик. 1797603502): до этого экран работает на REST/WS сигнализации и не
// воспроизводит аудио-поток.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PageChrome } from '@/components/chrome/PageChrome';
import { useAuthStore } from '@/store/authStore';
import { useVoiceChannelStore } from '@/store/voiceChannelStore';
import { api } from '@/services/api';
import {
  joinVoiceChannel,
  leaveVoiceChannel,
  loadVoiceChannels,
  kickVoiceUser,
  muteVoiceUser,
  pinVoiceUser,
  setVoiceMic,
  unpinVoiceUser,
} from '@/services/voiceChannelService';

export default function VoiceChannelsScreen() {
  const { chatId = '' } = useParams<{ chatId: string }>();
  const navigate = useNavigate();
  const me = useAuthStore((s) => s.user);

  const chatIdFromStore = useVoiceChannelStore((s) => s.chatId);
  const channels = useVoiceChannelStore((s) => s.channels);
  const loading = useVoiceChannelStore((s) => s.loading);
  const error = useVoiceChannelStore((s) => s.error);
  const myRole = useVoiceChannelStore((s) => s.myRole);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Моя роль в группе — для права модерации (В-3).
  useEffect(() => {
    if (!chatId) return;
    let cancelled = false;
    api
      .getChatInfo(chatId)
      .then((info: any) => {
        if (!cancelled) void loadVoiceChannels(chatId, info?.role ?? '');
      })
      .catch(() => {
        if (!cancelled) void loadVoiceChannels(chatId, '');
      });
    return () => {
      cancelled = true;
    };
  }, [chatId]);

  // WS-события voice.* перечитывают список (см. PresenceProvider).
  useEffect(() => {
    if (chatIdFromStore && chatIdFromStore !== chatId) {
      setSelectedId(null);
    }
  }, [chatId, chatIdFromStore]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === selectedId) ?? channels[0] ?? null,
    [channels, selectedId]
  );

  const myPresence = useMemo(() => {
    if (!activeChannel || !me) return null;
    return activeChannel.members.find((m) => m.userId === me.id) ?? null;
  }, [activeChannel, me]);

  const canModerate = ['owner', 'admin', 'moderator'].includes(myRole);

  const handleJoin = useCallback(async () => {
    if (!activeChannel) return;
    setBusy(true);
    await joinVoiceChannel(chatId, activeChannel.id);
    setBusy(false);
  }, [activeChannel, chatId]);

  const handleLeave = useCallback(async () => {
    if (!activeChannel) return;
    setBusy(true);
    await leaveVoiceChannel(chatId, activeChannel.id);
    setBusy(false);
  }, [activeChannel, chatId]);

  const handleMic = useCallback(async () => {
    if (!activeChannel) return;
    await setVoiceMic(chatId, activeChannel.id, !myPresence?.micMuted);
  }, [activeChannel, chatId, myPresence]);

  const handleMute = useCallback(
    async (userId: string, micMuted: boolean) => {
      if (!activeChannel) return;
      await muteVoiceUser(chatId, activeChannel.id, userId, micMuted);
    },
    [activeChannel, chatId]
  );

  const handlePin = useCallback(
    async (userId: string, pinned: boolean) => {
      if (!activeChannel) return;
      if (pinned) await unpinVoiceUser(chatId, activeChannel.id, userId);
      else await pinVoiceUser(chatId, activeChannel.id, userId);
    },
    [activeChannel, chatId]
  );

  const handleKick = useCallback(
    async (userId: string) => {
      if (!activeChannel) return;
      await kickVoiceUser(chatId, activeChannel.id, userId);
    },
    [activeChannel, chatId]
  );

  if (!chatId) {
    return (
      <PageChrome title="Голосовые каналы">
        <div className="page-container">
          <div className="empty-state empty-state--centered">
            <div className="empty-state__animation" aria-hidden="true">🔊</div>
            <h2 className="empty-state__title">Каналы доступны внутри группы</h2>
            <p className="empty-state__subtitle">
              Откройте группу и выберите «🔊 Голосовые каналы» в меню чата.
            </p>
          </div>
        </div>
      </PageChrome>
    );
  }

  return (
    <PageChrome title="Голосовые каналы">
      <div className="page-container voice-channel">
        <div className="voice-channel__head">
          <div>
            <h1 className="page-title">🔊 Голосовые каналы</h1>
            <p className="page-subtitle">
              Канал «Общий» — постоянная голосовая комната группы. Заходите и
              выходите в любой момент.
            </p>
          </div>
          <button type="button" className="btn btn--secondary btn--sm" onClick={() => navigate(-1)}>
            ← Назад
          </button>
        </div>

        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        {loading && channels.length === 0 ? (
          <div className="empty-state empty-state--centered">
            <div className="spinner" />
          </div>
        ) : channels.length === 0 ? (
          <div className="empty-state empty-state--centered">
            <div className="empty-state__animation" aria-hidden="true">🔇</div>
            <h2 className="empty-state__title">Каналов пока нет</h2>
            <p className="empty-state__subtitle">
              В MVP1 канал создаётся автоматически при первом входе в группу.
            </p>
          </div>
        ) : (
          <div className="voice-channel__grid">
            <aside className="voice-channel__list">
              {channels.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`voice-channel__item${
                    activeChannel?.id === c.id ? ' voice-channel__item--active' : ''
                  }`}
                  onClick={() => setSelectedId(c.id)}
                >
                  <span className="voice-channel__item-name">🔊 {c.name}</span>
                  <span className="chip">👥 {c.activeCount}/{c.limit}</span>
                </button>
              ))}
              <p className="voice-channel__note">
                Дополнительные каналы — v2. Создание и удаление — owner/admin.
              </p>
            </aside>

            {activeChannel && (
              <section className="voice-channel__main">
                <div className="call-overlay__header">
                  <div className="call-overlay__peer">
                    <div className="call-overlay__peer-name">{activeChannel.name}</div>
                    <span className="call-participant__speaking">
                      {activeChannel.activeCount} из {activeChannel.limit} участников
                    </span>
                  </div>
                  <div className="call-overlay__actions">
                    <span className="chip">🎤 {myPresence?.micMuted ? 'выключен' : 'включён'}</span>
                  </div>
                </div>

                <div className="group-call__grid">
                  {activeChannel.members.length === 0 ? (
                    <div className="empty-state empty-state--centered">
                      <div className="empty-state__animation" aria-hidden="true">🔇</div>
                      <h2 className="empty-state__title">В канале пока никого</h2>
                    </div>
                  ) : (
                    activeChannel.members.map((m) => {
                      const isMe = m.userId === me?.id;
                      return (
                        <div key={m.userId} className="group-call__member">
                          <div className="avatar avatar--sm avatar--bordered avatar--ctx-contact">
                            <div className="avatar__inner">
                              <span>{m.displayName[0]?.toUpperCase() ?? '?'}</span>
                            </div>
                          </div>
                          <div className="call-participant__info">
                            <span className="call-participant__name">
                              {m.displayName}
                              {isMe ? ' (вы)' : ''}
                            </span>
                            <span className="call-participant__speaking">
                              {m.pinned ? '📌 на трибуне · ' : ''}
                              {m.micMuted ? '🔇 микрофон выключен' : '🎤 говорит'}
                            </span>
                          </div>
                          {canModerate && !isMe && (
                            <div className="voice-channel__actions">
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={() => handleMute(m.userId, !m.micMuted)}
                              >
                                {m.micMuted ? 'Включить микрофон' : '🔇 Микрофон'}
                              </button>
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={() => handlePin(m.userId, m.pinned)}
                              >
                                {m.pinned ? '📌 Снять' : '📌 На трибуну'}
                              </button>
                              <button
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={() => handleKick(m.userId)}
                              >
                                🚪 Выгнать
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <p className="voice-channel__note">
                  Аудио-поток подключается после поднятия медиастека (mediasoup +
                  coturn, шаг владельца R3). Сейчас работает сигнализация:
                  присутствие, микрофон, «трибуна».
                </p>

                <div className="call-overlay__controls">
                  <button
                    type="button"
                    className={`call-control${myPresence && !myPresence.micMuted ? ' call-control--active' : ''}`}
                    onClick={handleMic}
                    disabled={busy || !myPresence}
                    title={myPresence?.micMuted ? 'Включить микрофон' : 'Выключить микрофон'}
                  >
                    {myPresence?.micMuted ? '🎤' : '🔇'}
                  </button>
                  {myPresence ? (
                    <button
                      type="button"
                      className="call-control call-control--hangup"
                      onClick={handleLeave}
                      disabled={busy}
                      title="Отключиться от канала"
                    >
                      📞
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--primary"
                      onClick={handleJoin}
                      disabled={busy}
                    >
                      Войти в канал
                    </button>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </PageChrome>
  );
}
