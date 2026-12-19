// Route: /attachments — вложения чата (тик. 1797663659, G-2/G-7)
// Параметры: chatId (обязателен), chatName (для заголовка).

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import ChatAttachmentsScreen from '../src/screens/ChatAttachmentsScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function AttachmentsRoute() {
  const navigation = useExpoNavigation();
  const params = useLocalSearchParams<{ chatId?: string; chatName?: string }>();

  const route = {
    params: {
      chatId: params.chatId ? String(params.chatId) : undefined,
      chatName: params.chatName ? String(params.chatName) : undefined,
    },
  };

  return <ChatAttachmentsScreen navigation={navigation} route={route} />;
}