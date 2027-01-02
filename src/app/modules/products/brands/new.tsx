import { Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { BrandFormScreen } from '@/lib/BrandFormScreen';

export default function Route() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <BrandFormScreen session={session} />
    </>
  );
}
