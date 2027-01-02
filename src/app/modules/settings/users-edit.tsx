/**
 * Dedicated Edit User / Staff page (`/modules/settings/users-edit?uid=...`).
 * Route ends in `-edit`, so `RainbowFooter` hides automatically.
 */
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { getUserDetail, getUsersPageData } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';
import { UserFormSheet, type UserFormLookups } from '@/lib/UserFormSheet';

export default function EditUserPage() {
  const { session, refresh } = useAuth();
  const toast = useToast();
  const params = useLocalSearchParams<{ uid?: string }>();
  const uid = Number(params.uid ?? 0);

  const [lookups, setLookups] = useState<UserFormLookups | null>(null);
  const [editUser, setEditUser] = useState<Record<string, any> | null>(null);
  const [branchAccess, setBranchAccess] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!session || uid <= 0) {
      setError('Invalid user selected.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [lk, det] = await Promise.all([
        getUsersPageData(session),
        getUserDetail(session, uid),
      ]);
      if (!det.data) {
        setError('User not found.');
        return;
      }
      setLookups(lk);
      setEditUser(det.data);
      setBranchAccess(det.branchAccess);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load user details.');
    } finally {
      setLoading(false);
    }
  }, [session, uid]);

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
          <ModuleHeader title="Edit Staff / User" subtitle="Loading details…" backFallback="/modules/settings/users" />
          <View style={ms.center}><BrandLoader message="Loading user…" /></View>
        </>
      ) : error || !lookups || !editUser ? (
        <>
          <ModuleHeader title="Edit Staff / User" subtitle="Staff & Login access" backFallback="/modules/settings/users" />
          <View style={ms.center}>
            <T style={ms.errTxt}>{error || 'User not found.'}</T>
            <Pressable onPress={load} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        </>
      ) : (
        <UserFormSheet
          pageMode
          visible
          session={session}
          lookups={lookups}
          editUser={editUser}
          initialBranchAccess={branchAccess}
          onClose={goBack}
          onSaved={(msg) => {
            toast.success(msg);
            if (uid === session?.User.UserUID) refresh().catch(() => {});
            goBack();
          }}
        />
      )}
    </View>
  );
}
