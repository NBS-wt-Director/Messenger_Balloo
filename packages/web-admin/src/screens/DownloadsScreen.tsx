// DownloadsScreen — файлы загрузок (админ-панель, раздел «Файлы»).
// Тик. 1797932025: список и статистика — из реального GET /api/downloads
// ({ desktop: {win,linux,mac}, mobile: {android,ios} }). Выдуманные цифры
// хранилища (MinIO 1.2 TB, Yandex Disk 4.5 TB, buckets) удалены — серверного
// API для них нет (в макете files.md заявлены /api/admin/files/*, маршрутов нет).
// Загрузка/удаление файлов из админки не включены: серверный API есть только
// на регистрацию метаданных (POST /api/downloads/upload-desktop,
// /api/downloads/upload-mobile) и multipart-загрузку APK (/upload-mobile-file),
// DELETE-эндпоинта нет — по правилу владельца «по изменяемости спрашивать
// владельца» вместо фейковых локальных изменений показана заглушка «Позже».

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/services/api';
import { ApiErrorState } from '../components/ApiErrorState';
import { SectionHeader, TableBlock, TableTitle, formatDate } from './adminSectionsShared';

interface DownloadFile {
  id: string;
  name: string;
  platform: string;
  format: string;
  version: string;
  size: number; // bytes
  url: string;
  checksum: string;
  uploadedAt: number | string;
  downloads: number;
}

const PLATFORM_ICONS: Record<string, string> = {
  windows: '🪟',
  win: '🪟',
  linux: '🐧',
  macos: '🍎',
  mac: '🍎',
  android: '🤖',
  ios: '📱',
};

const PLATFORM_NAMES: Record<string, string> = {
  windows: 'Windows',
  win: 'Windows',
  linux: 'Linux',
  macos: 'macOS',
  mac: 'macOS',
  android: 'Android',
  ios: 'iOS',
};

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/** Нормализует ответ /api/downloads в плоский список файлов. */
function flattenDownloads(res: any): DownloadFile[] {
  const out: DownloadFile[] = [];
  const sections = [res?.desktop, res?.mobile];
  for (const section of sections) {
    if (!section || typeof section !== 'object') continue;
    for (const pkgs of Object.values(section)) {
      if (!Array.isArray(pkgs)) continue;
      pkgs.forEach((pkg: any, idx: number) => {
        out.push({
          id: String(pkg.id ?? `dl-${pkg.platform ?? 'x'}-${idx}`),
          name: pkg.name || pkg.version || pkg.platform || 'Без имени',
          platform: String(pkg.platform || ''),
          format: String(pkg.format || ''),
          version: String(pkg.version || '—'),
          size: Number(pkg.size) || 0,
          url: String(pkg.url || ''),
          checksum: String(pkg.checksum || ''),
          uploadedAt: pkg.uploadedAt ?? pkg.createdAt ?? 0,
          downloads: Number(pkg.downloads) || 0,
        });
      });
    }
  }
  return out;
}

