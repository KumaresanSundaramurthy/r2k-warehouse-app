import { Stack } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { CategoryFormScreen } from '@/lib/CategoryFormScreen';

export default function Route() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <CategoryFormScreen session={session} />
    </>
  );
}
