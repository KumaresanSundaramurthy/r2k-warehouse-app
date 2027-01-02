/**
 * Add / edit brand page.
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useState } from 'react';

import { ApiError, Session, saveBrand } from '@/lib/api';
import { lux } from '@/lib/appTheme';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { PartyAttachmentsSection } from '@/lib/PartyBankAndAttach';
import { useToast } from '@/lib/Toast';
import { useAttachmentField } from '@/lib/useAttachmentField';

export function BrandFormScreen({ session, row }: { session: Session; row?: Record<string, any> }) {
  const toast = useToast();
  const editUID = row ? Number(row.BrandUID) : 0;
  const [brandName, setBrandName] = useState(String(row?.BrandName ?? ''));
  const [brandCode, setBrandCode] = useState(String(row?.BrandCode ?? ''));
  const [desc, setDesc] = useState(String(row?.Description ?? ''));
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const attach = useAttachmentField(session, 'Brand', editUID, setFormErr);

  const handleSave = async () => {
    if (saving) return;
    setFormErr('');
    if (brandName.trim().length < 2) { setFormErr('Brand name must be at least 2 characters.'); return; }
    setSaving(true);
    try {
      await saveBrand(
        session,
        {
          BrandName: brandName.trim(),
          BrandCode: brandCode.trim(),
          Description: desc.trim(),
          ...(attach.deleted.length > 0 ? { BrandAttachDeleteUIDs: attach.deleted.join(',') } : {}),
        },
        editUID || undefined,
        attach.pending,
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(`Brand "${brandName.trim()}" ${editUID ? 'updated' : 'created'}.`);
      router.back();
    } catch (e: any) {
      setFormErr(e instanceof ApiError ? e.message : 'Could not save brand.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MasterFormSheet
      pageMode
      visible
      title={editUID ? 'Edit Brand' : 'New Brand'}
      subtitle="Manage manufacturers & labels"
      icon="ribbon-outline"
      saving={saving}
      saveLabel={editUID ? 'Update' : 'Save Brand'}
      error={formErr}
      onClose={() => router.back()}
      onSave={handleSave}
    >
      <FormSectionCard title="Brand Details" subtitle="Identity & logo" icon="ribbon-outline" iconBg={lux.amberTint} iconColor={lux.amber}>
        <FormField label="BRAND NAME" value={brandName} onChangeText={setBrandName} placeholder="e.g. Bosch" required />
        <FormField label="BRAND CODE" value={brandCode} onChangeText={setBrandCode} placeholder="Optional short code" />
        <FormField label="DESCRIPTION" value={desc} onChangeText={setDesc} placeholder="Optional notes…" multiline />
      </FormSectionCard>
      <PartyAttachmentsSection {...attach.sectionProps} />
    </MasterFormSheet>
  );
}
