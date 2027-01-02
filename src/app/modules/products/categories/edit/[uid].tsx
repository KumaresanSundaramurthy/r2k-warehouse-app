import { Stack, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { heldEditRow } from '@/lib/editRowStore';
import { FormLoadState } from '@/lib/FormLoadState';
import { CategoryFormScreen } from '@/lib/CategoryFormScreen';

export default function Route() {
  const { session } = useAuth();
  const { uid } = useLocalSearchParams<{ uid: string }>();
  if (!session || !Number(uid)) return null;
  const row = heldEditRow('CategoryUID', Number(uid));
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      {row ? <CategoryFormScreen session={session} row={row} /> : <FormLoadState title="Edit Category" error="Open this record again from the list." />}
    </>
  );
}
