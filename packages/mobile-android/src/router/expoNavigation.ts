// Navigation shim — адаптер react-navigation API для Expo Router
// Экраны в src/screens/ написаны под react-navigation (props navigation/route).
// Этот шим транслирует navigation.navigate('Name', params) в router.push()
// и navigation.goBack() в router.back(), чтобы переиспользовать экраны без переписывания.
//
// Тикет 1797663659 (G-2): маппинг полный — у каждого экрана из src/screens/
// есть route-файл в app/, и ни один переход не сводится к Alert «недоступен».

import { useCallback, useMemo } from 'react';
import { useRouter } from 'expo-router';
import { Alert } from 'react-native';

export interface ExpoNavigationShim {
  navigate: (name: string, params?: Record<string, any>) => void;
  goBack: () => void;
}

const str = (v: unknown, fallback = ''): string =>
  v === undefined || v === null ? fallback : String(v);

export function useExpoNavigation(): ExpoNavigationShim {
  const router = useRouter();

  const navigate = useCallback(
    (name: string, params?: Record<string, any>) => {
      switch (name) {
        // --- Чаты ---
        case 'ChatView':
          router.push({
            pathname: '/chat/[id]',
            params: { id: str(params?.chatId), chatName: str(params?.chatName, 'Чат') },
          });
          break;
        case 'EmptyChat':
          router.push({ pathname: '/empty-chat', params: { chatId: str(params?.chatId) } });
          break;
        case 'ChatAttachments':
          router.push({
            pathname: '/attachments',
            params: { chatId: str(params?.chatId), chatName: str(params?.chatName) },
          });
          break;
        case 'PollEditor':
          router.push({ pathname: '/poll', params: { chatId: str(params?.chatId) } });
          break;
        case 'VoiceRecord':
          router.push({
            pathname: '/voice',
            params: {
              chatId: str(params?.chatId),
              recordingUri: str(params?.recording?.uri ?? params?.recordingUri),
              recordingDuration: str(params?.recording?.duration ?? params?.recordingDuration ?? 0),
            },
          });
          break;
        case 'MediaViewer': {
          const items = Array.isArray(params?.items) ? params.items : [];
          router.push({
            pathname: '/media',
            params: {
              chatId: str(params?.chatId),
              index: str(params?.index ?? 0),
              items: JSON.stringify(items),
            },
          });
          break;
        }
        case 'ReportMessage':
          router.push({
            pathname: '/report',
            params: {
              messageId: str(params?.messageId),
              chatId: str(params?.chatId),
              reportedUserId: str(params?.reportedUserId),
            },
          });
          break;
        case 'ChannelView':
          router.push({
            pathname: '/channel',
            params: {
              channelId: str(params?.channelId),
              channelName: str(params?.channelName, 'Канал'),
            },
          });
          break;
        case 'CreateGroup':
          router.push('/create-group');
          break;

        // --- Табы ---
        case 'Main':
        case 'MainTabs':
        case 'ChatsTab':
          router.replace('/');
          break;
        case 'ContactsTab':
          router.push('/contacts');
          break;
        case 'BlogTab':
          router.push('/blog');
          break;
        case 'SettingsTab':
        case 'Settings':
          router.push({ pathname: '/settings', params: { tab: str(params?.tab) } });
          break;

        // --- Профиль / меню / поиск ---
        case 'Profile':
          router.push('/profile');
          break;
        case 'HeaderMenu':
          router.push('/menu');
          break;
        case 'Search':
          router.push('/search');
          break;

        // --- Контент ---
        case 'Stories':
          router.push('/stories');
          break;
        case 'BlogPost':
          router.push({
            pathname: '/blog-post',
            params: { postId: str(params?.postId), postTitle: str(params?.postTitle) },
          });
          break;
        case 'Knowledge':
        case 'KnowledgePage':
          router.push({
            pathname: '/knowledge',
            params: { pageId: str(params?.pageId), pageTitle: str(params?.pageTitle) },
          });
          break;
        case 'Hiring':
          router.push('/hiring');
          break;

        // --- Устройства ---
        case 'Devices':
        case 'MyDevices':
          router.push('/devices');
          break;
        case 'AddDevice':
          router.push('/add-device');
          break;

        // --- Деньги ---
        case 'Donate':
          router.push('/donate');
          break;
        case 'MyDonates':
          router.push('/donates');
          break;

        // --- Прочее ---
        case 'Archive':
          router.push('/archive');
          break;
        case 'CallHistory':
          router.push('/calls');
          break;

        // --- Auth ---
        case 'Register':
          router.push('/auth/register');
          break;
        case 'Login':
          router.push('/auth/login');
          break;
        case 'ResetPassword':
          router.push('/auth/reset-password');
          break;
        case 'TwoFactor':
          router.push({ pathname: '/auth/two-factor', params: params ?? {} });
          break;

        default:
          Alert.alert('Навигация', `Экран «${name}» недоступен`);
      }
    },
    [router]
  );

  return useMemo(
    () => ({
      navigate,
      goBack: () => router.back(),
    }),
    [navigate, router]
  );
}
