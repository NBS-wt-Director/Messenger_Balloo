// Story Create Screen — создание истории: 1–5 КАДРОВ.
// Макет: mockups/balloo-su/story-create.md (обновлён по РЕШЕНИЯ_ВЛАДЕЛЬЦА §29)
// Тикет: DBG___-stories-koncepciya-kadry (концепция историй 13.12.2026)
//
// Концепция:
// - история = 1–5 кадров (базово; в MVP2 сверх 5 — платно, 3 балла за кадр);
// - основа кадра: фото ИЛИ видео, квадрат; с камеры или загрузка;
//   неквадратное — кадрирование В ПРЕДПРОСМОТРЕ КАДРА (drag/zoom),
//   БЕЗ дополнительных кнопок;
// - вложения кадра: музыка (звук кадра отключается), текст (контрастная пара,
//   под кадром), контакт, ссылка (MVP2 — 5 баллов), групповой чат (бесплатно).
//
// Тикет 1797663655 (B-7): срок жизни (24 ч / 48 ч / 7 дней), черновик
// (localStorage), лимит файла 10 МБ (было 50 МБ). Шрифт/стикеры/«разрешить
// ответы» — «позже»: нет полей в API (нужны серверные изменения).

import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { CONTRAST_PAIRS } from './contrastPairs';
import {
  DEFAULT_STORY_TTL_ID,
  STORY_TTL_OPTIONS,
  computeStoryExpiresAt,
  validateStoryMediaFile,
  saveStoryDraft,
  loadStoryDraft,
  clearStoryDraft,
} from './storyDraft';
import './stories.css';

type Visibility = 'all' | 'friends' | 'self' | 'selective';

/** Базовый лимит кадров (MVP2: сверх — платно, 3 балла за кадр) */
const MAX_FRAMES = 5;

interface DraftFrame {
  id: string;
  type: 'image' | 'video';
  file: File | null;
  previewUrl: string | null;
  /** Кадрирование квадрата: scale/смещение (drag+zoom в предпросмотре) */
  cropScale: number;
  cropX: number;
  cropY: number;
  /** Квадратность основы: null — ещё не загружена */
  mediaSquare: boolean | null;
  /** Музыка кадра (звук кадра при этом отключается) */
  musicFile: File | null;
  /** Текст под кадром + контрастная пара (индекс в CONTRAST_PAIRS) */
  text: string;
  textPair: number | null;
  /** Вложение: контакт */
  contactUserId: string | null;
  /** Вложение: ссылка (MVP2 — 5 баллов) */
  linkUrl: string;
  /** Вложение: групповой чат Балло (всегда бесплатная) */
  groupChatId: string | null;
}

interface ContactItem {
  id: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
}

interface ChatItem {
  id: string;
  title: string;
}

function newFrame(): DraftFrame {
  return {
    id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type: 'image',
    file: null,
    previewUrl: null,
    cropScale: 1,
    cropX: 0,
    cropY: 0,
    mediaSquare: null,
    musicFile: null,
    text: '',
    textPair: null,
    contactUserId: null,
    linkUrl: '',
    groupChatId: null,
  };
}

