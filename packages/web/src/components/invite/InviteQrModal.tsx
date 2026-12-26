// InviteQrModal — модалка приглашений: текстовая ссылка + QR-оформление
// (тик. 1798208484, п.6).
//
// Две вкладки:
//  • «Текст» — срок действия, «в контакты», текст приглашения, выбор групп
//    (текущая группа предвыбрана и заблокирована; дополнительные — только те,
//    где пользователь owner/admin, список передаёт вызывающий экран);
//  • «QR» — 4 темы оформления, логотип (нет / Balloo / маскот / аватарка
//    группы), две надписи, ориентация, предпросмотр в реальном времени и
//    скачивание PDF A4.
// Настройки QR сохраняются на сервере (InviteLink.qrSettings).

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, type InviteQrSettings } from '@/services/api';
import { QR_THEME_LIST, type InviteQrThemeName } from './qrThemes';
import {
  DEFAULT_QR_SETTINGS,
  renderQrPoster,
  type QrPosterOptions,
} from './qrPoster';
import { downloadInviteQrPdf } from './qrPdf';
import '@/styles/invite-qr.css';

export interface InviteQrGroupOption {
  id: string;
  name?: string;
  type?: string;
  avatarUrl?: string | null;
}

export interface InviteQrInviteData {
  id: string;
  code: string;
  url: string;
  qrSettings?: InviteQrSettings | null;
  message?: string | null;
  addToContacts?: boolean;
}

export interface InviteQrModalProps {
  open: boolean;
  onClose: () => void;
  /** Чат, из которого открыли: предвыбран, чекбокс заблокирован */
  chat: { id: string; name?: string; type?: string; avatarUrl?: string | null };
  /** Дополнительные группы (где пользователь owner/admin) */
  groups?: InviteQrGroupOption[];
  /** Существующее приглашение → режим просмотра/редактирования QR */
  invite?: InviteQrInviteData | null;
  onSaved?: (invite: InviteQrInviteData) => void;
}

type DurationType = 'permanent' | 'timed' | 'onetime';
type LogoKind = NonNullable<InviteQrSettings['logo']>;
type Orientation = NonNullable<InviteQrSettings['orientation']>;

const LOGO_OPTIONS: { value: LogoKind; label: string }[] = [
  { value: 'none', label: 'Нет' },
  { value: 'balloo', label: 'Balloo' },
  { value: 'mascot', label: 'Маскот' },
  { value: 'group', label: 'Аватарка группы' },
];

const ORIENTATION_OPTIONS: { value: Orientation; label: string }[] = [
  { value: 'portrait', label: 'Портретная' },
  { value: 'landscape', label: 'Альбомная' },
];

function normalizeQrSettings(src?: InviteQrSettings | null): Required<InviteQrSettings> {
  return {
    theme: src?.theme ?? DEFAULT_QR_SETTINGS.theme,
    logo: src?.logo ?? DEFAULT_QR_SETTINGS.logo,
    titleTop: src?.titleTop ?? DEFAULT_QR_SETTINGS.titleTop,
    titleBottom: src?.titleBottom ?? DEFAULT_QR_SETTINGS.titleBottom,
    orientation: src?.orientation ?? DEFAULT_QR_SETTINGS.orientation,
  };
}

