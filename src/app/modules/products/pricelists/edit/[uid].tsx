import { Stack, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { PriceListFormScreen } from '@/lib/PriceListFormScreen';

export default function Route() {
  const { session } = useAuth();
  const { uid } = useLocalSearchParams<{ uid: string }>();
  if (!session || !Number(uid)) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <PriceListFormScreen session={session} editUID={Number(uid)} />
    </>
  );
}
