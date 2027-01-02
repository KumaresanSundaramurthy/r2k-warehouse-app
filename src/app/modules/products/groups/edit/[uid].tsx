import { Stack, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { ComboFormScreen } from '@/lib/ComboFormScreen';

export default function Route() {
  const { session } = useAuth();
  const { uid } = useLocalSearchParams<{ uid: string }>();
  if (!session || !Number(uid)) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ComboFormScreen session={session} editUID={Number(uid)} />
    </>
  );
}
