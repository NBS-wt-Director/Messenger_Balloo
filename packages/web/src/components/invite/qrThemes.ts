// qrThemes.ts — 4 базовые темы оформления QR-плаката приглашения (тик. 1798208484).
// Рубленый стиль, прямые углы 90° — только прямоугольные формы и градиенты.

export type InviteQrThemeName = 'russian' | 'dark' | 'light' | 'ural';

export interface InviteQrTheme {
  /** Человекочитаемое имя темы */
  label: string;
  /** Градиент фона плаката */
  gradient: [string, string, string];
  /** Цвет заголовка (верхняя надпись) */
  titleColor: string;
  /** Цвет подзаголовка (нижняя надпись) */
  subtitleColor: string;
  /** Цвет акцентной рамки вокруг QR */
  accent: string;
  /** Цвет фона подложки QR (квадрат) */
  qrBackground: string;
  /** Цвет модулей QR */
  qrColor: string;
  /** Цвет мелкой подписи со ссылкой */
  linkColor: string;
}

export const QR_THEMES: Record<InviteQrThemeName, InviteQrTheme> = {
  russian: {
    label: 'Русский',
    gradient: ['#0039a6', '#1a5fd0', '#d52b1e'],
    titleColor: '#ffffff',
    subtitleColor: '#ffe9c7',
    accent: '#d4af37',
    qrBackground: '#ffffff',
    qrColor: '#0b1b3a',
    linkColor: '#e6ecff',
  },
  dark: {
    label: 'Тёмный',
    gradient: ['#000000', '#10161f', '#1c2a3a'],
    titleColor: '#ffffff',
    subtitleColor: '#9fb3c8',
    accent: '#2db84d',
    qrBackground: '#ffffff',
    qrColor: '#000000',
    linkColor: '#7f93a8',
  },
  light: {
    label: 'Светлый',
    gradient: ['#ffffff', '#eef2f7', '#dfe6ee'],
    titleColor: '#111827',
    subtitleColor: '#4b5563',
    accent: '#2db84d',
    qrBackground: '#ffffff',
    qrColor: '#111827',
    linkColor: '#6b7280',
  },
  ural: {
    label: 'Урал',
    gradient: ['#0f3d2e', '#1d6b4f', '#6b8e23'],
    titleColor: '#ffffff',
    subtitleColor: '#d8f0d0',
    accent: '#c8e06a',
    qrBackground: '#ffffff',
    qrColor: '#0f2a20',
    linkColor: '#c2dcc2',
  },
};

export const QR_THEME_LIST: { value: InviteQrThemeName; label: string }[] = (
  Object.keys(QR_THEMES) as InviteQrThemeName[]
).map((k) => ({ value: k, label: QR_THEMES[k].label }));

export const DEFAULT_QR_THEME: InviteQrThemeName = 'russian';
