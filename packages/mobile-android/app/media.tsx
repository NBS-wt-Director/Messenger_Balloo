// Route: /media — полноэкранный просмотрщик медиа (тик. 1797663659, G-2/G-7)
// Параметры: chatId + index — галерея чата подгружается экраном сама;
// либо items (JSON-массив) + index — готовый список передан вызывающей стороной.

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import MediaViewerScreen from '../src/screens/MediaViewerScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function MediaViewerRoute() {
  const navigation = useExpoNavigation();
  const params = useLocalSearchParams<{
    chatId?: string;
    index?: string;
    items?: string;
  }>();

  // expo-router передаёт параметры строками, поэтому массив едет как JSON
  let items: unknown = [];
  if (params.items) {
    try {
      const parsed = JSON.parse(String(params.items));
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
  }

  const route = {
    params: {
      chatId: params.chatId ? String(params.chatId) : undefined,
      index: Number(params.index ?? 0) || 0,
      items,
    },
  };

  return <MediaViewerScreen navigation={navigation} route={route} />;
}