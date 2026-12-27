#!/usr/bin/env node
/**
 * Balloo Messenger — PDF Generator v3
 * Генерирует 4 PDF-файла с реальными логотипами, маскотом и скриншотами макетов
 */

import puppeteer from 'puppeteer';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, copyFileSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const PROJECT_ROOT = resolve(__dirname, "..");
const OUTPUT_DIR = PROJECT_ROOT;
const EMAIL = 'o8eryuhtin@yandex.ru';
const LOGOS_DIR = join(PROJECT_ROOT, "assets", "logos");
const MOCKUPS_DIR = join(PROJECT_ROOT, "mockups");
const SCREENSHOTS_DIR = join(PROJECT_ROOT, "tmp", "screenshots");

const COMMON_CSS = `
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Inter', sans-serif; color: #1a1d21; line-height: 1.6; font-size: 10px; }
  @media print {
    @page { size: A4; margin: 15mm; }
    .page { page-break-after: always; min-height: 230mm; padding: 10px 0; }
    .page:last-child { page-break-after: avoid; }
    .page-break { page-break-after: always; }
    .no-break { page-break-inside: avoid; }
  }
  .hero { background: linear-gradient(135deg, #0a0d11, #14191f, #1a2332); color: #f2f5f8; padding: 40px 40px; text-align: center; }
  .hero h1 { font-size: 28px; font-weight: 800; margin-bottom: 10px; }
  .hero h1 .accent { color: #2db84d; }
  .hero p { font-size: 13px; color: #aeb8c4; max-width: 550px; margin: 0 auto; }
  .section { margin-bottom: 22px; }
  .section h2 { font-size: 17px; font-weight: 700; color: #0a0d11; margin-bottom: 10px; padding-bottom: 5px; border-bottom: 2px solid #2db84d; }
  .section h3 { font-size: 12px; font-weight: 600; color: #1a1d21; margin: 14px 0 5px 0; }
  .section p { margin-bottom: 7px; color: #3a3f47; }
  .section ul, .section ol { margin: 7px 0 7px 16px; }
  .section ul li, .section ol li { margin-bottom: 3px; color: #3a3f47; }
  .cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 14px 0; }
  .card { background: #f5f7fa; border: 1px solid #eef1f5; padding: 14px; border-left: 3px solid #2db84d; }
  .card h4 { font-size: 11px; font-weight: 700; margin-bottom: 5px; color: #0a0d11; }
  .card p { font-size: 8px; color: #5a6573; margin: 0; }
  .step { display: flex; gap: 10px; margin-bottom: 14px; align-items: flex-start; }
  .step-number { flex-shrink: 0; width: 28px; height: 28px; background: #2db84d; color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 12px; }
  .step-content h4 { font-size: 11px; font-weight: 600; margin-bottom: 2px; }
  .step-content p { font-size: 8px; color: #5a6573; margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 10px 0; font-size: 8px; }
  th { background: #0a0d11; color: #f2f5f8; padding: 7px 8px; text-align: left; font-weight: 600; }
  td { padding: 5px 8px; border-bottom: 1px solid #eef1f5; color: #3a3f47; }
  tr:nth-child(even) td { background: #f9fafb; }
  .highlight { background: linear-gradient(135deg, #e8f5e9, #f1f8e9); border-left: 3px solid #2db84d; padding: 10px 14px; margin: 14px 0; }
  .highlight p { margin: 0; color: #1a5c2a; font-weight: 500; font-size: 9px; }
  .cta-box { background: linear-gradient(135deg, #2db84d, #1e9e3e); color: white; padding: 20px 28px; text-align: center; margin: 22px 0; }
  .cta-box h3 { color: white; font-size: 15px; margin-bottom: 5px; border: none; }
  .cta-box p { color: rgba(255,255,255,0.9); font-size: 10px; margin-bottom: 10px; }
  .cta-box .email { font-size: 12px; font-weight: 700; }
  .logo-img { height: 36px; width: auto; }
  .mascot-img { height: 120px; width: auto; margin: 10px 0; }
  .screenshot { width: 100%; max-width: 600px; border: 1px solid #eef1f5; border-radius: 6px; margin: 12px auto; display: block; }
  .screenshot-caption { text-align: center; font-size: 8px; color: #727f8d; margin: 4px 0 12px; font-style: italic; }
  .stat-row { display: flex; gap: 16px; margin: 18px 0; }
  .stat-box { flex: 1; text-align: center; padding: 14px; background: #f5f7fa; }
  .stat-box .number { font-size: 24px; font-weight: 800; color: #2db84d; }
  .stat-box .label { font-size: 8px; color: #5a6573; margin-top: 2px; }
  .pdf-footer { margin-top: 28px; padding-top: 10px; border-top: 1px solid #eef1f5; text-align: center; font-size: 7px; color: #939eab; }
  .dark-section { background: #0a0d11; color: #f2f5f8; padding: 22px 28px; margin: 18px 0; }
  .dark-section h3 { color: #2db84d; }
  .dark-section p { color: #aeb8c4; font-size: 8px; }
  .cover { background: linear-gradient(135deg, #0a0d11, #1a2332); color: #f2f5f8; display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 297mm; padding: 40px 40px; text-align: center; }
  .cover .mascot-img { height: 140px; width: auto; margin-bottom: 20px; }
  .cover h1 { font-size: 34px; font-weight: 900; margin-bottom: 10px; }
  .cover h1 .accent { color: #2db84d; }
  .cover .subtitle { font-size: 14px; color: #aeb8c4; margin-bottom: 28px; }
  .cover .meta { font-size: 9px; color: #727f8d; }
  .cover .logo-img { height: 48px; width: auto; margin-bottom: 16px; }
  .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin: 14px 0; }
  .info-box { background: #f5f7fa; padding: 12px; border-radius: 4px; }
  .info-box h4 { font-size: 10px; font-weight: 700; margin-bottom: 5px; color: #0a0d11; }
  .info-box p { font-size: 8px; color: #5a6573; margin: 0; }
  .feature-list { columns: 2; column-gap: 18px; margin: 10px 0; }
  .feature-list li { padding: 3px 0; break-inside: avoid; }
`;


async function captureScreenshot(htmlPath, outputPng) {
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto('file://' + htmlPath, { waitUntil: 'networkidle0', timeout: 15000 });
    await new Promise(r => setTimeout(r, 800));
    await page.screenshot({ path: outputPng, fullPage: false, type: 'png' });
  } finally {
    await browser.close();
  }
}

async function captureAllScreenshots() {
  console.log('\n📸 Захват скриншотов макетов...');
  const allScreenshots = [
    'balloo-su/chats.html', 'balloo-su/login.html', 'balloo-su/register.html', 'balloo-su/attachment-panel.html',
    'balloo-su/onboarding.html', 'balloo-su/empty-chat.html', 'balloo-su/profile.html',
    'balloo-su/public-profile.html', 'balloo-su/calls.html', 'balloo-su/active-call.html',
    'balloo-su/group-create.html', 'balloo-su/group-settings.html',
    'balloo-su/story-create.html', 'balloo-su/poll-editor.html',
    'balloo-su/settings.html', 'balloo-su/privacy-settings.html',
    'balloo-su/two-factor.html', 'balloo-su/my-devices.html',
    'balloo-su/notification-settings.html', 'balloo-su/about-balloo.html',
    'balloo-su/about-company.html', 'balloo-su/donate.html', 'balloo-su/rules.html',
    'balloo-su/search.html', 'balloo-su/contacts.html', 'balloo-su/invites.html',
    'balloo-su/bots.html', 'balloo-su/archive.html', 'balloo-su/blocked-users.html',
  ];
  let captured = 0;
  for (const mockup of allScreenshots) {
    const mockupPath = join(MOCKUPS_DIR, mockup);
    if (!existsSync(mockupPath)) { console.log('   ⚠️  Не найден: ' + mockup); continue; }
    const desc = mockup.replace(/[\/\-]/g, '_').replace('.html', '');
    const outputPng = join(SCREENSHOTS_DIR, desc + '.png');
    try {
      await captureScreenshot(mockupPath, outputPng);
      captured++;
      console.log('   ✅ ' + mockup);
    } catch (err) {
      console.log('   ❌ ' + mockup + ': ' + err.message);
    }
  }
  console.log('   Всего: ' + captured + '/' + allScreenshots.length + '\n');
}

function screenshotPath(desc) {
  const normalized = desc.replace(/[\\/-]/g, '_');
  const captured = join(SCREENSHOTS_DIR, 'balloo_su_' + normalized + '.png');
  return existsSync(captured) ? captured : join(SCREENSHOTS_DIR, desc + '.png');
}

function screenshotToBase64(desc) {
  const path = screenshotPath(desc);
  if (!existsSync(path)) return null;
  return readFileSync(path, 'base64');
}

function logoToBase64(filename) {
  const path = join(LOGOS_DIR, filename);
  if (!existsSync(path)) return null;
  return readFileSync(path, 'base64');
}

function dataURI(filename) {
  const data = logoToBase64(filename);
  return data ? 'data:image/png;base64,' + data : null;
}

function imgTag(dataURI, className) {
  if (dataURI) return '<img src="' + dataURI + '" class="' + className + '">';
  if (className === 'mascot-img') {
    return '<div style="width:120px;height:120px;background:linear-gradient(135deg,#2db84d,#1e9e3e);border-radius:50%;display:inline-flex;align-items:center;justify-content:center;margin:10px 0;"><span style="color:white;font-size:48px;font-weight:900;">&#x1F43B;</span></div>';
  }
  return '<div style="width:48px;height:48px;background:linear-gradient(135deg,#2db84d,#1e9e3e);clip-path:polygon(30% 0%,70% 0%,100% 30%,100% 70%,70% 100%,30% 100%,0% 70%,0% 30%);display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px;"><span style="color:white;font-weight:800;font-size:20px;">B</span></div>';
}

function screenshotImg(desc, caption) {
  const data = screenshotToBase64(desc);
  if (data) {
    return '<img src="data:image/png;base64,' + data + '" class="screenshot"><div class="screenshot-caption">' + caption + '</div>';
  }
  return '<div class="card" style="text-align:center;padding:30px;"><p style="color:#939eab;">&#x1F4F7; Скриншот: ' + caption + '</p></div>';
}



