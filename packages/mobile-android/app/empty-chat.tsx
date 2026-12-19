// Route: /empty-chat — пустое состояние чата (тик. 1797663659, G-2)

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import EmptyChatScreen from '../src/screens/EmptyChatScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function EmptyChatRoute() {
  const navigation = useExpoNavigation();
  const params = useLocalSearchParams<{ chatId?: string }>();

  const route = { params: { chatId: params.chatId ? String(params.chatId) : undefined } };

  return <EmptyChatScreen navigation={navigation} route={route} />;
}