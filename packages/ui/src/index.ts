// @balloo/ui — единый UI-контракт всех сайтов balloo.su (тик. №1 мультитикета поддоменов)
// Topbar/Footer/ThemeProvider/I18nProvider/токены/темы. Все сайты (web,
// web-admin, web-command, web-features, инфо-сайты) используют ЭТОТ пакет.

// Store (тема + язык, cookie-persist на .balloo.su)
export { useUIStore, SUPPORTED_LANGUAGES } from './store/uiStore';
export type { Theme, Language } from './store/uiStore';

// Providers
export { ThemeProvider, useTheme, ThemeContext } from './providers/ThemeProvider';
export { I18nProvider, useI18n, I18nContext } from './providers/I18nProvider';

// Components — единая шапка/подвал
export { Topbar } from './components/Topbar';
export { TopbarMenu, DEFAULT_TOPBAR_ITEMS } from './components/TopbarMenu';
export type { TopbarMenuItem } from './components/TopbarMenu';
export { Footer, DEFAULT_FOOTER_LINKS } from './components/Footer';
export {
  FooterMorseTicker,
  FooterMorseSequence,
  morseRunDuration,
  lettersDuration,
} from './components/FooterMorseTicker';
// Единые шапка+подвал для отдельных SPA-узлов без своего MainLayout (U1)
export { StandaloneChrome } from './components/StandaloneChrome';
export type { StandaloneChromeProps } from './components/StandaloneChrome';
export { useFooterTickerStore, NOTIFICATION_TTL_MS } from './store/footerTickerStore';
export { toMorse, MORSE_TIMING } from './lib/morse';
export { detectTimeZone, tzOffsetHours, formatTimeZoneCity } from './lib/locale';
export type { FooterLink } from './components/Footer';
// Хост-осознанные ссылки экосистемы (тик. 1794575221)
export {
  isBallooProdHost,
  mainSiteUrl,
  donateUrl,
  topbarItemsForHost,
  rightMenuTargetsForHost,
  footerLinksForHost,
  SPA_TOPBAR_ITEMS,
} from './components/ecosystem';
export { ThemeSwitcher } from './components/ThemeSwitcher';
// Сетка тем 4×4 — единый UI выбора темы (тик. 1796969460, 4×4 — 1797273700)
export { ThemePickerGrid, THEME_CELLS, THEME_SOON_CELLS } from './components/ThemePickerGrid';
export type { ThemePickerGridProps, ThemeCell } from './components/ThemePickerGrid';
// Призыв поддержать разработку донатом (окна селекторов темы/языка, тик. 1797273700)
export { DonateHint } from './components/DonateHint';
export type { DonateHintProps } from './components/DonateHint';
export { LanguageSwitcher } from './components/LanguageSwitcher';
// Сетка языка 4×4 — единый UI выбора языка во всех местах (тик. 1797273600)
export { LanguagePickerGrid } from './components/LanguagePickerGrid';
export type { LanguagePickerGridProps } from './components/LanguagePickerGrid';
export { RightMenu, PrivateRightMenu } from './components/RightMenu';
export { DEFAULT_ABOUT_ITEMS } from './components/RightMenu';
export type {
  RightMenuAuth,
  RightMenuItem,
  RightMenuProps,
  PrivateRightMenuProps,
} from './components/RightMenu';

// Канал «Сообщить о баге» (тик. 1796805236, в @balloo/ui с тик. 1796900310).
// Кнопку рисует единая шапка Topbar — отдельным узлам подключать нечего.
export { BugReportButton } from './components/bug/BugReportButton';
export type { BugReportButtonProps } from './components/bug/BugReportButton';
export {
  BugReportModal,
  defaultBugReportSubmit,
  flushPendingBugReports,
} from './components/bug/BugReportModal';
export type {
  BugReportModalProps,
  BugReportPayload,
  BugReportSubmit,
  BugKind,
  BugSeverity,
} from './components/bug/BugReportModal';
export {
  installBugContext,
  collectClientMeta,
  collectTechInfo,
  currentRouteForReport,
} from './components/bug/bugContext';
export type { CapturedError, CapturedRequest, BugClientMeta } from './components/bug/bugContext';

// Cookie utils (функциональные cookie, общие для поддоменов)
export {
  getCookie,
  setCookie,
  deleteCookie,
  THEME_COOKIE,
  LANGUAGE_COOKIE,
} from './utils/cookieUtils';
