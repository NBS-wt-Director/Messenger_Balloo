// DownloadPage — download.balloo.su: список платформ и загрузка приложений.
//
// Тик. 1795683301 (D1/D2/U7): плитка платформы без собранного артефакта —
// с текстом-извинением и БЕЗ битой ссылки.
// Тик. 1797603545 (P-1/P-2): рабочая PWA-плитка (установка через balloo.su,
// манифест — тик. 1797603542); «Скоро» вместо fallback-ссылок; настоящие
// `url` артефактов из `GET /api/downloads`.
// Тик. 1797663658 (F-1/F-2/F-4/F-5/F-7): страница по макету
// `mockups/download-balloo-su/downloads.md` — баннер определённой ОС,
// секции «Для компьютера»/«Для телефона» с главной плиткой и боковой
// колонкой, «грустная карточка» платформы без образа (F-1), Apple-текст
// -извинение (F-2), PWA-плитка в обеих секциях (F-5), баннер/дата релиза/
// «Что нового» (F-7).

import { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@balloo/ui';
import { detectPlatform, type PlatformKey } from '../lib/detectPlatform';
import { QRCodeImage } from './QRCodeImage';

const API_BASE =
  (import.meta as unknown as { env: Record<string, string> }).env.VITE_API_URL || 'http://localhost:3100';

const DOWNLOAD_URL = 'https://download.balloo.su';
const APP_URL = 'https://balloo.su';
const HISTORY_URL = 'https://history.balloo.su';
const USER_GUIDE_URL = '/docs/balloo-user-guide.pdf';
const GOOGLE_PLAY_URL = 'https://play.google.com/store/apps/details?id=su.balloo';
const RUSTORE_URL = 'https://www.rustore.ru/catalog/app/su.balloo';

// F-2: Apple-текст-извинение (макет downloads.md, раздел 5).
const APPLE_SAD_TEXT =
  'Мы — российская компания и осознанно выбрали путь PWA на продукции корпорации Apple ' +
  'до тех пор, пока они не прекратят несправедливо баннить российское ПО и не возместят ' +
  'экономике РФ потерянные из-за их политики деньги. Мы приносим наши искренние извинения ' +
  'за эти неудобства. PWA имеет точно такие же функции, как нативное приложение. А когда ' +
  'мы введём внутриприложение транзакции, наш пользователь получит извинительный бонус за ' +
  'неудобства и за то, что ему приходится страдать на этой платформе.';

// F-1: общий текст «грустной карточки» платформы без образа.
const GENERIC_SAD_TEXT =
  'Мы стараемся сделать приложение под вашу платформу максимально быстро и качественно ' +
  'для удобства пользователей. А пока вам доступно PWA — полнофункциональное веб-приложение, ' +
  'которое работает точно так же, как нативное.';

interface Artifact {
  id: string;
  url: string;
  size: string;
  checksum: string;
  version: string;
}

interface DownloadsResponse {
  desktop?: { win?: Artifact[]; linux?: Artifact[]; mac?: Artifact[] };
  mobile?: { android?: Artifact[]; ios?: Artifact[] };
}

interface PlatformTile {
  key: PlatformKey;
  label: string;
  icon: string;
  note: string;
  /** Настоящий url артефакта; null — образа нет («грустная карточка»). */
  href: string | null;
  size?: string;
  checksum?: string;
  /** PWA-плитка: всегда доступна (F-5), рамка var(--info). */
  isPwa?: boolean;
  /** Главная плитка секции (F-4): увеличенная, акцентная рамка. */
  isMain?: boolean;
  /** Инструкция по установке (нумерованный список, макет). */
  installSteps?: string[];
}

const DESKTOP_KEYS: PlatformKey[] = ['win', 'linux', 'mac'];
const MOBILE_KEYS: PlatformKey[] = ['android', 'ios'];

const TILE_META: Record<
  Exclude<PlatformKey, 'pwa'>,
  { label: string; icon: string; note: string; install: string[] }
> = {
  win: {
    label: 'Windows',
    icon: '🪟',
    note: 'Windows 10/11 (x64)',
    install: ['Скачайте установщик.', 'Запустите и следуйте инструкциям установщика.'],
  },
  linux: {
    label: 'Linux',
    icon: '🐧',
    note: 'AppImage, .deb, .rpm',
    install: ['Скачайте .AppImage (или .deb/.rpm).', 'Сделайте файл исполняемым и запустите.'],
  },
  mac: {
    label: 'macOS',
    icon: '🍎',
    note: 'macOS 12 Monterey и новее',
    install: ['Скачайте .dmg.', 'Откройте и перетащите приложение в «Программы».'],
  },
  android: {
    label: 'Android',
    icon: '🤖',
    note: 'Android 8.0 и новее',
    install: ['Скачайте .apk.', 'Разрешите установку из неизвестных источников и запустите.'],
  },
  ios: {
    label: 'iOS',
    icon: '📱',
    note: 'iOS 14 и новее',
    install: [],
  },
};

const PWA_TILE: PlatformTile = {
  key: 'pwa',
  label: 'PWA / Веб-версия',
  icon: '🌐',
  note: 'Полнофункциональное веб-приложение; установка — из браузера на balloo.su',
  href: APP_URL,
  isPwa: true,
};

interface LatestRelease {
  version: string;
  publishedAt: number;
  title: string;
  icon: string;
}

function formatDate(ts: number): string {
  if (!ts) return '—';
  return new Date(ts * 1000).toLocaleDateString('ru-RU');
}

function formatSize(size: string | undefined): string {
  if (!size) return '';
  const mb = Number(size) / (1024 * 1024);
  return mb > 0 ? `${mb.toFixed(0)} МБ` : '';
}

export function DownloadPage() {
  const detected = useMemo(() => detectPlatform(), []);
  const { t } = useI18n();
  const [artifacts, setArtifacts] = useState<DownloadsResponse>({});
  const [latest, setLatest] = useState<LatestRelease | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [dlRes, histRes] = await Promise.all([
          fetch(`${API_BASE}/api/downloads`),
          fetch(`${API_BASE}/api/history/versions?status=released&limit=1`),
        ]);
        if (cancelled) return;
        const data = (await dlRes.json()) as DownloadsResponse;
        setArtifacts(data);
        try {
          const hist = (await histRes.json()) as { items?: LatestRelease[] };
          const first = hist.items?.[0];
          if (first) setLatest(first);
        } catch {
          // история версий недоступна — блок F-7 просто не показываем
        }
      } catch {
        // Сеть недоступна — все плитки в состоянии «Скоро» (не ведём в никуда)
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // F-4: главная плитка секции = определённая ОС пользователя, иначе первая.
  const mainDesktop: PlatformKey = DESKTOP_KEYS.includes(detected as PlatformKey)
    ? (detected as PlatformKey)
    : 'win';
  const mainMobile: PlatformKey = MOBILE_KEYS.includes(detected as PlatformKey)
    ? (detected as PlatformKey)
    : 'android';

  const artifactFor = (key: PlatformKey): Artifact | null => {
    if (key === 'win') return artifacts.desktop?.win?.[0] ?? null;
    if (key === 'linux') return artifacts.desktop?.linux?.[0] ?? null;
    if (key === 'mac') return artifacts.desktop?.mac?.[0] ?? null;
    if (key === 'android') return artifacts.mobile?.android?.[0] ?? null;
    if (key === 'ios') return artifacts.mobile?.ios?.[0] ?? null;
    return null;
  };

  const buildTile = (key: PlatformKey, isMain: boolean): PlatformTile => {
    if (key === 'pwa') return PWA_TILE;
    const meta = TILE_META[key];
    const artifact = artifactFor(key);
    return {
      key,
      label: meta.label,
      icon: meta.icon,
      note: meta.note,
      href: artifact?.url ?? null,
      size: formatSize(artifact?.size),
      checksum: artifact?.checksum,
      isMain,
      installSteps: isMain ? meta.install : undefined,
    };
  };

  const renderTile = (tile: PlatformTile) => {
    const isMine = tile.key === detected;
    const isApple = tile.key === 'ios' || tile.key === 'mac';
    const sad = !tile.href && !tile.isPwa;
    const border = tile.isPwa
      ? 'var(--info)'
      : isMine
        ? 'var(--accent)'
        : sad
          ? 'var(--warning)'
          : 'var(--border-color)';

    return (
      <div
        key={tile.key}
        style={{
          padding: tile.isMain ? 24 : 16,
          border: `1px ${sad ? 'dashed' : 'solid'} ${border}`,
          background: 'var(--bg-secondary)',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              fontSize: tile.isMain ? 48 : 22,
              filter: sad ? 'grayscale(0.5)' : undefined,
            }}
            aria-hidden="true"
          >
            {tile.icon}
          </span>
          <strong style={{ fontSize: tile.isMain ? 24 : 16 }}>{tile.label}</strong>
          {isMine && (
            <span
              style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}
            >
              ✓ Ваша платформа
            </span>
          )}
        </div>

        {tile.note && (
          <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{tile.note}</span>
        )}

        {tile.href ? (
          <>
            <a
              className={`btn ${tile.isMain ? 'btn--primary' : 'btn--secondary'}`}
              href={tile.href}
              style={{ marginTop: 'auto', textAlign: 'center' }}
            >
              Скачать{tile.size ? ` (${tile.size})` : ''}
            </a>
            {tile.checksum && (
              <span
                style={{ fontSize: 11, color: 'var(--text-muted)', wordBreak: 'break-all' }}
                title="SHA256"
              >
                SHA256: {tile.checksum}
              </span>
            )}
          </>
        ) : sad ? (
          // F-1/F-2: «грустная карточка» платформы без образа.
          <div
            style={{
              marginTop: 'auto',
              padding: 10,
              border: '1px dashed var(--warning)',
              fontSize: 13,
              lineHeight: 1.5,
              color: 'var(--text-secondary)',
              fontStyle: isApple ? 'italic' : undefined,
            }}
          >
            {isApple ? APPLE_SAD_TEXT : GENERIC_SAD_TEXT}
          </div>
        ) : (
          // PWA-плитка без href не бывает (всегда available), но на всякий случай.
          <span style={{ marginTop: 'auto', fontSize: 13, color: 'var(--text-muted)' }}>
            {t('info.comingSoon')}
          </span>
        )}

        {tile.isMain && tile.installSteps && tile.installSteps.length > 0 && (
          <div style={{ marginTop: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
            <strong>Установка:</strong>
            <ol style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {tile.installSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        )}
      </div>
    );
  };

  const desktopOthers = DESKTOP_KEYS.filter((k) => k !== mainDesktop);
  const mobileOthers = MOBILE_KEYS.filter((k) => k !== mainMobile);

  return (
    <div className="page-container">
      <h1 className="page-title">⬇️ Скачать Balloo</h1>
      {/* F-7: баннер + дата релиза + «Что нового» */}
      <p className="page-subtitle">
        Один мессенджер на всех ваших устройствах. Выберите платформу — и в путь.
        {latest && (
          <>
            {' '} Последний релиз: <strong>{latest.icon} {latest.version}</strong> —{' '}
            {formatDate(latest.publishedAt)}. <a href={HISTORY_URL}>Что нового</a>
          </>
        )}
      </p>
      <p className="page-subtitle">
        Нужна помощь с началом работы?{' '}
        <a href={USER_GUIDE_URL} target="_blank" rel="noreferrer">
          Откройте полную инструкцию пользователя (PDF)
        </a>.
      </p>

      {/* Баннер определения платформы (макет, раздел 2) */}
      <div
        style={{
          padding: '10px 16px',
          border: '1px solid var(--info)',
          background: 'var(--bg-secondary)',
          marginBottom: 24,
          fontSize: 14,
        }}
      >
        Вы используете:{' '}
        <strong>
          {detected === 'pwa'
            ? 'браузер (PWA-совместим)'
            : TILE_META[detected as Exclude<PlatformKey, 'pwa'>]?.label ?? detected}
        </strong>
      </div>

      {loading && <p className="muted">Проверяем доступные сборки…</p>}

      {/* Секция «Для компьютера» (F-4: главная + боковая колонка + PWA) */}
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: '24px 0 12px' }}>Для компьютера</h2>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'stretch' }}>
        <div style={{ flex: '2 1 320px' }}>{renderTile(buildTile(mainDesktop, true))}</div>
        <div style={{ flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {desktopOthers.map((k) => renderTile(buildTile(k, false)))}
          {renderTile(PWA_TILE)}
        </div>
      </div>

      {/* Секция «Для телефона» */}
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: '24px 0 12px' }}>Для телефона</h2>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'stretch' }}>
        <div style={{ flex: '2 1 320px' }}>{renderTile(buildTile(mainMobile, true))}</div>
        <div style={{ flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mobileOthers.map((k) => renderTile(buildTile(k, false)))}
          {renderTile(PWA_TILE)}
        </div>
      </div>

      {/* Блок с QR: открыть download.balloo.su на телефоне (D2) */}
      <div
        style={{
          display: 'flex',
          gap: 20,
          alignItems: 'center',
          flexWrap: 'wrap',
          padding: 16,
          border: '1px solid var(--border-color)',
          background: 'var(--bg-secondary)',
          marginTop: 32,
        }}
      >
        <QRCodeImage value={DOWNLOAD_URL} size={140} />
        <div style={{ minWidth: 220, flex: 1 }}>
          <strong style={{ display: 'block', marginBottom: 6 }}>Открыть на телефоне</strong>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.6 }}>
            Наведите камеру на QR-код — откроется эта страница на мобильном. Адрес:{' '}
            <a href={DOWNLOAD_URL}>{DOWNLOAD_URL.replace('https://', '')}</a>
          </p>
        </div>
      </div>

      {/* Мобильные магазины: RuStore + Google Play (F-3 аудита) */}
      <h2 style={{ fontSize: 18, fontWeight: 700, marginTop: 32, marginBottom: 12 }}>
        Магазины приложений
      </h2>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <a className="btn btn--secondary" href={RUSTORE_URL} target="_blank" rel="noreferrer">
          RuStore
        </a>
        <a className="btn btn--secondary" href={GOOGLE_PLAY_URL} target="_blank" rel="noreferrer">
          Google Play
        </a>
      </div>

      <p style={{ marginTop: 24, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
        Веб-версия работает без установки: <a href="https://balloo.su">balloo.su</a>. Она всегда
        свежая — обновляется сама. <a href={HISTORY_URL}>История версий</a>
      </p>
    </div>
  );
}