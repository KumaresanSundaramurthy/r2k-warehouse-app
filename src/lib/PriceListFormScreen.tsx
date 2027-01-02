/**
 * Add / edit page for a sales price list (Products → Price Lists).
 */
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';

import {
  ApiError, InvoiceProduct, Session, getCustomerTypes, getCustomersPage, getGeneralSettingsData,
  getGroupsForDropdown, getPriceListForEdit, getPriceListVariants, savePriceList, searchInvoiceProducts,
} from '@/lib/api';
import { font, lux, toDecimalText } from '@/lib/appTheme';
import { fmtDate } from '@/lib/datePresets';
import { FormLoadState } from '@/lib/FormLoadState';
import { CalendarSheet } from '@/lib/invoiceKit';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import {
  DiscountRow, PriceColumn, ProductBlock, blocksFromRules, cleanAmount, discountPayload, discountsError,
  newTier, rulesError, rulesPayload,
} from '@/lib/priceListModel';
import { MultiPickSheet, PickOption, ProductPickSheet } from '@/lib/PriceListPickers';
import { ProductRuleCard } from '@/lib/PriceListRules';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { Ionicons, Pressable, View } from '@/lib/ThemeUI';

type AssignedTo = 'All' | 'Groups' | 'Customers';
type Scope = 'All' | 'Specific';

const ASSIGNED: Array<[AssignedTo, string]> = [['All', 'All Customers'], ['Groups', 'Customer Groups'], ['Customers', 'Specific Customers']];
const SCOPES: Array<[Scope, string]> = [['All', 'All Products'], ['Specific', 'Specific Products']];
const BASED_ON: Array<[string, string]> = [['SellingPrice', 'Selling Price'], ['UnitPrice', 'Unit Price'], ['PurchasePrice', 'Purchase Price']];

/* Purchase cost including tax, as the website compares it */
const costOf = (p: InvoiceProduct) => {
  const price = Number(p.purchasePrice ?? 0);
  return p.purchasePriceIsIncl === false ? price * (1 + Number(p.taxPercent ?? 0) / 100) : price;
};

async function allCustomers(session: Session): Promise<PickOption[]> {
  const out: PickOption[] = [];
  for (let page = 1; ; page++) {
    const res = await getCustomersPage(session, page, '', 500);
    out.push(...res.rows.map((c: any) => ({ id: Number(c.CustomerUID), text: String(c.Name ?? '') })));
    if (!res.rows.length || out.length >= res.total) return out.sort((a, b) => a.text.localeCompare(b.text));
  }
}

