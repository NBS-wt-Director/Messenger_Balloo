// UI Store — Zustand (тема + язык)
// Вынесено из packages/web в @balloo/ui (тик. №1 мультитикета поддоменов):
// тема и язык — ЕДИНЫЙ контракт всех сайтов balloo.su. Cookie-persist с
// доменом .balloo.su — выбор пользователя действует на всех поддоменах.
//
// Layout-состояние конкретного сайта (sidebar/panels) сюда НЕ входит —
// оно остаётся в локальном store сайта (web: packages/web/src/store/uiStore.ts).

import { create } from 'zustand';
import { detectLanguage } from '@balloo/shared';
import {
  getCookie,
  setCookie,
  THEME_COOKIE,
  LANGUAGE_COOKIE,
} from '../utils/cookieUtils';

export type Theme = 'dark' | 'light' | 'russian' | 'ural';
export type Language =
  | 'ru' | 'en' | 'zh' | 'fr' | 'be' | 'hi'
  | 'tt' | 'ba' | 'ce' | 'cv' | 'av' | 'dar' | 'udm' | 'lez' | 'kbd' | 'chm' | 'os' | 'sah' | 'bua' | 'uk';

interface UIState {
  theme: Theme;
  language: Language;

  // Actions
  setTheme: (theme: Theme) => void;
  setLanguage: (language: Language) => void;
}

// Supported languages list — контракт 20 языков (data_schema.json → conventions.languages)
export const SUPPORTED_LANGUAGES: { code: Language; name: string; nativeName: string }[] = [
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'zh', name: 'Chinese', nativeName: '中文' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'be', name: 'Belarusian', nativeName: 'Беларуская' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'tt', name: 'Tatar', nativeName: 'Татарча' },
  { code: 'ba', name: 'Bashkir', nativeName: 'Башҡортса' },
  { code: 'ce', name: 'Chechen', nativeName: 'Нохчийн' },
  { code: 'cv', name: 'Chuvash', nativeName: 'Чӑвашла' },
  { code: 'av', name: 'Avar', nativeName: 'Магӏарул' },
  { code: 'dar', name: 'Dargwa', nativeName: 'Дарган' },
  { code: 'udm', name: 'Udmurt', nativeName: 'Удмурт' },
  { code: 'lez', name: 'Lezgian', nativeName: 'Лезги' },
  { code: 'kbd', name: 'Kabardian', nativeName: 'Адыга' },
  { code: 'chm', name: 'Mari', nativeName: 'Марий' },
  { code: 'os', name: 'Ossetian', nativeName: 'Ирон' },
  { code: 'sah', name: 'Yakut', nativeName: 'Саха' },
  { code: 'bua', name: 'Buryat', nativeName: 'Буряад' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська' },
];

// Default theme — «Наша» (russian): фирменная тема Balloo (флаг РФ + золото).
// Решение владельца 13.11.2026: «почему она чёрная? где моя уникальная тема?»
// Пользователь может переключить на 🌙/☀️ — выбор сохраняется в cookie
// .balloo.su и действует на всех поддоменах.
const DEFAULT_THEME: Theme = 'russian';

// Load saved theme from cookie or use default
function getInitialTheme(): Theme {
  const saved = getCookie(THEME_COOKIE);
  if (saved && ['dark', 'light', 'russian', 'ural'].includes(saved)) {
    return saved as Theme;
  }
  return DEFAULT_THEME;
}

// Язык по умолчанию, если браузер не говорит ни на одном из языков контракта.
// ru — продукт российский, аудитория русскоязычная (вопрос 11 → «а», тик. 1798401123)
const DEFAULT_LANGUAGE: Language = 'ru';

// Load saved language from cookie or use default
function getInitialLanguage(): Language {
  const saved = getCookie(LANGUAGE_COOKIE);
  if (saved && SUPPORTED_LANGUAGES.some((l) => l.code === saved)) {
    return saved as Language;
  }
  // Автоопределение по настройкам браузера: navigator.languages (по приоритету),
  // затем navigator.language. Распознаются все 20 языков контракта
  // ('uk' → 'uk', 'tt', 'ce', 'sah', …), а не только ru/zh/fr/be/hi.
  // SSR и предпросмотр сборки: navigator отсутствует → дефолт.
  const tags =
    typeof navigator === 'undefined'
      ? []
      : [...(navigator.languages ?? []), navigator.language];
  const detected = detectLanguage(tags);
  if (detected && SUPPORTED_LANGUAGES.some((l) => l.code === detected)) {
    return detected as Language;
  }
  return DEFAULT_LANGUAGE;
}

export const useUIStore = create<UIState>()((set) => {
  const theme = getInitialTheme();
  const language = getInitialLanguage();

  // Apply theme to document
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('lang', language);

  return {
    theme,
    language,

    setTheme: (theme) => {
      document.documentElement.setAttribute('data-theme', theme);
      setCookie(THEME_COOKIE, theme, 365);
      set({ theme });
    },

    setLanguage: (language) => {
      document.documentElement.setAttribute('lang', language);
      setCookie(LANGUAGE_COOKIE, language, 365);
      set({ language });
    },
  };
});
