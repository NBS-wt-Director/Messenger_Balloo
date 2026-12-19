// Route: /report — жалоба на сообщение (тик. 1797663659, G-2/G-7)
// Параметры: messageId, chatId, reportedUserId (все необязательны, но хотя бы
// один идентификатор нужен серверу).

import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import ReportMessageScreen from '../src/screens/ReportMessageScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function ReportRoute() {
  const navigation = useExpoNavigation();
  const params = useLocalSearchParams<{
    messageId?: string;
    chatId?: string;
    reportedUserId?: string;
  }>();

  const route = {
    params: {
      messageId: params.messageId ? String(params.messageId) : undefined,
      chatId: params.chatId ? String(params.chatId) : undefined,
      reportedUserId: params.reportedUserId ? String(params.reportedUserId) : undefined,
    },
  };

  return <ReportMessageScreen navigation={navigation} route={route} />;
}