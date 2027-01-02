/**
 * Add / edit size page.
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useState } from 'react';

import { ApiError, Session, saveSize } from '@/lib/api';
import { lux, toDecimalText } from '@/lib/appTheme';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { useToast } from '@/lib/Toast';

const num = (v: unknown) => (v == null || v === '' ? '' : toDecimalText(v as string, 0));

export function SizeFormScreen({ session, row }: { session: Session; row?: Record<string, any> }) {
  const toast = useToast();
  const editUID = row ? Number(row.SizeUID) : 0;
  const [sizeName, setSizeName] = useState(String(row?.SizeName ?? ''));
  const [sizeCode, setSizeCode] = useState(String(row?.SizeCode ?? ''));
  const [length, setLength] = useState(num(row?.Length));
  const [width, setWidth] = useState(num(row?.Width));
  const [height, setHeight] = useState(num(row?.Height));
  const [weight, setWeight] = useState(num(row?.Weight));
  const [dimUOM, setDimUOM] = useState(String(row?.DimensionUOM || 'mm'));
  const [weightUOM, setWeightUOM] = useState(String(row?.WeightUOM || 'kg'));
  const [desc, setDesc] = useState(String(row?.Description ?? ''));
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const handleSave = async () => {
    if (saving) return;
    setFormErr('');
    if (!sizeName.trim()) { setFormErr('Size name is required.'); return; }
    setSaving(true);
    try {
      await saveSize(session, {
        SizeName: sizeName.trim(),
        SizeCode: sizeCode.trim(),
        Length: length.trim() || undefined,
        Width: width.trim() || undefined,
        Height: height.trim() || undefined,
        Weight: weight.trim() || undefined,
        // Set on the website only; sent back so an update does not clear them
        Depth: row?.Depth ?? undefined,
        Diameter: row?.Diameter ?? undefined,
        Thickness: row?.Thickness ?? undefined,
        DimensionUOM: dimUOM.trim() || undefined,
        WeightUOM: weightUOM.trim() || undefined,
        Description: desc.trim(),
      }, editUID || undefined);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(`Size "${sizeName.trim()}" ${editUID ? 'updated' : 'created'}.`);
      router.back();
    } catch (e: any) {
      setFormErr(e instanceof ApiError ? e.message : 'Could not save size.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MasterFormSheet
      pageMode
      visible
      title={editUID ? 'Edit Size' : 'New Size'}
      subtitle="Dimensions & weight presets"
      icon="resize-outline"
      saving={saving}
      saveLabel={editUID ? 'Update' : 'Save Size'}
      error={formErr}
      onClose={() => router.back()}
      onSave={handleSave}
    >
      <FormSectionCard title="Size Details" subtitle="Name & code" icon="resize-outline" iconBg={lux.slateTint} iconColor={lux.slate}>
        <FormRow>
          <FormField label="SIZE NAME" value={sizeName} onChangeText={setSizeName} placeholder="e.g. Large / 12mm" required flex={1.3} />
          <FormField label="CODE" value={sizeCode} onChangeText={setSizeCode} placeholder="L" flex={0.7} />
        </FormRow>
        <FormRow>
          <FormField label="LENGTH" value={length} onChangeText={setLength} placeholder="0" keyboardType="decimal-pad" flex={1} />
          <FormField label="WIDTH" value={width} onChangeText={setWidth} placeholder="0" keyboardType="decimal-pad" flex={1} />
          <FormField label="HEIGHT" value={height} onChangeText={setHeight} placeholder="0" keyboardType="decimal-pad" flex={1} />
        </FormRow>
        <FormRow>
          <FormField label="DIM. UOM" value={dimUOM} onChangeText={setDimUOM} placeholder="mm / cm / in" flex={1} />
          <FormField label="WEIGHT" value={weight} onChangeText={setWeight} placeholder="0" keyboardType="decimal-pad" flex={1} />
          <FormField label="WT. UOM" value={weightUOM} onChangeText={setWeightUOM} placeholder="kg / g" flex={1} />
        </FormRow>
        <FormField label="DESCRIPTION" value={desc} onChangeText={setDesc} placeholder="Optional notes…" multiline />
      </FormSectionCard>
    </MasterFormSheet>
  );
}
