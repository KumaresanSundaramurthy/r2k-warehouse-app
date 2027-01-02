/**
 * Add / edit page for a combo group (Products → Groups).
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import {
  ApiError, ProductDropdowns, Session, getComboDetail, getGeneralSettingsData, getProductDropdowns, saveComboItem, searchItemsForBOM,
} from '@/lib/api';
import { font, lux, toDecimalText } from '@/lib/appTheme';
import { FormLoadState } from '@/lib/FormLoadState';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { LocationPickerSheet } from '@/lib/PartyFormPickers';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { Ionicons, Pressable, TextInput, View } from '@/lib/ThemeUI';

type Component = { ItemUID: number; Name: string; Qty: number };

export function ComboFormScreen({ session, editUID }: { session: Session; editUID?: number }) {
  const toast = useToast();
  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [drops, setDrops] = useState<ProductDropdowns | null>(null);
  const [comboName, setComboName] = useState('');
  const [sellPrice, setSellPrice] = useState('');
  const [buyPrice, setBuyPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [taxUID, setTaxUID] = useState(0);
  const [unitUID, setUnitUID] = useState(0);
  const [desc, setDesc] = useState('');
  const [components, setComponents] = useState<Component[]>([]);
  const [bomQuery, setBomQuery] = useState('');
  const [bomOpts, setBomOpts] = useState<Array<Record<string, any>>>([]);
  const [taxOpen, setTaxOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const title = editUID ? 'Edit Combo Group' : 'New Combo Group';

  useEffect(() => {
    let alive = true;
    Promise.all([
      getProductDropdowns(session),
      editUID ? getComboDetail(session, editUID) : Promise.resolve(null),
      getGeneralSettingsData(session).then((s) => s.prod).catch((): Record<string, any> => ({})),
    ])
      .then(([d, detail, ps]) => {
        if (!alive) return;
        setDrops(d);
        const row = detail?.Data;
        const decimals = Number(session.GenSettings?.DecimalPoints ?? 2);
        if (row) {
          setComboName(String(row.ItemName ?? ''));
          setSellPrice(toDecimalText(row.SellingPrice, decimals));
          setBuyPrice(toDecimalText(row.PurchasePrice, decimals));
          setMrp(toDecimalText(row.MRP, decimals));
          setDesc(String(row.Description ?? ''));
          setComponents(
            (detail?.Components ?? []).map((c) => ({
              ItemUID: Number(c.ChildProductUID ?? 0),
              Name: String(c.ItemName ?? ''),
              Qty: Number(c.Quantity ?? 1) || 1,
            })).filter((c) => c.ItemUID > 0),
          );
        }
        const defTax = Number(ps.DefaultTaxDetailUID) || Number(d.taxDetails[0]?.TaxDetailsUID ?? 0);
        setTaxUID(Number(row?.TaxDetailsUID ?? defTax));
        setUnitUID(Number(row?.PrimaryUnitUID ?? d.primaryUnit[0]?.PrimaryUnitUID ?? 0));
        setReady(true);
      })
      .catch((e: any) => { if (alive) setLoadErr(e instanceof ApiError ? e.message : 'Could not load the combo group.'); });
    return () => { alive = false; };
  }, [session, editUID]);

  useEffect(() => {
    const t = setTimeout(() => {
      searchItemsForBOM(session, bomQuery).then(setBomOpts).catch(() => setBomOpts([]));
    }, 240);
    return () => clearTimeout(t);
  }, [bomQuery, session]);

  const handleSave = async () => {
    if (saving) return;
    setFormErr('');
    if (!comboName.trim()) { setFormErr('Group / combo name is required.'); return; }
    if (!Number(sellPrice) || Number(sellPrice) <= 0) { setFormErr('Enter a valid selling price.'); return; }
    if (components.length < 2) { setFormErr('Add at least 2 component items to create a combo group.'); return; }
    setSaving(true);
    try {
      await saveComboItem(session, {
        ComboName: comboName.trim(),
        ComboSellingPrice: Number(sellPrice),
        ComboPurchasePrice: Number(buyPrice) || 0,
        ComboMRP: Number(mrp) || 0,
        ComboTaxPercentage: taxUID || 1,
        ComboSellingTaxOption: 1,
        ComboPurchaseTaxOption: 1,
        ComboPrimaryUnit: unitUID || 1,
        ComboDescription: desc.trim(),
        ComboComponentsData: JSON.stringify(components.map((c) => ({ ItemUID: c.ItemUID, Qty: c.Qty }))),
      }, editUID);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(`Combo "${comboName.trim()}" ${editUID ? 'updated' : 'created'}.`);
      router.back();
    } catch (e: any) {
      setFormErr(e instanceof ApiError ? e.message : 'Could not save combo group.');
    } finally {
      setSaving(false);
    }
  };

  if (!ready) return <FormLoadState title={title} error={loadErr} />;

  const taxes = (drops?.taxDetails ?? []).map((tx) => ({ id: Number(tx.TaxDetailsUID ?? 0), name: String(tx.TaxName || `${tx.Percentage ?? 0}%`) }));
  const taxName = taxes.find((t) => t.id === taxUID)?.name ?? '';
  const setQty = (idx: number, step: number) => setComponents((p) => p.map((x, i) => (i === idx ? { ...x, Qty: Math.max(1, x.Qty + step) } : x)));

  return (
    <>
      <MasterFormSheet
        pageMode
        visible
        title={title}
        subtitle="Combine at least 2 items into a bundle"
        icon="git-merge-outline"
        saving={saving}
        saveLabel={editUID ? 'Update' : 'Save Combo'}
        error={formErr}
        onClose={() => router.back()}
        onSave={handleSave}
      >
        <FormSectionCard title="Bundle Details" subtitle="Name & description" icon="git-merge-outline" iconBg={lux.violetTint} iconColor={lux.violet}>
          <FormField label="COMBO NAME" value={comboName} onChangeText={setComboName} placeholder="e.g. Starter Service Kit" required />
          <FormField label="DESCRIPTION" value={desc} onChangeText={setDesc} placeholder="Optional bundle description…" multiline />
        </FormSectionCard>

        <FormSectionCard title="Pricing & Tax" subtitle="Bundle rates & GST" icon="cash-outline" iconBg={lux.amberTint} iconColor={lux.amber}>
          <FormRow>
            <FormField label="SELLING PRICE" value={sellPrice} onChangeText={setSellPrice} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" required flex={1} />
            <FormField label="PURCHASE PRICE" value={buyPrice} onChangeText={setBuyPrice} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" flex={1} />
          </FormRow>
          <FormRow>
            <FormField label="MRP" value={mrp} onChangeText={setMrp} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" flex={1} />
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>GST RATE</T>
              <Pressable onPress={() => setTaxOpen(true)} style={st.pickerBtn}>
                <T style={[st.pickerTxt, !taxName && { color: lux.inkSoft }]} numberOfLines={1}>{taxName || 'Select GST'}</T>
                <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
              </Pressable>
            </View>
          </FormRow>
        </FormSectionCard>

        <FormSectionCard title="Component Items" subtitle={`${components.length} selected (min 2)`} icon="cube-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
          {components.map((c, idx) => (
            <View key={c.ItemUID} style={st.compRow}>
              <T style={st.compName} numberOfLines={1}>{c.Name}</T>
              <Pressable onPress={() => setQty(idx, -1)} style={st.qtyBtn}>
                <Ionicons name="remove" size={14} color={lux.ink} />
              </Pressable>
              <T style={st.qtyNum}>{c.Qty}</T>
              <Pressable onPress={() => setQty(idx, 1)} style={st.qtyBtn}>
                <Ionicons name="add" size={14} color={lux.ink} />
              </Pressable>
              <Pressable onPress={() => setComponents((p) => p.filter((_, i) => i !== idx))} hitSlop={6}>
                <Ionicons name="trash-outline" size={16} color={lux.red} />
              </Pressable>
            </View>
          ))}
          <TextInput
            value={bomQuery}
            onChangeText={setBomQuery}
            placeholder="Search item to add…"
            placeholderTextColor={lux.inkSoft}
            style={st.searchInp}
          />
          <View style={{ gap: 6 }}>
            {bomOpts.slice(0, 6).map((it) => {
              const uid = Number(it.ProductUID ?? it.id ?? 0);
              const nm = String(it.ItemName ?? it.text ?? it.Name ?? '');
              const already = components.some((c) => c.ItemUID === uid);
              return (
                <Pressable
                  key={uid}
                  disabled={already}
                  onPress={() => setComponents((p) => [...p, { ItemUID: uid, Name: nm, Qty: 1 }])}
                  style={[st.optRow, already && { opacity: 0.45 }]}
                >
                  <T style={st.optTxt} numberOfLines={1}>{nm}</T>
                  <Ionicons name={already ? 'checkmark-circle' : 'add-circle-outline'} size={18} color={already ? lux.emerald : lux.inkSoft} />
                </Pressable>
              );
            })}
          </View>
        </FormSectionCard>
      </MasterFormSheet>

      <LocationPickerSheet
        visible={taxOpen}
        title="GST Rate"
        placeholder="Search GST rate…"
        items={taxes.filter((t) => t.id > 0)}
        selectedName={taxName}
        loading={false}
        onSelect={(item) => setTaxUID(Number(item.id) || 0)}
        onClose={() => setTaxOpen(false)}
      />
    </>
  );
}

const st = StyleSheet.create({
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  pickerBtn: { height: 43, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: '#DCE5DE', backgroundColor: '#F7F9F7' },
  pickerTxt: { flex: 1, fontFamily: font.semi, fontSize: 13, color: lux.ink },
  compRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#EEF2EF' },
  compName: { flex: 1, fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  qtyBtn: { width: 26, height: 26, borderRadius: 8, backgroundColor: lux.surfaceSoft, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: lux.line },
  qtyNum: { fontFamily: font.bold, fontSize: 13, color: lux.ink, minWidth: 20, textAlign: 'center' },
  searchInp: { height: 40, borderRadius: 10, borderWidth: 1, borderColor: '#DCE5DE', backgroundColor: '#F7F9F7', paddingHorizontal: 11, fontFamily: font.med, fontSize: 13, color: lux.ink },
  optRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 11, paddingVertical: 9, borderRadius: 10, backgroundColor: '#F8FAF8', borderWidth: 1, borderColor: '#E3EBE5' },
  optTxt: { flex: 1, fontFamily: font.semi, fontSize: 12.5, color: lux.ink },
});
