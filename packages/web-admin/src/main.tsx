import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// Дизайн-система и темы (тик. 1794575221): у web-admin не было НИ ОДНОГО
// theme-импорта — все var(--bg-primary)/var(--text-primary) в экранах
// оставались неопределёнными (страница рендерилась «браузерно-белой»).
// alias @ → ../web/src — берём те же файлы, что у balloo.su.
import '@/styles/global.css';
import '@/styles/themes.css';
import '@/styles/design-system.css';
import '@balloo/ui/styles/chrome.css';
// Локальные классы админки (тик. 1797841120): `.table`, `.chip`, `.admin-card`,
// `.admin-page__title` и др. — их нет в общем бандле web, но их используют
// экраны admin.balloo.su (порт значений из mockups/assets/common.css).
import './styles/admin.css';
// Канал «Сообщить о баге» (тик. 1796900310): перехват ошибок и запросов —
// кнопка 🐞 в единой шапке есть и здесь, техснимок должен быть наполнен.
import { installBugContext } from '@balloo/ui';
import { getCookie, THEME_COOKIE } from '@/utils/cookieUtils';

// Тема/язык — из тех же cookie, что у balloo.su (тик. 1797841120).
// Без `data-theme` не срабатывает ни один блок `[data-theme='…']` themes.css →
// все `var(--bg-*)`/`var(--text-*)` в админке оставались неопределёнными
// (в отличие от web, где это делает public/theme-init.js до первого рендера).
const THEMES = ['dark', 'light', 'russian', 'ural'];
const savedTheme = getCookie(THEME_COOKIE);
document.documentElement.setAttribute(
  'data-theme',
  savedTheme && THEMES.includes(savedTheme) ? savedTheme : 'dark'
);
// Админка — только русский (вопрос 12 → «б», тик. 1798401131): I18nProvider
// не вводим, cookie языка не читаем, переключателей языка в UI нет.
document.documentElement.setAttribute('lang', 'ru');

installBugContext();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