function Chips<V extends string>({ options, value, onChange }: { options: Array<[V, string]>; value: V; onChange: (v: V) => void }) {
  return (
    <View style={st.chips}>
      {options.map(([key, label]) => (
        <Pressable key={key} onPress={() => onChange(key)} style={[st.chip, value === key && st.chipOn]}>
          <T style={[st.chipTxt, value === key && st.chipTxtOn]}>{label}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function PriceListFormScreen({ session, editUID = 0 }: { session: Session; editUID?: number }) {
  const toast = useToast();
  const currency = String(session.GenSettings?.CurrenySymbol ?? '₹');
  const decimals = Number(session.GenSettings?.DecimalPoints ?? 2);
  const dateFormat = String(session.GenSettings?.ListDateFormat || 'd M Y');

  const [ready, setReady] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [types, setTypes] = useState<Array<{ CustomerTypeUID: number; TypeName: string }>>([]);
  const [plName, setPlName] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [plStatus, setPlStatus] = useState<'1' | '0'>('1');
  const [priority, setPriority] = useState('1');
  const [validFrom, setValidFrom] = useState('');
  const [validTo, setValidTo] = useState('');
  const [dateFor, setDateFor] = useState<'from' | 'to' | null>(null);
  const [assignedTo, setAssignedTo] = useState<AssignedTo>('All');
  const [groupIds, setGroupIds] = useState<number[]>([]);
  const [customerIds, setCustomerIds] = useState<number[]>([]);
  const [groups, setGroups] = useState<PickOption[] | null>(null);
  const [customers, setCustomers] = useState<PickOption[] | null>(null);
  const [pickParty, setPickParty] = useState(false);
  const [scope, setScope] = useState<Scope>('All');
  const [basedOn, setBasedOn] = useState('SellingPrice');
  const [discounts, setDiscounts] = useState<Record<number, DiscountRow>>({});
  const [blocks, setBlocks] = useState<ProductBlock[]>([]);
  /* null = closed, 0 = add a product, otherwise the product being replaced */
  const [pickProduct, setPickProduct] = useState<number | null>(null);
  const [costs, setCosts] = useState<Record<number, number>>({});
  const [belowCost, setBelowCost] = useState('warn');
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState('');

  const title = editUID > 0 ? 'Edit Price List' : 'New Price List';
  const columns: PriceColumn[] = assignedTo === 'Customers' || !types.length
    ? [{ uid: 0, label: assignedTo === 'Customers' ? 'Selected Customers' : 'All Customers' }]
    : types.map((t) => ({ uid: t.CustomerTypeUID, label: t.TypeName }));
  const partyIds = assignedTo === 'Groups' ? groupIds : customerIds;
  const setPartyIds = assignedTo === 'Groups' ? setGroupIds : setCustomerIds;
  const partyOptions = assignedTo === 'Groups' ? groups : customers;

  useEffect(() => {
    let alive = true;
    Promise.all([getCustomerTypes(), editUID > 0 ? getPriceListForEdit(session, editUID) : null])
      .then(([typeList, row]) => {
        if (!alive) return;
        setTypes(typeList);
        if (row) {
          const assigned = (row.AssignedToType as AssignedTo) || 'All';
          const refs = ((row.Assignments ?? []) as Array<Record<string, any>>).map((a) => Number(a.RefUID));
          setPlName(String(row.Name ?? ''));
          setPlDesc(String(row.Description ?? ''));
          setPlStatus(Number(row.Status ?? 1) === 0 ? '0' : '1');
          setPriority(String(row.Priority ?? '1'));
          setValidFrom(String(row.ValidFrom ?? '').slice(0, 10));
          setValidTo(String(row.ValidTo ?? '').slice(0, 10));
          setAssignedTo(assigned);
          if (assigned === 'Groups') setGroupIds(refs);
          if (assigned === 'Customers') setCustomerIds(refs);
          setScope((row.Scope as Scope) || 'All');
          setBasedOn(String(row.GlobalBasedOn || 'SellingPrice'));
          setDiscounts(Object.fromEntries(((row.Discounts ?? []) as Array<Record<string, any>>).map((d) => [
            Number(d.CustomerTypeUID),
            { type: d.DiscountType, value: toDecimalText(d.DiscountValue, 0) },
          ])));
          setBlocks(blocksFromRules((row.Rules ?? []) as Array<Record<string, any>>));
        }
        setReady(true);
      })
      .catch((e: any) => { if (alive) setLoadErr(e instanceof ApiError ? e.message : 'Could not load the price list.'); });
    return () => { alive = false; };
  }, [session, editUID]);

  useEffect(() => {
    getGeneralSettingsData(session)
      .then((s) => setBelowCost(String(s.trans.BelowPurchasePriceAction ?? 'warn')))
      .catch(() => {});
  }, [session]);

  /* Names for the chosen groups / customers */
  useEffect(() => {
    if (assignedTo === 'Groups' && !groups) {
      getGroupsForDropdown(session)
        .then((list) => setGroups(list.map((g) => ({ id: Number(g.GroupUID), text: g.GroupName }))))
        .catch(() => setFormErr('Could not load customer groups.'));
    }
    if (assignedTo === 'Customers' && !customers) {
      allCustomers(session).then(setCustomers).catch(() => setFormErr('Could not load customers.'));
    }
  }, [assignedTo]);

  /* Purchase cost of saved products, for the below-cost check */
  useEffect(() => {
    if (!ready) return;
    blocks.forEach((b) => {
      if (costs[b.productUID] !== undefined) return;
      searchInvoiceProducts(session, b.name)
        .then((list) => {
          const found = list.find((p) => p.id === b.productUID);
          if (found) setCosts((c) => ({ ...c, [b.productUID]: costOf(found) }));
        })
        .catch(() => {});
    });
  }, [ready]);

  /* Price columns differ for specific customers, so entered values are cleared */
  const changeAssignedTo = (next: AssignedTo) => {
    if ((next === 'Customers') !== (assignedTo === 'Customers')) {
      setDiscounts({});
      setBlocks([]);
    }
    setAssignedTo(next);
  };

  const setDiscount = (uid: number, patch: Partial<DiscountRow>) =>
    setDiscounts((d) => ({ ...d, [uid]: { ...(d[uid] ?? { type: 'Percentage', value: '' }), ...patch } }));

  const chooseProduct = async (product: InvoiceProduct) => {
    const replacing = pickProduct;
    setPickProduct(null);
    try {
      const variants = await getPriceListVariants(session, product.id);
      const block: ProductBlock = {
        productUID: product.id,
        name: product.itemName,
        tiers: variants.length ? [] : [newTier()],
        variants: variants.map((v) => ({ uid: v.uid, label: v.label, tiers: [newTier()] })),
      };
      setCosts((c) => ({ ...c, [product.id]: costOf(product) }));
      setBlocks((list) => (replacing ? list.map((b) => (b.productUID === replacing ? block : b)) : [...list, block]));
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Could not load the product variants.');
    }
  };

  const validate = () => {
    if (!plName.trim()) return 'Price list name is required.';
    if (assignedTo === 'Groups' && !groupIds.length) return 'Please select at least one customer group.';
    if (assignedTo === 'Customers' && !customerIds.length) return 'Please select at least one customer.';
    if (scope === 'All') return discountsError(columns, discounts);
    const error = rulesError(blocks, columns);
    if (error || belowCost !== 'strict') return error;
    const low = blocks.find((b) => {
      const cost = costs[b.productUID] ?? 0;
      return rulesPayload([b], columns).some((r) => r.Price < cost);
    });
    return low ? `${low.name}: a price is below the purchase cost. Cannot save.` : '';
  };

  const submit = async () => {
    setSaving(true);
    try {
      await savePriceList(session, {
        PLUID: editUID,
        Name: plName.trim(),
        Description: plDesc.trim(),
        Status: Number(plStatus),
        Priority: Number(priority) || 1,
        ValidFrom: validFrom,
        ValidTo: validTo,
        AssignedToType: assignedTo,
        Scope: scope,
        GlobalBasedOn: basedOn,
        Assignments: JSON.stringify(assignedTo === 'All' ? [] : partyIds),
        Discounts: JSON.stringify(scope === 'All' ? discountPayload(columns, discounts) : []),
        Rules: JSON.stringify(scope === 'Specific' ? rulesPayload(blocks, columns) : []),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(`Price list "${plName.trim()}" ${editUID > 0 ? 'updated' : 'created'}.`);
      router.back();
    } catch (e: any) {
      setFormErr(e instanceof ApiError ? e.message : 'Could not save price list.');
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    if (saving) return;
    const error = validate();
    setFormErr(error);
    if (error) { toast.error(error); return; }
    if (editUID > 0) { submit(); return; }
    Alert.alert('Create Price List?', 'Once created, it is applied to matching products and affects customer pricing on transactions.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Yes, Create', onPress: submit },
    ]);
  };

  if (!ready) return <FormLoadState title={title} error={loadErr} />;

  const dateField = (label: string, value: string, emptyText: string, open: () => void, clear: () => void) => (
    <View style={{ flex: 1, gap: 4 }}>
      <T style={st.lbl}>{label}</T>
      <Pressable onPress={open} style={st.box}>
        <T style={[st.boxTxt, !value && { color: lux.inkFaint }]} numberOfLines={1}>{value ? fmtDate(value, dateFormat) : emptyText}</T>
        {value ? (
          <Pressable onPress={clear} hitSlop={10}><Ionicons name="close-circle" size={17} color={lux.inkFaint} /></Pressable>
        ) : (
          <Ionicons name="calendar-outline" size={16} color={lux.inkSoft} />
        )}
      </Pressable>
    </View>
  );

  return (
    <>
      <MasterFormSheet
        pageMode
        visible
        title={title}
        subtitle="Configure custom pricing tiers"
        icon="pricetags-outline"
        saving={saving}
        saveLabel={editUID > 0 ? 'Update' : 'Save Price List'}
        error={formErr}
        onClose={() => router.back()}
        onSave={handleSave}
      >
        <FormSectionCard title="Basic Details" subtitle="Name, validity & status" icon="pricetags-outline" iconBg={lux.tealTint} iconColor={lux.teal}>
          <FormField label="NAME" value={plName} onChangeText={setPlName} placeholder="e.g. Diwali Scheme" maxLength={150} required />
          <FormField label="PRIORITY" value={priority} onChangeText={(t) => setPriority(t.replace(/\D/g, ''))} placeholder="1" keyboardType="number-pad" hint="Higher = applied first" />
          <View style={{ gap: 5 }}>
            <T style={st.lbl}>STATUS</T>
            <Chips options={[['1', 'Active'], ['0', 'Inactive']]} value={plStatus} onChange={setPlStatus} />
          </View>
          <FormRow>
            {dateField('VALID FROM', validFrom, 'Permanent', () => setDateFor('from'), () => setValidFrom(''))}
            {dateField('VALID TO', validTo, 'No expiry', () => setDateFor('to'), () => setValidTo(''))}
          </FormRow>
          <FormField label="DESCRIPTION" value={plDesc} onChangeText={setPlDesc} placeholder="Optional notes…" multiline />
        </FormSectionCard>

        <FormSectionCard title="Assigned To" subtitle="Who does this price list apply to?" icon="people-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
          <Chips options={ASSIGNED} value={assignedTo} onChange={changeAssignedTo} />
          {assignedTo === 'All' ? (
            <T style={st.note}>Resolves by customer type automatically.</T>
          ) : (
            <View style={{ gap: 8 }}>
              <Pressable onPress={() => setPickParty(true)} style={st.box}>
                <T style={st.boxTxt}>{assignedTo === 'Groups' ? 'Select groups' : 'Select customers'} ({partyIds.length})</T>
                <Ionicons name="chevron-down" size={16} color={lux.inkSoft} />
              </Pressable>
              <View style={st.chips}>
                {partyIds.map((id) => (
                  <Pressable key={id} onPress={() => setPartyIds((p) => p.filter((x) => x !== id))} style={[st.chip, st.chipOn, st.tag]}>
                    <T style={st.chipTxtOn}>{partyOptions?.find((o) => o.id === id)?.text ?? (partyOptions ? `#${id}` : 'Loading…')}</T>
                    <Ionicons name="close" size={13} color={lux.emeraldDeep} />
                  </Pressable>
                ))}
              </View>
            </View>
          )}
        </FormSectionCard>

        <FormSectionCard title="Scope" subtitle="Blanket discount, or price per product" icon="cube-outline" iconBg={lux.amberTint} iconColor={lux.amber}>
          <Chips options={SCOPES} value={scope} onChange={setScope} />
          <T style={st.note}>{scope === 'All' ? 'One discount that applies to the entire catalog.' : 'Exact price per product, with quantity breaks. Prices are tax-inclusive.'}</T>
        </FormSectionCard>

        {scope === 'All' ? (
          <FormSectionCard title="Discount Settings" subtitle="0 with No Discount skips a type" icon="pricetag-outline" iconBg={lux.tealTint} iconColor={lux.teal}>
            <View style={{ gap: 5 }}>
              <T style={st.lbl}>DISCOUNT BASED ON</T>
              <Chips options={BASED_ON} value={basedOn} onChange={setBasedOn} />
            </View>
            {columns.map((c) => {
              const row = discounts[c.uid] ?? { type: 'Percentage', value: '' };
              return (
                <View key={c.uid} style={st.discount}>
                  <T style={st.discountName}>{c.label}</T>
                  <Chips
                    options={[['Percentage', '% Discount'], ['Fixed', `Fixed (${currency})`], ['NoDiscount', 'No Discount']]}
                    value={row.type}
                    onChange={(type) => setDiscount(c.uid, type === 'NoDiscount' ? { type, value: '0' } : { type })}
                  />
                  {row.type !== 'NoDiscount' && (
                    <FormField label="VALUE" value={row.value} onChangeText={(t) => setDiscount(c.uid, { value: cleanAmount(t, decimals) })} placeholder="0" keyboardType="decimal-pad" prefix={row.type === 'Fixed' ? currency : '%'} required />
                  )}
                </View>
              );
            })}
          </FormSectionCard>
        ) : (
          <FormSectionCard title="Price Rules" subtitle="Price per product" icon="list-outline" iconBg={lux.tealTint} iconColor={lux.teal}>
            {!blocks.length && <T style={st.note}>No product rules yet. Tap Add Product to define prices.</T>}
            {blocks.map((b) => (
              <ProductRuleCard
                key={b.productUID}
                block={b}
                columns={columns}
                currency={currency}
                decimals={decimals}
                cost={belowCost === 'strict' || belowCost === 'warn' ? costs[b.productUID] : undefined}
                onChange={(next) => setBlocks((list) => list.map((x) => (x.productUID === b.productUID ? next : x)))}
                onChangeProduct={() => setPickProduct(b.productUID)}
                onRemove={() => setBlocks((list) => list.filter((x) => x.productUID !== b.productUID))}
              />
            ))}
            <Pressable onPress={() => setPickProduct(0)} style={st.addBtn}>
              <Ionicons name="add" size={16} color={lux.emeraldDeep} />
              <T style={st.chipTxtOn}>Add Product</T>
            </Pressable>
          </FormSectionCard>
        )}
      </MasterFormSheet>

      <CalendarSheet
        visible={!!dateFor}
        title={dateFor === 'to' ? 'Valid To' : 'Valid From'}
        value={dateFor === 'to' ? validTo : validFrom}
        onClose={() => setDateFor(null)}
        onSelect={(ymd) => (dateFor === 'to' ? setValidTo(ymd) : setValidFrom(ymd))}
      />
      <MultiPickSheet
        visible={pickParty}
        title={assignedTo === 'Groups' ? 'Customer Groups' : 'Customers'}
        options={partyOptions ?? []}
        loading={!partyOptions}
        selected={partyIds}
        onToggle={(id) => setPartyIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
        onClose={() => setPickParty(false)}
      />
      <ProductPickSheet
        visible={pickProduct !== null}
        session={session}
        taken={blocks.map((b) => b.productUID)}
        onPick={chooseProduct}
        onClose={() => setPickProduct(null)}
      />
    </>
  );
}

const st = StyleSheet.create({
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  box: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 43, borderRadius: 11, borderWidth: 1, borderColor: '#DCE5DE', backgroundColor: '#F7F9F7', paddingHorizontal: 12 },
  boxTxt: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink },
  note: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: '#F3F6F4', borderWidth: 1, borderColor: '#DCE5DE' },
  chipOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  chipTxt: { fontFamily: font.semi, fontSize: 12, color: lux.inkSoft },
  chipTxtOn: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
  discount: { gap: 8, borderTopWidth: 1, borderTopColor: '#EAEFEA', paddingTop: 10 },
  discountName: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  addBtn: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 5, height: 40, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: lux.emerald },
});