export function DownloadsScreen() {
  const [files, setFiles] = useState<DownloadFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterPlatform, setFilterPlatform] = useState<string>('all');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res: any = await api.getDownloads();
      setFiles(flattenDownloads(res));
    } catch (e: any) {
      setFiles([]);
      setError(e?.message || 'Не удалось загрузить список файлов.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const platforms = Array.from(new Set(files.map((f) => f.platform).filter(Boolean)));
  const filtered =
    filterPlatform === 'all' ? files : files.filter((f) => f.platform === filterPlatform);

  const totalSize = files.reduce((sum, f) => sum + f.size, 0);
  const totalDownloads = files.reduce((sum, f) => sum + f.downloads, 0);

  if (error) return <ApiErrorState message={error} onRetry={load} />;

  return (
    <div className="admin-page">
      <SectionHeader
        title="📁 Файлы"
        description="Артефакты сборок для download.balloo.su. Загрузка и удаление из админки — позже (нет серверного API)."
        loading={loading}
        onRefresh={load}
      />

      <div className="admin-card" style={{ padding: 16, marginBottom: 16, borderColor: 'var(--warning)' }}>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: 0 }}>
          ⚠ <strong style={{ color: 'var(--text-primary)' }}>Только статистика.</strong> Содержимое
          файлов не читается администраторами.
        </p>
      </div>

      <div className="admin-section">
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          <div className="admin-card" style={{ flex: 1, minWidth: 180, padding: 16 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Всего файлов</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--accent)' }}>{files.length}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{formatBytes(totalSize)} общий размер</div>
          </div>
          <div className="admin-card" style={{ flex: 1, minWidth: 180, padding: 16 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Скачиваний всего</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--info)' }}>
              {totalDownloads.toLocaleString('ru-RU')}
            </div>
          </div>
          <div className="admin-card" style={{ flex: 1, minWidth: 180, padding: 16 }}>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Платформ</div>
            <div style={{ fontSize: 28, fontWeight: 800, color: 'var(--warning)' }}>{platforms.length}</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {platforms.map((p) => PLATFORM_NAMES[p] || p).join(' / ') || '—'}
            </div>
          </div>
        </div>
      </div>

      <div className="admin-filter-bar">
        <div className="admin-filter-row">
          <button
            type="button"
            className={`btn btn--sm ${filterPlatform === 'all' ? 'btn--primary' : 'btn--tertiary'}`}
            onClick={() => setFilterPlatform('all')}
          >
            Все платформы
          </button>
          {platforms.map((p) => (
            <button
              key={p}
              type="button"
              className={`btn btn--sm ${filterPlatform === p ? 'btn--primary' : 'btn--tertiary'}`}
              onClick={() => setFilterPlatform(p)}
            >
              {PLATFORM_ICONS[p] ? `${PLATFORM_ICONS[p]} ` : ''}
              {PLATFORM_NAMES[p] || p}
            </button>
          ))}
        </div>
      </div>

      <TableBlock loading={loading} empty={filtered.length === 0} emptyText="Файлов нет">
        <TableTitle label="Файлы" total={filtered.length} />
        <table className="table">
          <thead>
            <tr>
              <th>Файл</th>
              <th>Платформа</th>
              <th>Формат</th>
              <th>Версия</th>
              <th>Размер</th>
              <th>Скачиваний</th>
              <th>Обновлён</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((f) => (
              <tr key={f.id}>
                <td>
                  <div style={{ fontWeight: 500 }}>{f.name}</div>
                  {f.checksum && (
                    <div style={{ fontSize: 11, color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                      {f.checksum}
                    </div>
                  )}
                </td>
                <td>
                  {PLATFORM_ICONS[f.platform] ? `${PLATFORM_ICONS[f.platform]} ` : ''}
                  {PLATFORM_NAMES[f.platform] || f.platform || '—'}
                </td>
                <td style={{ fontFamily: 'monospace' }}>{f.format || '—'}</td>
                <td style={{ fontFamily: 'monospace' }}>{f.version}</td>
                <td>{formatBytes(f.size)}</td>
                <td>📥 {f.downloads.toLocaleString('ru-RU')}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{formatDate(f.uploadedAt)}</td>
                <td>
                  {f.url ? (
                    <a
                      href={f.url}
                      download
                      className="btn btn--primary btn--sm"
                      style={{ textDecoration: 'none' }}
                    >
                      ⬇️ Скачать
                    </a>
                  ) : (
                    <span style={{ color: 'var(--text-muted)' }}>—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBlock>

      <div className="admin-card" style={{ padding: 32, textAlign: 'center', marginTop: 16 }}>
        <div style={{ fontSize: 32, marginBottom: 8 }}>🕒</div>
        <div style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
          Позже
        </div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          Загрузка и удаление файлов из админки не подключены: серверный API регистрирует метаданные
          сборки, но не удаляет файлы. Решение — за владельцем.
        </div>
      </div>
    </div>
  );
}

export default DownloadsScreen;