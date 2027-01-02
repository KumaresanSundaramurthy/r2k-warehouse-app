/**
 * Dedicated Edit Organisation page (`/modules/settings/organisation-edit`).
 * Renders `OrganisationFormSheet` in full-screen `pageMode` matching CI3.
 */
import { Stack, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { getOrganisationDetails } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { BrandLoader } from '@/lib/BrandLoader';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { OrganisationFormSheet } from '@/lib/OrganisationFormSheet';
import { T } from '@/lib/T';
import { Pressable, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export default function EditOrganisationPage() {
  const { session, refresh } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<{
    org: Record<string, any>;
    billing: Record<string, any> | null;
    shipping: Array<Record<string, any>>;
    maxShipping: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError('');
    try {
      setData(await getOrganisationDetails(session));
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load organisation details.');
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/modules/settings/organisation' as any);
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      {loading ? (
        <>
          <ModuleHeader title="Edit Organisation" subtitle="Loading business profile…" backFallback="/modules/settings/organisation" />
          <View style={ms.center}><BrandLoader message="Loading organisation…" /></View>
        </>
      ) : error || !data ? (
        <>
          <ModuleHeader title="Edit Organisation" subtitle="Business profile, tax & addresses" backFallback="/modules/settings/organisation" />
          <View style={ms.center}>
            <T style={ms.errTxt}>{error || 'Could not load organisation profile.'}</T>
            <Pressable onPress={load} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        </>
      ) : (
        <OrganisationFormSheet
          pageMode
          visible
          session={session}
          org={data.org}
          billing={data.billing}
          shipping={data.shipping}
          maxShipping={data.maxShipping}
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
