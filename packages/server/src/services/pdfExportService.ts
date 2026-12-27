// Тик. 1798026591 (23.12.2026), решение владельца 32.2:
// PDF-экспорт чата через puppeteer (рендер HTML-экспорта в PDF).
//
// Браузер запускается лениво и переиспользуется между запросами.
// На проде Chromium ставится системным пакетом (Dockerfile.server) и
// подключается через PUPPETEER_EXECUTABLE_PATH; локально puppeteer берёт
// свой скачанный Chrome.
import type { Browser } from 'puppeteer';

let browserPromise: Promise<Browser> | null = null;

const LAUNCH_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
];

const getBrowser = async (): Promise<Browser> => {
  if (!browserPromise) {
    const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH || undefined;
    browserPromise = import('puppeteer')
      .then((puppeteer) =>
        puppeteer.launch({
          // 'shell' = chrome-headless-shell (локально скачан; на проде
          // executablePath указывает на системный chromium).
          headless: 'shell',
          args: LAUNCH_ARGS,
          ...(executablePath ? { executablePath } : {}),
        })
      )
      .catch((error) => {
        // Не кэшируем неудачный запуск: следующий запрос попробует снова.
        browserPromise = null;
        throw error;
      });
  }
  return browserPromise;
};

/** Рендерит HTML-документ в PDF (A4, фон печатается). */
export const renderHtmlToPdf = async (html: string): Promise<Buffer> => {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'load', timeout: 20000 });
    const pdf = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '12mm', bottom: '12mm', left: '10mm', right: '10mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await page.close();
  }
};

/**
 * Тик. 1798401127 (вопросы 27–29): PNG-снимок того же HTML-рендера, что и PDF
 * (page.screenshot вместо page.pdf). Полная высота документа, retina-плотность.
 */
export const renderHtmlToPng = async (html: string): Promise<Buffer> => {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: 900, height: 1200, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: 'load', timeout: 20000 });
    const png = await page.screenshot({ type: 'png', fullPage: true });
    return Buffer.from(png);
  } finally {
    await page.close();
  }
};

/** Закрывает общий браузер (используется в тестах/при остановке сервера). */
export const closePdfBrowser = async (): Promise<void> => {
  if (!browserPromise) return;
  const pending = browserPromise;
  browserPromise = null;
  try {
    const browser = await pending;
    await browser.close();
  } catch {
    // браузер не запустился — закрывать нечего
  }
};
