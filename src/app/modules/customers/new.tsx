import { Stack, router } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { PartyFormSheet } from '@/lib/PartyFormSheet';

export default function NewCustomerRoute() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <PartyFormSheet
      pageMode
      visible
      role="customer"
      session={session}
      onClose={() => router.back()}
      onSaved={() => {}}
    />
    </>
  );
}
