import { Stack, router } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { PartyFormSheet } from '@/lib/PartyFormSheet';

export default function NewVendorRoute() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <PartyFormSheet
        pageMode
        visible
        role="vendor"
        session={session}
        onClose={() => router.back()}
        onSaved={() => {}}
      />
    </>
  );
}
