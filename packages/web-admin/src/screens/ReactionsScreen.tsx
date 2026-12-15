// ReactionsScreen — global reaction set, usage statistics and per-chat overrides
// (ticket 1797324754, owner decisions 15.12.2026).
//
// Rules: an emoji can be deleted only while usageCount = 0 (server answers 409
// IN_USE otherwise); adding a duplicate returns 409 EMOJI_EXISTS. Statistics are
// tables without charts (owner decision 3). The chat list is read-only — the
// owner does not provide a reset.

import { useCallback, useEffect, useState } from 'react';
import {
  adminApi,
  AdminApiError,
  type CustomReactionChat,
  type ReactionEmoji,
  type ReactionPeriod,
  type ReactionStatItem,
} from '../api';

const PERIODS: { value: ReactionPeriod; label: string }[] = [
  { value: 'day', label: 'День' },
  { value: 'week', label: 'Неделя' },
  { value: 'month', label: 'Месяц' },
  { value: 'year', label: 'Год' },
  { value: 'all', label: 'Всё время' },
];

const CHAT_TYPE_LABELS: Record<string, string> = {
  group: 'Группа',
  channel: 'Канал',
  private: 'Личный',
};

const errorMessage = (e: unknown, fallback: string): string =>
  e instanceof AdminApiError ? e.message : fallback;

