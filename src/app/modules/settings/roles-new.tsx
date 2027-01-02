/**
 * Dedicated Create Role page (`/modules/settings/roles-new`).
 * Route ends in `-new`, so `RainbowFooter` hides automatically.
 */
import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { getRolesPageData } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { RoleFormScreen, type RolesMatrixData } from '@/lib/RoleFormScreen';
import { T } from '@/lib/T';
import { Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export default function NewRolePage() {
  const { session } = useAuth();
  const toast = useToast();
  const [matrix, setMatrix] = useState<RolesMatrixData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError('');
    try {
      const res = await getRolesPageData(session);
      setMatrix({ mainMenus: res.mainMenus, subMenus: res.subMenus });
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load permission matrix.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/modules/settings/roles' as any);
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {loading ? (
        <>
          <ModuleHeader title="New Role" subtitle="Loading permission matrix…" backFallback="/modules/settings/roles" />
          <View style={ms.center}><BrandLoader message="Loading menus…" /></View>
        </>
      ) : error || !matrix ? (
        <>
          <ModuleHeader title="New Role" subtitle="Roles & Permissions" backFallback="/modules/settings/roles" />
          <View style={ms.center}>
            <T style={ms.errTxt}>{error || 'Could not load menus.'}</T>
            <Pressable onPress={load} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        </>
      ) : (
        <RoleFormScreen
          session={session}
          matrix={matrix}
          editRole={null}
          initialMainPerm={[]}
          initialSubPerm={[]}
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
