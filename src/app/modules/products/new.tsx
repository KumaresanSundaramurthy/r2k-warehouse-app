import { Stack, router, useLocalSearchParams } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { holdCreatedProduct } from '@/lib/createdProductStore';
import { ProductFormSheet } from '@/lib/ProductFormSheet';

export default function NewProductRoute() {
  const { session } = useAuth();
  /* pick=1: opened from a transaction form, which wants the new item back */
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  if (!session) return null;
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ProductFormSheet
        pageMode
        visible
        session={session}
        onClose={() => router.back()}
        onSaved={(created) => { if (pick && created) holdCreatedProduct(created); }}
      />
    </>
  );
}
