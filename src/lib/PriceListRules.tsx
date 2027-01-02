/* "Specific Products" scope: one card per product, each with quantity tiers (per variant when it has variants). */
import React from 'react';
import { StyleSheet } from 'react-native';

import { font, lux } from '@/lib/appTheme';
import { FormField, FormRow } from '@/lib/MasterFormSheet';
import { PriceColumn, ProductBlock, Tier, cleanAmount, newTier, nextTierError } from '@/lib/priceListModel';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { Ionicons, Pressable, View } from '@/lib/ThemeUI';

export function ProductRuleCard({ block, columns, currency, decimals, cost, onChange, onChangeProduct, onRemove }: {
  block: ProductBlock;
  columns: PriceColumn[];
  currency: string;
  decimals: number;
  /** Tax-inclusive purchase cost, when below-cost prices must be flagged */
  cost?: number;
  onChange: (block: ProductBlock) => void;
  onChangeProduct: () => void;
  onRemove: () => void;
}) {
  const setTiers = (variantUID: number, tiers: Tier[]) => {
    if (variantUID) {
      onChange({ ...block, variants: block.variants.map((v) => (v.uid === variantUID ? { ...v, tiers } : v)) });
    } else if (tiers.length) {
      onChange({ ...block, tiers });
    } else {
      onRemove();
    }
  };

  return (
    <View style={st.card}>
      <View style={st.head}>
        <T style={st.name} numberOfLines={2}>{block.name}</T>
        <Pressable onPress={onChangeProduct} hitSlop={8}><Ionicons name="create-outline" size={18} color={lux.inkSoft} /></Pressable>
        <Pressable onPress={onRemove} hitSlop={8}><Ionicons name="trash-outline" size={18} color={lux.red} /></Pressable>
      </View>
      {block.variants.length ? (
        block.variants.map((v) => (
          <View key={v.uid} style={st.variant}>
            <T style={st.variantName}>{v.label}</T>
            <TierList tiers={v.tiers} columns={columns} currency={currency} decimals={decimals} cost={cost} keepOne onChange={(t) => setTiers(v.uid, t)} />
          </View>
        ))
      ) : (
        <TierList tiers={block.tiers} columns={columns} currency={currency} decimals={decimals} cost={cost} onChange={(t) => setTiers(0, t)} />
      )}
    </View>
  );
}

function TierList({ tiers, columns, currency, decimals, cost, keepOne, onChange }: {
  tiers: Tier[];
  columns: PriceColumn[];
  currency: string;
  decimals: number;
  cost?: number;
  /** A variant always keeps one row */
  keepOne?: boolean;
  onChange: (tiers: Tier[]) => void;
}) {
  const toast = useToast();

  /* The next tier starts after this Max Qty */
  const setMax = (index: number, text: string) => {
    const max = text.replace(/\D/g, '');
    onChange(tiers.map((t, i) => {
      if (i === index) return { ...t, max };
      if (i === index + 1 && Number(max) > 0) return { ...t, min: Number(max) + 1 };
      return t;
    }));
  };
  const setPrice = (index: number, uid: number, text: string) =>
    onChange(tiers.map((t, i) => (i === index ? { ...t, prices: { ...t.prices, [uid]: cleanAmount(text, decimals) } } : t)));
  const remove = (index: number) => {
    const left = tiers.filter((_, i) => i !== index);
    onChange(left.length || !keepOne ? left : [newTier()]);
  };
  const add = () => {
    const error = nextTierError(tiers, columns);
    if (error) { toast.warning(error); return; }
    onChange([...tiers, newTier(tiers.length ? Number(tiers[tiers.length - 1].max) + 1 : 1)]);
  };

  return (
    <View style={{ gap: 8 }}>
      {tiers.map((tier, index) => (
        <View key={index} style={st.tier}>
          <View style={st.tierTop}>
            <T style={st.tierName}>Tier {index + 1}</T>
            <Pressable onPress={() => remove(index)} hitSlop={8}><Ionicons name="remove-circle-outline" size={19} color={lux.red} /></Pressable>
          </View>
          <FormRow>
            <FormField label="MIN QTY" value={String(tier.min)} onChangeText={() => {}} editable={false} flex={1} />
            <FormField label="MAX QTY" value={tier.max} onChangeText={(t) => setMax(index, t)} placeholder="No limit" keyboardType="number-pad" flex={1} />
          </FormRow>
          {columns.map((c) => {
            const price = Number(tier.prices[c.uid]);
            return (
              <View key={c.uid} style={{ gap: 3 }}>
                <FormField label={`${c.label.toUpperCase()} PRICE`} value={tier.prices[c.uid] ?? ''} onChangeText={(t) => setPrice(index, c.uid, t)} placeholder="0.00" keyboardType="decimal-pad" prefix={currency} />
                {!!cost && price > 0 && price < cost && <T style={st.warn}>Below purchase cost ({currency}{cost.toFixed(decimals)})</T>}
              </View>
            );
          })}
        </View>
      ))}
      <Pressable onPress={add} style={st.addTier}>
        <Ionicons name="add" size={15} color={lux.emeraldDeep} />
        <T style={st.addTierTxt}>Add Tier</T>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  card: { borderWidth: 1, borderColor: '#DCE5DE', borderRadius: 13, padding: 10, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { flex: 1, fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  variant: { gap: 7 },
  variantName: { fontFamily: font.bold, fontSize: 12, color: lux.inkMuted },
  tier: { backgroundColor: '#F7FAF8', borderRadius: 11, padding: 9, gap: 8 },
  tierTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tierName: { fontFamily: font.bold, fontSize: 11.5, color: lux.inkSoft },
  warn: { fontFamily: font.semi, fontSize: 11, color: lux.red },
  addTier: { flexDirection: 'row', alignSelf: 'flex-start', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: lux.emerald },
  addTierTxt: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
});