function StoryCreateScreen() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const musicInputRef = useRef<HTMLInputElement>(null);

  const [frames, setFrames] = useState<DraftFrame[]>([newFrame()]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Тикет 1797663655 (B-7): срок жизни истории + уведомление (черновик)
  const [ttlId, setTtlId] = useState<string>(DEFAULT_STORY_TTL_ID);
  const [notice, setNotice] = useState('');

  // Тикет 1792072292: выборочный доступ
  const [visibility, setVisibility] = useState<Visibility>('all');
  const [audienceMode, setAudienceMode] = useState<'contacts' | 'groups'>('contacts');
  const [contactGroups, setContactGroups] = useState<any[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<Set<string>>(new Set());
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [selectedContacts, setSelectedContacts] = useState<Set<string>>(new Set());
  const [contactsLoading, setContactsLoading] = useState(false);
  // Групповые чаты для вложения «ссылка на групповой чат» (бесплатная всегда)
  const [chats, setChats] = useState<ChatItem[]>([]);

  const frame = frames[activeIndex];

  const patchFrame = (index: number, patch: Partial<DraftFrame>) => {
    setFrames((prev) => prev.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  };

  // Тикет 1792072292/1794850879: загрузка контактов и групп при «выборочном доступе»
  useEffect(() => {
    if (visibility === 'selective' && contacts.length === 0) {
      setContactsLoading(true);
      api.getContacts()
        .then((list: any[]) => setContacts(list.map((c) => ({
          id: c.id,
          username: c.username,
          displayName: c.displayName,
          avatarUrl: c.avatarUrl,
        }))))
        .catch(() => setError('Не удалось загрузить контакты'))
        .finally(() => setContactsLoading(false));
    }
    if (visibility === 'selective' && contactGroups.length === 0) {
      api.getContactGroups()
        .then((data) => setContactGroups(data || []))
        .catch(() => setContactGroups([]));
    }
  }, [visibility]);

  // Чаты для вложения «групповой чат»
  useEffect(() => {
    api.getChats()
      .then((data: any) => {
        const list = Array.isArray(data) ? data : data?.chats ?? [];
        setChats(list.slice(0, 30).map((c: any) => ({
          id: c.id,
          title: c.title || c.name || c.username || c.id,
        })));
      })
      .catch(() => setChats([]));
  }, []);

  // Тикет 1797663655 (B-7): восстановление черновика при монтировании.
  // Хранятся только сериализуемые настройки (текст, пара, ссылка, видимость,
  // срок, аудитория); медиафайлы не персистентны — их нужно приложить заново.
  useEffect(() => {
    const draft = loadStoryDraft();
    if (!draft) return;
    const knownVisibility: Visibility[] = ['all', 'friends', 'self', 'selective'];
    if (knownVisibility.includes(draft.visibility as Visibility)) {
      setVisibility(draft.visibility as Visibility);
    }
    setTtlId(draft.ttlId);
    setSelectedContacts(new Set(Array.isArray(draft.audienceUserIds) ? draft.audienceUserIds : []));
    setSelectedGroups(new Set(Array.isArray(draft.audienceGroupIds) ? draft.audienceGroupIds : []));
    setFrames(() => {
      const restored = (draft.frames ?? []).slice(0, MAX_FRAMES).map((df) => ({
        ...newFrame(),
        text: typeof df.text === 'string' ? df.text : '',
        textPair:
          typeof df.textPair === 'number' && df.textPair >= 0 && df.textPair < CONTRAST_PAIRS.length
            ? df.textPair
            : null,
        linkUrl: typeof df.linkUrl === 'string' ? df.linkUrl : '',
      }));
      return restored.length > 0 ? restored : [newFrame()];
    });
    const hadMedia = (draft.frames ?? []).some((f) => f?.hasMedia);
    setNotice(
      hadMedia
        ? 'Черновик восстановлен. Медиафайлы приложите заново.'
        : 'Черновик восстановлен.'
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Тикет 1797663655 (B-7): «💾 Черновик» — сохранить настройки в localStorage
  const handleSaveDraft = () => {
    const ok = saveStoryDraft({
      frames: frames.map((f) => ({
        text: f.text,
        textPair: f.textPair,
        linkUrl: f.linkUrl,
        hasMedia: Boolean(f.file),
      })),
      visibility,
      ttlId,
      audienceUserIds: Array.from(selectedContacts),
      audienceGroupIds: Array.from(selectedGroups),
    });
    setError('');
    setNotice(ok ? 'Черновик сохранён' : 'Не удалось сохранить черновик');
  };

  const toggleContact = (id: string) => {
    setSelectedContacts((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleGroup = (id: string) => {
    setSelectedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // --- Основа кадра: фото/видео с камеры или загрузка ---
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    // Тикет 1797663655 (B-7): лимит 10 МБ (было 50 МБ) — см. storyDraft.ts
    const validation = validateStoryMediaFile(selected);
    if (!validation.ok) {
      setError(validation.message);
      e.target.value = '';
      return;
    }

    const type: 'image' | 'video' = selected.type.startsWith('video/') ? 'video' : 'image';
    const previewUrl =
      type === 'image'
        ? URL.createObjectURL(selected)
        : URL.createObjectURL(selected);

    patchFrame(activeIndex, {
      type,
      file: selected,
      previewUrl,
      cropScale: 1,
      cropX: 0,
      cropY: 0,
      mediaSquare: null,
    });
    setError('');
    e.target.value = '';
  };

  // Квадратность основы — после загрузки метаданных медиа
  const handleMediaLoaded = (index: number, width: number, height: number) => {
    if (width > 0 && height > 0) {
      patchFrame(index, { mediaSquare: width === height });
    }
  };

  // --- Музыка кадра (звук кадра отключается) ---
  const handleMusicChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (!selected.type.startsWith('audio/')) {
      setError('Музыка: поддерживаются аудиофайлы');
      return;
    }
    if (selected.size > 20 * 1024 * 1024) {
      setError('Музыка слишком большая (макс. 20 МБ)');
      return;
    }
    patchFrame(activeIndex, { musicFile: selected });
    setError('');
    e.target.value = '';
  };

  // --- Кадры: добавить/удалить ---
  const addFrame = () => {
    if (frames.length >= MAX_FRAMES) return;
    setFrames((prev) => [...prev, newFrame()]);
    setActiveIndex(frames.length);
  };

  const removeFrame = (index: number) => {
    setFrames((prev) => {
      if (prev.length <= 1) return prev; // минимум 1 кадр
      const next = prev.filter((_, i) => i !== index);
      setActiveIndex((ci) => Math.min(ci, next.length - 1));
      return next;
    });
  };

  // --- Кадрирование в предпросмотре (drag/zoom, БЕЗ дополнительных кнопок) ---
  const dragState = useRef<{ startX: number; startY: number; ox: number; oy: number } | null>(null);

  const onCropPointerDown = (e: React.PointerEvent) => {
    if (!frame || frame.mediaSquare === true || !frame.previewUrl) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    dragState.current = { startX: e.clientX, startY: e.clientY, ox: frame.cropX, oy: frame.cropY };
  };

  const onCropPointerMove = (e: React.PointerEvent) => {
    if (!dragState.current || !frame) return;
    const dx = e.clientX - dragState.current.startX;
    const dy = e.clientY - dragState.current.startY;
    patchFrame(activeIndex, {
      cropX: dragState.current.ox + dx,
      cropY: dragState.current.oy + dy,
    });
  };

  const onCropPointerUp = () => {
    dragState.current = null;
  };

  const onCropWheel = (e: React.WheelEvent) => {
    if (!frame || frame.mediaSquare === true || !frame.previewUrl) return;
    const next = Math.min(3, Math.max(1, frame.cropScale - e.deltaY * 0.002));
    patchFrame(activeIndex, { cropScale: next });
  };

  // --- Публикация ---
  const handleSubmit = async () => {
    if (frames.length === 0 || frames.length > MAX_FRAMES) {
      setError(`Кадров должно быть от 1 до ${MAX_FRAMES}`);
      return;
    }
    if (frames.some((f) => !f.file)) {
      setError('У каждого кадра должна быть основа: фото или видео');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Загрузка медиа и музыки кадров в хранилище
      const payloadFrames = [];
      for (const f of frames) {
        const fd = new FormData();
        fd.append('file', f.file!);
        const uploadRes: any = await api.request('/api/upload/story', {
          method: 'POST',
          body: fd as unknown as BodyInit,
        });
        const data = uploadRes?.data ?? uploadRes;

        let musicUrl: string | null = null;
        if (f.musicFile) {
          const mfd = new FormData();
          mfd.append('file', f.musicFile);
          const mres: any = await api.request('/api/upload/story', {
            method: 'POST',
            body: mfd as unknown as BodyInit,
          });
          musicUrl = (mres?.data ?? mres)?.url ?? null;
        }

        const pair = f.textPair != null ? CONTRAST_PAIRS[f.textPair] : null;
        payloadFrames.push({
          type: f.type,
          mediaUrl: data.url,
          thumbnail: data.thumbnailUrl ?? null,
          musicUrl,
          text: f.text.trim() || null,
          textColor: pair?.textColor ?? null,
          bgColor: pair?.bgColor ?? null,
          contactUserId: f.contactUserId,
          linkUrl: f.linkUrl.trim() || null,
          groupChatId: f.groupChatId,
        });
      }

      const audienceIds = visibility === 'selective' ? Array.from(selectedContacts) : [];
      const audienceGroupIds = visibility === 'selective' ? Array.from(selectedGroups) : [];

      await api.post('/api/stories', {
        frames: payloadFrames,
        // Тикет 1797663655 (B-7): срок выбирается пользователем (24 ч / 48 ч / 7 дней)
        expiresAt: computeStoryExpiresAt(ttlId),
        visibility,
        audienceUserIds: audienceIds,
        audienceGroupIds,
      });

      // Тикет 1797663655 (B-7): после публикации черновик больше не нужен
      clearStoryDraft();
      navigate('/stories');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Ошибка создания истории';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = () => {
    navigate(-1);
  };

  const needsCrop = frame?.previewUrl && frame.mediaSquare === false;

  return (
    <div className="story-create-screen">
      {/* Header */}
      <div className="story-create-screen__header">
        <button className="topbar__actions-btn" onClick={handleCancel}>
          ←
        </button>
        <h2 style={{ margin: 0, fontSize: 18 }}>Новая история</h2>
        {/* Тикет 1797663655 (B-7): «💾 Черновик» по макету (Отмена / Черновик / Опубликовать) */}
        <button
          className="btn btn--secondary btn--sm"
          onClick={handleSaveDraft}
          disabled={loading}
          style={{ minWidth: 80 }}
        >
          💾 Черновик
        </button>
        <button
          className="btn btn--primary btn--sm"
          onClick={handleSubmit}
          disabled={loading}
          style={{ minWidth: 80 }}
        >
          {loading ? '...' : 'Опубликовать'}
        </button>
      </div>

      {/* Notice (черновик сохранён/восстановлен) — тикет 1797663655 */}
      {notice && (
        <div className="card" style={{ margin: '0 16px 12px', padding: '10px 14px' }}>
          <div className="text-muted" style={{ fontSize: 13 }}>
            ℹ️ {notice}
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="card" style={{ margin: '0 16px 16px', backgroundColor: '#3d1f1f', borderColor: '#5a2d2d' }}>
          <div style={{ color: '#ff6b6b', fontSize: 14 }}>
            ⚠️ {error}
          </div>
        </div>
      )}

      {/* Лента кадров 1–5 */}
      <div style={{ padding: '0 16px', marginBottom: 16 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {frames.map((f, i) => (
            <div
              key={f.id}
              onClick={() => setActiveIndex(i)}
              style={{
                position: 'relative',
                width: 64,
                height: 64,
                cursor: 'pointer',
                border: i === activeIndex ? '2px solid var(--accent)' : '2px solid transparent',
                overflow: 'hidden',
                background: 'var(--bg-secondary, #1a1a1a)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 20,
              }}
              title={`Кадр ${i + 1}`}
            >
              {f.previewUrl ? (
                f.type === 'image' ? (
                  <img src={f.previewUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <video src={f.previewUrl} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                )
              ) : (
                <span className="text-muted">?</span>
              )}
              <span style={{ position: 'absolute', left: 2, top: 0, fontSize: 10, color: '#fff', textShadow: '0 0 2px #000' }}>
                {i + 1}
              </span>
              {frames.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); removeFrame(i); }}
                  aria-label={`Удалить кадр ${i + 1}`}
                  style={{
                    position: 'absolute', right: 0, top: 0,
                    background: 'rgba(0,0,0,0.6)', color: '#fff',
                    border: 'none', fontSize: 10, cursor: 'pointer',
                  }}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
          {frames.length < MAX_FRAMES && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={addFrame}
              style={{ height: 64 }}
            >
              + Кадр
            </button>
          )}
          {frames.length >= MAX_FRAMES && (
            <span className="text-muted" style={{ fontSize: 12 }}>
              Базовый лимит — {MAX_FRAMES} кадра (в MVP2 — платно, 3 балла за кадр)
            </span>
          )}
        </div>
      </div>

      {/* Редактор активного кадра */}
      {frame && (
        <div style={{ padding: '0 16px' }}>
          {/* Основа кадра: квадратный предпросмотр + кадрирование (без доп. кнопок) */}
          <div
            style={{
              position: 'relative',
              width: 'min(100%, 360px)',
              aspectRatio: '1 / 1',
              margin: '0 auto 8px',
              overflow: 'hidden',
              background: '#000',
              cursor: needsCrop ? 'move' : 'default',
              touchAction: 'none',
            }}
            onPointerDown={onCropPointerDown}
            onPointerMove={onCropPointerMove}
            onPointerUp={onCropPointerUp}
            onWheel={onCropWheel}
          >
            {!frame.previewUrl ? (
              <div
                style={{
                  width: '100%', height: '100%',
                  display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center',
                  gap: 12, cursor: 'pointer',
                }}
                onClick={() => fileInputRef.current?.click()}
              >
                <div style={{ fontSize: 40 }}>🖼️</div>
                <div className="text-muted">Квадратный кадр: фото или видео</div>
              </div>
            ) : frame.type === 'image' ? (
              <img
                src={frame.previewUrl}
                alt="Предпросмотр кадра"
                onLoad={(e) => {
                  const img = e.currentTarget;
                  handleMediaLoaded(activeIndex, img.naturalWidth, img.naturalHeight);
                }}
                draggable={false}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  minWidth: '100%',
                  minHeight: '100%',
                  transform: `translate(calc(-50% + ${frame.cropX}px), calc(-50% + ${frame.cropY}px)) scale(${frame.cropScale})`,
                  objectFit: 'cover',
                  userSelect: 'none',
                }}
              />
            ) : (
              <video
                src={frame.previewUrl}
                muted
                playsInline
                loop
                autoPlay
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  handleMediaLoaded(activeIndex, v.videoWidth, v.videoHeight);
                }}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  minWidth: '100%',
                  minHeight: '100%',
                  transform: `translate(calc(-50% + ${frame.cropX}px), calc(-50% + ${frame.cropY}px)) scale(${frame.cropScale})`,
                  objectFit: 'cover',
                }}
              />
            )}
            {needsCrop && (
              <div
                style={{
                  position: 'absolute', left: 0, right: 0, bottom: 0,
                  background: 'rgba(0,0,0,0.55)', color: '#fff',
                  fontSize: 11, padding: '4px 8px', textAlign: 'center',
                  pointerEvents: 'none',
                }}
              >
                Перетащите изображение, колесом — приблизьте
              </div>
            )}
          </div>

          {/* Источники основы: камера или загрузка */}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => cameraInputRef.current?.click()}
            >
              📷 Камера
            </button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => fileInputRef.current?.click()}
            >
              📁 Загрузить {frame.type === 'video' ? 'видео' : 'фото'}
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*,video/*"
            capture="environment"
            onChange={handleFileChange}
            style={{ display: 'none' }}
          />

          {/* Вложения кадра */}
          <div className="card" style={{ padding: 16, marginBottom: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>🎨 Вложения кадра</h3>

            {/* Музыка: звук кадра отключается */}
            <div style={{ marginBottom: 12 }}>
              <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
                🎵 Музыка {frame.musicFile ? `(звук кадра будет отключён: ${frame.musicFile.name})` : '(звук кадра отключается)'}
              </label>
              <input
                ref={musicInputRef}
                type="file"
                accept="audio/*"
                onChange={handleMusicChange}
                style={{ display: 'none' }}
              />
              <button type="button" className="btn btn--tertiary btn--sm" onClick={() => musicInputRef.current?.click()}>
                {frame.musicFile ? 'Заменить музыку' : 'Выбрать музыку'}
              </button>
              {frame.musicFile && (
                <button
                  type="button"
                  className="btn btn--tertiary btn--sm"
                  style={{ marginLeft: 8 }}
                  onClick={() => patchFrame(activeIndex, { musicFile: null })}
                >
                  ✕ Убрать
                </button>
              )}
            </div>

            {/* Текст под кадром: только контрастные пары */}
            <div style={{ marginBottom: 12 }}>
              <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
                📝 Текст (отображается под кадром)
              </label>
              <textarea
                className="form-input"
                value={frame.text}
                onChange={(e) => patchFrame(activeIndex, { text: e.target.value })}
                placeholder="Текст кадра…"
                rows={2}
                style={{ resize: 'vertical', marginBottom: 8 }}
              />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {CONTRAST_PAIRS.map((pair, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Пара ${i + 1}`}
                    onClick={() => patchFrame(activeIndex, { textPair: frame.textPair === i ? null : i })}
                    style={{
                      width: 36,
                      height: 36,
                      cursor: 'pointer',
                      background: pair.bgColor,
                      color: pair.textColor,
                      border: frame.textPair === i ? '3px solid var(--accent)' : '2px solid var(--border-color, #333)',
                      fontWeight: 700,
                      fontSize: 14,
                    }}
                  >
                    А
                  </button>
                ))}
              </div>
              {frame.text && frame.textPair == null && (
                <div className="text-muted" style={{ fontSize: 12, marginTop: 6 }}>
                  Выберите контрастную пару цвет/фон
                </div>
              )}
            </div>

            {/* Контакт */}
            <div style={{ marginBottom: 12 }}>
              <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
                👤 Контакт
              </label>
              <select
                className="form-select"
                value={frame.contactUserId ?? ''}
                onChange={(e) => patchFrame(activeIndex, { contactUserId: e.target.value || null })}
                style={{ width: '100%', padding: '8px 12px' }}
              >
                <option value="">— нет —</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName || c.username}
                  </option>
                ))}
              </select>
            </div>

            {/* Ссылка (MVP2 — 5 баллов) */}
            <div style={{ marginBottom: 12 }}>
              <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
                🔗 Ссылка <span className="text-muted">(в MVP2 — 5 баллов)</span>
              </label>
              <input
                className="form-input"
                type="url"
                value={frame.linkUrl}
                onChange={(e) => patchFrame(activeIndex, { linkUrl: e.target.value })}
                placeholder="https://…"
                style={{ width: '100%', padding: '8px 12px' }}
              />
            </div>

            {/* Ссылка на групповой чат (всегда бесплатная) */}
            <div>
              <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
                💬 Групповой чат Балло <span className="text-muted">(бесплатно всегда)</span>
              </label>
              <select
                className="form-select"
                value={frame.groupChatId ?? ''}
                onChange={(e) => patchFrame(activeIndex, { groupChatId: e.target.value || null })}
                style={{ width: '100%', padding: '8px 12px' }}
              >
                <option value="">— нет —</option>
                {chats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Тикет 1792072292: видимость истории */}
      <div className="card" style={{ margin: '0 16px 16px', padding: 16 }}>
        <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>👁 Видимость</h3>
        <div style={{ marginBottom: 12 }}>
          <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>Кто может смотреть</label>
          <select
            className="form-select"
            value={visibility}
            onChange={(e) => setVisibility(e.target.value as Visibility)}
            style={{ width: '100%', padding: '8px 12px' }}
          >
            <option value="all">Все</option>
            <option value="friends">Друзья</option>
            <option value="self">Только я</option>
            <option value="selective">Выборочный доступ</option>
          </select>
        </div>

        {/* Тикет 1797663655 (B-7): срок жизни истории (HTML-макет: «Время хранения») */}
        <div style={{ marginBottom: 12 }}>
          <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
            ⏳ Время жизни
          </label>
          <select
            className="form-select"
            value={ttlId}
            onChange={(e) => setTtlId(e.target.value)}
            style={{ width: '100%', padding: '8px 12px' }}
          >
            {STORY_TTL_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <div className="text-muted" style={{ fontSize: 12, marginTop: 4 }}>
            История автоматически удалится после истечения срока
          </div>
        </div>

        {visibility === 'selective' && (
          <div style={{ marginTop: 12 }}>
            {/* Тикет 1794850879: переключатель «Контакты / Группы» */}
            <div className="flex gap-2" style={{ marginBottom: 8 }}>
              <button
                type="button"
                className={`btn btn--sm ${audienceMode === 'contacts' ? 'btn--primary' : 'btn--tertiary'}`}
                onClick={() => setAudienceMode('contacts')}
              >
                Контакты
              </button>
              <button
                type="button"
                className={`btn btn--sm ${audienceMode === 'groups' ? 'btn--primary' : 'btn--tertiary'}`}
                onClick={() => setAudienceMode('groups')}
              >
                👥 Группы
              </button>
            </div>

            {audienceMode === 'contacts' ? (
              <div>
                <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
                  Выберите контакты {selectedContacts.size > 0 && `(${selectedContacts.size})`}
                </label>
                {contactsLoading ? (
                  <div className="text-muted" style={{ fontSize: 13 }}>Загрузка контактов…</div>
                ) : contacts.length === 0 ? (
                  <div className="text-muted" style={{ fontSize: 13 }}>Контакты не найдены</div>
                ) : (
                  <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 4 }}>
                    {contacts.map((c) => (
                      <label
                        key={c.id}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8,
                          padding: '8px 12px', cursor: 'pointer',
                          borderBottom: '1px solid var(--border-color)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={selectedContacts.has(c.id)}
                          onChange={() => toggleContact(c.id)}
                        />
                        <span style={{ fontSize: 14 }}>{c.displayName || c.username}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div>
                <label className="form-label" style={{ display: 'block', marginBottom: 6 }}>
                  Выберите группы {selectedGroups.size > 0 && `(${selectedGroups.size})`}
                </label>
                {contactGroups.length === 0 ? (
                  <div className="text-muted" style={{ fontSize: 13 }}>
                    Групп контактов нет.{' '}
                    <a href="/contact-groups" style={{ color: 'var(--accent)' }}>Создать группу →</a>
                  </div>
                ) : (
                  <div style={{ maxHeight: 200, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 4 }}>
                    {contactGroups.map((g) => (
                      <label
                        key={g.id}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8,
                          padding: '8px 12px', cursor: 'pointer',
                          borderBottom: '1px solid var(--border-color)',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={selectedGroups.has(g.id)}
                          onChange={() => toggleGroup(g.id)}
                        />
                        <span style={{ fontSize: 14 }}>{g.emoji} {g.name}</span>
                        <span className="text-xs text-muted" style={{ marginLeft: 'auto' }}>
                          {g.memberCount} участн.
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default StoryCreateScreen;
