// StoriesScreen — раздел «Истории» в админке (тик. 1797603520 п.2).
//
// Модерация историй: список (автор, кадры, просмотры, срок жизни) и удаление.
// Право: stories.moderate (тик. 1797603512). Сервер отвечает 403
// permission_required — экран показывает сообщение вместо таблицы.

import { useCallback, useEffect, useState } from 'react';
import { adminApi, type AdminStory } from '../api';
import {
  errorMessage,
  formatDate,
  userLabel,
  Pagination,
  SectionHeader,
  TableBlock,
} from './adminSectionsShared';

export function StoriesScreen() {
  const [stories, setStories] = useState<AdminStory[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [userId, setUserId] = useState('');
  const [appliedUserId, setAppliedUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await adminApi.listStories({
        userId: appliedUserId || undefined,
        page,
        limit: 25,
      });
      setStories(res.stories);
      setTotal(res.pagination.total);
      setTotalPages(Math.max(1, res.pagination.totalPages));
    } catch (e) {
      setError(errorMessage(e, 'Не удалось загрузить истории'));
      setStories([]);
    } finally {
      setLoading(false);
    }
  }, [appliedUserId, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDelete = async (story: AdminStory) => {
    if (!window.confirm(`Удалить историю ${userLabel(story.author)} от ${formatDate(story.createdAt)}?`)) {
      return;
    }
    try {
      await adminApi.deleteStory(story.id);
      await load();
    } catch (e) {
      setError(errorMessage(e, 'Не удалось удалить историю'));
    }
  };

  return (
    <div>
      <SectionHeader
        title="🖼 Истории"
        loading={loading}
        onRefresh={() => void load()}
        description="Модерация историй: список с автором, кадрами и просмотрами; удаление — без возможности отмены."
      />

      {error && (
        <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 14 }}>⚠ {error}</div>
      )}

      <div
        className="card"
        style={{
          padding: 16,
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          marginBottom: 20,
        }}
      >
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            className="form-input"
            value={userId}
            placeholder="ID автора"
            onChange={(e) => setUserId(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setAppliedUserId(userId.trim());
                setPage(1);
              }
            }}
            style={{ minWidth: 220 }}
          />
          <button
            className="btn btn--secondary btn--sm"
            onClick={() => {
              setAppliedUserId(userId.trim());
              setPage(1);
            }}
          >
            Показать автора
          </button>
          {appliedUserId && (
            <button
              className="btn btn--tertiary btn--sm"
              onClick={() => {
                setUserId('');
                setAppliedUserId('');
                setPage(1);
              }}
            >
              Сбросить
            </button>
          )}
        </div>
      </div>

      <TableBlock loading={loading} empty={stories.length === 0} emptyText="Историй нет">
        <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--text-primary)' }}>
          Истории {total > 0 && <span style={{ color: 'var(--text-muted)' }}>— {total}</span>}
        </div>
        <table className="table">
          <thead>
            <tr>
              <th>Автор</th>
              <th>Тип</th>
              <th>Кадры</th>
              <th>Просмотры</th>
              <th>Видимость</th>
              <th>Создана</th>
              <th>Истекает</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {stories.map((story) => (
              <tr key={story.id}>
                <td>{userLabel(story.author)}</td>
                <td>{story.type === 'video' ? '🎥 Видео' : '🖼 Фото'}</td>
                <td>{story.framesCount || 1}</td>
                <td>{story.viewsCount}</td>
                <td style={{ color: 'var(--text-muted)' }}>{story.visibility}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(story.createdAt)}</td>
                <td style={{ whiteSpace: 'nowrap', color: story.expired ? 'var(--text-muted)' : undefined }}>
                  {formatDate(story.expiresAt)}
                  {story.expired ? ' (истекла)' : ''}
                </td>
                <td>
                  <button
                    className="btn btn--tertiary btn--sm"
                    onClick={() => void handleDelete(story)}
                    title="Удалить историю"
                  >
                    🗑 Удалить
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination page={page} totalPages={totalPages} loading={loading} onChange={setPage} />
      </TableBlock>
    </div>
  );
}