import { Stack, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { heldEditRow } from '@/lib/editRowStore';
import { FormLoadState } from '@/lib/FormLoadState';
import { SizeFormScreen } from '@/lib/SizeFormScreen';

export default function Route() {
  const { session } = useAuth();
  const { uid } = useLocalSearchParams<{ uid: string }>();
  if (!session || !Number(uid)) return null;
  const row = heldEditRow('SizeUID', Number(uid));
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {row ? <SizeFormScreen session={session} row={row} /> : <FormLoadState title="Edit Size" error="Open this record again from the list." />}
    </>
  );
}
