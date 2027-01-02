import { Stack, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { heldEditRow } from '@/lib/editRowStore';
import { FormLoadState } from '@/lib/FormLoadState';
import { BrandFormScreen } from '@/lib/BrandFormScreen';

export default function Route() {
  const { session } = useAuth();
  const { uid } = useLocalSearchParams<{ uid: string }>();
  if (!session || !Number(uid)) return null;
  const row = heldEditRow('BrandUID', Number(uid));
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {row ? <BrandFormScreen session={session} row={row} /> : <FormLoadState title="Edit Brand" error="Open this record again from the list." />}
    </>
  );
}
