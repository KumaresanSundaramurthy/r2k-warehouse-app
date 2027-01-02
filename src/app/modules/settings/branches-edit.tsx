/**
 * Dedicated Edit Branch page (`/modules/settings/branches-edit?uid=...`).
 * Uses `heldEditRow` for instant opening and falls back to `getBranchesPage`
 * if reloaded directly. Route ends in `-edit`, so `RainbowFooter` hides automatically.
 */
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { getBranchesPage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BranchFormSheet } from '@/lib/BranchFormSheet';
import { BrandLoader } from '@/lib/BrandLoader';
import { heldEditRow } from '@/lib/editRowStore';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export default function EditBranchPage() {
  const { session } = useAuth();
  const toast = useToast();
  const params = useLocalSearchParams<{ uid?: string }>();
  const uid = Number(params.uid ?? 0);

  const [editRow, setEditRow] = useState<Record<string, any> | null>(() => heldEditRow('BranchUID', uid));
  const [loading, setLoading] = useState(!editRow && uid > 0);
  const [error, setError] = useState('');

  const loadFallback = useCallback(async () => {
    if (!session || uid <= 0) {
      setError('Invalid branch selected.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await getBranchesPage(session, 1, 200);
      const found = res.rows.find((r) => Number(r.BranchUID) === uid) ?? null;
      if (!found) setError('Branch not found.');
      setEditRow(found);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load branch.');
    } finally {
      setLoading(false);
    }
  }, [session, uid]);

  useEffect(() => {
    if (!editRow) loadFallback();
  }, [editRow, loadFallback]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/modules/settings/branches' as any);
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {loading ? (
        <>
          <ModuleHeader title="Edit Branch" subtitle="Loading branch details…" backFallback="/modules/settings/branches" />
          <View style={ms.center}><BrandLoader message="Loading branch…" /></View>
        </>
      ) : error || !editRow ? (
        <>
          <ModuleHeader title="Edit Branch" subtitle="Branch details" backFallback="/modules/settings/branches" />
          <View style={ms.center}>
            <T style={ms.errTxt}>{error || 'Branch not found.'}</T>
            <Pressable onPress={loadFallback} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        </>
      ) : (
        <BranchFormSheet
          pageMode
          visible
          session={session}
          editRow={editRow}
          onClose={goBack}
          onSaved={(msg) => {
            toast.success(msg);
            goBack();
          }}
        />
      )}
    </View>
  );
}