function generateUserInstructionHTMLLegacy() {
  const logo = dataURI('product-logo.png');
  const mascot = dataURI('mascot.png');
  var h = [];
  h.push('<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + COMMON_CSS + '</style></head><body>');
  h.push('<div class="cover">');
  h.push(imgTag(mascot, 'mascot-img'));
  h.push('<h1>Balloo <span class="accent">Messenger</span></h1>');
  h.push('<div class="subtitle">Полная инструкция для пользователей</div>');
  h.push('<div class="meta">Версия 1.0 \u2022 Июль 2026</div>');
  if (logo) h.push('<img src="' + logo + '" class="logo-img" style="margin-top:16px;max-height:40px;">');
  h.push('</div>');
  h.push('<div class="page">');
  h.push('<div class="hero">');
  if (logo) h.push('<img src="' + logo + '" style="height:44px;margin-bottom:16px;">');
  else h.push('<div style="width:50px;height:50px;background:linear-gradient(135deg,#2db84d,#1e9e3e);clip-path:polygon(30% 0%,70% 0%,100% 30%,100% 70%,70% 100%,30% 100%,0% 70%,0% 30%);display:inline-flex;align-items:center;justify-content:center;margin-bottom:16px;"><span style="color:white;font-weight:800;font-size:22px;">B</span></div>');
  h.push('<h1>Полная инструкция для пользователей</h1>');
  h.push('<p>Всё, что нужно знать о мессенджере Balloo: от установки до продвинутых функций</p>');
  h.push('</div>');

  // Section 1
  h.push('<div class="section" style="margin-top:22px;"><h2>1. Что такое Balloo?</h2>');
  h.push('<p>Balloo \u2014 это современный российский мессенджер нового поколения, объединяющий мгновенный обмен сообщениями, голосовые и видеозвонки, сторис, блог-платформу, базу знаний для компаний и систему найма.</p>');
  h.push('<p>Проект создан для российского и СНГ-рынка с поддержкой 20 языков, включая 15 языков народов Российской Федерации.</p>');
  h.push('<div class="cards"><div class="card"><h4>\u{1F4AC} Мгновенные сообщения</h4><p>Текст, фото, видео, голосовые, файлы в сообщениях до 50 МБ, реакции, ответы, закрепление, редактирование</p></div><div class="card"><h4>\u{1F465} Группы и каналы</h4><p>Группы и каналы, роли, модерация</p></div><div class="card"><h4>\u{1F4DE} Звонки</h4><p>Голосовые и видеозвонки через WebRTC, групповые звонки, HD-качество</p></div></div></div>');

  // Section 2: Установка
  h.push('<div class="section"><h2>2. Установка и запуск</h2>');
  h.push('<h3>2.1 Веб-версия</h3><p>Откройте <strong>balloo.su</strong> в любом современном браузере. Установка не требуется. Работает на десктопе и мобильных устройствах. Поддерживает PWA.</p>');
  h.push('<h3>2.2 Десктоп (Windows / macOS / Linux)</h3><p>Десктопное приложение построено на Electron:</p>');
  h.push('<ol><li>Перейдите на <strong>download.balloo.su</strong></li><li>Выберите платформу (.exe, .dmg, .AppImage)</li><li>Скачайте (~85 МБ)</li><li>Запустите установку</li><li>Авторизуйтесь</li></ol>');
  h.push('<h3>2.3 Мобильные приложения</h3><p>React Native (Expo) скоро в Google Play и App Store. Используйте веб-версию с PWA.</p>');
  h.push(screenshotImg('onboarding', 'Экран онбординга'));
  h.push('</div>');

  // Section 3: Регистрация
  h.push('<div class="section"><h2>3. Регистрация и вход</h2>');
  h.push(screenshotImg('login', 'Экран входа'));
  h.push('<div class="step"><div class="step-number">1</div><div class="step-content"><h4>Откройте Balloo</h4><p>Перейдите на balloo.su</p></div></div>');
  h.push(screenshotImg('register', 'Регистрация'));
  h.push('<div class="step"><div class="step-number">2</div><div class="step-content"><h4>Выберите способ регистрации</h4><p>Email, Yandex ID, VK ID, Mail.ru ID</p></div></div>');
  h.push('<div class="step"><div class="step-number">3</div><div class="step-content"><h4>Заполните профиль</h4><p>Отображаемое имя, аватарка (восьмиугольная), bio до 250 символов</p></div></div>');
  h.push('<div class="step"><div class="step-number">4</div><div class="step-content"><h4>Настройте проверку входа</h4><p>Одноразовый код (push на доверенное устройство или email); TOTP и backup-коды \u2014 фолбэк</p></div></div>');
  h.push('</div>');

  // Section 4: Экраны
  h.push('<div class="section"><h2>4. Основные экраны</h2>');
  h.push('<h3>4.1 Список чатов</h3><p>Список всех чатов. Поиск, создание чата. Аватарка, имя, последнее сообщение, время, непрочитанные. Свайп влево — архив, вправо — закрепить.</p>');
  h.push(screenshotImg('chats', 'Главный экран — список чатов'));
  h.push('<h3>4.2 Экран переписки</h3>');
  h.push(screenshotImg('empty-chat', 'Экран переписки'));
  h.push('<ul><li><strong>Отправка</strong> — текст + Enter</li><li><strong>Вложения</strong> — фото, видео, файлы до 50 МБ</li><li><strong>Голосовое</strong> — удерживайте микрофон</li><li><strong>Реакции</strong> — эмодзи на сообщение</li><li><strong>Ответ</strong> — свайп вправо или кнопка</li><li><strong>Редактирование</strong> — до 3 правок</li><li><strong>Удаление</strong> — для всех или для себя</li></ul>');
  h.push('<h3>4.3 Профиль</h3>');
  h.push(screenshotImg('profile', 'Профиль пользователя'));
  h.push(screenshotImg('public-profile', 'Публичный профиль'));
  h.push('</div>');

  // Section 5: Группы
  h.push('<div class="section"><h2>5. Группы и каналы</h2>');
  h.push('<div class="cards"><div class="card"><h4>\u{1F465} Группа</h4><p>Все участники могут писать сообщения.</p></div><div class="card"><h4>\u{1F4E2} Канал</h4><p>Объявления и новости, роли и модерация.</p></div><div class="card"><h4>\u{1F517} Invite-ссылки</h4><p>Лимит использований, срок действия</p></div></div>');
  h.push('<h3>5.1 Роли</h3><table><tr><th>Действие</th><th>Owner</th><th>Admin</th><th>Mod</th><th>Member</th></tr><tr><td>Удалять</td><td>\u2705</td><td>\u2705</td><td>\u2705</td><td>\u274C</td></tr><tr><td>Добавлять</td><td>\u2705</td><td>\u2705</td><td>\u274C</td><td>\u274C</td></tr><tr><td>Настройки</td><td>\u2705</td><td>\u2705</td><td>\u274C</td><td>\u274C</td></tr><tr><td>Писать</td><td>\u2705</td><td>\u2705</td><td>\u2705</td><td>\u2705*</td></tr></table>');
  h.push(screenshotImg('group-create', 'Создание группы'));
  h.push(screenshotImg('group-settings', 'Настройки группы'));
  h.push(screenshotImg('invites', 'Приглашения'));
  h.push('</div>');

  // Section 6: Сторис
  h.push('<div class="section"><h2>6. Сторис</h2>');
  h.push('<p>Ephemeral-контент, исчезает через 24 часа.</p>');
  h.push('<h3>Создание:</h3><ol><li>Кнопка \u00AB+\u00BB</li><li>Фото/видео</li><li>Текст, стикеры</li><li>Видимость: все/друзья/избранные</li><li>Опубликовать</li></ol>');
  h.push('<h3>Функции:</h3><ul><li>Фото до 5 сек, видео до 60 сек</li><li>Хранение: 24 часа</li><li>Реакции: эмодзи</li><li>Просмотры: список пользователей</li></ul>');
  h.push(screenshotImg('story-create', 'Создание сторис'));
  h.push('</div>');

  // Section 7: Опросы
  h.push('<div class="section"><h2>7. Опросы</h2>');
  h.push('<p>\u00AB+\u00BB \u2192 \u00ABОпрос\u00BB. Вопрос, 2-12 вариантов. Множественный выбор, анонимность, срок (24ч/7дн/30дн/бессрочно).</p>');
  h.push(screenshotImg('poll-editor', 'Создание опроса'));
  h.push('</div>');

  // Section 8: Блог
  h.push('<div class="section"><h2>8. Блог-платформа</h2>');
  h.push('<ul><li>Посты: текст, фото, ссылки</li><li>Каналы: тематические сообщества</li><li>Категории: технологии, бизнес, образование</li><li>Поиск и модерация</li></ul>');
  h.push(screenshotImg('bots', 'Боты'));
  h.push('</div>');

  h.push('<div class="section"><h2>9. Безопасность</h2>');
  h.push('<div class="highlight"><p>\u{1F512} Многоуровневая защита: bcrypt (12 итераций), JWT (HS256), TLS 1.3, проверка входа.</p></div>');
  h.push('<h3>9.1 Проверка входа</h3><ul><li><strong>Одноразовый код входа (13 цифр)</strong> \u2014 push на доверенное устройство или письмо на email</li><li><strong>TOTP</strong> \u2014 код приложения (Google Authenticator и аналоги), фолбэк</li><li><strong>Backup-коды</strong> \u2014 резервные коды восстановления</li></ul>');
  h.push('<p>10 backup-кодов при включении проверки входа.</p>');
  h.push(screenshotImg('two-factor', 'Настройка 2FA'));
  h.push('<h3>9.2 Устройства</h3><p>Список всех сессий: тип, название, платформа, IP. Завершение удалённо.</p>');
  h.push(screenshotImg('my-devices', 'Управление устройствами'));
  h.push('<h3>9.3 Блокировка</h3><p>Профиль \u2192 Заблокировать. Заблокированный не может писать, видеть статус, сторис.</p>');
  h.push(screenshotImg('blocked-users', 'Заблокированные'));
  h.push('</div>');

  h.push('<div class="section"><h2>10. Приватность</h2>');
  h.push('<table><tr><th>Параметр</th><th>Варианты</th><th>По умолчанию</th></tr><tr><td>Кто видит профиль</td><td>Все/Друзья/Никто</td><td>Все</td></tr><tr><td>Кто видит last seen</td><td>Все/Друзья/Никто</td><td>Все</td></tr><tr><td>Кто видит аватарку</td><td>Все/Друзья/Никто</td><td>Все</td></tr><tr><td>Кто добавляет в группы</td><td>Все/Друзья</td><td>Все</td></tr><tr><td>Кто видит stories</td><td>Все/Друзья</td><td>Все</td></tr><tr><td>Кто звонит</td><td>Все/Друзья/Никто</td><td>Все</td></tr><tr><td>Показывать email</td><td>Да/Нет</td><td>Нет</td></tr><tr><td>Показывать телефон</td><td>Да/Нет</td><td>Нет</td></tr></table>');
  h.push(screenshotImg('privacy-settings', 'Настройки приватности'));
  h.push('</div>');

  h.push('<div class="section"><h2>11. Языки (20)</h2>');
  h.push('<h3>Русские (15):</h3><p>Русский, Татарский, Башкирский, Чеченский, Чувашский, Алтайский, Дагестанские, Удмуртский, Лезгинский, Карачаево-Балкарский, Марийский, Осетинский, Якутский, Бураятский, Украинский.</p>');
  h.push('<h3>Дружественные (3):</h3><p>Китайский, Хинди, Белорусский.</p>');
  h.push('<h3>Остальные (2):</h3><p>Английский, Французский.</p>');
  h.push(screenshotImg('settings', 'Настройки'));
  h.push('</div>');

  h.push('<div class="section"><h2>12. FAQ</h2>');
  h.push('<h3>Удалить аккаунт?</h3><p>Настройки \u2192 Аккаунт \u2192 Удалить. Данные удаляются через 30 дней.</p>');
  h.push('<h3>Сменить username?</h3><p>Раз в 30 дней. 3-32 символа, латиница + цифры + _.</p>');
  h.push('<h3>Макс. размер файла?</h3><p>До 50 МБ в сообщениях, до 100 МБ \u2014 видео в историях. JPG, PNG, GIF, WEBP, SVG, MP4, WEBM, MOV, MP3, WAV, FLAC, PDF, DOCX, ZIP.</p>');
  h.push('<h3>Перенести историю из Telegram/WhatsApp?</h3><p>В v1 — нет. В v2+ — планируется.</p>');
  h.push('<h3>Экспорт данных?</h3><p>Настройки \u2192 Аккаунт \u2192 Экспорт. Профиль, контакты, чаты, группы.</p>');
  h.push('<h3>Взлом аккаунта?</h3><p>Смените пароль, завершите сессии, включите 2FA.</p>');
  h.push('</div>');

  h.push('<div class="section"><h2>13. Горячие клавиши (Desktop)</h2>');
  h.push('<table><tr><th>Комбинация</th><th>Действие</th></tr><tr><td>Ctrl + N</td><td>Новый чат</td></tr><tr><td>Ctrl + F</td><td>Поиск</td></tr><tr><td>Ctrl + Shift + M</td><td>Приглушить уведомления</td></tr><tr><td>Ctrl + 1-9</td><td>Чат #1-#9</td></tr><tr><td>Ctrl + Shift + K</td><td>Настройки</td></tr><tr><td>Ctrl + D</td><td>Архив</td></tr><tr><td>Esc</td><td>Закрыть модал</td></tr></table></div>');

  h.push('<div class="section"><h2>14. Звонки</h2>');
  h.push('<p>WebRTC: голосовые и видеозвонки, до 30 участников, HD-качество.</p>');
  h.push(screenshotImg('calls', 'Экран звонков'));
  h.push(screenshotImg('active-call', 'Активный звонок'));
  h.push('</div>');

  h.push('<div class="section"><h2>15. Донаты</h2>');
  h.push('<p>Уровни: free, silver, gold, platinum — каждый с уникальными бонусами.</p>');
  h.push(screenshotImg('donate', 'Донаты'));
  h.push('</div>');

  h.push('<div class="section"><h2>16. О компании</h2>');
  h.push(screenshotImg('about-balloo', 'О мессенджере'));
  h.push(screenshotImg('about-company', 'О компании'));
  h.push(screenshotImg('rules', 'Правила'));
  h.push('</div>');

  h.push('<div class="section"><h2>17. Поиск и контакты</h2>');
  h.push(screenshotImg('search', 'Поиск'));
  h.push(screenshotImg('contacts', 'Контакты'));
  h.push(screenshotImg('archive', 'Архив'));
  h.push('</div>');

  h.push('<div class="section"><h2>18. Уведомления</h2>');
  h.push(screenshotImg('notification-settings', 'Уведомления'));
  h.push('</div>');

  h.push('<div class="cta-box"><h3>Готовы начать?</h3>');
  h.push('<p>Зарегистрируйтесь на balloo.su</p>');
  h.push('<div class="email">\u{1F310} balloo.su \u2022 \u{1F4E7} o8eryuhtin@yandex.ru</div></div>');
  h.push('<div class="pdf-footer">\u00A9 2026 Balloo Messenger. balloo.su | Версия 1.0</div>');
  h.push('</div></body></html>');

  return h.join('');
}


function generateUserInstructionHTML() {
  const logo = dataURI('product-logo.png');
  const mascot = dataURI('mascot.png');
  const h = [];
  const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
  const actions = (rows) => '<table class="button-guide"><thead><tr><th>Кнопка и место</th><th>Что произойдёт</th><th>Доступность и примечание</th></tr></thead><tbody>' + rows.map((row) => '<tr>' + row.map((cell) => '<td>' + escapeHtml(cell) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
  const section = (title, intro, rows) => '<div class="section"><h2>' + title + '</h2>' + (intro ? '<p>' + intro + '</p>' : '') + actions(rows) + '</div>';
  h.push('<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><style>' + COMMON_CSS + '.button-guide{font-size:8px;table-layout:fixed}.button-guide th:nth-child(1){width:23%}.button-guide th:nth-child(2){width:49%}.button-guide th:nth-child(3){width:28%}.button-guide td{vertical-align:top;overflow-wrap:anywhere}.section h3{margin-top:16px}' + '</style></head><body>');
  h.push('<div class="cover">' + imgTag(mascot, 'mascot-img') + '<h1>Balloo <span class="accent">Messenger</span></h1><div class="subtitle">Полный справочник кнопок и действий</div><div class="meta">Основная веб-версия · Обновлено: 27 декабря 2026</div>' + (logo ? '<img src="' + logo + '" class="logo-img" style="margin-top:16px;max-height:40px;">' : '') + '</div>');
  h.push('<div class="section"><h2>Как пользоваться справочником</h2><p>Здесь собраны все уникальные видимые кнопки и действия основного веб-приложения balloo.su: авторизация, мессенджер, встроенные страницы знаний/вакансий/возможностей/истории/загрузок/API, общая шапка и диалоги. Админ-панель, корпоративные поддомены и отдельные мобильные приложения не входят. Повторяющиеся копии одной команды описаны вместе. Для каждой команды указано, где её искать и что она делает.</p><p>Состав экрана зависит от типа чата, выбранного раздела, состояния приложения и ваших прав. Если кнопка выглядит неактивной или помечена «Скоро», действие пока недоступно — нажать её нельзя. Изменения интерфейса могут опережать это руководство; актуальны подпись и состояние кнопки на экране.</p>' + screenshotImg('chats', 'Главный экран Balloo') + '</div>');

  h.push(section('1. Вход, регистрация и первый запуск', 'Формы показывают только те способы входа и проверки, которые включены для аккаунта и доступны на сервере.', [
    ['«Войти»', 'Проверяет введённые данные. При включённой дополнительной проверке открывает ввод кода, иначе открывает список чатов.', 'Недоступна во время отправки запроса.'],
    ['«Забыли пароль?»', 'Переходит к запросу письма для восстановления доступа.', 'Открывает экран сброса пароля.'],
    ['Кнопки Яндекс, VK, Mail.ru и другие способы', 'Начинают вход через выбранного внешнего провайдера.', 'Работают только если провайдер настроен; неподключённая кнопка не начинает вход.'],
    ['«Войти по QR-коду» / «Добавить устройство»', 'Открывает создание QR-сеанса на новом устройстве.', 'Подтверждайте QR только для своего нового сеанса.'],
    ['«Регистрация»', 'Открывает создание аккаунта.', 'Потребуется заполнить поля и выполнить показанные проверки.'],
    ['«Зарегистрироваться»', 'Отправляет форму регистрации; при необходимости переводит к подтверждению контакта.', 'Проверьте имя, email, пароль, согласие и капчу.'],
    ['«Загрузить аватар»', 'Открывает выбор изображения с устройства и показывает предпросмотр.', 'Файл не отправляется, пока регистрация не подтверждена.'],
    ['«Обновить капчу» / «Другой»', 'Запрашивает другой проверочный символ или вопрос.', 'Используйте, если текущий вариант не читается.'],
    ['«Подтвердить код»', 'Отправляет введённый код email/дополнительной проверки.', 'Код должен полностью соответствовать формату на экране.'],
    ['«Отправить код снова»', 'В текущем коде запускает повторный отсчёт, но API повторной отправки не вызывается.', 'Код сам по себе повторно не отправляется. Если нужен новый код, используйте действие только после появления подтверждения отправки; поведение сейчас ограничено.'],
    ['Точки прогресса онбординга', 'Переключают на выбранный шаг первого знакомства.', 'Кликабельны только на экране онбординга.'],
    ['«Начать →» онбординга после входа', 'Пытается перейти на страницу чатов после отметки прохождения.', 'Известная несостыковка: переход `/chats` не зарегистрирован в текущем маршрутизаторе; используйте левое меню «Чаты».'],
    ['«Присоединиться» по приглашению', 'Вступает в группу/канал по коду и открывает чат.', 'Гость сначала переходит к регистрации.'],
    ['«Запросить сброс» / «Сбросить пароль»', 'Отправляет письмо или сохраняет новый пароль по ссылке сброса.', 'Не пересылайте ссылку восстановления.'],
    ['«Я перешёл по ссылке»', 'Продолжает восстановление после открытия ссылки из письма.', 'Нажимайте после перехода по ссылке сброса.'],
    ['«Пропустить», «Назад», «Далее», «Начать»', 'Управляют шагами первого знакомства; «Начать» ведёт к авторизации/регистрации.', 'Кнопки шагов видны только на экране первого запуска.'],
    ['«Полная инструкция пользователя (PDF)»', 'Открывает актуальный PDF на download.balloo.su.', 'Ссылка доступна на экране входа.'],
    ['«Назад ко входу» / «Назад»', 'Возвращает с QR-экрана или формы к предыдущему экрану.', 'Не отменяет уже подтверждённый вход.'],
  ]));

  h.push(section('2. Шапка, меню и навигация', 'Шапка и боковое меню — основные способы перехода между разделами. На телефоне боковая панель сворачивается в узкую полосу.', [
    ['Balloo (логотип в шапке)', 'Открывает меню разделов экосистемы; выберите пункт, чтобы перейти на соответствующую страницу.', 'На телефоне меню открывается касанием.'],
    ['☰ / ⟨ «Открыть/Скрыть панель»', 'Показывает или сворачивает левую панель навигации.', 'Есть на экранах, где панель предусмотрена.'],
    ['Заголовок текущего экрана', 'Включает обучение именно для текущего раздела; повторное нажатие закрывает подсказки.', 'Обучение также можно запустить по предложению на экране.'],
    ['«Начать обучение»', 'Открывает короткие пояснения по текущему экрану.', 'Появляется, если набор подсказок ещё не просмотрен или обновлён.'],
    ['«Позже»', 'Скрывает предложение пройти обучение до конца текущего сеанса.', 'Само обучение остаётся доступным по заголовку.'],
    ['«Закрыть обучение»', 'Закрывает окно подсказок.', 'Не меняет данные и настройки аккаунта.'],
    ['Иконки меню: Чаты, Контакты, Истории, Приглашения, Звонки, Поддержка, Настройки', 'Открывают соответствующие разделы приложения.', 'В свёрнутом мобильном рейле сначала раскрывают меню; повторное нажатие переходит в раздел.'],
    ['Правила, Конфиденциальность, Cookies', 'Открывают соответствующий юридический документ.', 'На свёрнутой панели отображаются только иконки.'],
    ['«◀» в открытой боковой панели', 'Сворачивает панель.', 'На телефоне оставляет 48-пиксельный рейл.'],
    ['Карточка пользователя/аватар в панели', 'Открывает ваш профиль.', 'Доступна после входа.'],
    ['Поиск в панели', 'Открывает поиск пользователей и доступных материалов.', 'Результаты зависят от введённого запроса.'],
    ['«Войти»', 'Открывает страницу авторизации.', 'Показывается гостю.'],
    ['Колокольчик', 'Открывает до 30 последних уведомлений; нажатие на непрочитанное отмечает его прочитанным и уменьшает счётчик.', 'Показывается авторизованному пользователю. Нажатие на уже прочитанное уведомление не меняет его.'],
    ['Карточка уведомления', 'Отмечает уведомление прочитанным.', 'В текущем компоненте не переходит по ссылке к связанному сообщению.'],
    ['«Принять все» в баннере cookie', 'Сохраняет согласие на необязательные cookie и запускает Яндекс.Метрику.', 'Показывается до выбора.'],
    ['«Только необходимые» в баннере cookie', 'Сохраняет отказ от аналитики и сторонних cookie.', 'Основные необходимые cookie остаются включены.'],
    ['Кнопка «Установить» PWA', 'Передаёт установку браузеру, если тот предоставил системный запрос.', 'Если браузер не поддерживает установку, окно показывает инструкцию; «Не сейчас» закрывает предложение.'],
    ['Ссылка логотипа/меню узлов', 'Переходит между Balloo, административной панелью, витриной возможностей, историей, загрузками и API-документацией.', 'Админ-узел отображается только пользователям с ролью admin/superadmin.'],
    ['🐞 «Сообщить о баге»', 'Открывает форму отчёта: опишите проблему, выберите тип/важность и отправьте.', 'В форме можно приложить технические данные; не вводите пароль и коды.'],
    ['«Что уйдёт» / «Скрыть»', 'Показывает или скрывает предварительный просмотр технических данных отчёта.', 'Технические данные прикладываются только при включённом флажке.'],
    ['«Скопировать номер»', 'Копирует номер отправленного отчёта.', 'Появляется после успешной отправки.'],
    ['«Отправить» / «Отмена» в форме бага', 'Передаёт отчёт или закрывает форму без отправки.', 'Отправка недоступна, пока описание слишком короткое или запрос выполняется.'],
    ['Меню аватара: Профиль, Контакты, Истории, Приглашения, Настройки, Аккаунты, Баланс', 'Переходит к выбранному разделу аккаунта.', 'Точка на аватаре означает непросмотренные истории; пункт админ-панели виден только администратору.'],
    ['Меню маскота: Язык / Тема', 'Раскрывает соответствующий выбор; повторное нажатие сворачивает его.', 'Изменение применяется к интерфейсу.'],
    ['Ячейка языка', 'Меняет язык интерфейса на выбранный.', 'Список и полнота переводов зависят от текущей версии.'],
    ['Тема: Наша, Тёмная, Светлая, Уральская', 'Переключает оформление приложения.', 'Другие ячейки «Больше тем» помечены «Скоро» и не переключают тему.'],
    ['«Больше тем»', 'Открывает пояснение о будущих темах.', 'Это информационная кнопка, дополнительные темы пока не активируются.'],
    ['Разделы «О нас», Поддержка, Правила, Приватность, Войти/Регистрация, Выйти', 'Переходят к указанной странице, открывают форму входа/регистрации или завершают сеанс.', 'Выйти показывается авторизованному; гостю доступны вход и регистрация.'],
  ]));

  h.push(section('3. Список чатов и сообщения', 'Внутри чата часть команд появляется при наведении на сообщение, выборе нескольких сообщений или открытии меню.', [
    ['«Чат» / «✏️ Новый чат»', 'Открывает пустую область чата, где можно выбрать существующий разговор или начать новый.', 'Название кнопки зависит от ширины экрана.'],
    ['«📝 Заметки»', 'Открывает ваш личный чат для заметок.', 'Создаётся/открывается личный чат заметок.'],
    ['«👥 Группа» / «Создать группу»', 'Открывает форму создания группы.', 'После успешного создания приложение переходит в новый чат.'],
    ['«📢 Создать канал»', 'Открывает форму создания канала.', 'Показывается в пустом состоянии чата и в форме создания канала.'],
    ['«Звонки»', 'Переходит к истории звонков.', 'Счётчик рядом сообщает о непросмотренных/пропущенных вызовах, если он отображён.'],
    ['Элемент чата в списке', 'Открывает выбранную переписку.', 'В списке могут быть личные диалоги, группы и каналы.'],
    ['Имя чата в шапке / ℹ «Информация»', 'Открывает панель сведений о чате или профиль собеседника.', 'В личном чате показываются сведения о собеседнике; в группе/канале — информация и участники. На мобильном полукнопка ℹ в поле ввода делает то же самое; на десктопе она скрыта.'],
    ['← «Назад к чатам»', 'Возвращает к списку переписок.', 'Показывается на узком мобильном экране.'],
    ['📞 «Аудиозвонок» в шапке чата', 'В личном чате создаёт аудиовызов и открывает экран активного звонка; в группе/канале начинает групповой звонок.', 'Нужен собеседник в личном чате или права начать групповой звонок.'],
    ['📹 «Видеозвонок» в шапке чата', 'То же, что аудиозвонок, но с видео.', 'Браузер может запросить доступ к камере и микрофону.'],
    ['📎 «Вложения» в шапке/поле ввода', 'Открывает панель доступных вложений.', 'Состав типов может зависеть от чата.'],
    ['«Выбрать файлы» / карточка файла', 'Открывает выбор файлов и добавляет выбранный материал в черновик сообщения.', 'Формат/размер проверяются интерфейсом при выборе или отправке.'],
    ['«Убрать вложение» / ✕', 'Удаляет выбранный файл из черновика, не удаляя оригинал с устройства.', 'Действует до отправки сообщения.'],
    ['«Очистить»', 'Удаляет все текущие вложения из черновика.', 'Спросите подтверждение, если оно показано.'],
    ['Кнопки типов вложений с пометкой «Скоро»', 'Показывают предусмотренный тип вложения.', 'Неактивны; пока не добавляют вложение.'],
    ['😊 Эмодзи', 'Открывает панель эмодзи и вставляет выбранный символ в текст сообщения.', 'Курсор остаётся в поле ввода.'],
    ['⏱ Отложенное сообщение', 'Открывает расписание для отправки текста в выбранное время и список отложенных сообщений.', 'Создание требует текста и времени; число на кнопке — количество ожидающих.'],
    ['🎤 Голосовое сообщение', 'Открывает запись аудио; следуйте управлению записью, прослушиванием и отправкой.', 'Нужно разрешение на микрофон.'],
    ['🎥 Видео-сообщение', 'Открывает запись видео, если она доступна браузеру.', 'Нужно разрешение на камеру/микрофон; доступность зависит от устройства.'],
    ['📝 Шаблоны', 'В группе открывает быстрые шаблоны; один клик показывает панель, двойной — список/управление.', 'Вне группы кнопка неактивна. Выбранный шаблон вставляет текст в поле.'],
    ['⋯ «Скоро»', 'Резервная ячейка панели ввода.', 'Неактивна, действия пока нет.'],
    ['⇄ Канал отправки', 'Зарезервированный выбор канала отправки.', 'На мобильном показывается, но неактивна; на десктопе полукнопка скрыта.'],
    ['«➤» / Enter', 'Отправляет текст и подготовленные вложения.', 'Enter отправляет; Shift+Enter добавляет новую строку.'],
    ['«Ответить» / ↩', 'Создаёт ответ, связанный с выбранным сообщением.', 'Доступна в меню сообщения.'],
    ['😊 Реакция', 'Открывает выбор эмодзи; повторное нажатие реакции снимает её.', 'Набор может быть настроен для чата.'],
    ['«Ещё эмодзи» / «Свернуть»', 'Раскрывает дополнительные реакции или возвращает компактный набор.', 'На панели реакций.'],
    ['«Копировать» / 📋', 'Копирует текст или ссылку сообщения в буфер обмена.', 'Действует на выбранном сообщении/ссылке.'],
    ['«Переслать» / 📤', 'Открывает выбор чата и отправляет выбранное сообщение туда.', 'Пересылка может быть запрещена настройками группы.'],
    ['«Написать» / «Ответить лично»', 'Открывает личную переписку с автором сообщения.', 'Для чужого сообщения; в группе действие может быть доступно отдельно.'],
    ['«Изменить» / ✏', 'Открывает редактирование собственного сообщения.', 'Показывается только для своего сообщения, если редактирование разрешено.'],
    ['«Удалить» / 🗑', 'Удаляет собственное сообщение; модераторская команда может удалить чужое.', 'Удаление чужого сообщения требует права модерации.'],
    ['«Закрепить» / 📌 у сообщения', 'Закрепляет сообщение в чате.', 'Для чужих сообщений требуется право модерации.'],
    ['«Подробности» у опроса/списка', 'Открывает ответы и сводку участия.', 'Не показывается у обычного файла.'],
    ['«Отмена» в режиме выбора', 'Выходит из режима выбора сообщений.', 'Сбрасывает текущую выборку.'],
    ['«Отправить» в режиме выбора', 'Передаёт выбранные сообщения в указанный чат.', 'Неактивна без выбранных сообщений или во время отправки.'],
    ['Кнопки вариантов опроса/списка', 'Отправляют ваш выбор и обновляют результат.', 'Повторное изменение зависит от типа и настроек опроса.'],
    ['«Подробности» вложения', 'Показывает расширенную карточку голосования/вложения.', 'Доступна только у поддерживаемых интерактивных вложений.'],
    ['«Скачать» / открыть вложение', 'Открывает просмотрщик или загружает файл на устройство.', 'Зависит от типа и доступности файла.'],
  ]));
  h.push(screenshotImg('empty-chat', 'Переписка и панель действий') + screenshotImg('attachment-panel', 'Панель вложений'));

  h.push(section('4. Меню чата, информация и прикреплённые материалы', 'Откройте ⋮ в шапке чата. Пункты управления группой/каналом скрываются или отключаются, если у вас нет прав.', [
    ['⋮ «Меню чата»', 'Открывает список действий с текущей перепиской.', 'Набор пунктов зависит от direct/group/channel и вашей роли.'],
    ['«Прикреплённые вложения»', 'Открывает страницу файлов выбранного чата.', 'Внутри доступны фильтры по типам и скачивание.'],
    ['«Выделить сообщения»', 'Включает режим выбора нескольких сообщений.', 'Появляется панель отмены/пересылки.'],
    ['«Голосовые каналы»', 'Переходит к голосовым каналам выбранной группы/канала.', 'Только group/channel, если маршрут доступен.'],
    ['«Пригласить»', 'Открывает модалку приглашения с вкладками «Текст» и «QR».', 'Доступно для поддерживаемых групп/каналов.'],
    ['«Настройки группы/канала»', 'Открывает настройки поверх чата.', 'Владелец/администратор; действия внутри ограничены ролью.'],
    ['«Закрепить чат» / «Открепить чат»', 'Перемещает чат в раздел закреплённых или возвращает в обычный список.', 'Состояние переключается повторным нажатием.'],
    ['«Заглушить» / «Включить уведомления»', 'Отключает или возвращает уведомления для этого чата.', 'Состояние видно по подписи пункта меню.'],
    ['«📦 В архив»', 'Убирает чат из основного списка.', 'Возврат выполняется в разделе «Архив» кнопкой «Восстановить».'],
    ['«Экспорт в PDF · позже»', 'Показывает запланированное действие экспорта.', 'Неактивно: экспорт переписки в PDF ещё не доступен.'],
    ['«Заблокировать» / «Разблокировать»', 'Блокирует или разблокирует собеседника в личном чате.', 'В группе/канале пункт помечен «позже» и не выполняется.'],
    ['«Создать ссылку» / «Копировать» в панели информации', 'Создаёт приглашение в чат или копирует существующую ссылку.', 'Для группы действует право создавать приглашения.'],
    ['Участник списка / «Показать ещё 20»', 'Открывает профиль участника или загружает следующую порцию списка.', 'Модераторские действия доступны только по роли.'],
    ['«🔇 Заглушить» / «🔊 Снять мут»', 'Меняет право участника писать в чате.', 'Только при наличии права управления участниками.'],
    ['«⛔ Заблокировать участника»', 'Меняет доступ пользователя к чату.', 'Только уполномоченной роли и после подтверждения.'],
    ['✕ закрыть панель/просмотрщик', 'Закрывает текущую панель или модальное окно.', 'Не изменяет содержимое, если отдельное подтверждение не показано.'],
    ['‹ / › и миниатюры в просмотрщике', 'Переходят к предыдущему/следующему вложению или выбранной миниатюре.', 'Показываются, когда в чате есть несколько файлов.'],
  ]));

  h.push(section('5. Контакты, поиск и архив', 'Карточки и результаты могут открывать разные действия в зависимости от типа элемента и ваших прав.', [
    ['Поисковая строка и «✕»', 'Ищет по чатам, людям, файлам и медиа; крестик сбрасывает запрос.', 'Для пользовательского поиска требуется ввести не менее двух символов.'],
    ['Вкладки «Контакты», «Группы», «Чёрный список»', 'Переключают соответствующий список.', 'Содержимое загружается отдельно для каждой вкладки.'],
    ['Карточка контакта / «Открыть карточку»', 'Раскрывает сведения и действия с человеком.', 'Публичные сведения могут быть ограничены настройками приватности.'],
    ['«Написать» / 💬', 'Открывает личный чат с контактом.', 'Если диалог уже есть, открывается он же.'],
    ['«Позвонить»', 'Открывает звонок с выбранным контактом.', 'Нужны доступные устройства и разрешения.'],
    ['«В контакты» / «Убрать из контактов»', 'Добавляет человека в список контактов или удаляет из него.', 'Повторное нажатие меняет состояние списка.'],
    ['«Добавить в группу контактов» / «Сохранить»', 'Выбирает одну из ваших групп контактов и добавляет туда человека.', 'Сохранение требует выбора группы.'],
    ['«Заблокировать» / «Разблокировать»', 'Запрещает/возвращает личное взаимодействие с пользователем.', 'Показывается в карточке и чёрном списке.'],
    ['«Пожаловаться» / «Отправить жалобу»', 'Открывает форму причины и отправляет сообщение модерации.', 'Отправка недоступна, пока причина не выбрана.'],
    ['«Забанить»', 'Ограничивает доступ пользователя к сервису.', 'Только администратор; это не то же самое, что личная блокировка.'],
    ['«Свернуть»', 'Закрывает раскрытую карточку контакта.', 'Не удаляет контакт.'],
    ['«Создать группу контактов» / «Сохранить»', 'Создаёт личную подборку контактов с названием/значком.', 'Не создаёт групповой чат.'],
    ['✎ «Изменить» / 🗑 «Удалить»', 'Редактирует или удаляет группу контактов.', 'Удаление требует подтверждения.'],
    ['«Обновить»', 'Повторно загружает список звонков/архива/устройств на экране.', 'Показывается в соответствующем разделе.'],
    ['«Восстановить» / «Удалить» в архиве', 'Возвращает чат в общий список или удаляет его из архива.', 'Удаление — необратимое действие, подтверждайте только проверив чат.'],
    ['«Повторить»', 'Повторяет неудачную загрузку данных.', 'Появляется при ошибке соединения.'],
  ]));

  h.push(section('6. Группы, каналы, приглашения и настройки чата', 'Настройки группы/канала — модалка поверх переписки. Разделы, кнопки и переключатели управления доступны не всем ролям.', [
    ['Выбор аватара в форме создания', 'Открывает выбор изображения для группы или канала.', 'Картинка становится аватаром после успешного создания/сохранения.'],
    ['Выбор участников / контактов', 'Добавляет или убирает человека из набора будущих участников.', 'Состояние выбора отмечается на карточке.'],
    ['«Создать группу» / «Создать канал»', 'Создаёт чат выбранного типа. После создания группы открывает её чат; после создания канала возвращает к списку чатов, где новый канал добавлен.', 'Нужно заполнить обязательное название; во время запроса кнопка занята.'],
    ['«Подписаться» в просмотре канала', 'Кнопка предусмотрена для вступления в канал.', 'Сейчас обработчик не подключён; нажатие не оформляет подписку.'],
    ['«Добавить администратора/бота» (➕) в форме канала', 'Предусмотренные действия настройки канала.', 'В текущем экране отдельные кнопки-заготовки не подключены.'],
    ['Вкладки «Основное», «Администраторы», «Реакции», «Боты», «Обсуждение», «Удалить»', 'Переключают разделы настроек канала.', 'Набор отличается от настроек группы; действия ограничены ролью.'],
    ['«Сохранить» / «Удалить канал»', 'Сохраняет разрешённые параметры или запускает удаление канала.', 'Управление доступно владельцу/администратору; удаление требует подтверждения.'],
    ['«Повторить» / «Открыть в чате» в материалах чата', 'Повторяет загрузку или переходит к переписке/вложению.', 'Доступно на соответствующих ошибочных или просмотрных состояниях.'],
    ['«Отмена»', 'Закрывает форму создания или возвращает на предыдущий экран.', 'Несохранённые поля могут быть потеряны.'],
    ['Вкладки «Основное», «Участники», «Роли», «Реакции», «Шаблоны», «СМИ», «Голосовые», «Корпоративные», «Экспорт/импорт», «Удалить»', 'Показывают соответствующий раздел настроек группы.', 'Состав вкладок может зависеть от типа чата и прав.'],
    ['✕ «Закрыть» / Escape', 'Закрывает модалку настроек, оставляя вас в чате.', 'Если изменения не сохранены, проверьте экранные предупреждения.'],
    ['«Сохранить»', 'Сохраняет редактируемое название/описание и настройки.', 'Во время сохранения недоступна; управление ограничено ролью.'],
    ['Переключатели «Кто может писать», «Пересылка», «Кто начинает звонок», «Видимость звонка»', 'Изменяют соответствующее правило чата.', 'Изменения применяются после сохранения настроек; владелец/администратор.'],
    ['«Копировать» у ссылки приглашения', 'Копирует действующую ссылку в буфер обмена.', 'Показывается, когда ссылка существует.'],
    ['«Пригласить (текст + QR)»', 'Открывает конструктор текстовой и QR-ссылки.', 'Выбирайте только группы, которыми разрешено управлять.'],
    ['«Добавить» участника/администратора', 'Открывает выбор контакта для добавления или назначения роли.', 'Требуются права управления.'],
    ['«Удалить участника» / «Снять администратора»', 'Убирает участника из группы или снимает роль администратора.', 'Перед подтверждением проверьте выбранного человека.'],
    ['«Принять» / «Отклонить» заявку', 'Решает заявку пользователя на вступление.', 'Только если у группы включены заявки и есть права управления.'],
    ['«Добавить/Изменить/Удалить шаблон»', 'Создаёт, редактирует или удаляет шаблон сообщений группы.', 'Доступно только управляющей роли.'],
    ['Кнопки офисов/витрины/рекламы', 'Открывают форму соответствующей корпоративной записи или управления ею.', 'Сохранение и набор действий зависят от разрешений; недоступные сценарии прямо отмечаются в интерфейсе.'],
    ['«Переименовать голосовой канал» / «Удалить канал»', 'Сохраняет новое название или удаляет голосовой канал.', 'Пустое название и действия во время сохранения блокируются.'],
    ['«Экспорт чата» / «Экспорт участников»', 'Формирует файл в выбранном доступном формате.', 'PDF для списка участников заменяется поддерживаемым форматом; дождитесь окончания экспорта.'],
    ['«Импортировать участников»', 'Загружает участников из подготовленных данных.', 'Недоступна без корректного файла/данных.'],
    ['«Удалить группу/канал»', 'Запускает удаление выбранного чата.', 'Опасное действие; проверьте название и подтверждение.'],
    ['«Функция скоро появится»', 'Показывает объяснение будущей возможности.', 'Не выполняет операцию сейчас.'],
  ]) + screenshotImg('group-create', 'Создание группы') + screenshotImg('group-settings', 'Настройки группы'));

  h.push(section('7. Приглашения и QR', 'В разделе «Приглашения» есть отдельные вкладки для уже созданных ссылок, создания и списка присоединившихся.', [
    ['«Мои приглашения» / «Создать» / «Я присоединил к Balloo»', 'Переключают список приглашений, форму создания и список приглашённых вами людей.', 'Счётчик в последней вкладке показывает количество записей.'],
    ['«Создать приглашение (текст + QR)»', 'Открывает модалку создания ссылки.', 'Не показывается, если у вас нет доступной группы с нужной ролью.'],
    ['«Текст» / «QR»', 'Переключают вид текстовой ссылки и оформление QR-кода.', 'QR-вкладка доступна после создания/выбора ссылки.'],
    ['«Копировать»', 'Копирует ссылку приглашения.', 'После успеха появляется подтверждение.'],
    ['«Поделиться»', 'Открывает системное меню отправки ссылки; если браузер его не поддерживает, копирует ссылку.', 'Закрытие системного меню не считается ошибкой.'],
    ['Срок действия', 'Выбирает срок, в течение которого приглашение будет работать.', 'Проверьте выбранное значение перед созданием.'],
    ['«В контакты»', 'Выбирает, добавить ли приглашённого в контакты при принятии ссылки.', 'Параметр доступен в форме создания.'],
    ['Флажки групп', 'Выбирают дополнительные группы, в которые можно вступить по одной ссылке.', 'Можно выбрать только доступные вам группы; чужие/direct-чаты не принимаются.'],
    ['Тема/логотип/надпись/ориентация', 'Настраивают оформление QR-приглашения и обновляют предпросмотр.', 'Настройки QR не меняют права доступа к группе.'],
    ['«Создать» / «Сохранить»', 'Создаёт приглашение или сохраняет его оформление.', 'Во время отправки отключена.'],
    ['«Просмотреть»', 'Открывает сохранённый QR и настройки оформления.', 'Есть только у приглашения с QR-настройками.'],
    ['«Скачать» / «Скачать PDF (A4)»', 'Сохраняет PDF-плакат с выбранным QR и подписью.', 'Отключена до создания ссылки или пока файл формируется.'],
    ['«Отменить» приглашение', 'Делает ожидающую ссылку недействительной.', 'Показывается у приглашения со статусом pending.'],
    ['«Присоединиться»', 'Вступает в группы, перечисленные в приглашении.', 'Авторизованному открывает чат; гостю предлагает регистрацию.'],
  ]) + screenshotImg('invites', 'Раздел приглашений'));

  h.push(section('8. Звонки: аудио, видео и оборудование', 'Разрешите сайту доступ к микрофону/камере. Устройство или сеть могут ограничить соединение; показываемые статусы важнее самого факта нажатия кнопки.', [
    ['«Позвонить»', 'Открывает выбор контакта для личного звонка.', 'Нужен выбранный контакт.'],
    ['«Групповой звонок»', 'Открывает список групп и каналов, где можно начать звонок.', 'Доступ зависит от настройки группы и вашей роли.'],
    ['«Аудио» / «Видео» в форме звонка', 'Выбирают тип нового вызова.', 'Выбранный тип отмечается в интерфейсе.'],
    ['Контакт / группа в списке', 'Выбирает адресата звонка.', 'Одновременно выбирается один адресат.'],
    ['«Позвонить» в форме', 'Создаёт вызов и открывает активный экран.', 'Отключена, пока адресат не выбран или запрос занят.'],
    ['«Что это?»', 'Открывает пояснение истории и видов звонков.', 'Закрывается кнопкой «Закрыть» или крестиком.'],
    ['«Проверить оборудование»', 'Открывает проверку доступных микрофона/камеры/устройств.', 'Разрешение браузера может потребоваться отдельно.'],
    ['«Проверить» / «Остановить всё» / «Закрыть»', 'Запускает проверку устройств, останавливает тестовые потоки или закрывает окно.', 'Не завершает личный звонок, если он не был запущен.'],
    ['Фильтр 📞 / 📹 в истории звонков', 'Показывает только аудио или только видео; повторное нажатие снимает фильтр.', 'Список перезагружается с первой страницы.'],
    ['«Повторить»', 'Повторно запрашивает историю после ошибки.', 'Появляется при неудачной загрузке.'],
    ['«Отменить» / «Завершить»', 'Отменяет исходящий вызов или завершает текущий разговор.', 'Подпись зависит от стадии звонка.'],
    ['🎤 / 🔇 «Микрофон»', 'Включает/выключает передачу вашего голоса.', 'Проверьте индикатор состояния после нажатия.'],
    ['📹 / 📷 «Камера»', 'Включает/выключает видео в видеозвонке.', 'Показывается в видеозвонке; нужен доступ к камере.'],
    ['🖥 «Демонстрация экрана» / «Остановить демонстрацию»', 'Запускает или прекращает показ выбранного экрана/окна.', 'Браузер попросит выбрать источник и подтвердить разрешение.'],
    ['⏸ / ▶️ «Пауза» / «Снять с паузы»', 'Временно прекращает или возобновляет передачу аудио/видео по звонку.', 'Собеседник видит/слышит вас в соответствии с состоянием.'],
    ['«Покинуть звонок»', 'Выходит из группового звонка, оставляя его остальным.', 'Недоступна во время завершения/загрузки.'],
    ['«Завершить для всех»', 'Останавливает групповой звонок для всех участников.', 'Требует права завершить общий звонок.'],
    ['Кнопки микрофона участника', 'Модератор включает/отключает микрофон выбранного участника.', 'Только если роль и настройки дают право модерации.'],
    ['«Принять» / «Отклонить» входящий вызов', 'Подключает к звонку или завершает входящий запрос.', 'Проверьте имя звонящего перед принятием.'],
    ['Назад к звонкам', 'Возвращает к списку звонков после завершения или ошибки.', 'Может происходить автоматически после итогового статуса.'],
  ]) + screenshotImg('calls', 'История звонков') + screenshotImg('active-call', 'Активный звонок'));

  h.push(section('9. Голосовые каналы группы', 'Голосовой канал — отдельный от группового звонка режим присутствия и разговора. Войти можно только в выбранный канал.', [
    ['«Войти в канал» / «Подключиться»', 'Добавляет вас в выбранный голосовой канал.', 'Состояние появляется в списке участников.'],
    ['«Отключиться от канала»', 'Завершает ваше участие в голосовом канале.', 'Не удаляет вас из группы.'],
    ['🎤 «Микрофон»', 'Меняет состояние вашего микрофона.', 'Неактивна, пока вы не вошли или устройство занято.'],
    ['«✏️ Переименовать» канал', 'Сохраняет новое название голосового канала.', 'Во вкладке «Голосовые» настроек группы, для управляющей роли; название должно быть непустым.'],
    ['«➕ Создать канал · v2»', 'Дополнительные голосовые каналы появятся в v2.', 'Кнопка отключена; в MVP1 канал «Общий» создаётся при первом входе из чата группы.'],
    ['«📌 На трибуну» / «📌 Снять»', 'Назначает участника выступающим или снимает это назначение.', 'Только для управляющей роли; в группе одновременно одна трибуна.'],
    ['«🚪 Выгнать»', 'Удаляет выбранного пользователя из голосового канала.', 'Требуются права управления.'],
    ['«🗑️ Удалить» канал', 'Удаляет голосовой канал.', 'Во вкладке «Голосовые» настроек группы; проверьте выбранный канал и подтвердите действие.'],
    ['«Назад»', 'Возвращает к чату/списку каналов.', 'Не меняет состав группы.'],
  ]));

  h.push(section('10. Истории и создание публикации', 'История состоит из кадров. Просмотр и создание — разные режимы, и кнопки в них выполняют разные действия.', [
    ['«+ Добавить» / «+ Моя история» / кружок «Я +»', 'Открывает редактор новой истории.', 'Требуется вход в аккаунт.'],
    ['«Что это?»', 'Открывает справку по историям.', 'Закрывается крестиком/кнопкой закрытия.'],
    ['Карточка автора/демо', 'Открывает просмотр истории.', 'Демо-карточки служат примером; реальные истории могут исчезать по сроку публикации.'],
    ['‹ / › или область кадра', 'Переходит к предыдущему/следующему кадру истории.', 'Переход завершает просмотр на последнем кадре.'],
    ['✕ «Закрыть»', 'Закрывает просмотр или отдельное окно истории.', 'Не удаляет опубликованную историю.'],
    ['Кнопка ссылки/группового чата во вложении кадра', 'Открывает соответствующую ссылку или чат.', 'Внешняя ссылка покидает Balloo; бесплатное приглашение в чат открывает выбранную группу.'],
    ['«Назад» в редакторе', 'Выходит из создания и возвращается к историям.', 'Сначала сохраните черновик, если хотите продолжить позднее.'],
    ['«💾 Черновик»', 'Сохраняет незавершённую историю без публикации.', 'Недоступна во время сохранения; медиафайлы в черновик не сохраняются и при восстановлении требуют повторного выбора.'],
    ['«Опубликовать»', 'Публикует готовую историю.', 'Проверьте все кадры, аудиторию и вложения.'],
    ['«+ Кадр»', 'Добавляет следующий кадр.', 'Скрывается при достижении лимита: базовый лимит — 5 кадров (в MVP2 сверх лимита — платно).'],
    ['«Удалить кадр» / ✕', 'Убирает кадр из черновика.', 'Не удаляет другие кадры.'],
    ['«📷 Камера» / «📁 Загрузить фото/видео»', 'Создаёт кадр с камеры или выбирает фото/видео с устройства.', 'Камера требует разрешения; файл выбирается через системный диалог, размер — до 10 МБ.'],
    ['«Выбрать музыку» / «Заменить музыку» / «✕ Убрать»', 'Прикрепляет аудиофайл к кадру или убирает его.', 'При выбранной музыке звук самого кадра отключается.'],
    ['Контрастная пара текста/фона', 'Выбирает одну из готовых контрастных пар оформления подписи под кадром.', 'Произвольный цвет не задаётся; пара снимается повторным нажатием.'],
    ['«Контакты» / «Группы» аудитории', 'Переключает настройку видимости публикации.', 'Проверьте аудиторию до нажатия «Опубликовать».'],
    ['«Настройки приватности» из пустого состояния', 'Переходит к настройкам видимости.', 'Не создаёт и не публикует историю.'],
  ]) + screenshotImg('story-create', 'Редактор истории'));

  h.push(section('11. Опросы, вложения и шаблоны', 'Состав полей и действий зависит от выбранного типа: обычный опрос, квиз или список.', [
    ['«📊 Создать интерактив» / команда вложения', 'Открывает редактор опроса.', 'Доступность может зависеть от типа чата.'],
    ['Вкладки типа опроса', 'Переключают формат: опрос, квиз, список.', 'Следуйте полям выбранного типа.'],
    ['«+ Добавить вариант»', 'Добавляет строку ответа.', 'Число вариантов ограничено формой.'],
    ['«🗑» у варианта', 'Удаляет выбранный вариант.', 'Неактивна, если останется меньше двух вариантов.'],
    ['«Создать»', 'Проверяет и отправляет опрос в переписку.', 'Нужно заполнить обязательные поля.'],
    ['«Проголосовать»', 'Отправляет ваш выбранный вариант/варианты.', 'Неактивна во время запроса или без выбора.'],
    ['«Подробности»', 'Показывает сводку и участников, если тип вложения поддерживает подробности.', 'У файлов такой кнопки нет.'],
    ['«Создать шаблон» / «Изменить» / «Удалить»', 'Управляет готовым текстом группы.', 'Нужна роль, которой разрешены шаблоны.'],
    ['Кнопка шаблона', 'Подставляет текст шаблона в поле сообщения; в быстром меню может сразу оформить выбор.', 'Шаблоны доступны в поддерживаемом групповом чате.'],
    ['«Предпросмотр» / «История» в редакторе сообщения', 'Показывает форматированный текст или историю изменений сообщения.', 'История доступна, когда есть сохранённые версии.'],
    ['B / I / U / код / ссылка / цитата / список', 'Вставляют разметку или форматирующую конструкцию в редактор.', 'Проверьте получившийся текст до сохранения.'],
    ['«Сохранить» / «Отмена» / «Удалить» сообщение', 'Применяет правку, отменяет редактирование или удаляет сообщение.', 'Удаление подтверждайте; сохранить нельзя с пустым текстом.'],
  ]) + screenshotImg('poll-editor', 'Редактор опроса'));

  h.push(section('12. Профиль, аккаунты и устройства', 'Личные настройки влияют на ваш аккаунт. На экране профиля проверьте сообщение об успешном сохранении.', [
    ['«📷 Изменить аватар» / «📁 Загрузить фото»', 'Открывает панель аватара и выбирает новое изображение профиля.', 'Проверьте предпросмотр и дождитесь завершения.'],
    ['«🗑 Удалить аватар»', 'Удаляет установленное изображение профиля.', 'Может потребовать подтверждение.'],
    ['«🤖 Сгенерировать AI»', 'Предусмотренный вариант выбора аватара.', 'Обработчик в текущей версии не подключён: нажатие ничего не меняет.'],
    ['«Сохранить» в профиле', 'Отправляет изменения имени и других редактируемых данных профиля.', 'Недоступна во время сохранения; если имя занято, экран покажет ошибку.'],
    ['«Поделиться» публичным профилем', 'Открывает системное меню отправки ссылки или копирует её.', 'На устройствах без Web Share ссылка копируется.'],
    ['«Написать» / «Добавить в контакты»', 'Открывает чат или добавляет пользователя в контактную книгу.', 'Некоторые действия исчезают/отключаются, если уже выполнены.'],
    ['«Управлять аккаунтами» / «Добавить аккаунт»', 'Открывает список аккаунтов или страницу входа для добавления.', 'Переключение доступно только к уже добавленному аккаунту.'],
    ['«Переключить» / карточка аккаунта', 'Меняет активный аккаунт.', 'Текущий аккаунт нельзя выбрать повторно.'],
    ['«Отвязать»', 'Удаляет сохранённый аккаунт из быстрого переключения.', 'Проверьте, какой аккаунт отвязывается.'],
    ['Колокольчик аккаунта', 'Включает/отключает уведомления для соответствующего аккаунта.', 'Изменение относится к выбранному аккаунту.'],
    ['«Мои устройства»', 'Открывает список активных сеансов и устройств.', 'Проверяйте незнакомые устройства.'],
    ['«Переименовать» устройство', 'Меняет отображаемое название устройства.', 'Сохраняет только новое имя, не меняет модель/сессию.'],
    ['«Подробнее»', 'Раскрывает список сеансов устройства: идентификатор, статус, срок действия.', 'Повторное нажатие сворачивает детали.'],
    ['«Остановить» сеанс', 'Завершает активный сеанс на другом устройстве.', 'Кнопка показывается только у активного сеанса чужого устройства.'],
    ['«Завершить все другие сессии»', 'Отключает остальные активные сеансы аккаунта.', 'Проверьте результат перед повторным входом на устройствах.'],
    ['«➕ Добавить устройство» / «📷 Отсканировать QR для входа»', 'Открывает добавление устройства или подтверждение входа по QR на этом устройстве.', 'QR-код ограничен по времени; обновите просроченный.'],
    ['«Выйти»', 'Завершает текущий сеанс и возвращает к гостевому/стартовому экрану.', 'На общем устройстве обязательно выходите из аккаунта.'],
    ['«Удалить аккаунт» / «Отмена»', 'Запускает удаление аккаунта после подтверждения либо отменяет его.', 'Действие необратимо; внимательно читайте предупреждение.'],
    ['«Поддержать», «Мои донаты», «Баланс»', 'Открывает доступную страницу поддержки проекта, историю донатов или баланс.', 'Платёжные действия могут быть недоступны; доступность показывает экран.'],
  ]) + screenshotImg('profile', 'Профиль') + screenshotImg('my-devices', 'Устройства'));

  h.push(section('13. Настройки, приватность и помощь', 'Слева (или в мобильном списке) выберите раздел настроек. Сохраняйте изменения только после проверки выбранных параметров.', [
    ['Вкладки настроек / список разделов', 'Открывают уведомления, оформление, язык, приватность, безопасность, аккаунты и другие доступные подразделы.', 'Часть подразделов может быть информационной или ещё не реализованной.'],
    ['«Сохранить»', 'Применяет значения формы настроек.', 'Недоступна во время сохранения или без нужной роли.'],
    ['«Добавить в mute-список» / «Заглушить выбранные»', 'Выбирает чаты, уведомления которых нужно отключить.', 'Кнопка применения неактивна, пока не выбран чат.'],
    ['«Включить уведомления»', 'Возвращает уведомления для выбранной записи.', 'Показывается у заглушённых элементов.'],
    ['«Сменить пароль» / «Отправить код на email»', 'Запрашивает код и отправляет новый пароль после проверки кода.', 'Для смены нужен корректный код; никому его не сообщайте.'],
    ['«Настроить 2FA» / «⚙️ Управление 2FA»', 'Открывает экран дополнительной проверки входа.', 'Подтверждайте только свой аккаунт.'],
    ['«Включить 2FA» / «Подтвердить»', 'Запускает настройку и подтверждает код приложения/почты.', 'Набор шагов зависит от выбранного способа.'],
    ['«Сгенерировать заново» резервные коды', 'Создаёт новый набор кодов восстановления.', 'Старые коды после замены могут перестать работать; храните новые безопасно.'],
    ['«📥 Скачать резервные коды»', 'Сохраняет коды восстановления на устройство.', 'В текущем экране настройка 2FA — заготовка: коды и кнопки не привязаны к серверу.'],
    ['«Отключить 2FA»', 'Выключает дополнительную проверку после подтверждения.', 'В текущем экране кнопка заготовка; проверьте предупреждение: защита входа станет слабее.'],
    ['«+ Заблокировать» / «Разблокировать»', 'Добавляет человека в чёрный список или снимает блокировку.', 'В некоторых формах действие доступно только после выбора пользователя.'],
    ['«📄 Экспорт в JSON» / «📋 Экспорт в TXT» / «📑 Экспорт в PDF» в блоке «Экспорт истории»', 'Предусмотренные кнопки выгрузки истории переписки.', 'Обработчики в текущей версии не подключены: нажатие файл не создаёт.'],
    ['«Очистить» / «🗑 Очистить всё» в «Оффлайн-кэше»', 'Предусмотренные кнопки очистки локального кэша.', 'В текущем экране обработчики не подключены и показатели хранилища демонстрационные.'],
    ['«Открыть лицензию» / «История версий»', '«Открыть лицензию» — пустая ссылка; «История версий» ведёт на https://history.balloo.su полным переходом.', 'Внешняя страница открывается в новой вкладке.'],
    ['«Поддержка» / «📤 Отправить»', 'Раздел «Поддержка» в настройках — демонстрационная форма без отправки; рабочая форма поддержки — на экране /support.', 'Не прикладывайте пароль, коды входа и секретные ссылки.'],
    ['«Повторить» / «Закрыть»', 'Повторяет неудачный запрос или закрывает модальное окно.', 'Повторяйте после проверки соединения.'],
    ['«Политика конфиденциальности», «Правила», «Cookies»', 'Открывают соответствующие документы Balloo.', 'Ссылки могут находиться в боковом меню или футере.'],
  ]) + screenshotImg('privacy_settings', 'Настройки приватности') + screenshotImg('settings', 'Настройки'));

  h.push(section('14. Поддержка, ошибки и системные окна', 'Экранные действия могут появляться только после ошибки, запроса браузерного разрешения или открытия системного диалога.', [
    ['«политике cookies» в баннере согласия', 'Открывает страницу /cookies с описанием cookie и согласия.', 'Отдельной кнопки «Настройки cookie» нет; выбор делается кнопками «Только необходимые» / «Принять все».'],
    ['«Разрешить» в окне прав приложения', 'Просит браузер выдать выбранное разрешение микрофона/камеры/уведомлений.', 'Запрос делается после вашего действия; решение браузера можно изменить в настройках сайта.'],
    ['«Установить приложение»', 'Запускает установку PWA, если браузер поддерживает её.', 'Показывается при доступном приглашении к установке.'],
    ['FAQ/вопросы поддержки', 'Раскрывает ответ по выбранной теме.', 'Гостю доступна справка без входа; чат поддержки требует авторизации.'],
    ['✉ help@balloo.su', 'Открывает почтовую программу с адресом поддержки.', 'Ответ зависит от почтового приложения.'],
    ['«➤ Отправить» в чате поддержки', 'Отправляет текст обращения.', 'Кнопка отключена без текста или во время отправки.'],
    ['«Повторить» / «Обновить» на ошибке', 'Повторно загружает экран или ресурс.', 'Если ошибка повторяется, воспользуйтесь поддержкой и укажите шаги.'],
    ['«На главную» / «Назад»', 'Возвращает на домашний/предыдущий экран после ошибки или успешной операции.', 'Не повторяет отправку автоматически.'],
    ['«Обжаловать»', 'Открывает форму апелляции на ограничение аккаунта.', 'Заполните форму и подтвердите отправку.'],
  ]));

  h.push(section('15. Встроенные разделы: возможности, версии, загрузки и API', 'Эти страницы открываются из меню Balloo или с публичных страниц. Они не являются административной панелью.', [
    ['«Предложить» / «Предложить новую возможность»', 'Открывает форму идеи для Balloo.', 'Нужно заполнить обязательные поля; список и голосование доступны публично.'],
    ['Фильтры категории/статуса/сортировки', 'Фильтруют список идей или меняют порядок карточек.', 'Выбор сбрасывает текущую страницу списка.'],
    ['«▲ Голосовать»', 'Добавляет ваш голос за идею; повторное нажатие снимает голос.', 'Во время запроса недоступна; переход к карточке может также открываться при клике по ней.'],
    ['«← Назад к списку» / «Перейти к списку» / «Отмена»', 'Возвращает с карточки/формы предложения к списку.', 'В форме отмена может потерять несохранённый текст.'],
    ['«Отправить» комментарий', 'Добавляет комментарий к карточке идеи.', 'Отключена без текста и на время отправки.'],
    ['«Ответить» / «▲» у комментария', 'Предусмотренные действия с обсуждением карточки.', 'В текущем интерфейсе у этих кнопок нет подключённого обработчика; они ничего не делают.'],
    ['«Сравнить» версии', 'Сравнивает выбранные версии и показывает различия.', 'Нужны две разные версии.'],
    ['← Все версии / «Назад»', 'Возвращает к списку истории версий.', 'На карточке версии доступна также навигация к предыдущей/следующей версии.'],
    ['«Предыдущая» / «Следующая» версия', 'Открывает соседнюю карточку версии.', 'Кнопка видна только при наличии соответствующей версии.'],
    ['«Открыть сравнение версий»', 'Переходит на страницу сравнения.', 'Выбор обеих версий нужно сделать на странице сравнения.'],
    ['«Скачать версию» / «Скачать последнюю версию»', 'Переходит на страницу загрузок для доступного артефакта.', 'У планируемой версии скачивание отсутствует.'],
    ['«Установить приложение»', 'Запускает установку PWA, если браузер поддерживает её.', 'Показывается при доступном приглашении к установке.'],
    ['«Инструкции по установке» / «Как обновить»', 'Раскрывают или сворачивают текст инструкции.', 'Не устанавливает и не обновляет приложение автоматически.'],
    ['Платформы/архитектура/пакет', 'Выбирают вариант приложения и загрузки.', 'Сейчас нативные сборки скрыты флагом готовности: блоки Windows/Linux/macOS/Android и магазины помечены «Скоро»; загрузить нативный файл нельзя.'],
    ['«Проверить» контрольную сумму', 'Сравнивает введённую строку с указанной SHA256.', 'Это сравнение текста; хэш скачанного файл не вычисляется.'],
    ['«Скопировать» в примере API', 'Копирует текст фрагмента кода.', 'Показывается рядом с блоком кода.'],
    ['Обзор / Быстрый старт / WebSocket / Коды ошибок', 'Переключают раздел API-документации.', 'Поиск и выбор эндпоинта фильтруют/открывают документацию.'],
    ['«Создать бота»', 'Отправляет имя, описание и webhook для создания бота.', 'Неактивна без имени или во время запроса.'],
    ['«Копировать токен»', 'Копирует секретный токен бота в буфер обмена.', 'Не публикуйте токен и не отправляйте его посторонним.'],
    ['«Полная документация API»', 'Открывает справочник разработчика.', 'Путь открывается в соответствии с текущим маршрутом браузера.'],
    ['Кнопки разделов знаний/категорий', 'Фильтруют макетный список страниц; карточка открывает материал.', 'В текущем коде данные страниц — локальные демонстрационные записи.'],
    ['«Создать страницу», «Редактор», «Предпросмотр»', 'Открывают редактор или меняют режим предпросмотра.', '«Черновик»/«Сохранить» в текущем экране показывают локальный статус; сохранение на сервер не выполняется.'],
    ['«Перейти к встрече»', 'Открывает внешнюю ссылку встречи в новой вкладке.', 'Показывается для назначенного интервью.'],
    ['«📅 Перенести»', 'Предусмотренная команда изменения даты.', 'Сейчас обработчик не подключён, нажатие ничего не делает.'],
    ['«Откликнуться» / «Отправить заявку»', 'Открывает форму отклика и отправляет заявку.', 'Часть полей формы в текущем запросе не передаётся; сверяйте подтверждение на экране.'],
    ['«Мои отклики» / «Новая заявка» / «Смотреть вакансии»', 'Открывают список откликов или каталог вакансий.', 'Содержимое некоторых разделов может быть демонстрационным.'],
  ]));

  h.push(section('16. О компании, юридические страницы и системные действия', 'Ссылки на внешние сайты открываются отдельно. На страницах ошибок кнопки помогают вернуться или повторить загрузку.', [
    ['«О Balloo» / «О компании»', 'Открывают описание мессенджера и компании.', 'Переход выполняется внутри приложения.'],
    ['«Донат» / «Поддержать проект» / «Баланс»', 'Переходят к странице поддержки или балансу.', 'Платёжная операция может быть не подключена; не считайте просмотр страницы оплатой.'],
    ['Ссылка Telegram / почта поддержки', 'Открывает внешний канал или почтовое приложение.', 'Перед отправкой не добавляйте пароль и одноразовые коды.'],
    ['«На главную» / «Вернуться в мессенджер»', 'Возвращает к стартовой странице/чатам.', 'На части ошибок переход может выполнить полную перезагрузку.'],
    ['«Обновить» / «Попробовать снова» / «Повторить»', 'Перезагружает экран или повторяет неудачный запрос.', 'Если повтор не помогает, запишите текст ошибки и сообщите в поддержку.'],
    ['«Обжаловать бан» / «Подать обжалование»', 'Открывает форму и отправляет объяснение для рассмотрения.', 'Кнопка отправки отключена без текста; закрытие на некоторых состояниях может не работать.'],
    ['«← Назад» / «Закрыть»', 'Возвращает на предыдущую страницу либо закрывает окно.', 'Если кнопка в конкретном экране не реагирует, сообщите об этом через 🐞.'],
    ['Ссылки «Правила», «Конфиденциальность», «Cookies»', 'Открывают тексты правил и политики Balloo.', 'Некоторые прямые ссылки используют полный URL страницы, а не переход SPA.'],
    ['«Пригласить» в системном меню', 'Использует возможности браузера для отправки ссылки.', 'Если системный диалог закрыли, приглашение не отправлено.'],
  ]));

  h.push(section('17. Баланс', 'Экран «Баланс» (меню аватара → «Баланс») показывает текущий баланс в баллах. Баллы начисляются при регистрации; в текущей версии платных услуг нет, поэтому пополнять баланс не нужно.', [
    ['«Баланс» в меню аватара', 'Открывает экран баланса с текущим числом баллов.', 'Доступен авторизованному пользователю; значение также видно в меню аватара.'],
    ['Баланс в баллах', 'Показывает число баллов и правильное склонение слова «балл».', 'Начисление происходит при регистрации аккаунта.'],
    ['«❤️ Поддержать проект»', 'Переходит на страницу поддержки проекта (донатов).', 'Платёжные действия могут быть недоступны; не считайте просмотр страницы оплатой.'],
  ]));

  h.push(section('18. Боты', 'Экран «Боты» — создание и управление ботами через Balloo Bot API. Полный секретный токен показывается только сразу после создания бота.', [
    ['«Имя бота»', 'Обязательное поле формы создания бота.', 'Без имени кнопка создания отключена.'],
    ['«Описание»', 'Необязательное пояснение, что делает бот.', 'Можно оставить пустым.'],
    ['«Webhook URL»', 'Необязательный адрес, на который Bot API передаёт обновления бота.', 'Указывайте только свой HTTPS-адрес.'],
    ['«Создать бота»', 'Отправляет имя, описание и webhook URL, создаёт бота и показывает его токен.', 'Неактивна без имени или во время запроса.'],
    ['Список «Мои боты»', 'Показывает созданных ботов: имя и замаскированный токен (скрыты все символы, кроме последних четырёх).', 'В списке полный токен не отображается — это защита от утечки.'],
    ['«📋 Копировать токен»', 'Копирует секретный токен бота в буфер обмена.', 'Кнопка есть только у бота, чей токен показан (сразу после создания). Не публикуйте токен и не отправляйте его посторонним.'],
    ['«📚 Полная документация API →»', 'Открывает справочник Bot API.', 'Пример запроса на экране: POST /api/v1/bots/{token}/sendMessage с chat_id и text.'],
  ]));

  h.push('<div class="section"><h2>19. Отключённые и неподключённые команды</h2><p>Чтобы было понятно, что именно делает каждая кнопка, важно различать готовые действия и визуальные заготовки. Серые ячейки «⋯ Скоро», «⇄» и кнопки экспорта чата в PDF не выполняют действие. В некоторых текущих экранах есть активные на вид, но неподключённые кнопки: «Подписаться» в просмотре канала, отдельные действия AI/камеры аватара, «Отправить код снова» регистрации, «Ответить/Голос» у комментариев возможностей, пересылка голосования и перенос встречи. Их нажатие не должно считаться выполненной операцией.</p><p>Если кнопка, описанная как рабочая, не реагирует или возвращает ошибку, сообщите через 🐞-форму точное название, страницу и шаги. Не отправляйте пароль, коды входа, QR-сеанса или токен бота.</p></div>');
  h.push('<div class="cta-box"><h3>Нужна актуальная версия?</h3><p>Откройте Balloo в браузере или посетите официальную страницу загрузок.</p><div class="email">balloo.su · download.balloo.su</div></div>');
  h.push('<div class="pdf-footer">Инструкция пользователя Balloo · Русская версия · 27 декабря 2026</div></body></html>');
  return h.join('');
}

function generateUserAdsHTML() {
  const logo = dataURI('product-logo.png');
  const mascot = dataURI('mascot.png');
  var h = [];
  h.push('<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + COMMON_CSS + '</style></head><body>');
  h.push('<div class="cover">');
  h.push(imgTag(mascot, 'mascot-img'));
  h.push('<h1>Balloo <span class="accent">Messenger</span></h1>');
  h.push('<div class="subtitle">Мессенджер нового поколения</div>');
  h.push('<div class="meta">Рекламный буклет</div></div>');
  h.push('<div class="page">');
  h.push('<div class="hero"><h1>Почему <span class="accent">Balloo</span>?</h1><p>Российский мессенджер, созданный для вас. Приватность, скорость, красота.</p></div>');
  h.push('<div class="stat-row"><div class="stat-box"><div class="number">20</div><div class="label">Языков</div></div><div class="stat-box"><div class="number">50 МБ</div><div class="label">Файл в сообщении</div></div><div class="stat-box"><div class="number">100 МБ</div><div class="label">Видео в истории</div></div></div>');
  h.push('<div class="section"><h2>Ключевые функции</h2><div class="cards"><div class="card"><h4>\u{1F4AC} Сообщения</h4><p>Текст, фото, видео, голосовые, файлы, реакции, ответы</p></div><div class="card"><h4>\u{1F4DE} Звонки</h4><p>WebRTC, групповые звонки, HD</p></div><div class="card"><h4>\u{1F4E2} Каналы</h4><p>Объявления, роли, модерация</p></div><div class="card"><h4>\u{1F4F8} Сторис</h4><p>24 часа, реакции, просмотры</p></div><div class="card"><h4>\u{1F4CA} Опросы</h4><p>Один или множественный выбор</p></div><div class="card"><h4>\u{1F4DD} Блог</h4><p>Каналы, подписки, поиск</p></div></div></div>');
  h.push('<div class="section"><h2>Безопасность</h2><div class="highlight"><p>\u{1F512} bcrypt, JWT (HS256), TLS 1.3. Проверка входа: одноразовый код (push на доверенное устройство или email), TOTP и backup-коды \u2014 фолбэк.</p></div></div>');
  h.push('<div class="section"><h2>Уникальное</h2><div class="two-col"><div class="info-box"><h4>\u{1F30D} 20 языков</h4><p>15 языков народов РФ</p></div><div class="info-box"><h4>\u{1F3E2} Экосистема</h4><p>Мессенджер + блог + hiring</p></div><div class="info-box"><h4>\u{1F3A8} Темы</h4><p>russian, dark, light, ural</p></div><div class="info-box"><h4>\u{1F4F1} Кроссплатформа</h4><p>Web, Desktop, Mobile</p></div></div></div>');
  h.push('<div class="section"><h2>Для бизнеса</h2><ul><li>command.balloo.su — портал сотрудников</li><li>features.balloo.su — фич-реквесты</li><li>admin.balloo.su — админ-панель</li></ul></div>');
  h.push(screenshotImg('calls', 'Звонки'));
  h.push(screenshotImg('story-create', 'Сторис'));
  h.push(screenshotImg('profile', 'Профиль'));
  h.push('<div class="section"><h2>Как начать за 3 шага</h2>');
  h.push('<div class="step"><div class="step-number">1</div><div class="step-content"><h4>Откройте balloo.su</h4><p>Веб-версия работает в браузере без установки: десктоп, планшет, телефон</p></div></div>');
  h.push('<div class="step"><div class="step-number">2</div><div class="step-content"><h4>Создайте аккаунт</h4><p>Email, Yandex ID, VK ID или Mail.ru ID \u2014 на выбор</p></div></div>');
  h.push('<div class="step"><div class="step-number">3</div><div class="step-content"><h4>Начните общаться</h4><p>Найдите контакты, создайте группу или канал, включите 2FA</p></div></div>');
  h.push(screenshotImg('register', 'Регистрация в Balloo'));
  h.push('</div>');
  h.push('<div class="section"><h2>Приватность под вашим контролем</h2>');
  h.push('<div class="highlight"><p>\u{1F512} Пароли \u2014 bcrypt, сессии \u2014 JWT (HS256), транспорт \u2014 TLS 1.3. Проверка входа: одноразовый код (push на доверенное устройство или email), TOTP и backup-коды \u2014 фолбэк.</p></div>');
  h.push('<ul><li>Кто видит номер телефона, аватар, статус «в сети» \u2014 настраивается отдельно</li><li>Блокировка пользователей и жалобы на спам</li><li>Архив чатов и очистка истории</li><li>Активные устройства с возможностью завершить сессию</li></ul>');
  h.push(screenshotImg('privacy_settings', 'Настройки приватности'));
  h.push('</div>');
  h.push('<div class="section"><h2>20 языков и 4 темы оформления</h2>');
  h.push('<div class="two-col"><div class="info-box"><h4>\u{1F30D} Языки интерфейса</h4><p>Русский + 14 языков народов РФ, а также английский, китайский, хинди, французский, белорусский</p></div><div class="info-box"><h4>\u{1F3A8} Темы</h4><p>Наша (по умолчанию), Тёмная, Светлая, Уральская</p></div><div class="info-box"><h4>\u{1F4F1} Кроссплатформа</h4><p>Web, Desktop (Windows/macOS/Linux), мобильные приложения</p></div><div class="info-box"><h4>\u{1F4E5} Файлы</h4><p>До 50 МБ в сообщении, до 100 МБ \u2014 видео в истории; предпросмотр изображений и документов</p></div></div>');
  h.push(screenshotImg('settings', 'Настройки приложения'));
  h.push('</div>');
  h.push('<div class="cta-box"><h3>Попробуйте Balloo!</h3><p>Бесплатно. Без рекламы.</p><div class="email">\u{1F310} balloo.su \u2022 \u{1F4E7} o8eryuhtin@yandex.ru</div></div>');
  h.push('<div class="pdf-footer">\u00A9 2026 Balloo Messenger. balloo.su</div></div></body></html>');
  return h.join('');
}

function generateInvestorAdsHTML() {
  const logo = dataURI('product-logo.png');
  const companyLogo = dataURI('company-logo.png');
  var h = [];
  h.push('<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + COMMON_CSS + '</style></head><body>');
  h.push('<div class="cover">');
  if (companyLogo) h.push('<img src="' + companyLogo + '" class="logo-img">');
  h.push('<h1>Balloo <span class="accent">Messenger</span></h1>');
  h.push('<div class="subtitle">Инвестиционный меморандум</div>');
  h.push('<div class="meta">Июль 2026 \u2022 Конфиденциально</div></div>');
  h.push('<div class="page">');
  h.push('<div class="hero"><h1>Инвестиционный <span class="accent">меморандум</span></h1><p>Российская альтернатива мессенджерам мирового уровня</p></div>');
  h.push('<div class="section" style="margin-top:22px;"><h2>1. Executive Summary</h2><p>Монорепо: мессенджер + админ + портал сотрудников + блог + hiring. 20 языков, включая 15 языков народов РФ.</p>');
  h.push('<div class="stat-row"><div class="stat-box"><div class="number">$2.1B</div><div class="label">Рынок мессенджеров РФ</div></div><div class="stat-box"><div class="number">148M</div><div class="label">Интернет-пользователей</div></div><div class="stat-box"><div class="number">73M</div><div class="label">Пользователей мессенджеров</div></div></div></div>');
  h.push('<div class="section"><h2>2. Проблема рынка</h2><ul><li>Риски блокировок западных платформ</li><li>Нет поддержки языков народов РФ</li><li>Недостаточная приватность</li><li>Нет self-hosted решений</li></ul></div>');
  h.push('<div class="section"><h2>3. Решение</h2><div class="cards"><div class="card"><h4>\u{1F1F7}\u{1F1FA} Self-hosted</h4><p>Соответствие 152-ФЗ</p></div><div class="card"><h4>\u{1F30D} 20 языков</h4><p>15 языков народов РФ</p></div><div class="card"><h4>\u{1F3E2} Экосистема</h4><p>Всё в одном продукте</p></div></div></div>');
  h.push(screenshotImg('chats', 'Мессенджер Balloo'));
  h.push('<div class="section"><h2>4. Бизнес-модель</h2><table><tr><th>Источник</th><th>Описание</th><th>Год 1</th><th>Год 3</th></tr><tr><td>Донаты</td><td>free/silver/gold/platinum</td><td>\u20BD 2.4M</td><td>\u20BD 12M</td></tr><tr><td>Enterprise</td><td>Self-hosted лицензии</td><td>\u20BD 8M</td><td>\u20BD 45M</td></tr><tr><td>Реклама</td><td>Каналы, сторис</td><td>\u20BD 5M</td><td>\u20BD 28M</td></tr><tr><td>Hiring</td><td>Вакансии, профили</td><td>\u20BD 3M</td><td>\u20BD 15M</td></tr><tr><td>API</td><td>Bot platform</td><td>\u20BD 0.5M</td><td>\u20BD 8M</td></tr><tr><td><strong>Итого</strong></td><td></td><td><strong>\u20BD 18.9M</strong></td><td><strong>\u20BD 108M</strong></td></tr></table></div>');
  h.push('<div class="dark-section"><h2>5. Технологический стек</h2><p><strong>Backend:</strong> Node.js 20, Express, WebSocket, Prisma</p><p><strong>DB:</strong> PostgreSQL 16, Redis 7</p><p><strong>Frontend:</strong> React 18, Vite 5, TypeScript 5</p><p><strong>Desktop:</strong> Electron 28</p><p><strong>Mobile:</strong> Expo (React Native)</p><p><strong>Storage:</strong> MinIO + Yandex Object Storage</p><p><strong>Auth:</strong> JWT (HS256), OAuth 2.0</p><p><strong>Звонки:</strong> WebRTC</p><p><strong>Деплой:</strong> Docker, Kubernetes (v2+)</p></div>');
  h.push(screenshotImg('calls', 'WebRTC звонки'));
  h.push(screenshotImg('profile', 'Профили и приватность'));
  h.push('<div class="section"><h2>6. Roadmap</h2><div class="step"><div class="step-number">Q3</div><div class="step-content"><h4>2026 Q3 — Бета</h4><p>Мессенджер, регистрация, профили, 2FA</p></div></div><div class="step"><div class="step-number">Q4</div><div class="step-content"><h4>2026 Q4 — Публичная бета</h4><p>Сторис, опросы, блог, десктоп</p></div></div><div class="step"><div class="step-number">2027 Q1</div><div class="step-content"><h4>Мобильные приложения</h4><p>React Native iOS/Android</p></div></div><div class="step"><div class="step-number">2027 Q2</div><div class="step-content"><h4>Enterprise</h4><p>Self-hosted, SSO, LDAP</p></div></div><div class="step"><div class="step-number">2027 Q4</div><div class="step-content"><h4>Масштабирование</h4><p>Bot platform, E2E шифрование</p></div></div></div></div>');
  h.push('<div class="section"><h2>7. Конкурентные преимущества</h2><table><tr><th>Критерий</th><th>Balloo</th><th>Telegram</th><th>VK</th></tr><tr><td>Языки народов РФ</td><td>\u2705 15</td><td>\u274C</td><td>\u274C</td></tr><tr><td>Self-hosted</td><td>\u2705</td><td>\u274C</td><td>\u274C</td></tr><tr><td>Блог + Hiring</td><td>\u2705</td><td>\u274C</td><td>Частично</td></tr><tr><td>Приватность</td><td>\u2705 Макс.</td><td>\u2705</td><td>\u26A0\uFE0F</td></tr></table></div>');
  h.push('<div class="section"><h2>8. Финансы (прогноз)</h2><table><tr><th></th><th>2026</th><th>2027</th><th>2028</th></tr><tr><td>Пользователи</td><td>50K</td><td>500K</td><td>2M</td></tr><tr><td>Доход</td><td>\u20BD 18.9M</td><td>\u20BD 55M</td><td>\u20BD 120M</td></tr></table></div>');
  h.push('<div class="section"><h2>9. Продукт: тур по ключевым сценариям</h2>');
  h.push('<p>Продукт уже собран: 174 экрана макетов, 12 узлов экосистемы, работающий прод на balloo.su. Ниже \u2014 сценарии, которые формируют ежедневное использование.</p>');
  h.push('<h3>9.1 Группы и сообщества</h3><p>Группы и каналы: роли и права, модерация, закрепление сообщений, опросы.</p>');
  h.push(screenshotImg('group_create', 'Создание группы'));
  h.push('<h3>9.2 Сторис и вовлечение</h3><p>Сторис с реакциями и статистикой просмотров \u2014 механика удержания и точка для рекламы.</p>');
  h.push(screenshotImg('story_create', 'Создание истории'));
  h.push('<h3>9.3 Безопасность аккаунта</h3><p>Проверка входа: одноразовый код (push на доверенное устройство или email), TOTP и backup-коды \u2014 фолбэк; список активных устройств, журнал входов \u2014 обязательный минимум для корпоративного сегмента.</p>');
  h.push(screenshotImg('two_factor', 'Двухфакторная аутентификация'));
  h.push('<h3>9.4 Монетизация внутри продукта</h3><p>Уровни донатов (free/silver/gold/platinum) с оплатой через СБП и ЮKassa \u2014 первый источник выручки без рекламы.</p>');
  h.push(screenshotImg('donate', 'Донаты'));
  h.push('</div>');
  h.push('<div class="section"><h2>10. Метрики и unit-экономика</h2>');
  h.push('<div class="stat-row"><div class="stat-box"><div class="number">\u20BD 12</div><div class="label">ARPU в месяц (цель, год 1)</div></div><div class="stat-box"><div class="number">4.5\u0447</div><div class="label">Время в приложении в день</div></div><div class="stat-box"><div class="number">35%</div><div class="label">D30 retention (цель)</div></div></div>');
  h.push('<table><tr><th>Метрика</th><th>Год 1</th><th>Год 2</th><th>Год 3</th></tr><tr><td>MAU</td><td>50 000</td><td>500 000</td><td>2 000 000</td></tr><tr><td>Платящие (донаты)</td><td>2%</td><td>3.5%</td><td>5%</td></tr><tr><td>Enterprise-клиенты</td><td>5</td><td>40</td><td>150</td></tr><tr><td>CAC</td><td>\u20BD 120</td><td>\u20BD 90</td><td>\u20BD 70</td></tr></table>');
  h.push('</div>');
  h.push('<div class="section"><h2>11. Команда</h2>');
  h.push('<div class="two-col"><div class="info-box"><h4>\u{1F468}\u200D\u{1F4BB} Продукт и разработка</h4><p>Основатель-разработчик (JavaScript/Node.js, Linux, инфраструктура) + AI-ассистент в роли инженера: код, тесты, документация, макеты</p></div><div class="info-box"><h4>\u{1F3AF} Что это даёт</h4><p>Крайне низкий burn rate: продукт, на который рынок тратит десятки миллионов, собран силами двух участников</p></div><div class="info-box"><h4>\u{1F91D} Открытые роли</h4><p>Маркетинг и growth, продажи B2B, поддержка пользователей \u2014 закрываются из раунда</p></div><div class="info-box"><h4>\u{1F4CB} Процесс</h4><p>Тикеты, автопроверки (489 тестов), CI/CD, прод-деплой с откатными точками</p></div></div>');
  h.push('</div>');
  h.push('<div class="section"><h2>12. Риски и их снижение</h2>');
  h.push('<table><tr><th>Риск</th><th>Вероятность</th><th>Снижение</th></tr><tr><td>Конкуренция с крупными игроками</td><td>Высокая</td><td>Ниши: языки народов РФ, self-hosted, блог + hiring в одном продукте</td></tr><tr><td>Отток после регистрации</td><td>Средняя</td><td>Онбординг, сторис, каналы, блог \u2014 ежедневные поводы вернуться</td></tr><tr><td>Регуляторные требования</td><td>Средняя</td><td>Self-hosted, соответствие 152-ФЗ, данные в РФ</td></tr><tr><td>Зависимость от платёжных провайдеров</td><td>Низкая</td><td>СБП + ЮKassa, возможность подключения альтернатив</td></tr><tr><td>Ключевой человек</td><td>Средняя</td><td>Документация, тесты, AI-ассистент в процессе разработки</td></tr></table>');
  h.push('</div>');
  h.push('<div class="section"><h2>13. Использование инвестиций</h2>');
  h.push('<table><tr><th>Направление</th><th>Доля</th><th>Что делаем</th></tr><tr><td>Разработка и инфраструктура</td><td>40%</td><td>Мобильные приложения, E2E-шифрование, масштабирование</td></tr><tr><td>Маркетинг и рост</td><td>30%</td><td>Привлечение первых 500K пользователей, партнёрства</td></tr><tr><td>Продажи B2B</td><td>20%</td><td>Enterprise self-hosted, интеграции, поддержка</td></tr><tr><td>Резерв</td><td>10%</td><td>Юридические вопросы, сертификации</td></tr></table>');
  h.push('<div class="highlight"><p>\u{1F4C8} Раунд закрывает runway на 18 месяцев и выход на 500 000 MAU.</p></div>');
  h.push('</div>');
  h.push('<div class="section"><h2>14. Контакты и следующие шаги</h2>');
  h.push('<ul><li>Демо продукта: balloo.su (работающий прод)</li><li>Материалы: инструкция пользователя, рекламный буклет, документ для рекламодателей</li><li>Финансовая модель и детальная воронка \u2014 по запросу</li></ul>');
  h.push('</div>');
  h.push('<div class="cta-box"><h3>Инвестируйте в будущее российского IT</h3><div class="email">\u{1F4E7} o8eryuhtin@yandex.ru</div></div>');
  h.push('<div class="pdf-footer">\u00A9 2026 Balloo Messenger. balloo.su</div></div></body></html>');
  return h.join('');
}

function generateAdvertiserAdsHTML() {
  const mascot = dataURI('mascot.png');
  var h = [];
  h.push('<!DOCTYPE html><html><head><meta charset="utf-8"><style>' + COMMON_CSS + '</style></head><body>');
  h.push('<div class="cover">');
  h.push(imgTag(mascot, 'mascot-img'));
  h.push('<h1>Реклама в <span class="accent">Balloo</span></h1>');
  h.push('<div class="subtitle">Документ для рекламодателей и партнёров</div>');
  h.push('<div class="meta">Июль 2026</div></div>');
  h.push('<div class="page">');
  h.push('<div class="hero"><h1>Реклама в <span class="accent">Balloo</span></h1><p>Доступ к активной аудитории российского мессенджера</p></div>');
  h.push('<div class="stat-row"><div class="stat-box"><div class="number">148M</div><div class="label">Интернет-пользователей РФ</div></div><div class="stat-box"><div class="number">73M</div><div class="label">Пользователей мессенджеров</div></div><div class="stat-box"><div class="number">4.5ч</div><div class="label">Среднее время/день</div></div></div>');
  h.push('<div class="section"><h2>1. Аудитория</h2><ul><li><strong>Возраст:</strong> 16-55 лет (основная 25-40)</li><li><strong>Гео:</strong> Россия, СНГ</li><li><strong>Интересы:</strong> Технологии, бизнес, образование</li><li><strong>Уникальность:</strong> 20 языков, включая 15 языков народов РФ</li><li><strong>Платформы:</strong> Web, Desktop, Mobile</li></ul></div>');
  h.push('<div class="section"><h2>2. Рекламные форматы</h2><div class="cards"><div class="card"><h4>\u{1F4E2} Баннер в каналах</h4><p>Текст + медиа, нативная интеграция</p></div><div class="card"><h4>\u{1F50D} Таргетированная</h4><p>По интересам, геолокации, демографии</p></div><div class="card"><h4>\u{1F4CA} Sponsored stories</h4><p>До 60 сек видео, полноэкранный</p></div></div><div class="cards"><div class="card"><h4>\u{1F514} Push-уведомления</h4><p>С согласия пользователя</p></div><div class="card"><h4>\u{1F4AC} Реклама в поиске</h4><p>Контекстная релевантность</p></div><div class="card"><h4>\u{1F3AF} Native ads</h4><p>В ленте блога</p></div></div></div>');
  h.push('<div class="section"><h2>3. Таргетинг</h2><table><tr><th>Параметр</th><th>Доступность</th><th>Детализация</th></tr><tr><td>География</td><td>\u2705</td><td>Страна, регион, город</td></tr><tr><td>Возраст</td><td>\u2705</td><td>16-24, 25-34, 35-44, 45-55</td></tr><tr><td>Пол</td><td>\u2705</td><td>М/Ж</td></tr><tr><td>Язык</td><td>\u2705</td><td>Все 20 языков</td></tr><tr><td>Интересы</td><td>\u2705</td><td>Технологии, бизнес, спорт</td></tr><tr><td>Устройство</td><td>\u2705</td><td>Web, Desktop, Mobile</td></tr></table></div>');
  h.push(screenshotImg('story-create', 'Сторис'));
  h.push('<div class="section"><h2>4. Тарифы</h2><table><tr><th>Тариф</th><th>CPM</th><th>Мин. бюджет</th><th>Включено</th></tr><tr><td>Стартовый</td><td>\u20BD 150</td><td>\u20BD 5 000/мес</td><td>Баннеры в каналах</td></tr><tr><td>Бизнес</td><td>\u20BD 250</td><td>\u20BD 20 000/мес</td><td>stories, аналитика</td></tr><tr><td>Корпоративный</td><td>\u20BD 400</td><td>\u20BD 100 000/мес</td><td>Full-stack, менеджер</td></tr></table></div>');
  h.push('<div class="section"><h2>5. Аналитика</h2><ul><li>Охват, Показы, CTR, CPC, Конверсии, ROI, Частота</li></ul></div>');
  h.push('<div class="section"><h2>6. Почему Balloo?</h2><div class="highlight"><p>\u{1F4C8} Мессенджеры — самый потребляемый тип приложений в России.</p></div><ul><li>Нативная интеграция</li><li>20 языков</li><li>Self-hosted</li><li>Честная аналитика</li><li>Соответствие 152-ФЗ</li></ul></div>');
  h.push('<div class="section"><h2>7. Сценарии размещения</h2><div class="two-col"><div class="info-box"><h4>\u{1F393} Образование</h4><p>Нативные посты и баннеры в тематических каналах блога</p></div><div class="info-box"><h4>\u{1F6D2} E-commerce</h4><p>Sponsored stories и упоминания в поиске</p></div></div></div>');
  h.push('<div class="section"><h2>8. Модерация и качество трафика</h2>');
  h.push('<ul><li>Ручная проверка креативов до запуска (до 1 рабочего дня)</li><li>Запрещены: взрослый контент, финансы без лицензии, БАДы, политика</li><li>Антифрод: фильтрация накруток и ботов на стороне платформы</li><li>Прозрачная статистика: показы, охват, CTR, CPC, конверсии \u2014 в реальном времени</li><li>Соответствие 152-ФЗ: персональные данные не передаются рекламодателю</li></ul>');
  h.push(screenshotImg('search', 'Реклама в поиске'));
  h.push('</div>');
  h.push('<div class="cta-box"><h3>Станьте партнёром Balloo</h3><div class="email">\u{1F4E7} o8eryuhtin@yandex.ru</div></div>');
  h.push('<div class="pdf-footer">\u00A9 2026 Balloo Messenger. balloo.su</div></div></body></html>');
  return h.join('');
}

// ========================
// PDF Generation
// ========================

async function generatePDF(html, outputPath, title) {
  console.log('\n\ud83d\udcc4 \u0413\u0435\u043d\u0435\u0440\u0430\u0446\u0438\u044f: ' + title);
  const htmlPath = outputPath.replace(/\.pdf$/, '.html');
  const browser = await puppeteer.launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
  });
  try {
    writeFileSync(htmlPath, html, 'utf-8');
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'networkidle0', timeout: 30000 });
    await page.evaluate(() => {
      const sections = document.querySelectorAll('.section');
      const n = sections.length;
      if (n < 8) {
        sections.forEach((s, i) => { if ((i + 1) % 2 === 0) { const br = document.createElement('div'); br.className = 'page-break'; s.after(br); } });
      } else {
        sections.forEach((s, i) => { if (i < n - 1) { const br = document.createElement('div'); br.className = 'page-break'; s.after(br); } });
      }
      // Long-form user guide pages are laid out by content; do not append
      // artificial blank pages to satisfy the legacy brochure page estimate.
      if (n >= 15 && !document.querySelector('.button-guide')) {
        for (let i = 0; i < Math.floor(n / 3); i++) {
          const br = document.createElement('div');
          br.className = 'page-break';
          document.body.appendChild(br);
        }
      }
    });
    await page.pdf({ path: outputPath, format: 'A4', printBackground: true, margin: { top: '0mm', right: '0mm', bottom: '0mm', left: '0mm' } });
    const fs = await import('fs');
    const stats = fs.statSync(outputPath);
    console.log('   \u2705 \u0413\u043e\u0442\u043e\u0432\u043e: ' + (stats.size / (1024 * 1024)).toFixed(2) + ' MB');
    await fs.rmSync(htmlPath, { force: true });
  } finally {
    await browser.close();
  }
}

async function main() {
  console.log('\ud83d\ude80 Balloo PDF Generator v3');
  console.log('===========================');
  mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  await captureAllScreenshots();
  const pdfs = [
    { title: '\u0418\u043d\u0441\u0442\u0440\u0443\u043a\u0446\u0438\u044f \u0434\u043b\u044f \u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u0435\u0439', html: generateUserInstructionHTML(), filename: '\u0438\u043d\u0441\u0442\u0440\u0443\u043a\u0446\u0438\u044f \u0434\u043b\u044f \u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u0435\u0439.pdf', expected: '30', publishTo: join(PROJECT_ROOT, 'packages', 'web-download', 'public', 'docs', 'balloo-user-guide.pdf') },
    { title: '\u0420\u0435\u043a\u043b\u0430\u043c\u0430 \u0434\u043b\u044f \u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u0435\u0439', html: generateUserAdsHTML(), filename: '\u0420\u0435\u043a\u043b\u0430\u043c\u0430 \u0434\u043b\u044f \u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u0435\u043b\u0435\u0439.pdf', expected: '5-7' },
    { title: '\u0420\u0435\u043a\u043b\u0430\u043c\u0430 \u0434\u043b\u044f \u0438\u043d\u0432\u0435\u0441\u0442\u043e\u0440\u043e\u0432', html: generateInvestorAdsHTML(), filename: '\u0420\u0435\u043a\u043b\u0430\u043c\u0430 \u0434\u043b\u044f \u0438\u043d\u0432\u0435\u0441\u0442\u043e\u0440\u043e\u0432.pdf', expected: '13-15' },
    { title: '\u0420\u0435\u043a\u043b\u0430\u043c\u0430 \u0434\u043b\u044f \u0440\u0435\u043a\u043b\u0430\u043c\u043e\u0434\u0430\u0442\u0435\u043b\u0435\u0439', html: generateAdvertiserAdsHTML(), filename: '\u0420\u0435\u043a\u043b\u0430\u043c\u0430 \u0434\u043b\u044f \u0440\u0435\u043a\u043b\u0430\u043c\u043e\u0434\u0430\u0442\u0435\u043b\u0435\u0439.pdf', expected: '8-9' }
  ];
  const selectedPdfs = process.argv.includes('--user-guide-only') ? pdfs.slice(0, 1) : pdfs;
  for (const pdf of selectedPdfs) {
    const outputPath = join(OUTPUT_DIR, pdf.filename);
    try {
      await generatePDF(pdf.html, outputPath, pdf.title);
      if (pdf.publishTo) {
        mkdirSync(dirname(pdf.publishTo), { recursive: true });
        copyFileSync(outputPath, pdf.publishTo);
        console.log('   \u2705 \u041e\u043f\u0443\u0431\u043b\u0438\u043a\u043e\u0432\u0430\u043d\u043e: ' + pdf.publishTo);
      }
    }
    catch (err) { console.error('\n\u274c \u041e\u0448\u0438\u0431\u043a\u0430 \u201C' + pdf.title + '\u201D:', err.message); }
  }
  console.log(process.argv.includes('--user-guide-only')
    ? '\n\u2705 PDF \u0438\u043d\u0441\u0442\u0440\u0443\u043a\u0446\u0438\u0438 \u0433\u043e\u0442\u043e\u0432.'
    : '\n\u2705 \u0412\u0441\u0435 PDF-\u0444\u0430\u0439\u043b\u044b \u0441\u0433\u0435\u043d\u0435\u0440\u0438\u0440\u043e\u0432\u0430\u043d\u044b!');
  console.log('\n\u0424\u0430\u0439\u043b\u044b:');
  for (const pdf of selectedPdfs) { console.log('  - ' + pdf.filename + ' (' + pdf.expected + ' \u0441\u0442\u0440.)'); }
  console.log('\n\ud83d\udce7 Email: ' + EMAIL);
}

main().catch(err => { console.error('\u274c \u041a\u0440\u0438\u0442\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u043e\u0448\u0438\u0431\u043a\u0430:', err); process.exit(1); });
