import * as Haptics from 'expo-haptics';
import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import {
  ApiError, LocalUploadFile, ProductDetailData, ProductDropdowns, Session,
  getGeneralSettingsData, getProductDropdowns, saveProduct,
  InvoiceProduct,
} from '@/lib/api';
import { font, lux, toDecimalText } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { ExistingAttachment, PartyAttachmentsSection } from '@/lib/PartyBankAndAttach';
import { LocationPickerSheet } from '@/lib/PartyFormPickers';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { Ionicons, Pressable, View } from '@/lib/ThemeUI';

export function ProductFormSheet({
  visible,
  session,
  editUID,
  editData,
  cloneMode = false,
  pageMode = false,
  onClose,
  onSaved,
}: {
  visible: boolean;
  session: Session;
  editUID?: number;
  editData?: ProductDetailData | null;
  cloneMode?: boolean;
  pageMode?: boolean;
  onClose: () => void;
  /** created: the new item as the transaction forms need it (only after adding a product) */
  onSaved: (created?: InvoiceProduct) => void;
}) {
  const toast = useToast();
  const decimals = Number(session.GenSettings?.DecimalPoints ?? 2);
  const isEdit = !cloneMode && !!(editUID && editUID > 0);
  const prefill = (isEdit || cloneMode) && editData?.Data;
  const [drops, setDrops] = useState<ProductDropdowns | null>(null);
  const [loadingDrops, setLoadingDrops] = useState(false);

  const [itemName, setItemName] = useState('');
  const [productType, setProductType] = useState<'Product' | 'Service'>('Product');
  const [sellingPrice, setSellingPrice] = useState('');
  const [sellingTaxOpt, setSellingTaxOpt] = useState<number>(1);
  const [purchasePrice, setPurchasePrice] = useState('');
  const [purchaseTaxOpt, setPurchaseTaxOpt] = useState<number>(1);
  const [mrp, setMrp] = useState('');
  const [taxUID, setTaxUID] = useState<number>(0);
  const [unitUID, setUnitUID] = useState<number>(0);
  const [catUID, setCatUID] = useState<number>(0);
  const [brandUID, setBrandUID] = useState<number>(0);
  const [discOptUID, setDiscOptUID] = useState<number>(1);
  const [discountVal, setDiscountVal] = useState('');
  const [hsn, setHsn] = useState('');
  const [partNo, setPartNo] = useState('');
  const [openingQty, setOpeningQty] = useState('');
  const [lowAlert, setLowAlert] = useState('');
  const [desc, setDesc] = useState('');

  const [existingAttach, setExistingAttach] = useState<ExistingAttachment[]>([]);
  const [delAttachUIDs, setDelAttachUIDs] = useState<number[]>([]);
  const [pendingAttach, setPendingAttach] = useState<LocalUploadFile[]>([]);

  const [picker, setPicker] = useState<null | 'cat' | 'brand' | 'unit' | 'gst'>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    setError('');
    setLoadingDrops(true);
    Promise.all([
      getProductDropdowns(session),
      getGeneralSettingsData(session).then((s) => s.prod).catch((): Record<string, any> => ({})),
    ])
      .then(([res, ps]) => {
        if (!alive) return;
        setDrops(res);
        if (prefill && editData?.Data) {
          const d = editData.Data;
          setItemName(cloneMode ? `${String(d.ItemName ?? '').trim()} (Copy)` : String(d.ItemName ?? ''));
          setProductType(String(d.ProductType ?? 'Product') === 'Service' ? 'Service' : 'Product');
          setSellingPrice(toDecimalText(d.SellingPrice, decimals));
          setSellingTaxOpt(Number(d.SellingPriceProductTaxUID ?? d.SellingProductTaxUID ?? d.ProductTaxUID ?? 1) || 1);
          setPurchasePrice(toDecimalText(d.PurchasePrice, decimals));
          setPurchaseTaxOpt(Number(d.PurchasePriceProductTaxUID ?? 1) || 1);
          setMrp(toDecimalText(d.MRP, decimals));
          setTaxUID(Number(d.TaxDetailsUID ?? res.taxDetails[0]?.TaxDetailsUID ?? 0));
          setUnitUID(Number(d.PrimaryUnitUID ?? res.primaryUnit[0]?.PrimaryUnitUID ?? 0));
          setCatUID(Number(d.CategoryUID ?? 0));
          setBrandUID(Number(d.BrandUID ?? 0) || 0);
          setDiscOptUID(Number(d.DiscountTypeUID ?? res.discType[0]?.DiscountTypeUID ?? 1));
          setDiscountVal(Number(d.Discount ?? 0) > 0 ? toDecimalText(d.Discount, 0) : '');
          setHsn(String(d.HSNSACCode ?? d.HSNCode ?? ''));
          setPartNo(String(d.PartNumber ?? ''));
          setLowAlert(toDecimalText(d.LowStockAlertAt, 0));
          setDesc(String(d.Description ?? ''));
          setOpeningQty('');
          const atts = !cloneMode && Array.isArray(editData.Attachments) ? editData.Attachments : [];
          setExistingAttach(
            atts
              .map((a) => ({
                uid: Number(a.AttachUID ?? a.AttachmentUID ?? 0),
                url: String(a.Url ?? a.FileUrl ?? a.FilePath ?? '').trim(),
                name: String(a.FileName ?? 'Image'),
                size: Number(a.FileSize ?? 0),
              }))
              .filter((a) => a.uid > 0 && /^https?:\/\//i.test(a.url)),
          );
          setDelAttachUIDs([]);
          setPendingAttach([]);
        } else {
          /* New product — type, discount type, tax mode and GST come from Product Settings.
             Category and Unit stay empty. */
          const defType = res.prodType.find((t) => Number(t.ProductTypeUID) === Number(ps.DefaultProductTypeUID));
          const defTaxOpt = Number(ps.DefaultProductTaxUID) || 1;
          setItemName(''); setProductType(defType?.Name === 'Service' ? 'Service' : 'Product');
          setSellingPrice(''); setSellingTaxOpt(defTaxOpt);
          setPurchasePrice(''); setPurchaseTaxOpt(defTaxOpt); setMrp(''); setDiscountVal('');
          setHsn(''); setPartNo(''); setOpeningQty(''); setLowAlert(''); setDesc('');
          setTaxUID(Number(ps.DefaultTaxDetailUID) || 0);
          setUnitUID(0);
          setCatUID(0);
          setBrandUID(0);
          setDiscOptUID(Number(ps.DefaultDiscountTypeUID) || Number(res.discType[0]?.DiscountTypeUID ?? 1));
          setExistingAttach([]); setDelAttachUIDs([]); setPendingAttach([]);
        }
      })
      .catch(() => { if (alive) setError('Could not load product dropdown options.'); })
      .finally(() => { if (alive) setLoadingDrops(false); });
    return () => { alive = false; };
  }, [visible, session, prefill, cloneMode, editData]);

  const catName = String((drops?.categories ?? []).find((c) => Number(c.CategoryUID ?? c.id) === catUID)?.Name ?? (drops?.categories ?? []).find((c) => Number(c.CategoryUID ?? c.id) === catUID)?.CategoryName ?? '');
  const brandName = String((drops?.brands ?? []).find((b) => Number(b.BrandUID ?? b.id) === brandUID)?.Name ?? (drops?.brands ?? []).find((b) => Number(b.BrandUID ?? b.id) === brandUID)?.BrandName ?? '');
  const unitName = String((drops?.primaryUnit ?? []).find((u) => Number(u.PrimaryUnitUID ?? u.id) === unitUID)?.ShortName ?? (drops?.primaryUnit ?? []).find((u) => Number(u.PrimaryUnitUID ?? u.id) === unitUID)?.Name ?? '');
  const taxName = String((drops?.taxDetails ?? []).find((tx) => Number(tx.TaxDetailsUID ?? tx.id) === taxUID)?.TaxName ?? '');

  const handleSave = async () => {
    if (saving) return;
    setError('');
    if (itemName.trim().length < 3) { setError('Item name must be at least 3 characters.'); return; }
    const sp = Number(sellingPrice);
    if (!Number.isFinite(sp) || sp <= 0) { setError('Enter a selling price greater than zero.'); return; }
    if (!taxUID || !unitUID || !catUID) { setError('Select tax rate, unit, and category.'); return; }

    const payload: Record<string, unknown> = {
      ItemName: itemName.trim(),
      ProductType: productType,
      SellingPrice: sp,
      SellingTaxOption: sellingTaxOpt,
      TaxPercentage: taxUID,
      PrimaryUnit: unitUID,
      Category: catUID,
      ...(brandUID > 0 ? { BrandUID: brandUID } : {}),
      DiscountOption: discOptUID || 1,
      Discount: discountVal.trim() ? Number(discountVal) || 0 : 0,
      ...(purchasePrice.trim() && Number(purchasePrice) > 0
        ? { PurchasePrice: Number(purchasePrice), PurchaseTaxOption: purchaseTaxOpt }
        : {}),
      ...(mrp.trim() && Number(mrp) > 0 ? { MRP: Number(mrp) } : {}),
      HSNCode: hsn.trim(),
      PartNumber: partNo.trim(),
      LowStockAlert: lowAlert.trim() ? Number(lowAlert) || 0 : 0,
      Description: desc.trim(),
      ...(!isEdit && openingQty.trim() ? { OpeningQuantity: Number(openingQty) || 0 } : {}),
      ...(delAttachUIDs.length > 0 ? { ProdAttachDeleteUIDs: delAttachUIDs.join(',') } : {}),
    };

    setSaving(true);
    try {
      const res = await saveProduct(session, payload, isEdit ? editUID : undefined, pendingAttach);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const verb = cloneMode ? 'cloned' : isEdit ? 'updated' : 'created';
      toast.success(`Product "${itemName.trim()}" ${verb} successfully.`);
      onSaved(res?.Product as InvoiceProduct | undefined);
      onClose();
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const msg = e instanceof ApiError ? e.message : 'Could not save product.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <MasterFormSheet
      visible={visible}
      pageMode={pageMode}
      title={`${cloneMode ? 'Clone' : isEdit ? 'Edit' : 'New'} Product`}
      subtitle={cloneMode ? 'Review copied item & save as new' : isEdit ? 'Update catalog item details' : 'Add a product or service'}
      icon="pricetag-outline"
      saving={saving}
      saveLabel={isEdit ? 'Update' : 'Save Product'}
      error={error}
      onClose={onClose}
      onSave={handleSave}
    >
      {loadingDrops ? (
        <View style={{ paddingVertical: 40, alignItems: 'center' }}><BrandLoader message="Loading options…" size={44} /></View>
      ) : (
        <>
          {/* 1. Basic Info */}
          <FormSectionCard title="Basic Info" subtitle="Name, type, category & brand" icon="cube-outline" iconBg={lux.sageTint} iconColor={lux.emerald}>
            <FormField label="ITEM NAME" value={itemName} onChangeText={setItemName} placeholder="Min 3 characters" required />
            <View style={st.seg}>
              {(['Product', 'Service'] as const).map((t) => (
                <Pressable key={t} onPress={() => setProductType(t)} style={[st.segBtn, productType === t && st.segBtnOn]}>
                  <Ionicons name={t === 'Product' ? 'cube-outline' : 'construct-outline'} size={14} color={productType === t ? lux.emeraldDeep : lux.inkSoft} />
                  <T style={[st.segTxt, productType === t && st.segTxtOn]}>{t}</T>
                </Pressable>
              ))}
            </View>
            <FormRow>
              <View style={{ flex: 1, gap: 4 }}>
                <T style={st.lbl}>CATEGORY <T style={{ color: lux.red }}>*</T></T>
                <Pressable onPress={() => setPicker('cat')} style={st.pickerBtn}>
                  <T style={[st.pickerTxt, !catName && { color: lux.inkSoft }]} numberOfLines={1}>{catName || 'Select category'}</T>
                  <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
                </Pressable>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <T style={st.lbl}>BRAND</T>
                <Pressable onPress={() => setPicker('brand')} style={st.pickerBtn}>
                  <T style={[st.pickerTxt, !brandName && { color: lux.inkSoft }]} numberOfLines={1}>{brandName || 'Optional'}</T>
                  <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
                </Pressable>
              </View>
            </FormRow>
          </FormSectionCard>

          {/* 2. Pricing & Tax — includes Primary Unit */}
          <FormSectionCard title="Pricing & Tax" subtitle="Sale/buy rates, unit, GST & discount" icon="cash-outline" iconBg={lux.amberTint} iconColor={lux.amber}>
            {/* Primary Unit — moved here, no default on new product */}
            <View style={{ gap: 4 }}>
              <T style={st.lbl}>PRIMARY UNIT <T style={{ color: lux.red }}>*</T></T>
              <Pressable onPress={() => setPicker('unit')} style={st.pickerBtn}>
                <T style={[st.pickerTxt, !unitName && { color: lux.inkSoft }]} numberOfLines={1}>{unitName || 'Select unit'}</T>
                <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
              </Pressable>
            </View>

            <FormRow>
              <FormField label="SELLING PRICE" value={sellingPrice} onChangeText={setSellingPrice} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" required flex={1.2} />
              <View style={{ flex: 0.9, gap: 4 }}>
                <T style={st.lbl}>TAX MODE</T>
                <View style={st.seg}>
                  <Pressable onPress={() => setSellingTaxOpt(1)} style={[st.segBtn, sellingTaxOpt === 1 && st.segBtnOn]}>
                    <T style={[st.segTxt, sellingTaxOpt === 1 && st.segTxtOn]}>Incl</T>
                  </Pressable>
                  <Pressable onPress={() => setSellingTaxOpt(2)} style={[st.segBtn, sellingTaxOpt === 2 && st.segBtnOn]}>
                    <T style={[st.segTxt, sellingTaxOpt === 2 && st.segTxtOn]}>Excl</T>
                  </Pressable>
                </View>
              </View>
            </FormRow>

            <FormRow>
              <FormField label="PURCHASE PRICE" value={purchasePrice} onChangeText={setPurchasePrice} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" flex={1.2} />
              <View style={{ flex: 0.9, gap: 4 }}>
                <T style={st.lbl}>BUY TAX</T>
                <View style={st.seg}>
                  <Pressable onPress={() => setPurchaseTaxOpt(1)} style={[st.segBtn, purchaseTaxOpt === 1 && st.segBtnOn]}>
                    <T style={[st.segTxt, purchaseTaxOpt === 1 && st.segTxtOn]}>Incl</T>
                  </Pressable>
                  <Pressable onPress={() => setPurchaseTaxOpt(2)} style={[st.segBtn, purchaseTaxOpt === 2 && st.segBtnOn]}>
                    <T style={[st.segTxt, purchaseTaxOpt === 2 && st.segTxtOn]}>Excl</T>
                  </Pressable>
                </View>
              </View>
            </FormRow>

            {/* MRP and GST Rate side by side */}
            <FormRow>
              <FormField label="MRP" value={mrp} onChangeText={setMrp} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" flex={1} />
              <View style={{ flex: 1, gap: 4 }}>
                <T style={st.lbl}>GST RATE <T style={{ color: lux.red }}>*</T></T>
                <Pressable onPress={() => setPicker('gst')} style={st.pickerBtn}>
                  <T style={[st.pickerTxt, !taxName && { color: lux.inkSoft }]} numberOfLines={1}>{taxName || 'Select GST'}</T>
                  <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
                </Pressable>
              </View>
            </FormRow>

            {/* Discount value + type in one row */}
            <FormRow>
              <FormField label="DISCOUNT" value={discountVal} onChangeText={setDiscountVal} placeholder="0" keyboardType="decimal-pad" flex={1.2} />
              {(drops?.discType ?? []).length > 0 && (
                <View style={{ flex: 0.9, gap: 4 }}>
                  <T style={st.lbl}>TYPE</T>
                  <View style={st.seg}>
                    {(drops?.discType ?? []).map((dt) => {
                      const id = Number(dt.DiscountTypeUID ?? dt.id ?? 0);
                      const on = discOptUID === id;
                      return (
                        <Pressable key={id} onPress={() => setDiscOptUID(id)} style={[st.segBtn, on && st.segBtnOn]}>
                          <T style={[st.segTxt, on && st.segTxtOn]}>{String(dt.Name || dt.TypeName || id)}</T>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}
            </FormRow>
          </FormSectionCard>

          {/* 3. Stock & Identifiers */}
          <FormSectionCard title="Stock & Identifiers" subtitle="SKU, HSN & reorder alert" icon="barcode-outline" iconBg={lux.slateTint} iconColor={lux.slate}>
            <FormRow>
              <FormField label="HSN / SAC" value={hsn} onChangeText={setHsn} placeholder="HSN code" flex={1} />
              <FormField label="PART NO. / SKU" value={partNo} onChangeText={setPartNo} placeholder="SKU" flex={1} />
            </FormRow>
            <FormRow>
              {!isEdit && <FormField label="OPENING STOCK" value={openingQty} onChangeText={setOpeningQty} placeholder="0" keyboardType="decimal-pad" flex={1} />}
              <FormField label="LOW STOCK ALERT" value={lowAlert} onChangeText={setLowAlert} placeholder="5" keyboardType="decimal-pad" flex={1} />
            </FormRow>
          </FormSectionCard>

          {/* 4. Photos & Attachments */}
          <PartyAttachmentsSection
            existing={existingAttach}
            pending={pendingAttach}
            onRemoveExisting={(uid) => {
              setExistingAttach((prev) => prev.filter((x) => x.uid !== uid));
              setDelAttachUIDs((prev) => (prev.includes(uid) ? prev : [...prev, uid]));
            }}
            onAddPending={(files) => setPendingAttach((prev) => [...prev, ...files])}
            onRemovePending={(idx) => setPendingAttach((prev) => prev.filter((_, i) => i !== idx))}
          />

          {/* 5. Description — not collapsible to avoid keyboard layout bug */}
          <FormSectionCard title="Description & Notes" subtitle="Optional item specification" icon="document-text-outline" iconBg="#F5EDF0" iconColor="#9D174D">
            <FormField label="DESCRIPTION" value={desc} onChangeText={setDesc} placeholder="Optional item notes…" multiline />
          </FormSectionCard>

          {/* Searchable Pickers */}
          <LocationPickerSheet
            visible={picker === 'cat'}
            title="Select Category"
            placeholder="Search category…"
            items={(drops?.categories ?? []).map((c) => ({ id: Number(c.CategoryUID ?? c.id ?? 0), name: String(c.Name || c.CategoryName || '') })).filter((x) => x.id > 0 && x.name)}
            selectedName={catName}
            loading={false}
            onSelect={(it) => setCatUID(it.id)}
            onClose={() => setPicker(null)}
          />
          <LocationPickerSheet
            visible={picker === 'brand'}
            title="Select Brand"
            placeholder="Search brand…"
            items={[{ id: 0, name: 'No brand' }, ...(drops?.brands ?? []).map((b) => ({ id: Number(b.BrandUID ?? b.id ?? 0), name: String(b.Name || b.BrandName || '') })).filter((x) => x.id > 0 && x.name)]}
            selectedName={brandUID > 0 ? brandName : 'No brand'}
            loading={false}
            onSelect={(it) => setBrandUID(it.id)}
            onClose={() => setPicker(null)}
          />
          <LocationPickerSheet
            visible={picker === 'unit'}
            title="Select Primary Unit"
            placeholder="Search unit…"
            items={(drops?.primaryUnit ?? []).map((u) => ({ id: Number(u.PrimaryUnitUID ?? u.id ?? 0), name: String(u.ShortName || u.Name || u.UnitName || '') })).filter((x) => x.id > 0 && x.name)}
            selectedName={unitName}
            loading={false}
            onSelect={(it) => setUnitUID(it.id)}
            onClose={() => setPicker(null)}
          />
          <LocationPickerSheet
            visible={picker === 'gst'}
            title="Select GST Rate"
            placeholder="Search GST rate…"
            items={(drops?.taxDetails ?? []).map((tx) => ({ id: Number(tx.TaxDetailsUID ?? tx.id ?? 0), name: String(tx.TaxName || `${tx.Percentage ?? 0}%`) })).filter((x) => x.id > 0 && x.name)}
            selectedName={taxName}
            loading={false}
            onSelect={(it) => setTaxUID(it.id)}
            onClose={() => setPicker(null)}
          />
        </>
      )}
    </MasterFormSheet>
  );
}

const st = StyleSheet.create({
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  seg: { flexDirection: 'row', gap: 6, height: 42 },
  segBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderRadius: 11, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE',
  },
  segBtnOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  segTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  segTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  pickerBtn: {
    height: 44, borderRadius: 11, backgroundColor: '#F7F9F7',
    borderWidth: 1, borderColor: '#DCE5DE', paddingHorizontal: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6,
  },
  pickerTxt: { flex: 1, fontFamily: font.semi, fontSize: 13.5, color: lux.ink },
});
