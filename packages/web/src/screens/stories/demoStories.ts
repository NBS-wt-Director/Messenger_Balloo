// demoStories — предзаписанные демо-истории для пустого экрана (T2).
//
// Требование владельца (тик. 1795683301): «если нет историй — показываем
// предзаписанные видеоистории — 3 штуки (природа России, Урал, города России
// (без слов))».
//
// КОНЦЕПЦИЯ 13.12.2026 (РЕШЕНИЯ_ВЛАДЕЛЬЦА §29, тикет
// DBG___-stories-koncepciya-kadry): история = 1–5 КАДРОВ; каждый кадр —
// квадратная основа (фото/видео) + текст под кадром (контрастная пара),
// ссылка и т.п. Демо-истории пересозданы мультитрековыми под новую концепцию.
//
// Файлы лежат в `packages/web/public/demo-stories/` (mp4 H.264 без звука +
// постер jpg). Источники и лицензии — `docs/demo-stories-attribution.md`.
// При замене роликов обновить и манифест, и файл атрибуции.

import { CONTRAST_PAIRS } from './contrastPairs';

export interface DemoFrame {
  /** Основа кадра: фото (image) или видео (video), квадрат */
  type: 'image' | 'video';
  src: string;
  /** Постер для видео / источник для фото */
  poster?: string;
  /** Текст под кадром (контрастная пара цвет/фон) */
  text?: string;
  textColor?: string;
  bgColor?: string;
  /** Ссылка (в MVP2 — 5 баллов; на групповой чат — бесплатно) */
  linkUrl?: string;
  linkLabel?: string;
  /** Ссылка на групповой чат Балло (всегда бесплатная) */
  groupChatId?: string;
}

export interface DemoStory {
  id: string;
  title: string;
  subtitle: string;
  /** Короткая подпись источника для UI */
  credit: string;
  /** Кадры истории: от 1 до 5 */
  frames: DemoFrame[];
}

const [whiteOnBlack, blackOnWhite] = CONTRAST_PAIRS;

export const DEMO_STORIES: DemoStory[] = [
  {
    id: 'demo-taiga',
    title: 'Тайга',
    subtitle: '2 кадра · природа России',
    credit: 'FlykitRu · CC BY 3.0 · Wikimedia Commons',
    frames: [
      {
        type: 'image',
        src: '/demo-stories/taiga.jpg',
        text: 'Низкие облака над русской тайгой',
        ...whiteOnBlack,
      },
      {
        type: 'video',
        src: '/demo-stories/taiga.mp4',
        poster: '/demo-stories/taiga.jpg',
        text: 'Тишина, которую слышно',
        ...blackOnWhite,
      },
    ],
  },
  {
    id: 'demo-ural',
    title: 'Урал',
    subtitle: '3 кадра · река Урал',
    credit: 'RoyKabanlit · CC BY-SA 4.0 · Wikimedia Commons',
    frames: [
      {
        type: 'image',
        src: '/demo-stories/ural.jpg',
        text: 'Лодки на реке Урал',
        ...whiteOnBlack,
      },
      {
        type: 'video',
        src: '/demo-stories/ural.mp4',
        poster: '/demo-stories/ural.jpg',
        text: 'Вода помнит всё',
        ...blackOnWhite,
      },
      {
        type: 'image',
        src: '/demo-stories/ural.jpg',
        text: 'Балло — российский мессенджер',
        ...whiteOnBlack,
        linkUrl: 'https://balloo.su',
        linkLabel: 'balloo.su',
      },
    ],
  },
  {
    id: 'demo-spb',
    title: 'Города России',
    subtitle: '2 кадра · Санкт-Петербург',
    credit: 'CC BY 4.0 · Wikimedia Commons',
    frames: [
      {
        type: 'image',
        src: '/demo-stories/spb.jpg',
        text: 'Санкт-Петербург, Петергофское шоссе',
        ...blackOnWhite,
      },
      {
        type: 'video',
        src: '/demo-stories/spb.mp4',
        poster: '/demo-stories/spb.jpg',
        text: 'Северная столица',
        ...whiteOnBlack,
      },
    ],
  },
];
