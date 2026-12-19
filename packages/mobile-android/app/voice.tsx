// Route: /voice — запись/отправка голосового (тик. 1797663659, G-2/G-7)
// Параметры: chatId (обязателен), recordingUri/recordingDuration — если файл
// уже записан другим модулем (см. VoiceRecordScreen: expo-av в сборке нет).

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import VoiceRecordScreen from '../src/screens/VoiceRecordScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function VoiceRecordRoute() {
  const navigation = useExpoNavigation();
  const params = useLocalSearchParams<{
    chatId?: string;
    recordingUri?: string;
    recordingDuration?: string;
  }>();

  const recording = params.recordingUri
    ? {
        uri: String(params.recordingUri),
        duration: Number(params.recordingDuration ?? 0) || 0,
        mimeType: 'audio/m4a',
      }
    : undefined;

  const route = {
    params: {
      chatId: params.chatId ? String(params.chatId) : undefined,
      recording,
    },
  };

  return <VoiceRecordScreen navigation={navigation} route={route} />;
}