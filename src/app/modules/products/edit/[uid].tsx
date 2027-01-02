import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ProductDetailData, getProductDetail } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { ProductFormSheet } from '@/lib/ProductFormSheet';

export default function EditProductRoute() {
  const { uid, clone } = useLocalSearchParams<{ uid: string; clone?: string }>();
  const { session } = useAuth();
  const [editData, setEditData] = useState<ProductDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const isClone = clone === '1';

  useEffect(() => {
    if (!session || !uid) return;
    getProductDetail(session, Number(uid))
      .then(setEditData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [session, uid]);

  if (!session || loading) {
    return (
      <View style={st.center}>
        <BrandLoader size={44} />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <ProductFormSheet
        pageMode
        visible
        session={session}
        editUID={isClone ? undefined : Number(uid)}
        editData={editData}
        cloneMode={isClone}
        onClose={() => router.back()}
        onSaved={() => {}}
      />
    </>
  );
}

const st = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F2' },
});
