// Route: /search — глобальный поиск (тик. 1797663659, G-2)

import React from 'react';
import SearchScreen from '../src/screens/SearchScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function SearchRoute() {
  const navigation = useExpoNavigation();
  return <SearchScreen navigation={navigation} />;
}