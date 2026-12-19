// Route: /poll — редактор интерактива (тик. 1797663659, G-2/G-4)
// Параметр: chatId (обязателен).

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import PollEditorScreen from '../src/screens/PollEditorScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function PollEditorRoute() {
  const navigation = useExpoNavigation();
  const params = useLocalSearchParams<{ chatId?: string }>();

  const route = { params: { chatId: params.chatId ? String(params.chatId) : undefined } };

  return <PollEditorScreen navigation={navigation} route={route} />;
}