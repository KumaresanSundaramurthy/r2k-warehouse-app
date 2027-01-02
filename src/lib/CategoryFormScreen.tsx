/**
 * Add / edit category page.
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useState } from 'react';

import { ApiError, Session, saveCategory } from '@/lib/api';
import { lux } from '@/lib/appTheme';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { PartyAttachmentsSection } from '@/lib/PartyBankAndAttach';
import { useToast } from '@/lib/Toast';
import { useAttachmentField } from '@/lib/useAttachmentField';

export function CategoryFormScreen({ session, row }: { session: Session; row?: Record<string, any> }) {
  const toast = useToast();
  const editUID = row ? Number(row.CategoryUID) : 0;
  const [name, setName] = useState(String(row?.Name ?? ''));
  const [desc, setDesc] = useState(String(row?.Description ?? ''));
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');
  const attach = useAttachmentField(session, 'Category', editUID, setFormErr);

  const handleSave = async () => {
    if (saving) return;
    setFormErr('');
    if (!name.trim()) { setFormErr('Category name is required.'); return; }
    setSaving(true);
    try {
      await saveCategory(
        session,
        {
          CategoryName: name.trim(),
          CategoryDescription: desc.trim(),
          ...(attach.deleted.length > 0 ? { CatgAttachDeleteUIDs: attach.deleted.join(',') } : {}),
        },
        editUID || undefined,
        attach.pending,
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(`Category "${name.trim()}" ${editUID ? 'updated' : 'created'}.`);
      router.back();
    } catch (e: any) {
      setFormErr(e instanceof ApiError ? e.message : 'Could not save category.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MasterFormSheet
      pageMode
      visible
      title={editUID ? 'Edit Category' : 'New Category'}
      subtitle="Organize your product catalog"
      icon="layers-outline"
      saving={saving}
      saveLabel={editUID ? 'Update' : 'Save Category'}
      error={formErr}
      onClose={() => router.back()}
      onSave={handleSave}
    >
      <FormSectionCard title="Category Details" subtitle="Name & description" icon="layers-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
        <FormField label="CATEGORY NAME" value={name} onChangeText={setName} placeholder="e.g. Spare Parts" required />
        <FormField label="DESCRIPTION" value={desc} onChangeText={setDesc} placeholder="Optional notes…" multiline />
      </FormSectionCard>
      <PartyAttachmentsSection {...attach.sectionProps} />
    </MasterFormSheet>
  );
}
