// BansScreen — управление банами и обжалованиями (админка)
// Табы: Активные баны / Обжалования / Запросы на бан

import { useState, useEffect, useCallback } from 'react';
import { ApiErrorState } from '../components/ApiErrorState';
import { api } from '@/services/api';

// --- Types ---
interface BanEntry {
  id: string;
  userId: string;
  username: string;
  displayName?: string;
  reason: string;
  reportCount: number;
  reporterCount: number;
  confirmedBy: number; // e.g. 4/4
  banDate: number;
  appealExpiresAt?: number;
  isGlobal: boolean;
  banType: 'spam' | 'toxicity' | 'profanity' | 'other';
}

// Тик. 1797932025: AppealEntry/BanRequestEntry удалены — серверного API для
// обжалований и запросов на бан нет, вкладки «Позже» (правило владельца).

type TabKey = 'active' | 'appeals' | 'requests';

// Тик. 1797932025: REASON_LABELS/BAN_TYPE_STYLES удалены — экран показывал их
// по выдуманным мокам; реальный ответ сервера не содержит полей category.

export function BansScreen() {
  // Tab state
  const [activeTab, setActiveTab] = useState<TabKey>('active');

  // Active bans
  const [bans, setBans] = useState<BanEntry[]>([]);
  // Тик. 1797603511: ошибка API вместо моков.
  const [error, setError] = useState<string | null>(null);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  // Reason filter
  const [reasonFilter, setReasonFilter] = useState('');
  // Date filter
  const [dateFilter, setDateFilter] = useState('');

  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Detail modal
  const [detailBan, setDetailBan] = useState<BanEntry | null>(null);

  // Unban confirmation
  const [unbanConfirm, setUnbanConfirm] = useState<{ entry: BanEntry } | null>(null);

  // Process states
  const [processing, setProcessing] = useState<string | null>(null);

  // Fetch data
  const fetchData = useCallback(async () => {
    try {
      // Тик. 1797932025: сервер отдаёт { bans, pagination } (listBans), поля
      // UserBan вложенные (user/admin) — раньше экран читал плоские username/
      // displayName/banDate и показывал пустые карточки. Маппим в форму экрана.
      // Обжалования и запросы на бан серверного API не имеют — вкладки
      // «Позже» (правило владельца), дублирующего запроса нет.
      const bansRes = await api.getBans();
      const rawBans: any[] = Array.isArray(bansRes) ? bansRes : bansRes?.bans || [];
      setBans(
        rawBans.map((b) => ({
          id: b.id,
          userId: b.userId,
          username: b.user?.username || b.user?.email || '—',
          displayName: b.user?.username || undefined,
          reason: b.reason || '—',
          reportCount: b.reportCount ?? 0,
          reporterCount: 0,
          confirmedBy: b.confirmations ?? 0,
          banDate: Number(b.createdAt) || 0,
          appealExpiresAt: b.appealDeadline ? Number(b.appealDeadline) : undefined,
          isGlobal: !!b.global,
          banType: 'other' as const,
        }))
      );
      setError(null);
    } catch {
      // Тик. 1797603511: моки банов убраны — ошибка API + кнопка «Повторить».
      setBans([]);
      setError('Не удалось загрузить баны. Проверьте соединение и попробуйте снова.');
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Filter by search
  const filterList = <T extends { username: string }>(list: T[]): T[] => {
    let filtered = list;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter((item) =>
        item.username.toLowerCase().includes(q) ||
        (item as any).displayName?.toLowerCase().includes(q)
      );
    }
    if (reasonFilter) {
      filtered = filtered.filter((item) =>
        (item as any).reason?.toLowerCase() === reasonFilter.toLowerCase() ||
        (item as any).banType?.toLowerCase() === reasonFilter.toLowerCase()
      );
    }
    return filtered;
  };

  // Format date
  const formatDate = (ts: number) => {
    return new Date(ts * 1000).toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  // Format date+time
  const formatDateTime = (ts: number) => {
    return new Date(ts * 1000).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Timer to appeal expiry
  const formatRemainingTime = (remainingMs: number) => {
    if (remainingMs <= 0) return 'Обжалование истекло';
    const hours = Math.floor(remainingMs / 3600000);
    const mins = Math.floor((remainingMs % 3600000) / 60000);
    return `ещё ${hours}ч ${mins}мин`;
  };

  // Execute unban
  const executeUnban = async (entry: BanEntry) => {
    setProcessing(entry.id);
    try {
      await api.unbanUser(entry.userId);
    } catch {
      // Fallback: just remove locally
    }
    setBans((prev) => prev.filter((b) => b.id !== entry.id));
    setProcessing(null);
    setUnbanConfirm(null);
  };

  // Filtered data
  const filteredBans = filterList(bans);

  // Tab configs
  const TABS: { key: TabKey; label: string; count: number }[] = [
    { key: 'active', label: `Активные баны (${filteredBans.length})`, count: filteredBans.length },
    // Тик. 1797932025: серверного API нет — счётчик не показываем.
    { key: 'appeals', label: 'Обжалования', count: 0 },
    { key: 'requests', label: 'Запросы на бан', count: 0 },
  ];

  // Tab styles
  const tabStyle = (key: TabKey): React.CSSProperties => ({
    padding: '8px 16px',
    background: activeTab === key ? 'var(--bg-tertiary)' : 'transparent',
    border: 'none',
    borderBottom: activeTab === key ? '2px solid var(--accent)' : '2px solid transparent',
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: activeTab === key ? 600 : 400,
    color: activeTab === key ? 'var(--accent)' : 'var(--text-secondary)',
    fontFamily: 'var(--font-primary)',
    transition: 'all 0.15s ease',
  });

  // --- RENDER ---
  return (
    <div className="page-container fade-in">
      {/* Page header */}
      <h1 style={{ fontSize: 24, fontWeight: 700, color: 'var(--text-primary)', marginBottom: 20 }}>
        Баны и обжалования
      </h1>

      {/* Тик. 1797603511: ошибка API + «Повторить» вместо моков. */}
      {error && <ApiErrorState message={error} onRetry={fetchData} />}

      {/* Tabs */}
      <div style={{ marginBottom: 16, borderBottom: '1px solid var(--border-color)' }}>
        <div style={{ display: 'flex', gap: 0 }}>
          {TABS.map((tab) => (
            <button
              key={tab.key}
              style={tabStyle(tab.key)}
              onClick={() => { setActiveTab(tab.key); setSearchQuery(''); setReasonFilter(''); }}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filters (only for active bans) */}
      {activeTab === 'active' && (
        <div
          className="card"
          style={{
            padding: 16,
            marginBottom: 16,
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            placeholder="🔍 Поиск по забаненным..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: 1,
              minWidth: 200,
              padding: '8px 12px',
              background: 'var(--input-bg)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: 13,
              fontFamily: 'var(--font-primary)',
              outline: 'none',
            }}
          />
          <select
            value={reasonFilter}
            onChange={(e) => setReasonFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              background: 'var(--input-bg)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: 13,
              fontFamily: 'var(--font-primary)',
              outline: 'none',
              cursor: 'pointer',
            }}
          >
            <option value="">Все причины</option>
            <option value="spam">Спам</option>
            <option value="profanity">Ненормативная лексика</option>
            <option value="toxicity">Токсичность</option>
            <option value="other">Другое</option>
          </select>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            style={{
              padding: '8px 12px',
              background: 'var(--input-bg)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: 13,
              fontFamily: 'var(--font-primary)',
              outline: 'none',
            }}
          />
        </div>
      )}

      {/* Tab: Active Bans */}
      {activeTab === 'active' && (
        <div>
          {filteredBans.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state__animation">✅</div>
              <div className="empty-state__title">Нет активных банов</div>
            </div>
          ) : (
            filteredBans.map((ban) => (
              <div key={ban.id} className="card mb-4" style={{ marginBottom: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <strong style={{ color: 'var(--text-primary)' }}>{ban.displayName || ban.username}</strong>
                  <span className="chip chip--danger">Забанен</span>
                </div>
                <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 4 }}>
                  Причина: {ban.reason} ({ban.reportCount} жалоб от {ban.reporterCount} пользователей)
                </p>
                <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4 }}>
                  Забанен: {formatDate(ban.banDate)} • Подтвердили: {ban.confirmedBy}/4 админов
                </p>
                {ban.appealExpiresAt && (
                  <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
                    Обжалование доступно: {formatRemainingTime(ban.appealExpiresAt * 1000 - Date.now())}
                  </p>
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    onClick={() => setUnbanConfirm({ entry: ban })}
                    style={{
                      padding: '6px 14px',
                      background: 'var(--bg-tertiary)',
                      border: '1px solid var(--border-color)',
                      borderRadius: 4,
                      cursor: 'pointer',
                      fontSize: 12,
                      color: 'var(--text-primary)',
                      fontFamily: 'var(--font-primary)',
                    }}
                  >
                    🔓 Снять бан
                  </button>
                  <button
                    onClick={() => setDetailBan(ban)}
                    style={{
                      padding: '6px 14px',
                      background: 'var(--bg-tertiary)',
                      border: '1px solid var(--border-color)',
                      borderRadius: 4,
                      cursor: 'pointer',
                      fontSize: 12,
                      color: 'var(--text-primary)',
                      fontFamily: 'var(--font-primary)',
                    }}
                  >
                    📋 Подробнее
                  </button>
                </div>
              </div>
            ))
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }}>
              <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Показано {filteredBans.length} из {bans.length}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  style={{
                    padding: '4px 10px',
                    background: 'var(--bg-tertiary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 4,
                    cursor: page <= 1 ? 'not-allowed' : 'pointer',
                    fontSize: 12,
                    color: 'var(--text-primary)',
                    opacity: page <= 1 ? 0.5 : 1,
                  }}
                >
                  ←
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    style={{
                      padding: '4px 10px',
                      background: p === page ? 'var(--accent)' : 'var(--bg-tertiary)',
                      border: '1px solid var(--border-color)',
                      borderRadius: 4,
                      cursor: 'pointer',
                      fontSize: 12,
                      color: p === page ? 'var(--accent-text)' : 'var(--text-primary)',
                      fontWeight: p === page ? 600 : 400,
                    }}
                  >
                    {p}
                  </button>
                ))}
                <button
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  style={{
                    padding: '4px 10px',
                    background: 'var(--bg-tertiary)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 4,
                    cursor: page >= totalPages ? 'not-allowed' : 'pointer',
                    fontSize: 12,
                    color: 'var(--text-primary)',
                    opacity: page >= totalPages ? 0.5 : 1,
                  }}
                >
                  →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Тик. 1797932025: серверного API для обжалований и запросов на бан нет —
          вкладки «Позже» (правило владельца) вместо пустых/дублирующихся списков. */}
      {(activeTab === 'appeals' || activeTab === 'requests') && (
        <div className="card" style={{ padding: 40, textAlign: 'center' }}>
          <div style={{ fontSize: 32, marginBottom: 8 }}>🕒</div>
          <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>Позже</div>
          <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
            {activeTab === 'appeals'
              ? 'Обжалования банов'
              : 'Запросы на бан'}{' '}
            — раздел появится после реализации серверного API.
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailBan && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.6)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', zIndex: 1000,
          }}
          onClick={() => setDetailBan(null)}
        >
          <div className="card" style={{ width: 520, maxWidth: '90vw', padding: 24 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>
                📋 Подробнее: {detailBan.displayName || detailBan.username}
              </span>
              <button onClick={() => setDetailBan(null)} style={{ fontSize: 18, color: 'var(--text-muted)', cursor: 'pointer' }}>✕</button>
            </div>
            {/* Тик. 1797932025: выдуманной истории жалоб (user_1..N) больше нет —
                сервер отдаёт только счётчики, показываем их. */}
            <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Всего жалоб: {detailBan.reportCount} · Подтвердили: {detailBan.confirmedBy}/4 админа
            </p>
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
              Причина: {detailBan.reason} · Забанен: {formatDate(detailBan.banDate)}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <button
                onClick={() => setDetailBan(null)}
                style={{
                  padding: '8px 16px', background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-color)', borderRadius: 4,
                  cursor: 'pointer', fontSize: 13, color: 'var(--text-primary)',
                  fontFamily: 'var(--font-primary)',
                }}
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unban Confirmation Modal */}
      {unbanConfirm && (
        <div
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.6)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', zIndex: 1000,
          }}
          onClick={() => setUnbanConfirm(null)}
        >
          <div className="card" style={{ width: 420, maxWidth: '90vw', padding: 24 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: 'var(--danger)', marginBottom: 12 }}>
              🔓 Снятие бана
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 16 }}>
              Вы уверены, что хотите снять бан с{' '}
              <strong style={{ color: 'var(--text-primary)' }}>
                {unbanConfirm.entry.displayName || unbanConfirm.entry.username}
              </strong>
              ?
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setUnbanConfirm(null)}
                style={{
                  padding: '8px 16px', background: 'var(--bg-tertiary)',
                  border: '1px solid var(--border-color)', borderRadius: 4,
                  cursor: 'pointer', fontSize: 13, color: 'var(--text-primary)',
                  fontFamily: 'var(--font-primary)',
                }}
              >
                Отмена
              </button>
              <button
                onClick={() => executeUnban(unbanConfirm.entry)}
                disabled={processing === unbanConfirm.entry.id}
                style={{
                  padding: '8px 16px',
                  background: processing === unbanConfirm.entry.id ? 'var(--bg-tertiary)' : 'var(--danger)',
                  border: 'none', borderRadius: 4,
                  cursor: processing === unbanConfirm.entry.id ? 'not-allowed' : 'pointer',
                  fontSize: 13, fontWeight: 600,
                  color: processing === unbanConfirm.entry.id ? 'var(--text-muted)' : 'var(--accent-text)',
                  fontFamily: 'var(--font-primary)',
                }}
              >
                {processing === unbanConfirm.entry.id ? 'Обработка...' : 'Снять бан'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}