// Router — React Router v6
// Protected routes, lazy loading, error boundaries
// P24 (2026-09-18): реальный auth-гвард — гость не попадает в /chat и другие
// защищённые маршруты; авторизованный не видит /login и /register.

import { createHashRouter, Navigate } from 'react-router-dom';
import { Suspense, lazy, useEffect, useState } from 'react';
import { ErrorBoundary } from '@/components/providers/ErrorBoundary';
import { PageChrome } from '@/components/chrome/PageChrome';
import { PrivacyScreen } from '@/screens/legal/PrivacyScreen';
import { RulesScreen } from '@/screens/legal/RulesScreen';
import { CookiesScreen } from '@/screens/legal/CookiesScreen';
import { AboutBallooScreen } from '@/screens/about/AboutBallooScreen';
import { AboutCompanyScreen } from '@/screens/about/AboutCompanyScreen';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/services/api';

// Lazy-loaded screen components
// Landing pages — тикет 1792472959-02: '/' гостя → OnboardingScreen (LandingScreen не используется)
const LoginScreen = lazy(() => import('@/screens/auth/LoginScreen'));
const RegisterScreen = lazy(() => import('@/screens/auth/RegisterScreen'));
const TwoFactorScreen = lazy(() => import('@/screens/auth/TwoFactorScreen'));
const ResetPasswordScreen = lazy(() => import('@/screens/auth/ResetPasswordScreen'));
const OnboardingScreen = lazy(() => import('@/screens/onboarding/OnboardingScreen'));
const ActiveCallScreen = lazy(() => import('@/screens/active-call/ActiveCallScreen'));
const GroupCallScreen = lazy(() => import('@/screens/group-call/GroupCallScreen'));
const VoiceChannelsScreen = lazy(() => import('@/screens/voice/VoiceChannelsScreen'));
const InvitesScreen = lazy(() => import('@/screens/invites/InvitesScreen'));
const JoinInviteScreen = lazy(() => import('@/screens/invites/JoinInviteScreen'));
const BotsScreen = lazy(() => import('@/screens/bots/BotsScreen'));
const MyDevicesScreen = lazy(() => import('@/screens/my-devices/MyDevicesScreen'));
const ChatAttachmentsScreen = lazy(() => import('@/screens/chat-attachments/ChatAttachmentsScreen'));
const ReportMessageScreen = lazy(() => import('@/screens/report-message/ReportMessageScreen'));
const MyDonatesScreen = lazy(() => import('@/screens/my-donates/MyDonatesScreen'));
const MessageEditorScreen = lazy(() => import('@/screens/message-editor/MessageEditorScreen'));
const AddDeviceScreen = lazy(() => import('@/screens/auth/AddDeviceScreen'));
const PairScanScreen = lazy(() => import('@/screens/auth/PairScanScreen'));
const MainLayout = lazy(() => import('@/layouts/MainLayout'));
const ChatViewScreen = lazy(() => import('@/screens/chat/ChatViewScreen'));
const ArchiveScreen = lazy(() => import('@/screens/chat/ArchiveScreen'));
const AccountsScreen = lazy(() => import('@/screens/profile/AccountsScreen'));
const ProfileScreen = lazy(() => import('@/screens/profile/ProfileScreen'));
const PublicProfileScreen = lazy(() => import('@/screens/profile/PublicProfileScreen'));
const ContactsScreen = lazy(() => import('@/screens/contacts/ContactsScreen'));
const ContactGroupsScreen = lazy(() => import('@/screens/contacts/ContactGroupsScreen'));
const SettingsScreen = lazy(() => import('@/screens/settings/SettingsScreen'));
const NotificationSettingsScreen = lazy(() => import('@/screens/settings/NotificationSettingsScreen'));
const PrivacySettingsScreen = lazy(() => import('@/screens/settings/PrivacySettingsScreen'));
const BlockedUsersScreen = lazy(() => import('@/screens/settings/BlockedUsersScreen'));
const SearchScreen = lazy(() => import('@/screens/search/SearchScreen'));
const SupportScreen = lazy(() => import('@/screens/support/SupportScreen').then((m) => ({ default: m.SupportScreen })));
const CreateGroupScreen = lazy(() => import('@/screens/groups/CreateGroupScreen'));
const GroupSettingsScreen = lazy(() => import('@/screens/groups/GroupSettingsScreen'));
const CreateChannelScreen = lazy(() => import('@/screens/channels/CreateChannelScreen'));
const ChannelViewScreen = lazy(() => import('@/screens/channels/ChannelViewScreen'));
const ChannelSettingsScreen = lazy(() => import('@/screens/channels/ChannelSettingsScreen'));
const StoriesScreen = lazy(() => import('@/screens/stories/StoriesScreen'));
const StoryCreateScreen = lazy(() => import('@/screens/stories/StoryCreateScreen'));
// Тик. 1797139687: просмотрщик кадров в отдельном подокне (десктоп).
const StoryViewerWindow = lazy(() => import('@/screens/stories/StoryViewerWindow'));
const PollScreen = lazy(() => import('@/screens/polls/PollScreen'));
// Knowledge — выведено из MVP1 (тик. 1798490806, вопрос 21а): вызовы убраны,
// экраны остаются в screens/knowledge/ (портал command.balloo.su — вне MVP1).
// const KnowledgeScreen = lazy(() => import('@/screens/knowledge/KnowledgeScreen').then((m) => ({ default: m.KnowledgeScreen })));
// const KnowledgePageScreen = lazy(() => import('@/screens/knowledge/KnowledgePageScreen').then((m) => ({ default: m.KnowledgePageScreen })));
// const EditPageScreen = lazy(() => import('@/screens/knowledge/EditPageScreen').then((m) => ({ default: m.EditPageScreen })));
const NotFoundScreen = lazy(() => import('@/screens/shared/NotFoundScreen'));
// Тик. 1797603571: маршруты /403 и /500 — экраны уже существовали компонентами.
const ForbiddenPage = lazy(() => import('@/pages/ForbiddenPage'));
const ServerErrorPage = lazy(() => import('@/pages/ServerErrorPage'));
const ComingSoonScreen = lazy(() => import('@/screens/shared/ComingSoonScreen'));
const Error503Screen = lazy(() => import('@/screens/shared/Error503Screen'));
const OfflineAuthedScreen = lazy(() => import('@/screens/shared/OfflineAuthedScreen'));
const OfflineGuestScreen = lazy(() => import('@/screens/shared/OfflineGuestScreen'));
const Error555Screen = lazy(() => import('@/screens/shared/Error555Screen'));
const BanAppealScreen = lazy(() => import('@/screens/shared/BanAppealScreen'));

