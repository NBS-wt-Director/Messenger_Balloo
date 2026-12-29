// Bots Screen — управление ботами
// Макет: mockups/balloo-su/bots.html
//
// Тик. 1798401132 (шаг 4, решения владельца 28.12.2026):
//  - 31 (А): бот = группа, привязка 1:1 — при создании обязательна группа,
//    где пользователь owner/admin (список берём из GET /api/chats: там есть
//    `type` и моя `role`);
//  - 409 от сервера = «к группе уже привязан бот»;
//  - токен виден только в ответе на создание (тик. 1798401121) — в списках
//    сервер его не отдаёт, поэтому перезагрузка списка токен затирает.

import { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { PageChrome } from '@/components/chrome/PageChrome';

interface Bot {
  id: string;
  name: string;
  description?: string | null;
  // Токен приходит только в ответе на создание (утечка в списках закрыта,
  // тик. 1798401121) — в списках его нет
  token?: string;
  webhookUrl?: string | null;
  /** Группа привязки (бот = группа, 1:1 — тик. 1798401132). */
  groupId?: string | null;
  creatorId?: string;
  createdAt: number;
}

/** Группа, к которой можно привязать бота (элемент селекта формы). */
interface BotGroupOption {
  id: string;
  name: string;
  role?: string;
}

/**
 * Текст ошибки создания/удаления бота. Статус читаем из самого объекта ошибки
 * (ApiError.status), чтобы экран не зависел от конкретного класса клиента.
 */
const botErrorMessage = (error: unknown): string => {
  const status = (error as { status?: number } | null)?.status;
  const message = (error as { message?: string } | null)?.message;
  if (status === 409) return 'К этой группе уже привязан бот';
  if (status === 403) return 'Создать бота может только администратор группы';
  if (status === 404) return 'Группа не найдена';
  return message || 'Не удалось выполнить операцию с ботом';
};

export default function BotsScreen() {
  const user = useAuthStore((s) => s.user);
  const [bots, setBots] = useState<Bot[]>([]);
  const [groups, setGroups] = useState<BotGroupOption[]>([]);
  const [loading, setLoading] = useState(true);

  // Форма создания
  const [botName, setBotName] = useState('');
  const [botDescription, setBotDescription] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [groupId, setGroupId] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const fetchBots = useCallback(async () => {
    try {
      setLoading(true);
      const data = await api.getBots();
      setBots(data || []);
    } catch {
      setBots([]);
    } finally {
      setLoading(false);
    }
  }, []);

  /**
   * Группы для привязки: не direct (сервер отклоняет direct-чат; «Заметки» —
   * тоже direct) и где я owner/admin (создать бота может только админ группы).
   */
  const fetchGroups = useCallback(async () => {
    try {
      const res = await api.getChats();
      const chats = res?.chats || [];
      setGroups(
        chats
          .filter(
            (c: any) =>
              c?.id && c.type !== 'direct' && (c.role === 'owner' || c.role === 'admin')
          )
          .map((c: any) => ({ id: c.id, name: c.name || c.id, role: c.role }))
      );
    } catch {
      setGroups([]);
    }
  }, []);

  useEffect(() => {
    fetchBots();
    fetchGroups();
  }, [fetchBots, fetchGroups]);

  // Группы без бота: привязка 1:1, повторная привязка бессмысленна (409)
  const availableGroups = useMemo(() => {
    const taken = new Set(bots.map((b) => b.groupId).filter(Boolean));
    return groups.filter((g) => !taken.has(g.id));
  }, [groups, bots]);

  // Имя группы для карточки бота (список чатов — источник имён)
  const groupName = useCallback(
    (id?: string | null) => {
      if (!id) return '—';
      return groups.find((g) => g.id === id)?.name || 'Группа';
    },
    [groups]
  );

  const createBot = useCallback(async () => {
    if (!botName || !groupId) return;
    setError('');
    try {
      setCreating(true);
      const created = await api.createBot({
        name: botName,
        description: botDescription,
        webhookUrl: webhookUrl || undefined,
        groupId,
      });
      setBotName('');
      setBotDescription('');
      setWebhookUrl('');
      setGroupId('');
      // Токен виден только что созданного бота — показываем сразу.
      // Без перезагрузки списка: fetchBots отдаёт ботов без токенов и затёр бы его
      if (created && created.id) {
        setBots((prev) => [created, ...prev.filter((b) => b.id !== created.id)]);
      }
    } catch (e) {
      setError(botErrorMessage(e));
    } finally {
      setCreating(false);
    }
  }, [botName, botDescription, webhookUrl, groupId]);

  const removeBot = useCallback(async (botId: string) => {
    setError('');
    try {
      await api.deleteBot(botId);
      setBots((prev) => prev.filter((b) => b.id !== botId));
      // Освободившаяся группа возвращается в селект
      fetchGroups();
    } catch (e) {
      setError(botErrorMessage(e));
    }
  }, [fetchGroups]);

  const copyToken = useCallback((token: string) => {
    navigator.clipboard.writeText(token);
  }, []);

  const maskToken = (token: string) => {
    if (token.length <= 8) return token;
    return '•'.repeat(token.length - 4) + token.slice(-4);
  };

  return (
    <PageChrome title="Боты">
      <div className="page-container">
      <h1 className="page-title">🤖 Боты в Balloo</h1>
      <p className="page-subtitle">Создание и управление ботами через Balloo Bot API</p>

      {/* Создать бота */}
      <div className="card mb-4">
        <h3 className="card__title">Создать бота</h3>
        {/* Бот = группа, 1:1 (тик. 1798401132, шаг 4): группа обязательна */}
        <div className="form-group">
          <label className="form-label" htmlFor="bots-group">Группа *</label>
          <select
            id="bots-group"
            className="form-select"
            value={groupId}
            onChange={(e) => setGroupId(e.target.value)}
            data-testid="bots-group-select"
          >
            <option value="">
              {availableGroups.length === 0 ? 'Нет доступных групп' : 'Выберите группу'}
            </option>
            {availableGroups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
          <p className="text-xs text-muted">
            Бот привязывается к группе 1:1. Создаёт только администратор группы.
          </p>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="bots-name">Имя бота *</label>
          <input
            id="bots-name"
            type="text"
            className="form-input"
            value={botName}
            onChange={(e) => setBotName(e.target.value)}
            placeholder="Мой бот"
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="bots-description">Описание</label>
          <textarea
            id="bots-description"
            className="form-textarea"
            value={botDescription}
            onChange={(e) => setBotDescription(e.target.value)}
            placeholder="Что делает бот"
            rows={2}
          />
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="bots-webhook">Webhook URL</label>
          <input
            id="bots-webhook"
            type="url"
            className="form-input"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            placeholder="https://example.com/webhook"
          />
        </div>
        {error && (
          <p className="text-sm text-danger mb-2" role="alert" data-testid="bots-error">
            {error}
          </p>
        )}
        <button
          className="btn btn--primary btn--block"
          onClick={createBot}
          disabled={creating || !botName || !groupId}
        >
          {creating ? 'Создание...' : 'Создать бота'}
        </button>
      </div>

      {/* Мои боты */}
      <div className="card mb-4">
        <h3 className="card__title">Мои боты</h3>
        {loading ? (
          <p>Загрузка...</p>
        ) : bots.length === 0 ? (
          <p className="empty-state">Ботов нет. Создайте первого.</p>
        ) : (
          bots.map((bot) => (
            <div key={bot.id} className="list__item" data-testid="bot-card">
              <div className="avatar avatar--sm avatar--bordered">
                <div className="avatar__inner">🤖</div>
              </div>
              <div className="list__item-body">
                <div className="list__item-title">{bot.name}</div>
                <div className="list__item-subtitle">
                  {bot.description || 'Без описания'} · Группа: {groupName(bot.groupId)}
                </div>
                {bot.webhookUrl && (
                  <div className="list__item-subtitle">Webhook: {bot.webhookUrl}</div>
                )}
                <div className="list__item-subtitle">
                  Токен: {bot.token ? maskToken(bot.token) : '••••••••'}
                </div>
              </div>
              <div className="list__item-meta">
                {bot.token ? (
                  <button
                    className="btn btn--tertiary btn--sm"
                    onClick={() => copyToken(bot.token!)}
                  >
                    📋 Копировать токен
                  </button>
                ) : null}
                {/* Удаление — только создателю (DELETE /api/bots/:id) */}
                {user && bot.creatorId === user.id ? (
                  <button
                    className="btn btn--tertiary btn--sm text-danger"
                    onClick={() => removeBot(bot.id)}
                  >
                    🗑 Удалить
                  </button>
                ) : null}
              </div>
            </div>
          ))
        )}
      </div>

      {/* API документация */}
      <div className="card">
        <h3 className="card__title">API документация</h3>
        <p className="card__body mb-4">Balloo Bot API на REST, Webhook. Отправка сообщений, получение обновлений.</p>
        <pre
          className="text-sm text-secondary mb-4"
          style={{ background: 'var(--bg-tertiary)', padding: 12, fontFamily: 'monospace' }}
        >
{`POST /api/v1/bots/{token}/sendMessage
{
  "content": "Привет!"
}`}
        </pre>
        {/* Тик. 1798490806 (вопрос 21а): внутренний /docs выведен из MVP1 —
            ссылка ведёт на внешний домен документации. */}
        <a href="https://docs.balloo.su" target="_blank" rel="noopener noreferrer" className="btn btn--tertiary">
          📚 Полная документация API →
        </a>
      </div>
      </div>
    </PageChrome>
  );
}
