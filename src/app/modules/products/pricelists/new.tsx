import { Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { PriceListFormScreen } from '@/lib/PriceListFormScreen';

export default function Route() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <PriceListFormScreen session={session} />
    </>
  );
}
