/**
 * Dedicated Edit Role & Permissions page (`/modules/settings/roles-edit?uid=...`).
 * Route ends in `-edit`, so `RainbowFooter` hides automatically.
 */
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { getRolePermissions, getRolesPageData } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { RoleFormScreen, type RolesMatrixData } from '@/lib/RoleFormScreen';
import { T } from '@/lib/T';
import { Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export default function EditRolePage() {
  const { session, refresh } = useAuth();
  const toast = useToast();
  const params = useLocalSearchParams<{ uid?: string }>();
  const uid = Number(params.uid ?? 0);

  const [matrix, setMatrix] = useState<RolesMatrixData | null>(null);
  const [editRole, setEditRole] = useState<Record<string, any> | null>(null);
  const [mainPerm, setMainPerm] = useState<Array<Record<string, any>>>([]);
  const [subPerm, setSubPerm] = useState<Array<Record<string, any>>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!session || uid <= 0) {
      setError('Invalid role selected.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [page, perms] = await Promise.all([
        getRolesPageData(session),
        getRolePermissions(session, uid),
      ]);
      const found = page.roles.find((r) => Number(r.RoleUID) === uid) ?? null;
      if (!found) {
        setError('Role not found.');
        return;
      }
      setMatrix({ mainMenus: page.mainMenus, subMenus: page.subMenus });
      setEditRole(found);
      setMainPerm(perms.main);
      setSubPerm(perms.sub);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load role permissions.');
    } finally {
      setLoading(false);
    }
  }, [session, uid]);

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
          <ModuleHeader title="Edit Role" subtitle="Loading permissions…" backFallback="/modules/settings/roles" />
          <View style={ms.center}><BrandLoader message="Loading role…" /></View>
        </>
      ) : error || !matrix || !editRole ? (
        <>
          <ModuleHeader title="Edit Role" subtitle="Roles & Permissions" backFallback="/modules/settings/roles" />
          <View style={ms.center}>
            <T style={ms.errTxt}>{error || 'Role not found.'}</T>
            <Pressable onPress={load} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        </>
      ) : (
        <RoleFormScreen
          session={session}
          matrix={matrix}
          editRole={editRole}
          initialMainPerm={mainPerm}
          initialSubPerm={subPerm}
          onClose={goBack}
          onSaved={(msg) => {
            toast.success(msg);
            refresh().catch(() => {});
            goBack();
          }}
        />
      )}
    </View>
  );
}
