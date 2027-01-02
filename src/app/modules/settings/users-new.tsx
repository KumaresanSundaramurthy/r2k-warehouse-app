/**
 * Dedicated New User / Staff page (`/modules/settings/users-new`).
 * Route ends in `-new`, so `RainbowFooter` hides automatically.
 */
import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { getUsersPageData } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';
import { UserFormSheet, type UserFormLookups } from '@/lib/UserFormSheet';

export default function NewUserPage() {
  const { session } = useAuth();
  const toast = useToast();
  const [lookups, setLookups] = useState<UserFormLookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError('');
    try {
      setLookups(await getUsersPageData(session));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load staff form data.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/modules/settings/users' as any);
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {loading ? (
        <>
          <ModuleHeader title="New Staff / User" subtitle="Loading form…" backFallback="/modules/settings/users" />
          <View style={ms.center}><BrandLoader message="Preparing form…" /></View>
        </>
      ) : error || !lookups ? (
        <>
          <ModuleHeader title="New Staff / User" subtitle="Staff & Login access" backFallback="/modules/settings/users" />
          <View style={ms.center}>
            <T style={ms.errTxt}>{error || 'Could not load form lookups.'}</T>
            <Pressable onPress={load} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        </>
      ) : (
        <UserFormSheet
          pageMode
          visible
          session={session}
          lookups={lookups}
          editUser={null}
          initialBranchAccess={[]}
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
