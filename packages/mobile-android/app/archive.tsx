// Route: /archive — архив чатов (тик. 1797663659, G-2)

import React from 'react';
import ArchiveScreen from '../src/screens/ArchiveScreen';
import { useExpoNavigation } from '../src/router/expoNavigation';

export default function ArchiveRoute() {
  const navigation = useExpoNavigation();
  return <ArchiveScreen navigation={navigation} />;
}