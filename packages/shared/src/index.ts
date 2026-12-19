// Balloo Messenger — Shared Package
// Types, utilities, constants, i18n

// Version
export const VERSION = '1.0.0';

// Types
export * from './types/index';

// Utilities
export * from './utils/date';
export * from './utils/validation';
export * from './utils/strings';
export * from './utils/morse';
export * from './utils/bugSanitize';

// Shared screens catalog (contracts + registry, no React — see components/README.md)
export * from './components/index';

// Constants
export * from './constants/languages';
export * from './constants/themes';
export * from './constants/points';
export * from './constants/permissions';

// i18n
export * from './i18n/translations';
export * from './i18n/plural';
export * from './i18n/detectLanguage';

