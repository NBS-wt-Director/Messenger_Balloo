// App — роутер админ-панели
// admin.balloo.su → все 24 маршрута под / (свой домен, корневой роутер)
//
// Раньше маршруты были под /admin (serve под-путь), но теперь admin.balloo.su
// — отдельный домен, открывающийся по "/", поэтому базовый путь changed на "/".

import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { lazy, Suspense } from 'react';
// Тик. 1797932025: свой ErrorBoundary (web-версия уводит на #/500, которого
// в админке нет → белый экран).
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminGuard } from './AdminGuard';

// Lazy-loaded screens.
// ВАЖНО: все экраны админки — ИМЕНОВАННЫЕ экспорты (`export function X`),
// default-экспорта у них нет. `lazy` ждёт модуль с полем `default`, поэтому
// без `.then((m) => ({ default: m.X }))` React 18 падает при монтировании
// («Cannot convert object to primitive value» → ErrorBoundary → белый экран).
// Тикет 1793259599.
const DashboardScreen = lazy(() =>
  import('./screens/DashboardScreen').then((m) => ({ default: m.DashboardScreen }))
);
const UsersScreen = lazy(() =>
  import('./screens/UsersScreen').then((m) => ({ default: m.UsersScreen }))
);
const UserDetailScreen = lazy(() =>
  import('./screens/UserDetailScreen').then((m) => ({ default: m.UserDetailScreen }))
);
const BansScreen = lazy(() =>
  import('./screens/BansScreen').then((m) => ({ default: m.BansScreen }))
);
const ReportsScreen = lazy(() =>
  import('./screens/ReportsScreen').then((m) => ({ default: m.ReportsScreen }))
);
const AnalyticsScreen = lazy(() =>
  import('./screens/AnalyticsScreen').then((m) => ({ default: m.AnalyticsScreen }))
);
const FeatureFlagsScreen = lazy(() =>
  import('./screens/FeatureFlagsScreen').then((m) => ({ default: m.FeatureFlagsScreen }))
);
const VersionsScreen = lazy(() =>
  import('./screens/VersionsScreen').then((m) => ({ default: m.VersionsScreen }))
);
const AnnouncementsScreen = lazy(() =>
  import('./screens/AnnouncementsScreen').then((m) => ({ default: m.AnnouncementsScreen }))
);
const DownloadsScreen = lazy(() =>
  import('./screens/DownloadsScreen').then((m) => ({ default: m.DownloadsScreen }))
);
const AuditLogsScreen = lazy(() =>
  import('./screens/AuditLogsScreen').then((m) => ({ default: m.AuditLogsScreen }))
);
const SystemSettingsScreen = lazy(() =>
  import('./screens/SystemSettingsScreen').then((m) => ({ default: m.SystemSettingsScreen }))
);
const InstallScreen = lazy(() =>
  import('./screens/InstallScreen').then((m) => ({ default: m.InstallScreen }))
);
const AdminDonationsScreen = lazy(() =>
  import('./screens/AdminDonationsScreen').then((m) => ({ default: m.AdminDonationsScreen }))
);
const AdminSupportScreen = lazy(() =>
  import('./screens/AdminSupportScreen').then((m) => ({ default: m.AdminSupportScreen }))
);
const AdminBugReportsScreen = lazy(() =>
  import('./screens/AdminBugReportsScreen').then((m) => ({ default: m.AdminBugReportsScreen }))
);
const DepartmentsScreen = lazy(() =>
  import('./screens/DepartmentsScreen').then((m) => ({ default: m.DepartmentsScreen }))
);
const EmployeesScreen = lazy(() =>
  import('./screens/EmployeesScreen').then((m) => ({ default: m.EmployeesScreen }))
);
const VacanciesAdminScreen = lazy(() =>
  import('./screens/VacanciesScreen').then((m) => ({ default: m.VacanciesScreen }))
);
const TextsScreen = lazy(() =>
  import('./screens/TextsScreen').then((m) => ({ default: m.TextsScreen }))
);
const FeaturesMgmtScreen = lazy(() =>
  import('./screens/FeaturesMgmtScreen').then((m) => ({ default: m.FeaturesMgmtScreen }))
);
const BlogQueueScreen = lazy(() =>
  import('./screens/BlogQueueScreen').then((m) => ({ default: m.BlogQueueScreen }))
);
const BlogChannelsScreen = lazy(() =>
  import('./screens/BlogChannelsScreen').then((m) => ({ default: m.BlogChannelsScreen }))
);
const BlogCategoriesScreen = lazy(() =>
  import('./screens/BlogCategoriesScreen').then((m) => ({ default: m.BlogCategoriesScreen }))
);
const AdminBotsMgmtScreen = lazy(() =>
  import('./screens/AdminBotsMgmtScreen').then((m) => ({ default: m.AdminBotsMgmtScreen }))
);
const AdminFilesScreen = lazy(() =>
  import('./screens/AdminFilesScreen').then((m) => ({ default: m.AdminFilesScreen }))
);
const AdminGroupsMgmtScreen = lazy(() =>
  import('./screens/AdminGroupsMgmtScreen').then((m) => ({ default: m.AdminGroupsMgmtScreen }))
);
const AdminServiceStatusScreen = lazy(() =>
  import('./screens/AdminServiceStatusScreen').then((m) => ({ default: m.AdminServiceStatusScreen }))
);
const TeamApplicationsScreen = lazy(() =>
  import('./screens/TeamApplicationsScreen').then((m) => ({ default: m.TeamApplicationsScreen }))
);
// Тик. 1797324754: реакции и права администраторов узла «Админ»
const ReactionsScreen = lazy(() =>
  import('./screens/ReactionsScreen').then((m) => ({ default: m.ReactionsScreen }))
);
const AdminPermissionsScreen = lazy(() =>
  import('./screens/AdminPermissionsScreen').then((m) => ({ default: m.AdminPermissionsScreen }))
);
// Тик. 1797603516: раздел «Звонки» (право calls.read)
const CallsScreen = lazy(() =>
  import('./screens/CallsScreen').then((m) => ({ default: m.CallsScreen }))
);
// Тик. 1797603515: раздел «Чаты и сообщения» (права chats.read / chats.moderate)
const ChatsScreen = lazy(() =>
  import('./screens/ChatsScreen').then((m) => ({ default: m.ChatsScreen }))
);
// Тик. 1797603520: разделы по порядку ответа 19 — истории, платежи,
// приглашения, устройства, уведомления
const StoriesScreen = lazy(() =>
  import('./screens/StoriesScreen').then((m) => ({ default: m.StoriesScreen }))
);
const PaymentsScreen = lazy(() =>
  import('./screens/PaymentsScreen').then((m) => ({ default: m.PaymentsScreen }))
);
const InvitesScreen = lazy(() =>
  import('./screens/InvitesScreen').then((m) => ({ default: m.InvitesScreen }))
);
const DevicesScreen = lazy(() =>
  import('./screens/DevicesScreen').then((m) => ({ default: m.DevicesScreen }))
);
const NotificationsScreen = lazy(() =>
  import('./screens/NotificationsScreen').then((m) => ({ default: m.NotificationsScreen }))
);

