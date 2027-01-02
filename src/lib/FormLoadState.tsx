import { router } from 'expo-router';
import React from 'react';

import { BrandLoader } from '@/lib/BrandLoader';
import { ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { T } from '@/lib/T';
import { View } from '@/lib/ThemeUI';

/* Shown while an edit page loads its record, so an empty form can never be saved over it. */
export function FormLoadState({ title, error }: { title: string; error?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <ModuleHeader title={title} onBack={() => router.back()} />
      <View style={ms.center}>
        {error ? <T style={ms.errTxt}>{error}</T> : <BrandLoader size={44} />}
      </View>
    </View>
  );
}
