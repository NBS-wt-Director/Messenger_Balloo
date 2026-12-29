// Root layout — auth guard
// Redirects to auth if not authenticated

import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { useAuthStore } from '../src/store/authStore';
import { checkForUpdates } from '../src/services/updateService';

export default function RootLayout() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  // Self-update по APK (тикет 1791927977): при входе проверяем latest с
  // download-домена. Диалог появится только если есть что скачать;
  // ошибки сети при старте молча игнорируются (interactive=false).
  useEffect(() => {
    if (isAuthenticated) {
      void checkForUpdates();
    }
  }, [isAuthenticated]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {isAuthenticated ? (
        <>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />

          {/* Тикет 1797663659 (G-2): стек-экраны вне табов.
              Каждому экрану из src/screens/ соответствует route-файл в app/,
              заголовки рисуют сами экраны (headerShown: false). */}
          <Stack.Screen name="chat/[id]" />
          <Stack.Screen name="profile" />
          <Stack.Screen name="menu" />
          <Stack.Screen name="search" />
          <Stack.Screen name="archive" />
          <Stack.Screen name="calls" />
          <Stack.Screen name="devices" />
          <Stack.Screen name="add-device" />
          <Stack.Screen name="donate" />
          <Stack.Screen name="donates" />
          <Stack.Screen name="create-group" />
          <Stack.Screen name="channel" />
          {/* blog-post / knowledge / hiring — выведены из MVP1 (тик. 1798490806,
              вопрос 21а): route-файлы удалены, экраны остаются в src/screens/. */}
          <Stack.Screen name="stories" />
          <Stack.Screen name="attachments" />
          <Stack.Screen name="poll" />
          <Stack.Screen name="voice" />
          <Stack.Screen name="report" />
          <Stack.Screen name="media" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="empty-chat" />
        </>
      ) : (
        <>
          <Stack.Screen name="auth" options={{ headerShown: false }} />
          {/* Гостевой просмотр историй (тик. 1797139687) — доступен без входа */}
          <Stack.Screen name="stories" />
        </>
      )}
    </Stack>
  );
}