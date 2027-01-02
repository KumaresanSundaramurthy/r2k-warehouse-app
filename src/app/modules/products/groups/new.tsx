import { Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { ComboFormScreen } from '@/lib/ComboFormScreen';

export default function Route() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ComboFormScreen session={session} />
    </>
  );
}