export default function InviteQrModal({
  open,
  onClose,
  chat,
  groups = [],
  invite,
  onSaved,
}: InviteQrModalProps) {
  const [tab, setTab] = useState<'text' | 'qr'>('text');
  const [qr, setQr] = useState<Required<InviteQrSettings>>(() =>
    normalizeQrSettings(invite?.qrSettings)
  );

  // Форма текстовой вкладки
  const [extraGroupIds, setExtraGroupIds] = useState<string[]>([]);
  const [addToContacts, setAddToContacts] = useState(invite?.addToContacts ?? true);
  const [message, setMessage] = useState(invite?.message ?? '');
  const [durationType, setDurationType] = useState<DurationType>('permanent');
  const [durationDays, setDurationDays] = useState(7);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [downloading, setDownloading] = useState(false);
  // Тик. 1798276619: отклик на «Копировать»/«Поделиться» из текстовой вкладки.
  const [shareHint, setShareHint] = useState('');

  // Созданное/сохранённое приглашение текущей сессии модалки
  const [current, setCurrent] = useState<InviteQrInviteData | null>(invite ?? null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Сброс состояния при каждом открытии
  useEffect(() => {
    if (!open) return;
    setTab('text');
    setQr(normalizeQrSettings(invite?.qrSettings));
    setExtraGroupIds([]);
    setAddToContacts(invite?.addToContacts ?? true);
    setMessage(invite?.message ?? '');
    setDurationType('permanent');
    setDurationDays(7);
    setFormError('');
    setShareHint('');
    setCurrent(invite ?? null);
  }, [open, invite]);

  // Закрытие по Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const url = current?.url ?? '';
  const isExisting = !!invite;

  // Предпросмотр в реальном времени
  const posterOpts: QrPosterOptions = useMemo(
    () => ({
      url,
      settings: qr,
      groupName: chat.name,
      groupAvatarUrl: chat.avatarUrl ?? null,
    }),
    [url, qr, chat.name, chat.avatarUrl]
  );

  useEffect(() => {
    if (!open || tab !== 'qr' || !url) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    void renderQrPoster(canvas, posterOpts).catch(() => {
      if (!cancelled) {
        // Ошибка рендера предпросмотра не ломает форму.
      }
    });
    return () => {
      cancelled = true;
    };
  }, [open, tab, posterOpts, url]);

  const toggleGroup = (id: string) => {
    setExtraGroupIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreate = useCallback(async () => {
    setFormError('');
    try {
      setSubmitting(true);
      const res = await api.createInvite({
        chatId: chat.id,
        groupIds: extraGroupIds,
        addToContacts,
        message: message.trim() || undefined,
        ttlType: durationType,
        maxUses: durationType === 'onetime' ? 1 : null,
        expiresAt:
          durationType === 'timed'
            ? Math.floor(Date.now() / 1000) + durationDays * 86400
            : null,
        qrSettings: qr,
      });
      const created: InviteQrInviteData = {
        id: res?.id ?? '',
        code: res?.code ?? '',
        url: res?.url ?? (res?.code ? `https://balloo.su/#/join/${res.code}` : ''),
        qrSettings: res?.qrSettings ?? qr,
        message: res?.message ?? (message.trim() || null),
        addToContacts: res?.addToContacts ?? addToContacts,
      };
      setCurrent(created);
      onSaved?.(created);
      // После создания ссылки сразу показываем вкладку QR — она уже доступна.
      setTab('qr');
    } catch (err: any) {
      setFormError(err?.message || 'Не удалось создать приглашение');
    } finally {
      setSubmitting(false);
    }
  }, [chat.id, extraGroupIds, addToContacts, message, durationType, durationDays, qr, onSaved]);

  const handleSave = useCallback(async () => {
    setFormError('');
    try {
      setSubmitting(true);
      if (current?.id) {
        const res = await api.updateInvite(current.id, { qrSettings: qr });
        const saved: InviteQrInviteData = {
          ...current,
          qrSettings: res?.qrSettings ?? qr,
          url: res?.url ?? current.url,
        };
        setCurrent(saved);
        onSaved?.(saved);
      } else {
        // Нет id — сохранить нечего, но не падаем: просто сообщаем.
        onSaved?.({
          id: '',
          code: '',
          url: '',
          qrSettings: qr,
        });
      }
      onClose();
    } catch (err: any) {
      setFormError(err?.message || 'Не удалось сохранить настройки QR');
    } finally {
      setSubmitting(false);
    }
  }, [current, qr, onSaved, onClose]);

  const handleDownload = useCallback(async () => {
    if (!url) return;
    setFormError('');
    try {
      setDownloading(true);
      await downloadInviteQrPdf({
        ...posterOpts,
        fileName: current?.code ? `balloo-invite-${current.code}.pdf` : undefined,
      });
    } catch (err: any) {
      setFormError(err?.message || 'Не удалось сформировать PDF');
    } finally {
      setDownloading(false);
    }
  }, [posterOpts, url, current]);

  // Тик. 1798276619: поделиться самой ссылкой из текстовой вкладки.
  const handleCopyLink = useCallback(async () => {
    if (!url) return;
    try {
      await navigator.clipboard?.writeText(url);
      setShareHint('Ссылка скопирована');
    } catch {
      setShareHint('Не удалось скопировать — выделите ссылку вручную');
    }
  }, [url]);

  const handleShareLink = useCallback(async () => {
    if (!url) return;
    const shareData = {
      title: chat.name ? `Приглашение в ${chat.name}` : 'Приглашение в Balloo',
      text: message.trim() || undefined,
      url,
    };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        setShareHint('Ссылка отправлена');
        return;
      } catch (err: any) {
        // Пользователь закрыл системный диалог — не считаем ошибкой.
        if (err?.name === 'AbortError') return;
      }
    }
    // Нет Web Share API или он недоступен — копируем ссылку.
    await handleCopyLink();
  }, [url, chat.name, message, handleCopyLink]);

  if (!open) return null;

  const modal = (
    <div
      className="iq-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Приглашения"
      data-testid="invite-qr-modal"
      onClick={onClose}
    >
      <div className="iq-modal" onClick={(e) => e.stopPropagation()}>
        <div className="iq-header">
          <div className="iq-title">📨 Приглашение{chat.name ? ` — ${chat.name}` : ''}</div>
          <button className="iq-close" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <div className="iq-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'text'}
            className={`iq-tab${tab === 'text' ? ' iq-tab--active' : ''}`}
            data-testid="invite-qr-tab-text"
            onClick={() => setTab('text')}
          >
            Текст
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'qr'}
            className={`iq-tab${tab === 'qr' ? ' iq-tab--active' : ''}`}
            data-testid="invite-qr-tab-qr"
            onClick={() => setTab('qr')}
          >
            QR
          </button>
        </div>

        <div className="iq-body">
          {tab === 'text' && (
            <div className="iq-text-tab">
              {/* Тик. 1798276619: ссылка видна и в текстовой вкладке —
                  её можно скопировать или отправить (Web Share API). */}
              {url && (
                <div className="iq-field">
                  <label className="iq-label">Ссылка-приглашение</label>
                  <div className="iq-row">
                    <input
                      type="text"
                      className="iq-input"
                      style={{ flex: 1, minWidth: 0 }}
                      value={url}
                      readOnly
                      data-testid="invite-text-link"
                      onFocus={(e) => e.currentTarget.select()}
                    />
                    <button
                      type="button"
                      className="iq-btn iq-btn--sm"
                      data-testid="invite-text-copy"
                      onClick={() => void handleCopyLink()}
                    >
                      📋 Копировать
                    </button>
                    <button
                      type="button"
                      className="iq-btn iq-btn--sm"
                      data-testid="invite-text-share"
                      onClick={() => void handleShareLink()}
                    >
                      🔗 Поделиться
                    </button>
                  </div>
                  {shareHint && <div className="iq-hint">{shareHint}</div>}
                </div>
              )}

              <div className="iq-field">
                <label className="iq-label">Группы</label>
                <div className="iq-groups">
                  {/* Текущая группа: предвыбрана и заблокирована */}
                  <label className="iq-checkbox">
                    <input
                      type="checkbox"
                      checked
                      disabled
                      data-testid="invite-qr-chat-checkbox"
                    />
                    <span>
                      {chat.type === 'channel' ? '📢' : '👥'} {chat.name || chat.id}
                    </span>
                  </label>
                  {groups.map((g) => (
                    <label key={g.id} className="iq-checkbox">
                      <input
                        type="checkbox"
                        checked={extraGroupIds.includes(g.id)}
                        onChange={() => toggleGroup(g.id)}
                      />
                      <span>
                        {g.type === 'channel' ? '📢' : '👥'} {g.name || g.id}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="iq-field">
                <label className="iq-checkbox">
                  <input
                    type="checkbox"
                    checked={addToContacts}
                    onChange={(e) => setAddToContacts(e.target.checked)}
                  />
                  <span>Автоматически добавлять в контакты создавшего</span>
                </label>
              </div>

              <div className="iq-field">
                <label className="iq-label">
                  Текст на странице приглашения <span className="iq-muted">(опционально)</span>
                </label>
                <textarea
                  className="iq-textarea"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Привет! Присоединяйся к нашей группе..."
                />
              </div>

              <div className="iq-field">
                <label className="iq-label">Срок действия</label>
                <div className="iq-row">
                  {(
                    [
                      { v: 'permanent', l: 'Бессрочный' },
                      { v: 'timed', l: 'Срочный' },
                      { v: 'onetime', l: 'Единоразовый' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.v}
                      type="button"
                      className={`iq-btn iq-btn--sm${durationType === opt.v ? ' iq-btn--primary' : ''}`}
                      aria-pressed={durationType === opt.v}
                      onClick={() => setDurationType(opt.v)}
                    >
                      {opt.l}
                    </button>
                  ))}
                </div>
              </div>

              {durationType === 'timed' && (
                <div className="iq-field">
                  <label className="iq-label">Дней: {durationDays}</label>
                  <input
                    type="range"
                    min={1}
                    max={90}
                    value={durationDays}
                    onChange={(e) => setDurationDays(Number(e.target.value))}
                  />
                </div>
              )}

              {durationType === 'onetime' && (
                <div className="iq-hint">Ссылка сработает один раз (лимит: 1).</div>
              )}

              {formError && <div className="iq-error">{formError}</div>}

              {isExisting ? (
                <div className="iq-hint">
                  Приглашение уже создано (код {current?.code || invite?.code}). Текст и срок
                  не изменяются; настройки QR сохраняются кнопкой «Сохранить» на вкладке QR.
                </div>
              ) : (
                <button
                  type="button"
                  className="iq-btn iq-btn--primary"
                  data-testid="invite-qr-create"
                  disabled={submitting}
                  onClick={() => void handleCreate()}
                >
                  {submitting ? 'Создание...' : 'Создать ссылку'}
                </button>
              )}
            </div>
          )}

          {tab === 'qr' && (
            <div className="iq-qr-tab">
              <div className="iq-settings">
                <div className="iq-field">
                  <label className="iq-label">Тема оформления</label>
                  <div className="iq-row iq-row--wrap">
                    {QR_THEME_LIST.map((t) => (
                      <button
                        key={t.value}
                        type="button"
                        className={`iq-btn iq-btn--sm${
                          qr.theme === t.value ? ' iq-btn--primary' : ''
                        }`}
                        data-theme={t.value}
                        aria-pressed={qr.theme === t.value}
                        onClick={() =>
                          setQr((prev) => ({ ...prev, theme: t.value as InviteQrThemeName }))
                        }
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="iq-field">
                  <label className="iq-label">Логотип</label>
                  <div className="iq-row iq-row--wrap">
                    {LOGO_OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        className={`iq-btn iq-btn--sm${
                          qr.logo === o.value ? ' iq-btn--primary' : ''
                        }`}
                        data-logo={o.value}
                        aria-pressed={qr.logo === o.value}
                        onClick={() => setQr((prev) => ({ ...prev, logo: o.value }))}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="iq-field">
                  <label className="iq-label">Верхняя надпись</label>
                  <input
                    className="iq-input"
                    value={qr.titleTop}
                    placeholder={chat.name || 'Название группы'}
                    onChange={(e) => setQr((prev) => ({ ...prev, titleTop: e.target.value }))}
                  />
                </div>

                <div className="iq-field">
                  <label className="iq-label">Нижняя надпись</label>
                  <input
                    className="iq-input"
                    value={qr.titleBottom}
                    placeholder="Мы есть в Balloo. Присоединяйся!"
                    onChange={(e) => setQr((prev) => ({ ...prev, titleBottom: e.target.value }))}
                  />
                </div>

                <div className="iq-field">
                  <label className="iq-label">Ориентация</label>
                  <div className="iq-row">
                    {ORIENTATION_OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        className={`iq-btn iq-btn--sm${
                          qr.orientation === o.value ? ' iq-btn--primary' : ''
                        }`}
                        data-orientation={o.value}
                        aria-pressed={qr.orientation === o.value}
                        onClick={() => setQr((prev) => ({ ...prev, orientation: o.value }))}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="iq-preview-wrap">
                {url ? (
                  <canvas
                    ref={canvasRef}
                    className={`iq-preview iq-preview--${qr.orientation}`}
                    data-testid="invite-qr-preview"
                  />
                ) : (
                  <div className="iq-placeholder" data-testid="invite-qr-placeholder">
                    Ссылка будет создана — QR появится после нажатия «Создать ссылку»
                    на вкладке «Текст».
                  </div>
                )}
              </div>

              {formError && <div className="iq-error">{formError}</div>}

              <div className="iq-footer">
                {isExisting ? (
                  <button
                    type="button"
                    className="iq-btn iq-btn--primary"
                    data-testid="invite-qr-save"
                    disabled={submitting}
                    onClick={() => void handleSave()}
                  >
                    {submitting ? 'Сохранение...' : 'Сохранить'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="iq-btn"
                  data-testid="invite-qr-download"
                  disabled={!url || downloading}
                  onClick={() => void handleDownload()}
                >
                  {downloading ? 'Формирование PDF...' : 'Скачать PDF (A4)'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
