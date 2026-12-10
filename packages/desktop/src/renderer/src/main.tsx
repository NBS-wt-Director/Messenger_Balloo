import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import '@balloo/web/styles/global.css';
import '@balloo/web/styles/themes.css';
import './styles/desktop.css';
// Канал «Сообщить о баге» (тик. 1796900310): desktop рендерит web-приложение,
// поэтому кнопка 🐞 в шапке есть и здесь — перехваты включаем до монтирования.
import { installBugContext } from '@balloo/ui';

installBugContext();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
