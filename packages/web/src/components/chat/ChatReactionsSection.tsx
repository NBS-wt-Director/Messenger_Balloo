// ChatReactionsSection — секция «Реакции» в настройках группы/канала.
// Тик. 1797324754 (решения п.11/п.12): набор чата (добавление/удаление
// только неиспользованных), статистика по этому чату с периодами, кто может
// управлять (права выдаёт owner).

import React, { useCallback, useEffect, useState } from 'react';
import { CHAT_ADMIN_MODULE_LABELS, type ChatAdminModule } from '@balloo/shared';
import {
  api,
  type ChatReactionItem,
  type ChatReactionAdmin,
  type ReactionPeriod,
  type ReactionStatItem,
} from '@/services/api';

const PERIODS: Array<{ id: ReactionPeriod; label: string }> = [
  { id: 'day', label: 'День' },
  { id: 'week', label: 'Неделя' },
  { id: 'month', label: 'Месяц' },
  { id: 'year', label: 'Год' },
  { id: 'all', label: 'Всё время' },
];

const ROLE_LABELS: Record<string, string> = {
  owner: 'владелец',
  admin: 'администратор',
  moderator: 'модератор',
};

interface ChatReactionsSectionProps {
  chatId: string;
}

export const ChatReactionsSection: React.FC<ChatReactionsSectionProps> = ({ chatId }) => {
  const [source, setSource] = useState<'chat' | 'global'>('global');
  const [emojis, setEmojis] = useState<ChatReactionItem[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [myRole, setMyRole] = useState('');
  const [newEmoji, setNewEmoji] = useState('');
  const [error, setError] = useState('');
  const [period, setPeriod] = useState<ReactionPeriod>('day');
  const [stats, setStats] = useState<ReactionStatItem[]>([]);
  const [admins, setAdmins] = useState<ChatReactionAdmin[]>([]);
  const [modules, setModules] = useState<ChatAdminModule[]>([]);
  const [busy, setBusy] = useState(false);

  const loadReactions = useCallback(async () => {
    try {
      const res = await api.getChatReactions(chatId);
      setSource(res.source);
      setEmojis(res.emojis);
      setCanManage(res.canManage);
      setMyRole(res.myRole);
    } catch (err: any) {
      setError(err.message || 'Не удалось загрузить набор реакций');
    }
  }, [chatId]);

  const loadStats = useCallback(async () => {
    try {
      const res = await api.getChatReactionStats(chatId, period);
      setStats(res.items);
    } catch {
      // статистика не критична — пустая таблица
    }
  }, [chatId, period]);

  const loadAdmins = useCallback(async () => {
    try {
      const res = await api.getChatReactionAdmins(chatId);
      setAdmins(res.admins);
      setModules(res.modules as ChatAdminModule[]);
    } catch {
      // блок «кто может управлять» необязателен
    }
  }, [chatId]);

  useEffect(() => {
    loadReactions();
    loadStats();
    loadAdmins();
  }, [loadReactions, loadStats, loadAdmins]);

  const handleAdd = async () => {
    const emoji = newEmoji.trim();
    if (!emoji) return;
    setBusy(true);
    setError('');
    try {
      await api.addChatReaction(chatId, emoji);
      setNewEmoji('');
      await loadReactions();
    } catch (err: any) {
      setError(err.message || 'Не удалось добавить эмодзи');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (item: ChatReactionItem) => {
    setBusy(true);
    setError('');
    try {
      await api.deleteChatReaction(chatId, item.id);
      await loadReactions();
    } catch (err: any) {
      setError(err.message || 'Не удалось удалить эмодзи');
    } finally {
      setBusy(false);
    }
  };

  const togglePermission = async (admin: ChatReactionAdmin, code: ChatAdminModule) => {
    const has = admin.permissions.includes(code);
    const next = has
      ? admin.permissions.filter((p) => p !== code)
      : [...admin.permissions, code];
    try {
      await api.setChatReactionAdminPermissions(chatId, admin.userId, next);
      await loadAdmins();
    } catch (err: any) {
      setError(err.message || 'Не удалось изменить права');
    }
  };

  const isOwner = myRole === 'owner';

  return (
    <div className="chat-reactions-section" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {error && (
        <div role="alert" style={{ color: 'var(--danger)', fontSize: 14 }}>
          ⚠ {error}
        </div>
      )}

      {/* Набор реакций */}
      <section>
        <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>
          Набор реакций{' '}
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 400 }}>
            {source === 'chat' ? 'свой набор чата' : 'глобальный набор (по умолчанию)'}
          </span>
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {emojis.map((item) => (
            <span
              key={item.id}
              title={`Поставили ${item.usageCount} раз${item.usageCount > 0 ? ' — удалить нельзя' : ''}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 8px',
                border: '1px solid var(--border-color)',
                borderRadius: 8,
                background: 'var(--bg-secondary)',
              }}
            >
              <span style={{ fontSize: 20 }}>{item.emoji}</span>
              {canManage && item.usageCount === 0 && (
                <button
                  className="btn btn--ghost btn--sm"
                  style={{ padding: '0 4px', fontSize: 12 }}
                  disabled={busy}
                  onClick={() => handleDelete(item)}
                  aria-label={`Удалить ${item.emoji}`}
                >
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
        {canManage && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <input
              className="form-input"
              style={{ width: 120 }}
              placeholder="Эмодзи"
              value={newEmoji}
              onChange={(e) => setNewEmoji(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAdd();
              }}
            />
            <button className="btn btn--primary btn--sm" disabled={busy} onClick={handleAdd}>
              Добавить
            </button>
          </div>
        )}
        {!canManage && (
          <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: '8px 0 0' }}>
            Изменить набор могут владелец и администраторы с правом «Реакции».
          </p>
        )}
      </section>

      {/* Статистика по чату */}
      <section>
        <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Статистика реакций</h3>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {PERIODS.map((p) => (
            <button
              key={p.id}
              className={`btn btn--sm ${period === p.id ? 'btn--primary' : 'btn--secondary'}`}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        {stats.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            За выбранный период реакций не было.
          </p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: '4px 8px' }}>Эмодзи</th>
                <th style={{ textAlign: 'right', padding: '4px 8px' }}>Количество</th>
                <th style={{ textAlign: 'right', padding: '4px 8px' }}>Прирост</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.emoji}>
                  <td style={{ padding: '4px 8px', fontSize: 18 }}>{s.emoji}</td>
                  <td style={{ textAlign: 'right', padding: '4px 8px' }}>{s.count}</td>
                  <td
                    style={{
                      textAlign: 'right',
                      padding: '4px 8px',
                      color: s.growth > 0 ? 'var(--success, #2e7d32)' : s.growth < 0 ? 'var(--danger)' : 'var(--text-muted)',
                    }}
                  >
                    {s.growth > 0 ? `+${s.growth}` : s.growth}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Кто может управлять */}
      <section>
        <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Кто может управлять</h3>
        {admins.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            Только владелец. Назначьте администратора в разделе «Участники»/«Роли».
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {admins.map((admin) => (
              <div
                key={admin.userId}
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  padding: '8px 12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <strong style={{ fontSize: 14 }}>
                    {admin.displayName || admin.username || admin.userId}
                  </strong>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {ROLE_LABELS[admin.role] ?? admin.role}
                  </span>
                </div>
                {admin.role === 'owner' ? (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
                    Владелец всегда имеет все права.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {modules.map((code) => {
                      const checked = admin.permissions.includes(code);
                      return (
                        <label
                          key={code}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontSize: 12,
                            opacity: isOwner ? 1 : 0.6,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!isOwner || busy}
                            onChange={() => togglePermission(admin, code)}
                          />
                          {CHAT_ADMIN_MODULE_LABELS[code] ?? code}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
            {!isOwner && (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', margin: 0 }}>
                Права администраторам выдаёт только владелец чата.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
};