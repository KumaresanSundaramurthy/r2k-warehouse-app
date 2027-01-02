/**
 * Dedicated New Branch page (`/modules/settings/branches-new`).
 * Route ends in `-new`, so `RainbowFooter` hides automatically and the
 * `Cancel | Save` FormFooter stays pinned cleanly at the bottom.
 */
import { Stack, router } from 'expo-router';

import { useAuth } from '@/lib/auth';
import { BranchFormSheet } from '@/lib/BranchFormSheet';
import { moduleStyles as ms } from '@/lib/ModuleUI';
import { View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

export default function NewBranchPage() {
  const { session } = useAuth();
  const toast = useToast();

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/modules/settings/branches' as any);
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <BranchFormSheet
        pageMode
        visible
        session={session}
        editRow={null}
        onClose={goBack}
        onSaved={(msg) => {
          toast.success(msg);
          goBack();
        }}
      />
    </View>
  );
}
