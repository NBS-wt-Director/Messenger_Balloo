// App.tsx - root component
import { useEffect } from 'react';
import { RouterProvider } from 'react-router-dom';
import { router } from '@/router';
import { ThemeProvider, I18nProvider, AuthProvider, PresenceProvider } from '@/components/providers';
import { CookieBanner } from '@/components/ui/CookieBanner';
import { IncomingCallOverlay } from '@/components/call/IncomingCallOverlay';
import { IncomingGroupCallOverlay } from '@/components/call/IncomingGroupCallOverlay';
import { PwaStartupGate } from '@/components/PwaStartupGate';
import { PermissionRequestModal } from '@/components/PermissionRequestModal';
import { hasAnalyticsConsent } from '@/utils/cookieUtils';
import { initYandexMetrika } from '@/utils/yandex-metrika';
import { useAppBadge } from '@/hooks/useAppBadge';

function App() {
  // Тик. 1797663660 (H-6): бейдж непрочитанных на иконке PWA.
  useAppBadge();

  useEffect(() => {
    // Consent-based загрузка Метрики: если согласие уже дано ранее
    // (cookie `balloo-cookie-consent` = accepted) — инициализируем сразу.
    // Иначе Метрика подключится из CookieBanner по кнопке «Принять все».
    if (hasAnalyticsConsent()) {
      initYandexMetrika();
    }
  }, []);

  return (
    <ThemeProvider>
      <I18nProvider>
        <AuthProvider>
          <PresenceProvider>
            <RouterProvider router={router} />
            <CookieBanner />
            {/* Тик. 1797603503: экран входящего звонка поверх любого роута */}
            <IncomingCallOverlay />
            {/* Тик. 1797603508: приглашение в групповой звонок поверх роутов */}
            <IncomingGroupCallOverlay />
            {/* Тик. 1798105300: права при запуске + предложение установки PWA */}
            <PwaStartupGate />
            {/* Тик. 1798208484: форма прав, которую вызывает функция при нехватке права */}
            <PermissionRequestModal />
          </PresenceProvider>
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