// Admin screens — вынесены в packages/web-admin (тикет 1792395490-05)

// Landing pages
const ForKassaScreen = lazy(() => import('@/screens/landing/ForKassaScreen').then((m) => ({ default: m.ForKassaScreen })));
const DonateScreen = lazy(() => import('@/screens/donate/DonateScreen').then((m) => ({ default: m.DonateScreen })));

// Hiring screens
// тик. 1798401122: маршруты /hiring/* скрыты до переноса на command.balloo.su
// (экраны на DEMO-моках с выдуманными зарплатами; вопрос 35 → «б»)
// const VacanciesScreen = lazy(() => import('@/screens/hiring/VacanciesScreen'));
// const VacancyScreen = lazy(() => import('@/screens/hiring/VacancyScreen'));
// const ApplicationScreen = lazy(() => import('@/screens/hiring/ApplicationScreen'));
// const MyApplicationsScreen = lazy(() => import('@/screens/hiring/MyApplicationsScreen'));
// const InterviewScreen = lazy(() => import('@/screens/hiring/InterviewScreen'));

// Features screens — тикет №55. Выведено из MVP1 (тик. 1798490806, вопрос 21а):
// вызовы убраны, экраны остаются в screens/features/ (витрина features.balloo.su).
// const FeaturesListScreen = lazy(() => import('@/screens/features/FeaturesListScreen').then((m) => ({ default: m.FeaturesListScreen })));
// const FeatureCreateScreen = lazy(() => import('@/screens/features/FeatureCreateScreen').then((m) => ({ default: m.FeatureCreateScreen })));
// const FeatureDetailScreen = lazy(() => import('@/screens/features/FeatureDetailScreen').then((m) => ({ default: m.FeatureDetailScreen })));

// History screens — тикет №56
const HistoryScreen = lazy(() => import('@/screens/history/HistoryScreen').then((m) => ({ default: m.HistoryScreen })));
const VersionDetailScreen = lazy(() => import('@/screens/history/VersionDetailScreen').then((m) => ({ default: m.VersionDetailScreen })));
const CompareScreen = lazy(() => import('@/screens/history/CompareScreen').then((m) => ({ default: m.CompareScreen })));

// Download screens — тикет №57
const DownloadScreen = lazy(() => import('@/screens/download/DownloadScreen').then((m) => ({ default: m.DownloadScreen })));
const DownloadProgressScreen = lazy(() => import('@/screens/download/DownloadProgressScreen').then((m) => ({ default: m.DownloadProgressScreen })));