export function ReactionsScreen() {
  const [emojis, setEmojis] = useState<ReactionEmoji[]>([]);
  const [stats, setStats] = useState<ReactionStatItem[]>([]);
  const [chats, setChats] = useState<CustomReactionChat[]>([]);
  const [period, setPeriod] = useState<ReactionPeriod>('day');
  const [setLoading, setSetLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [chatsLoading, setChatsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [emoji, setEmoji] = useState('');
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadSet = useCallback(async () => {
    try {
      setSetLoading(true);
      setError(null);
      const res = await adminApi.listReactions();
      setEmojis(res.emojis);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить набор реакций'));
    } finally {
      setSetLoading(false);
    }
  }, []);

  const loadChats = useCallback(async () => {
    try {
      setChatsLoading(true);
      setError(null);
      const res = await adminApi.reactionChats();
      setChats(res.chats);
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить список чатов'));
    } finally {
      setChatsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSet();
    loadChats();
  }, [loadSet, loadChats]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setStatsLoading(true);
        setError(null);
        const res = await adminApi.reactionStats(period);
        if (!cancelled) setStats(res.items);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, 'Не удалось загрузить статистику'));
      } finally {
        if (!cancelled) setStatsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [period]);

  const addEmoji = async () => {
    const value = emoji.trim();
    if (!value || adding) return;
    try {
      setAdding(true);
      setError(null);
      const created = await adminApi.addReaction(value);
      setEmojis((prev) => [...prev, created]);
      setEmoji('');
      setNotice(`Эмодзи ${created.emoji} добавлен в набор`);
    } catch (e) {
      setError(
        e instanceof AdminApiError && e.status === 409
          ? 'Такой эмодзи уже есть в наборе'
          : errorMessage(e, 'Не удалось добавить эмодзи')
      );
    } finally {
      setAdding(false);
    }
  };

  const deleteEmoji = async (item: ReactionEmoji) => {
    if (busyId) return;
    try {
      setBusyId(item.id);
      setError(null);
      const removed = await adminApi.deleteReaction(item.id);
      setEmojis((prev) => prev.filter((e) => e.id !== item.id));
      setNotice(`Эмодзи ${removed.emoji} удалён из набора`);
    } catch (e) {
      // 409 IN_USE — эмодзи уже ставили, сервер объясняет почему.
      setError(errorMessage(e, 'Не удалось удалить эмодзи'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <h1 style={{ fontSize: 20, margin: 0, color: 'var(--text-primary)' }}>😊 Реакции</h1>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            className="btn btn--tertiary btn--sm"
            onClick={() => {
              loadSet();
              loadChats();
            }}
            disabled={setLoading || chatsLoading}
          >
            ↻ Обновить
          </button>
        </div>
      </div>

      <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0 }}>
        Глобальный набор reactions Balloo. Удалить эмодзи можно только если его ни разу не
        ставили; набор чатов и каналов может отличаться от глобального.
      </p>

      {error && (
        <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>⚠ {error}</div>
      )}
      {notice && (
        <div style={{ color: 'var(--accent)', marginBottom: 12, fontSize: 14 }}>{notice}</div>
      )}

      {/* Global set */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          marginBottom: 20,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
          Глобальный набор ({emojis.length})
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <input
            className="form-input"
            value={emoji}
            onChange={(e) => setEmoji(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addEmoji();
            }}
            placeholder="Эмодзи, например 👍"
            maxLength={8}
            style={{ minWidth: 220 }}
          />
          <button className="btn btn--primary btn--sm" onClick={addEmoji} disabled={adding || !emoji.trim()}>
            {adding ? 'Добавление…' : '➕ Добавить'}
          </button>
        </div>

        {setLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <div className="spinner" />
          </div>
        ) : emojis.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            Набор пуст
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Эмодзи</th>
                <th>Позиция</th>
                <th>Поставили</th>
                <th>Действия</th>
              </tr>
            </thead>
            <tbody>
              {emojis.map((item) => (
                <tr key={item.id}>
                  <td style={{ fontSize: 18 }}>{item.emoji}</td>
                  <td>{item.position}</td>
                  <td>{item.usageCount}</td>
                  <td>
                    {item.usageCount === 0 ? (
                      <button
                        className="btn btn--danger btn--sm"
                        onClick={() => deleteEmoji(item)}
                        disabled={busyId === item.id}
                      >
                        🗑 Удалить
                      </button>
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                        Используется — удалить нельзя
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Statistics */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          marginBottom: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 12,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
            Статистика по реакциям
          </div>
          <select
            className="form-input"
            value={period}
            onChange={(e) => setPeriod(e.target.value as ReactionPeriod)}
            style={{ minWidth: 160 }}
          >
            {PERIODS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {statsLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <div className="spinner" />
          </div>
        ) : stats.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            За выбранный период реакций не было
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Эмодзи</th>
                <th>Количество</th>
                <th>Прирост</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((item) => (
                <tr key={item.emoji}>
                  <td style={{ fontSize: 18 }}>{item.emoji}</td>
                  <td>{item.count}</td>
                  <td
                    style={{
                      color:
                        item.growth > 0
                          ? 'var(--accent)'
                          : item.growth < 0
                            ? 'var(--danger)'
                            : 'var(--text-muted)',
                    }}
                  >
                    {item.growth > 0 ? `+${item.growth}` : item.growth}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Chats with an overridden set */}
      <div
        className="card"
        style={{
          padding: 16,
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 4, color: 'var(--text-primary)' }}>
          Чаты с переопределённым набором ({chats.length})
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
          Набор чата заменяет глобальный. Сброс из админки не предусмотрен — только список.
        </div>

        {chatsLoading ? (
          <div style={{ padding: 24, textAlign: 'center' }}>
            <div className="spinner" />
          </div>
        ) : chats.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            Все чаты используют глобальный набор
          </div>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Чат</th>
                <th>Тип</th>
                <th>Участники</th>
                <th>Добавлены</th>
                <th>Убраны</th>
              </tr>
            </thead>
            <tbody>
              {chats.map((chat) => (
                <tr key={chat.chatId}>
                  <td>{chat.name || 'Без названия'}</td>
                  <td>
                    <span className="chip chip--info">
                      {CHAT_TYPE_LABELS[chat.type] || chat.type}
                    </span>
                  </td>
                  <td>{chat.memberCount}</td>
                  <td style={{ fontSize: 16 }}>
                    {chat.added.length ? chat.added.join(' ') : '—'}
                  </td>
                  <td style={{ fontSize: 16 }}>
                    {chat.removed.length ? chat.removed.join(' ') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}