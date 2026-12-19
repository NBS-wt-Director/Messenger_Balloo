// Route: /stories — лента историй (тик. 1797663659, G-2)
// Доступна и гостю: серверные GET /api/stories* идут с optionalAuth.

import React from 'react';
import StoriesScreen from '../src/screens/StoriesScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function StoriesRoute() {
  const navigation = useExpoNavigation();
  return <StoriesScreen navigation={navigation} />;
}