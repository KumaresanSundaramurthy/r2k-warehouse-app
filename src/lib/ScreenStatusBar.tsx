import { useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';

/* Status bar icon colour for one screen: 'light' over dark headers, 'dark' over light ones.
   Mounted only while the screen is focused, so the app default returns on leaving. */
export function ScreenStatusBar({ style }: { style: 'light' | 'dark' }) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused ? <StatusBar style={style} animated /> : null;
}
