import { Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { SizeFormScreen } from '@/lib/SizeFormScreen';

export default function Route() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SizeFormScreen session={session} />
    </>
  );
}
