// Route: /channel — просмотр канала (тик. 1797663659, G-2)
// Параметры: channelId (обязателен), channelName.

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import ChannelViewScreen from '../src/screens/ChannelViewScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function ChannelRoute() {
  const navigation = useExpoNavigation();
  const params = useLocalSearchParams<{ channelId?: string; channelName?: string }>();

  const route = {
    params: {
      channelId: String(params.channelId ?? ''),
      channelName: String(params.channelName ?? 'Канал'),
    },
  };

  return <ChannelViewScreen navigation={navigation} route={route} />;
}