// Layout
const AdminLayout = lazy(() =>
  import('./screens/AdminLayout').then((m) => ({ default: m.AdminLayout }))
);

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

export default function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <Suspense fallback={<LoadingFallback />}>
          <Routes>
            <Route
              path="/"
              element={
                <AdminGuard>
                  <AdminLayout />
                </AdminGuard>
              }
              errorElement={<NotFoundScreen />}
            >
              <Route index element={<DashboardScreen />} />
              <Route path="users" element={<UsersScreen />} />
              <Route path="users/:userId" element={<UserDetailScreen />} />
              {/* Тик. 1795888510: заявки в команду Balloo */}
              <Route path="team-applications" element={<TeamApplicationsScreen />} />
              <Route path="reports" element={<ReportsScreen />} />
              <Route path="bans" element={<BansScreen />} />
              <Route path="analytics" element={<AnalyticsScreen />} />
              <Route path="feature-flags" element={<FeatureFlagsScreen />} />
              <Route path="versions" element={<VersionsScreen />} />
              <Route path="announcements" element={<AnnouncementsScreen />} />
              <Route path="downloads" element={<DownloadsScreen />} />
              <Route path="texts" element={<TextsScreen />} />
              <Route path="departments" element={<DepartmentsScreen />} />
              <Route path="employees" element={<EmployeesScreen />} />
              <Route path="vacancies" element={<VacanciesAdminScreen />} />
              <Route path="features" element={<FeaturesMgmtScreen />} />
              <Route path="donations" element={<AdminDonationsScreen />} />
              <Route path="support" element={<AdminSupportScreen />} />
              <Route path="bug-reports" element={<AdminBugReportsScreen />} />
              <Route path="blog/queue" element={<BlogQueueScreen />} />
              <Route path="blog/channels" element={<BlogChannelsScreen />} />
              <Route path="blog/categories" element={<BlogCategoriesScreen />} />
              <Route path="bots" element={<AdminBotsMgmtScreen />} />
              <Route path="groups" element={<AdminGroupsMgmtScreen />} />
              <Route path="files-stats" element={<AdminFilesScreen />} />
              <Route path="service-status" element={<AdminServiceStatusScreen />} />
              <Route path="audit-logs" element={<AuditLogsScreen />} />
              <Route path="reactions" element={<ReactionsScreen />} />
              <Route path="admin-permissions" element={<AdminPermissionsScreen />} />
              <Route path="calls" element={<CallsScreen />} />
              <Route path="chats" element={<ChatsScreen />} />
              {/* Тик. 1797603520: разделы по порядку ответа 19 */}
              <Route path="stories" element={<StoriesScreen />} />
              <Route path="payments" element={<PaymentsScreen />} />
              <Route path="invites" element={<InvitesScreen />} />
              <Route path="devices" element={<DevicesScreen />} />
              <Route path="notifications" element={<NotificationsScreen />} />
              <Route path="system-settings" element={<SystemSettingsScreen />} />
            </Route>

            {/* InstallScreen — публичный (без guard) */}
            <Route path="/install" element={<InstallScreen />} />

            {/* 404 */}
            <Route path="*" element={<NotFoundScreen />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </BrowserRouter>
  );
}

function NotFoundScreen() {
  return (
    <div style={{ textAlign: 'center', padding: '40px' }}>
      <h1>404 — Not Found</h1>
      <p>Страница не найдена</p>
    </div>
  );
}