// Docs screens — тикет №58. Выведено из MVP1 (тик. 1798490806, вопрос 21а):
// вызовы убраны, экран остаётся в screens/docs/ (docs.balloo.su — вне MVP1).
// const DocsScreen = lazy(() => import('@/screens/docs/DocsScreen').then((m) => ({ default: m.DocsScreen })));

// Specifity screens — тикет №59. Выведено из MVP1 (тик. 1798490806, вопрос 21а).
// const SpecifityScreen = lazy(() => import('@/screens/specifity/SpecifityScreen').then((m) => ({ default: m.SpecifityScreen })));

// Calls — тикет 1792137287
const CallsScreen = lazy(() => import('@/screens/calls/CallsScreen'));
// Баланс баллов — тикет 1795686329
const BalanceScreen = lazy(() =>
  import('@/screens/balance/BalanceScreen').then((m) => ({ default: m.BalanceScreen }))
);
// Blog Landing (узел 11) выведен из MVP1 — тик. 1795094088 (решение владельца
// 19.11.2026): экраны остаются в screens/blog-landing/, вызовов из роутера нет.

// Loading fallback
function LoadingFallback() {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
      }}
    >
      <div className="spinner" />
    </div>
  );
}

// Protected route wrapper (P24): гость → /login.
// 1. user есть в store (persist) → пропускаем сразу.
// 2. user нет, но есть httpOnly-cookie (например, после OAuth-callback) →
//    пробуем getMe(): успех → пропускаем, 401/ошибка → редирект на /login.
// Экспортируется для юнит-тестов гварда (тикет №61).
export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const setUser = useAuthStore((s) => s.setUser);
  const [checking, setChecking] = useState(!user && !isAuthenticated);

  useEffect(() => {
    if (user || isAuthenticated) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const me = await api.getMe();
        if (!cancelled) {
          if (me) setUser(me);
          setChecking(false);
        }
      } catch {
        // Нет валидной сессии (cookie отсутствует/истёк) → на /login
        if (!cancelled) {
          setUser(null);
          setChecking(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, isAuthenticated, setUser]);

  if (checking) return <LoadingFallback />;
  if (!user && !isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

// Guest route (P24): авторизованный → /chat (не показываем login/register)
// Экспортируется для юнит-тестов гварда (тикет №61).
export function GuestRoute({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  if (user || isAuthenticated) {
    return <Navigate to="/chat" replace />;
  }
  return <>{children}</>;
}

export const router = createHashRouter([
  // --- Public routes ---
  {
    path: '/',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          {/* §17.1 (тикет 1792472959-02): гость открывает '/' → онбординг.
              Раньше здесь был <LandingScreen/>, теперь — OnboardingScreen
              (правило владельца: гость не видит лендинг, он видит онбординг). */}
          <GuestRoute>
            <OnboardingScreen />
          </GuestRoute>
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- About pages (public, no auth required)
  {
    path: '/about-balloo',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <AboutBallooScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/about-company',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <AboutCompanyScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/for_kassa',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ForKassaScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/donat',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <DonateScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- Публичная страница приглашения по ссылке (тик. 1795270823) ---
  {
    path: '/join/:code',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <JoinInviteScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- Support (доступен всем, тик. 1795497139-support-access-faq) ---
  {
    path: '/support',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <SupportScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- Legal pages (public, indexable, no auth required) ---
  {
    path: '/privacy',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <PrivacyScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/rules',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <RulesScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/cookies',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <CookiesScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- About pages (public, no auth required)
  {
    path: '/about-balloo',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <AboutBallooScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/about-company',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <AboutCompanyScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  {
    path: '/login',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <GuestRoute>
            <LoginScreen />
          </GuestRoute>
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/register',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <GuestRoute>
            <RegisterScreen />
          </GuestRoute>
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/two-factor',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <TwoFactorScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/reset-password',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ResetPasswordScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/onboarding',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <OnboardingScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/active-call',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ActiveCallScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    // Групповой звонок (тик. 1797603508) — экран сигнализации, вне layout.
    path: '/group-call',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <GroupCallScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/invites',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <InvitesScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/bots',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <BotsScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/my-devices',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <MyDevicesScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/add-device',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <AddDeviceScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // Подтверждение входа по QR с авторизованного устройства (тик. 1795101592)
  {
    path: '/pair-scan',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <PairScanScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  {
    path: '/chats/:chatId/attachments',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ChatAttachmentsScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/messages/:messageId/report',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ReportMessageScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/my-donates',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <MyDonatesScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/messages/:messageId/edit',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <MessageEditorScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // Истории — публичная страница (концепция 13.12.2026, РЕШЕНИЯ_ВЛАДЕЛЬЦА §29,
  // тикет DBG___-stories-koncepciya-kadry): «страница истории/историй — не
  // требует авторизации — общедоступная». Создание — по-прежнему под
  // ProtectedRoute (stories/create ниже).
  //
  // Тик. DBG___-web-chrome-scroll-regress: экран вне MainLayout оставался без
  // шапки, подвала и левой панели, а `.stories-screen` (flex:1; overflow-y:auto)
  // без flex-родителя терял прокрутку. Теперь — в общем каркасе PageChrome.
  {
    path: '/stories',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <PageChrome title="Истории">
            <StoriesScreen />
          </PageChrome>
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // Тик. 1797139687 (подзадача 4): просмотрщик кадров в ОТДЕЛЬНОМ подокне.
  // Публичный (гость видит): подокно открывается через window.open с
  // `#/story-view?story=<id>`; каркас PageChrome здесь не нужен — подокно
  // целиком occupied просмотрщиком.
  {
    path: '/story-view',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <StoryViewerWindow />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- Protected routes (main app) ---
  {
    path: '/',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        </Suspense>
      </ErrorBoundary>
    ),
    children: [
      // P38-0: здесь больше нет { index: true → /chat } — он затенял публичный
      // лендинг на '/' (см. комментарий у публичного маршрута '/').
      {
        path: 'chat',
        element: <ChatViewScreen />,
      },
      {
        path: 'chat/:chatId',
        element: <ChatViewScreen />,
      },
      {
        path: 'archive',
        element: <ArchiveScreen />,
      },
      {
        path: 'profile',
        element: <ProfileScreen />,
      },
      {
        path: 'accounts',
        element: <AccountsScreen />,
      },
      {
        path: 'profile/:username',
        element: <PublicProfileScreen />,
      },
      {
        path: 'contacts',
        element: <ContactsScreen />,
      },
      {
        path: 'contact-groups',
        element: <ContactGroupsScreen />,
      },
      // --- Settings ---
      {
        path: 'settings',
        element: <SettingsScreen />,
      },
      {
        path: 'settings/notifications',
        element: <NotificationSettingsScreen />,
      },
      {
        path: 'settings/privacy',
        element: <PrivacySettingsScreen />,
      },
      {
        path: 'settings/blocked',
        element: <BlockedUsersScreen />,
      },
      {
        path: 'search',
        element: <SearchScreen />,
      },
      {
        path: 'group/create',
        element: <CreateGroupScreen />,
      },
      {
        path: 'group/:chatId/settings',
        element: <GroupSettingsScreen />,
      },
      {
        // Голосовые каналы группы (тик. 1798055407).
        path: 'group/:chatId/voice',
        element: <VoiceChannelsScreen />,
      },
      {
        path: 'channel/create',
        element: <CreateChannelScreen />,
      },
      {
        path: 'channel/:chatId',
        element: <ChannelViewScreen />,
      },
      {
        path: 'channel/:chatId/settings',
        element: <ChannelSettingsScreen />,
      },
      // Stories — список/просмотр вынесен в публичную зону выше
      // (концепция 13.12.2026: страница общедоступная). Создание — здесь.
      {
        path: 'stories/create',
        element: <StoryCreateScreen />,
      },
      // Polls
      {
        path: 'polls',
        element: <PollScreen />,
      },
      {
        path: 'polls/:pollId',
        element: <PollScreen />,
      },
      {
        path: 'chat/:chatId/poll',
        element: <PollScreen />,
      },
      // Calls — тикет 1792137287
      {
        path: 'calls',
        element: <CallsScreen />,
      },
      // Баланс баллов — тикет 1795686329 (только авторизованным)
      {
        path: 'balance',
        element: <BalanceScreen />,
      },
      // Blog (internal) — moved to blog-landing (public, тикет №60)
      // Knowledge — выведено из MVP1 (тик. 1798490806, вопрос 21а): маршруты
      // убраны, экраны остаются в screens/knowledge/.
      // {
      //   path: 'knowledge',
      //   element: <KnowledgeScreen />,
      // },
      // {
      //   path: 'knowledge/page/:pageId',
      //   element: <KnowledgePageScreen />,
      // },
      // {
      //   path: 'knowledge/create',
      //   element: <EditPageScreen />,
      // },
      // {
      //   path: 'knowledge/edit/:pageId',
      //   element: <EditPageScreen />,
      // },
      // --- Hiring ---
      // тик. 1798401122: скрыто до переноса на command.balloo.su (вопрос 35 → «б»)
      // {
      //   path: 'hiring/vacancies',
      //   element: <VacanciesScreen />,
      // },
      // {
      //   path: 'hiring/vacancy/:id',
      //   element: <VacancyScreen />,
      // },
      // {
      //   path: 'hiring/apply/:id',
      //   element: <ApplicationScreen />,
      // },
      // {
      //   path: 'hiring/applications',
      //   element: <MyApplicationsScreen />,
      // },
      // {
      //   path: 'hiring/application/:id',
      //   element: <InterviewScreen />,
      // },
      // {
      //   path: 'hiring/why-us',
      //   element: <VacanciesScreen />,
      // },
    ],
  },

  // --- Features (узел 04) — тикет №55. Выведено из MVP1 (тик. 1798490806,
  // вопрос 21а): маршруты убраны, экраны остаются в screens/features/
  // (витрина features.balloo.su). Несуществующий /features уходит в 404-splat.
  // {
  //   path: '/features',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <FeaturesListScreen />
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },
  // {
  //   path: '/features/create',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <PageChrome title="Новый фич-реквест">
  //           <FeatureCreateScreen />
  //         </PageChrome>
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },
  // {
  //   path: '/features/:id',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <PageChrome title="Фич-реквест">
  //           <FeatureDetailScreen />
  //         </PageChrome>
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },
  // --- History (узел 05) — тикет №56 ---
  {
    path: '/history',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <HistoryScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/history/version/:id',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <PageChrome title="Версия">
            <VersionDetailScreen />
          </PageChrome>
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/history/compare',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <PageChrome title="Сравнение версий">
            <CompareScreen />
          </PageChrome>
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/download',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <DownloadScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/download/progress',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <PageChrome title="Загрузка">
            <DownloadProgressScreen />
          </PageChrome>
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/download/desktop/:platform',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <DownloadScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/download/:platform',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <DownloadScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- Docs (узел 07) — тикет №58. Выведено из MVP1 (тик. 1798490806,
  // вопрос 21а): маршруты /doc и /docs убраны, экран остаётся в screens/docs/
  // (docs.balloo.su — вне MVP1). Тик. 1797603541 P-3 (/doc алиас) снят вместе
  // с маршрутами. Несуществующий /docs уходит в 404-splat.
  // {
  //   path: '/doc',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <DocsScreen />
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },
  // {
  //   path: '/docs',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <DocsScreen />
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },
  // {
  //   path: '/doc/endpoint/:path',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <DocsScreen />
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },
  // {
  //   path: '/doc/ws',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <DocsScreen />
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },

  // --- Specifity (узел 10) — тикет №59. Выведено из MVP1 (тик. 1798490806,
  // вопрос 21а): маршруты /spec убраны, экран остаётся в screens/specifity/.
  // {
  //   path: '/spec',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <SpecifityScreen />
  //       </Suspense>
 //     </ErrorBoundary>
  //   ),
  // },
  // {
  //   path: '/spec/:nodeId/:screenId',
  //   element: (
  //     <ErrorBoundary>
  //       <Suspense fallback={<LoadingFallback />}>
  //         <SpecifityScreen />
  //       </Suspense>
  //     </ErrorBoundary>
  //   ),
  // },

  // --- Blog Landing (узел 11) выведен из MVP1 — тик. 1795094088 ---
  // Маршруты /blog* удалены по решению владельца 19.11.2026; код экранов
  // остаётся в screens/blog-landing/. Несуществующий /blog уходит в 404-splat ниже.

  // --- Shared error pages (public, no auth required) ---
  {
    path: '/503',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <Error503Screen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/offline',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <OfflineAuthedScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/offline-guest',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <OfflineGuestScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/555',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <Error555Screen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/ban-appeal',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <BanAppealScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- Заглушка «Экран в разработке» (тик. 1795507295): пункты меню подвала ---
  {
    path: '/coming-soon',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ComingSoonScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- Страницы ошибок (тик. 1797603571, ответы 71–73) ---
  {
    path: '/403',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ForbiddenPage />
        </Suspense>
      </ErrorBoundary>
    ),
  },
  {
    path: '/500',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <ServerErrorPage />
        </Suspense>
      </ErrorBoundary>
    ),
  },

  // --- 404 fallback ---
  {
    path: '*',
    element: (
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <NotFoundScreen />
        </Suspense>
      </ErrorBoundary>
    ),
  },
]);
