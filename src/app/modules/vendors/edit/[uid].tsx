import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { PartyDetailData, getVendorDetail } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { PartyFormSheet } from '@/lib/PartyFormSheet';

export default function EditVendorRoute() {
  const { uid, clone } = useLocalSearchParams<{ uid: string; clone?: string }>();
  const { session } = useAuth();
  const [editData, setEditData] = useState<PartyDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const isClone = clone === '1';

  useEffect(() => {
    if (!session || !uid) return;
    getVendorDetail(session, Number(uid))
      .then(setEditData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [session, uid]);

  if (!session || loading) {
    return (
      <View style={st.center}>
        <ActivityIndicator color="#0F5132" size="large" />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <PartyFormSheet
        pageMode
        visible
        role="vendor"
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
