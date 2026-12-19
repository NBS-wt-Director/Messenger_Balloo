// Route: /knowledge — база знаний (тик. 1797663659, G-2)
// Экран сам обрабатывает route.params.pageId: и список, и страница.

import React from 'react';
import KnowledgeScreen from '../src/screens/KnowledgeScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

// KnowledgeScreen показывает список категорий/страниц и открывает страницу сам
// (отдельного prop для pageId у него нет — как и в src/router/index.tsx).
export default function KnowledgeRoute() {
  const navigation = useExpoNavigation();
  return <KnowledgeScreen navigation={navigation} />;
}