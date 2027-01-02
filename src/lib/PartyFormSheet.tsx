/**
 * Sectioned mobile-first Add / Edit / Clone Form Sheet for Customers & Vendors.
 * Aligned with CI3 `customers/forms/modal_body.php` and NestJS `customer-form.mapper.ts`.
 */
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Switch,
} from 'react-native';

import {
  ApiError, CityItem, CountryItem, LocalUploadFile, PartyDetailData, Session, StateItem,
  fetchGstinDetails, getCitiesOfState, getCountries, getCustomerTypes, getCustomersPage,
  getGroupsForDropdown, getNextCustomerNumber, getNextVendorNumber, getStatesOfCountry,
  saveCustomer, saveVendor,
} from '@/lib/api';
import { font, lux, toDecimalText } from '@/lib/appTheme';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import {
  BankRow, ExistingAttachment, PartyAttachmentsSection, PartyBankSection,
} from '@/lib/PartyBankAndAttach';
import { CountryPickerSheet, DobPickerSheet, LocationPickerSheet } from '@/lib/PartyFormPickers';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import {
  validateDateOfBirth, validateEmail, validateGSTIN, validateMobileNumber, validatePAN,
} from '@/lib/validation';
import { Ionicons, Pressable, ScrollView, TextInput, View } from '@/lib/ThemeUI';

type CustTypeItem = { CustomerTypeUID: number; TypeName: string; IsDefault: number };

export function PartyFormSheet({
  visible,
  role,
  session,
  editUID,
  editData,
  cloneMode = false,
  onClose,
  onSaved,
  pageMode = false,
}: {
  visible: boolean;
  role: 'customer' | 'vendor';
  session: Session;
  editUID?: number;
  editData?: PartyDetailData | null;
  cloneMode?: boolean;
  onClose: () => void;
  onSaved: () => void;
  pageMode?: boolean;
}) {
  const isCust = role === 'customer';
  const toast = useToast();
  const isEdit = !cloneMode && !!(editUID && editUID > 0);
  const prefill = (isEdit || cloneMode) && editData?.Data;

  /* Section 1 — General Details */
  const [partyNumber, setPartyNumber] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [countryCode, setCountryCode] = useState('+91');
  const [countryISO2, setCountryISO2] = useState('IN');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [dob, setDob] = useState('');
  const [custTypes, setCustTypes] = useState<CustTypeItem[]>([]);
  const [custTypeUID, setCustTypeUID] = useState<number>(0);
  const [allowPortal, setAllowPortal] = useState(false);

  /* Customer Group assignment (Customers only) */
  const [groupsList, setGroupsList] = useState<Array<{ GroupUID: number; GroupName: string; GroupCode?: string | null; GroupType?: string | null }>>([]);
  const [groupUID, setGroupUID] = useState<number>(0);
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);

  /* Vendor -> Customer Linking (Vendors, create mode only) */
  const [linkMode, setLinkMode] = useState<'none' | 'NewCustomer' | 'ExistingCustomer'>('none');
  const [linkCustUID, setLinkCustUID] = useState<number>(0);
  const [linkCustName, setLinkCustName] = useState('');
  const [linkCustSearch, setLinkCustSearch] = useState('');
  const [linkCustOpts, setLinkCustOpts] = useState<Array<{ id: number; name: string; sub?: string }>>([]);
  const [linkCustLoading, setLinkCustLoading] = useState(false);

  /* Bank & UPI CRUD */
  const [bankRows, setBankRows] = useState<BankRow[]>([]);
  const [delBankIds, setDelBankIds] = useState<number[]>([]);

  /* Attachments (max 3 images / 3 MB total) */
  const [existingAttach, setExistingAttach] = useState<ExistingAttachment[]>([]);
  const [delAttachUIDs, setDelAttachUIDs] = useState<number[]>([]);
  const [pendingAttach, setPendingAttach] = useState<LocalUploadFile[]>([]);

  /* Location data & picker states */
  const [countries, setCountries] = useState<CountryItem[]>([]);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [dobPickerOpen, setDobPickerOpen] = useState(false);

  const [statesList, setStatesList] = useState<StateItem[]>([]);
  const [statesLoading, setStatesLoading] = useState(false);
  const [bCities, setBCities] = useState<CityItem[]>([]);
  const [bCitiesLoading, setBCitiesLoading] = useState(false);
  const [sCities, setSCities] = useState<CityItem[]>([]);
  const [sCitiesLoading, setSCitiesLoading] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<null | 'bState' | 'bCity' | 'sState' | 'sCity'>(null);

  /* Section 2 — Company & Tax */
  const [gstin, setGstin] = useState('');
  const [gstinValidated, setGstinValidated] = useState(false);
  const [gstinFetching, setGstinFetching] = useState(false);
  const [gstinMsg, setGstinMsg] = useState('');
  const [gstinErr, setGstinErr] = useState('');
  const [pan, setPan] = useState('');
  const [company, setCompany] = useState('');

  /* Section 3 — Opening Balance & Credit Terms */
  const [openBal, setOpenBal] = useState('');
  const [balType, setBalType] = useState<'Debit' | 'Credit'>(isCust ? 'Debit' : 'Credit');
  const [creditLimit, setCreditLimit] = useState('');
  const [creditDays, setCreditDays] = useState('30');
  const [discountPct, setDiscountPct] = useState('0');
  const [discDropOpen, setDiscDropOpen] = useState(false);

  /* Section 4 — Billing Address */
  const [bLine1, setBLine1] = useState('');
  const [bLine2, setBLine2] = useState('');
  const [bCityId, setBCityId] = useState<number>(0);
  const [bCity, setBCity] = useState('');
  const [bStateId, setBStateId] = useState<number>(0);
  const [bStateISO2, setBStateISO2] = useState('');
  const [bState, setBState] = useState('');
  const [bPincode, setBPincode] = useState('');

  /* Section 5 — Shipping Address */
  const [sameAsBilling, setSameAsBilling] = useState(true);
  const [sLine1, setSLine1] = useState('');
  const [sLine2, setSLine2] = useState('');
  const [sCityId, setSCityId] = useState<number>(0);
  const [sCity, setSCity] = useState('');
  const [sStateId, setSStateId] = useState<number>(0);
  const [sStateISO2, setSStateISO2] = useState('');
  const [sState, setSState] = useState('');
  const [sPincode, setSPincode] = useState('');

  /* Section 6 — Other Details */
  const [tagsText, setTagsText] = useState('');
  const [ccEmailsText, setCcEmailsText] = useState('');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  /* Load Countries once when form opens */
  useEffect(() => {
    if (!visible) return;
    setCountriesLoading(true);
    getCountries()
      .then((list) => setCountries(list))
      .catch(() => {})
      .finally(() => setCountriesLoading(false));
  }, [visible]);

  /* Load States whenever Country ISO2 changes */
  useEffect(() => {
    if (!visible || !countryISO2) return;
    setStatesLoading(true);
    getStatesOfCountry(countryISO2)
      .then((list) => setStatesList(list))
      .catch(() => setStatesList([]))
      .finally(() => setStatesLoading(false));
  }, [visible, countryISO2]);

  /* Auto-match Billing/Shipping state ISO2 if loaded from existing text */
  useEffect(() => {
    if (!statesList.length) return;
    if (bState && !bStateISO2) {
      const m = statesList.find((x) => x.name.toLowerCase() === bState.toLowerCase() || String(x.id) === String(bStateId));
      if (m) { setBStateISO2(m.iso2); setBStateId(m.id); setBState(m.name); }
    }
    if (sState && !sStateISO2) {
      const m = statesList.find((x) => x.name.toLowerCase() === sState.toLowerCase() || String(x.id) === String(sStateId));
      if (m) { setSStateISO2(m.iso2); setSStateId(m.id); setSState(m.name); }
    }
  }, [statesList, bState, bStateISO2, bStateId, sState, sStateISO2, sStateId]);

  /* Load Cities for Billing & Shipping when their State ISO2 changes */
  useEffect(() => {
    if (!visible || !countryISO2 || !bStateISO2) { setBCities([]); return; }
    setBCitiesLoading(true);
    getCitiesOfState(countryISO2, bStateISO2)
      .then((list) => setBCities(list))
      .catch(() => setBCities([]))
      .finally(() => setBCitiesLoading(false));
  }, [visible, countryISO2, bStateISO2]);

  useEffect(() => {
    if (!visible || !countryISO2 || !sStateISO2) { setSCities([]); return; }
    setSCitiesLoading(true);
    getCitiesOfState(countryISO2, sStateISO2)
      .then((list) => setSCities(list))
      .catch(() => setSCities([]))
      .finally(() => setSCitiesLoading(false));
  }, [visible, countryISO2, sStateISO2]);

  /* Load Customer Types & Groups once when Customer form opens */
  useEffect(() => {
    if (!visible || !isCust) return;
    getCustomerTypes()
      .then((list) => {
        setCustTypes(list);
        if (!prefill && list.length > 0) {
          const def = list.find((x) => x.IsDefault === 1) ?? list[0];
          setCustTypeUID((prev) => (prev > 0 ? prev : def.CustomerTypeUID));
        }
      })
      .catch(() => {});
    getGroupsForDropdown(session)
      .then((list) => setGroupsList(list))
      .catch(() => setGroupsList([]));
  }, [visible, isCust, prefill, session]);

  /* Load Next Customer/Vendor Number on Create */
  useEffect(() => {
    if (!visible || isEdit) return;
    (isCust ? getNextCustomerNumber(session) : getNextVendorNumber(session))
      .then((num) => setPartyNumber(num))
      .catch(() => {});
  }, [visible, isEdit, isCust, session]);

  /* Search Customers for Vendor -> Link Existing Customer */
  useEffect(() => {
    if (!visible || isCust || isEdit || linkMode !== 'ExistingCustomer') return;
    const t = setTimeout(() => {
      setLinkCustLoading(true);
      getCustomersPage(session, 1, linkCustSearch.trim(), 15)
        .then((res) => {
          setLinkCustOpts(
            res.rows.map((r) => ({
              id: Number(r.CustomerUID),
              name: String(r.Name ?? ''),
              sub: [r.Area, r.MobileNumber].filter(Boolean).join(' · '),
            })),
          );
        })
        .catch(() => setLinkCustOpts([]))
        .finally(() => setLinkCustLoading(false));
    }, 260);
    return () => clearTimeout(t);
  }, [visible, isCust, isEdit, linkMode, linkCustSearch, session]);

  useEffect(() => {
    if (!visible) return;
    setError('');
    if (prefill && editData?.Data) {
      const d = editData.Data;
      const b = editData.BillingAddr ?? {};
      const s = editData.ShippingAddr ?? {};
      const hasShip = !!(s.Line1 || s.Line2 || s.CityText || s.City || s.Pincode);

      setName(cloneMode ? `${String(d.Name ?? '').trim()} (Copy)` : String(d.Name ?? ''));
      setPartyNumber(isEdit ? String(d.CustomerNumber ?? d.VendorNumber ?? '') : '');
      setArea(String(d.Area ?? ''));
      setCountryCode(String(d.CountryCode || '+91'));
      setCountryISO2(String(d.CountryISO2 || 'IN').toUpperCase());
      setMobile(String(d.MobileNumber ?? ''));
      setEmail(String(d.EmailAddress ?? ''));
      setContactPerson(String(d.ContactPerson ?? ''));
      setDob(String(d.DateOfBirth ?? '').slice(0, 10));
      setCustTypeUID(Number(d.CustomerTypeUID ?? 0));
      setGroupUID(Number(d.GroupUID ?? 0));
      setAllowPortal(Number(d.AllowPortalAccess ?? 0) === 1);
      setLinkMode('none'); setLinkCustUID(0); setLinkCustName(''); setLinkCustSearch('');

      /* Bank & UPI rows */
      const banks = Array.isArray(editData.BankDetails) ? editData.BankDetails : [];
      setBankRows(
        banks.map((b, i) => ({
          id: cloneMode ? `New-${Date.now()}-${i}` : Number(b.CustBankDetUID ?? b.VendBankDetUID ?? `New-${i}`),
          type: String(b.Type ?? (b.UPI_Id && !b.BankAccountNumber ? 'UPI' : 'Bank')) === 'UPI' ? 'UPI' : 'Bank',
          accNumber: String(b.BankAccountNumber ?? ''),
          ifsc: String(b.BankIFSC_Code ?? ''),
          branch: String(b.BankBranchName ?? ''),
          holder: String(b.BankAccountHolderName ?? ''),
          upiId: String(b.UPI_Id ?? ''),
        })),
      );
      setDelBankIds([]);

      /* Existing attachments (only on edit; clones start empty) */
      const atts = !cloneMode && Array.isArray(editData.Attachments) ? editData.Attachments : [];
      setExistingAttach(
        atts
          .map((a) => ({
            uid: Number(a.AttachUID ?? a.CustAttachUID ?? a.VendAttachUID ?? 0),
            url: String(a.Url ?? a.FilePath ?? '').trim(),
            name: String(a.FileName ?? 'Image'),
            size: Number(a.FileSize ?? 0),
          }))
          .filter((a) => a.uid > 0 && /^https?:\/\//i.test(a.url)),
      );
      setDelAttachUIDs([]);
      setPendingAttach([]);

      setGstin(String(d.GSTIN ?? ''));
      setGstinValidated(!cloneMode && Number(d.GSTINValidated ?? 0) === 1);
      setGstinMsg(!cloneMode && Number(d.GSTINValidated ?? 0) === 1 ? 'GSTIN is validated' : '');
      setGstinErr('');
      setPan(String(d.PANNumber ?? ''));
      setCompany(String(d.CompanyName ?? ''));

      setOpenBal(cloneMode ? '' : toDecimalText(d.OpeningBalance ?? d.DebitCreditAmount, Number(session.GenSettings?.DecimalPoints ?? 2)));
      setBalType((d.OpeningBalType ?? d.DebitCreditType ?? (isCust ? 'Debit' : 'Credit')) === 'Credit' ? 'Credit' : 'Debit');
      setCreditLimit(toDecimalText(d.CreditLimit, Number(session.GenSettings?.DecimalPoints ?? 2)));
      setCreditDays(String(d.CreditPeriod ?? '30'));
      setDiscountPct(toDecimalText(d.DiscountPercent ?? 0, 0));

      setBLine1(String(b.Line1 ?? ''));
      setBLine2(String(b.Line2 ?? ''));
      setBCityId(Number(b.City ?? 0) || 0);
      setBCity(String(b.CityText ?? b.CityName ?? ''));
      setBStateId(Number(b.State ?? 0) || 0);
      setBStateISO2('');
      setBState(String(b.StateText ?? b.StateName ?? ''));
      setBPincode(String(b.Pincode ?? ''));

      setSameAsBilling(!hasShip);
      setSLine1(String(s.Line1 ?? ''));
      setSLine2(String(s.Line2 ?? ''));
      setSCityId(Number(s.City ?? 0) || 0);
      setSCity(String(s.CityText ?? s.CityName ?? ''));
      setSStateId(Number(s.State ?? 0) || 0);
      setSStateISO2('');
      setSState(String(s.StateText ?? s.StateName ?? ''));
      setSPincode(String(s.Pincode ?? ''));

      setTagsText(String(d.Tags ?? ''));
      setCcEmailsText(String(d.CCEmails ?? ''));
      setNotes(String(d.Notes ?? ''));
    } else {
      setName(''); setPartyNumber(''); setArea(''); setCountryCode('+91'); setCountryISO2('IN');
      setMobile(''); setEmail(''); setContactPerson(''); setDob('');
      setGroupUID(0);
      setAllowPortal(false);
      setLinkMode('none'); setLinkCustUID(0); setLinkCustName(''); setLinkCustSearch('');
      setBankRows([]); setDelBankIds([]);
      setExistingAttach([]); setDelAttachUIDs([]); setPendingAttach([]);
      setGstin(''); setGstinValidated(false); setGstinMsg(''); setGstinErr('');
      setPan(''); setCompany('');
      setOpenBal(''); setBalType(isCust ? 'Debit' : 'Credit');
      setCreditLimit(''); setCreditDays('30'); setDiscountPct('0');
      setBLine1(''); setBLine2(''); setBCityId(0); setBCity(''); setBStateId(0); setBStateISO2(''); setBState(''); setBPincode('');
      setSameAsBilling(true);
      setSLine1(''); setSLine2(''); setSCityId(0); setSCity(''); setSStateId(0); setSStateISO2(''); setSState(''); setSPincode('');
      setTagsText(''); setCcEmailsText(''); setNotes('');
    }
  }, [visible, prefill, cloneMode, editData, isCust]);

  const parsedTags = useMemo(
    () => tagsText.split(',').map((t) => t.trim()).filter(Boolean),
    [tagsText],
  );
  const parsedCcEmails = useMemo(
    () => ccEmailsText.split(',').map((e) => e.trim()).filter(Boolean),
    [ccEmailsText],
  );

  const handleFetchGstin = async () => {
    if (gstinFetching) return;
    const code = gstin.trim().toUpperCase();
    setGstinErr('');
    setGstinMsg('');
    if (!code) {
      setGstinErr('Enter a GSTIN number first.');
      return;
    }
    if (code.length !== 15) {
      setGstinErr('GSTIN must be exactly 15 characters.');
      return;
    }
    setGstinFetching(true);
    try {
      const info = await fetchGstinDetails(session, code);
      setGstin(info.GSTIN || code);
      setGstinValidated(true);
      const bizName = (info.TradeName || info.LegalName || '').trim();
      if (bizName) {
        setCompany(bizName);
        if (!name.trim()) setName(bizName);
      }
      if (info.PAN) setPan(info.PAN.toUpperCase());
      if (info.AddressLine1) setBLine1(info.AddressLine1);
      if (info.AddressLine2) setBLine2(info.AddressLine2);
      if (info.City) { setBCity(info.City); setBCityId(0); }
      if (info.StateName) {
        const matchedState = statesList.find((x) => x.name.toLowerCase() === info.StateName!.trim().toLowerCase());
        if (matchedState) {
          setBState(matchedState.name);
          setBStateId(matchedState.id);
          setBStateISO2(matchedState.iso2);
        } else {
          setBState(info.StateName);
          setBStateId(0);
          setBStateISO2('');
        }
      }
      if (info.Pincode) setBPincode(info.Pincode);
      const bits = [
        info.LegalName || bizName || 'Verified',
        info.Status ? `(${info.Status})` : '',
        info.GstinPoints !== undefined ? `· ${info.GstinPoints} pts left` : '',
      ].filter(Boolean).join(' ');
      setGstinMsg(bits);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      setGstinValidated(false);
      setGstinErr(e instanceof ApiError ? e.message : 'GSTIN lookup failed. Try again.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    } finally {
      setGstinFetching(false);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    setError('');
    if (name.trim().length < 2) {
      setError(`Enter a valid ${role} name.`);
      return;
    }

    /* Validate optional fields ONLY when non-empty (exact CI3 rules) */
    const checks = [
      validateMobileNumber(mobile, countryCode),
      validateEmail(email),
      validateDateOfBirth(dob),
      validatePAN(pan),
      validateGSTIN(gstin),
    ];
    const failed = checks.find((c) => !c.isValid);
    if (failed) {
      setError(failed.message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      return;
    }

    const shipSrc = sameAsBilling
      ? { line1: bLine1, line2: bLine2, cityId: bCityId, city: bCity, stateId: bStateId, state: bState, pincode: bPincode }
      : { line1: sLine1, line2: sLine2, cityId: sCityId, city: sCity, stateId: sStateId, state: sState, pincode: sPincode };

    const payload: Record<string, unknown> = {
      Name: name.trim(),
      Area: area.trim(),
      CountryCode: countryCode,
      CountryISO2: countryISO2,
      MobileNumber: mobile.trim(),
      EmailAddress: email.trim(),
      ContactPerson: contactPerson.trim(),
      CompanyName: company.trim(),
      GSTIN: gstin.trim().toUpperCase(),
      GSTINValidated: gstinValidated ? 1 : 0,
      PANNumber: pan.trim().toUpperCase(),
      DebitCreditCheck: balType,
      DebitCreditAmount: openBal.trim() ? Number(openBal) || 0 : 0,
      CPDateOfBirth: dob.trim() || undefined,
      ...(isCust ? {
        CustomerTypeUID: custTypeUID || undefined,
        GroupUID: groupUID || 0,
        AllowPortalAccess: allowPortal ? 1 : 0,
        CreditLimit: creditLimit.trim() ? Number(creditLimit) || 0 : 0,
        CreditPeriod: creditDays.trim() ? Number(creditDays) || 0 : 30,
        DiscountPercent: discountPct.trim() ? Math.min(100, Number(discountPct) || 0) : 0,
        Tags: parsedTags.length > 0 ? parsedTags : undefined,
        CCEmails: parsedCcEmails.length > 0 ? parsedCcEmails : undefined,
        ...(delAttachUIDs.length > 0 ? { CustAttachDeleteUIDs: delAttachUIDs.join(',') } : {}),
      } : {
        ...(!isEdit && linkMode !== 'none' ? {
          CustomerLinkingCheck: linkMode,
          ...(linkMode === 'ExistingCustomer' && linkCustUID > 0 ? { Customers: linkCustUID } : {}),
        } : {}),
        ...(delAttachUIDs.length > 0 ? { VendAttachDeleteUIDs: delAttachUIDs.join(',') } : {}),
      }),
      ...(bankRows.length > 0 ? { BankDetailsJSON: JSON.stringify(bankRows) } : {}),
      ...(isEdit && delBankIds.length > 0 ? { delBankDataFlag: 1, delBankData: delBankIds } : {}),
      Notes: notes.trim(),
      BillAddressUID: isEdit ? Number(editData?.BillingAddr?.CustAddressUID ?? editData?.BillingAddr?.VendAddressUID ?? 0) : 0,
      BillAddrLine1: bLine1.trim(),
      BillAddrLine2: bLine2.trim(),
      BillAddrCity: bCityId || null,
      BillAddrCityText: bCity.trim(),
      BillAddrState: bStateId || null,
      BillAddrStateText: bState.trim(),
      BillAddrPincode: bPincode.trim(),
      ShipAddressUID: isEdit ? Number(editData?.ShippingAddr?.CustAddressUID ?? editData?.ShippingAddr?.VendAddressUID ?? 0) : 0,
      ShipAddrLine1: shipSrc.line1.trim(),
      ShipAddrLine2: shipSrc.line2.trim(),
      ShipAddrCity: shipSrc.cityId || null,
      ShipAddrCityText: shipSrc.city.trim(),
      ShipAddrState: shipSrc.stateId || null,
      ShipAddrStateText: shipSrc.state.trim(),
      ShipAddrPincode: shipSrc.pincode.trim(),
    };

    if (!isCust && !isEdit && linkMode === 'ExistingCustomer' && !linkCustUID) {
      setError('Select an existing customer to link, or choose another linking option.');
      return;
    }

    setSaving(true);
    try {
      if (isCust) await saveCustomer(session, payload, isEdit ? editUID : undefined, pendingAttach);
      else await saveVendor(session, payload, isEdit ? editUID : undefined, pendingAttach);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      const entityLabel = isCust ? 'Customer' : 'Vendor';
      const verb = cloneMode ? 'cloned' : isEdit ? 'updated' : 'created';
      toast.success(`${entityLabel} "${name.trim()}" ${verb} successfully.`);
      onSaved();
      onClose();
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      const msg = e instanceof ApiError ? e.message : `Could not save ${role}.`;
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
      title={`${cloneMode ? 'Clone' : isEdit ? 'Edit' : 'New'} ${isCust ? 'Customer' : 'Vendor'}`}
      subtitle={cloneMode ? 'Review copied details and save as new' : isEdit ? 'Update profile & address details' : `Create a ${role} profile`}
      icon={isCust ? 'person-outline' : 'storefront-outline'}
      saving={saving}
      saveLabel={isEdit ? 'Update' : `Save ${isCust ? 'Customer' : 'Vendor'}`}
      error={error}
      onClose={onClose}
      onSave={handleSave}
    >
      {/* 1. General Details Card */}
      <FormSectionCard
        title="General Details"
        subtitle="Identity & primary contact"
        icon="person-outline"
        iconBg={lux.sageTint}
        iconColor={lux.emerald}
        right={partyNumber ? (
          <View style={st.numBadge}>
            <T style={st.numBadgeTxt}>{partyNumber}</T>
          </View>
        ) : undefined}
      >
        <FormField label={`${isCust ? 'CUSTOMER' : 'VENDOR'} NAME`} value={name} onChangeText={setName} placeholder={`Enter ${role} name`} required />
        <FormRow>
          <View style={{ flex: 1.35, gap: 4 }}>
            <T style={st.lbl}>MOBILE</T>
            <View style={st.mobileWrap}>
              <Pressable onPress={() => setCountryPickerOpen(true)} style={st.ccBtn} accessibilityLabel="Select country code">
                <T style={st.ccTxt}>{countryCode}</T>
                <Ionicons name="chevron-down" size={12} color={lux.emeraldDeep} />
              </Pressable>
              <TextInput
                value={mobile}
                onChangeText={setMobile}
                placeholder="98400 00000"
                placeholderTextColor={lux.inkFaint}
                keyboardType="phone-pad"
                maxLength={15}
                style={st.mobileIn}
              />
            </View>
          </View>
          <FormField label="AREA" value={area} onChangeText={setArea} placeholder="Locality" flex={1} />
        </FormRow>
        <FormField label="EMAIL" value={email} onChangeText={setEmail} placeholder="name@company.com" keyboardType="email-address" autoCapitalize="none" />
        <FormRow>
          <FormField label="CONTACT PERSON" value={contactPerson} onChangeText={setContactPerson} placeholder="Owner / manager" flex={1} />
          <View style={{ flex: 1, gap: 4 }}>
            <T style={st.lbl}>DATE OF BIRTH</T>
            <Pressable onPress={() => setDobPickerOpen(true)} style={st.pickerBtn} accessibilityLabel="Select date of birth">
              <Ionicons name="calendar-outline" size={15} color={dob ? lux.emerald : lux.inkFaint} />
              <T style={[st.pickerTxt, !dob && st.pickerPlaceholder]} numberOfLines={1}>
                {dob || 'Select date'}
              </T>
              {!!dob && (
                <Pressable onPress={() => setDob('')} hitSlop={8}>
                  <Ionicons name="close-circle" size={15} color={lux.inkFaint} />
                </Pressable>
              )}
            </Pressable>
          </View>
        </FormRow>

        {isCust && custTypes.length > 0 && (
          <View style={{ gap: 6 }}>
            <T style={st.lbl}>CUSTOMER TYPE <T style={{ color: lux.red }}>*</T></T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipRow}>
              {custTypes.map((ct) => {
                const on = custTypeUID === ct.CustomerTypeUID;
                return (
                  <Pressable
                    key={ct.CustomerTypeUID}
                    onPress={() => setCustTypeUID(ct.CustomerTypeUID)}
                    style={[st.chip, on && st.chipOn]}
                  >
                    <T style={[st.chipTxt, on && st.chipTxtOn]}>{ct.TypeName}</T>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {isCust && (
          <View style={{ gap: 4 }}>
            <T style={st.lbl}>CUSTOMER GROUP</T>
            <Pressable onPress={() => setGroupPickerOpen(true)} style={st.pickerBtn} accessibilityLabel="Select customer group">
              <T style={[st.pickerTxt, !groupUID && { color: lux.inkSoft }]} numberOfLines={1}>
                {groupUID > 0
                  ? (groupsList.find((g) => g.GroupUID === groupUID)?.GroupName ?? `Group #${groupUID}`)
                  : 'No group (Optional)'}
              </T>
              <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
            </Pressable>
          </View>
        )}

        {isCust && (
          <View style={st.switchCard}>
            <View style={{ flex: 1, gap: 2 }}>
              <T style={st.switchTitle}>Allow Customer Portal</T>
              <T style={st.switchSub}>Let customer sign in using their email</T>
            </View>
            <Switch
              value={allowPortal}
              onValueChange={setAllowPortal}
              trackColor={{ false: '#D5DDD7', true: '#7EC4A0' }}
              thumbColor={allowPortal ? lux.emerald : '#FFFFFF'}
            />
          </View>
        )}
      </FormSectionCard>

      {/* 2. Company & Tax Card */}
      <FormSectionCard
        title="Company & Tax"
        subtitle="Autofill details directly from GSTIN"
        icon="business-outline"
        iconBg={lux.slateTint}
        iconColor={lux.slate}
      >
        <View style={{ gap: 4 }}>
          <T style={st.lbl}>GSTIN</T>
          <View style={st.gstinRow}>
            <TextInput
              value={gstin}
              onChangeText={(t) => {
                setGstin(t.toUpperCase());
                if (gstinValidated) setGstinValidated(false);
                if (gstinMsg) setGstinMsg('');
                if (gstinErr) setGstinErr('');
              }}
              placeholder="33AAAAA0000A1Z5"
              placeholderTextColor={lux.inkFaint}
              autoCapitalize="characters"
              maxLength={15}
              style={st.gstinInput}
            />
            <Pressable
              onPress={handleFetchGstin}
              disabled={gstinFetching}
              style={({ pressed }) => [st.fetchBtn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel="Fetch GSTIN details"
            >
              {gstinFetching ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="search-outline" size={14} color="#FFFFFF" />
                  <T style={st.fetchBtnTxt}>Fetch</T>
                </>
              )}
            </Pressable>
          </View>
          {!!gstinMsg && (
            <View style={st.gstOkRow}>
              <Ionicons name="checkmark-circle" size={13} color={lux.emerald} />
              <T style={st.gstOkTxt} numberOfLines={2}>{gstinMsg}</T>
            </View>
          )}
          {!!gstinErr && (
            <View style={st.gstErrRow}>
              <Ionicons name="alert-circle" size={13} color={lux.red} />
              <T style={st.gstErrTxt}>{gstinErr}</T>
            </View>
          )}
        </View>
        <FormField label="COMPANY NAME" value={company} onChangeText={setCompany} placeholder="Registered business name" />
        <FormField label="PAN NUMBER" value={pan} onChangeText={setPan} placeholder="ABCDE1234F" autoCapitalize="characters" maxLength={10} />
      </FormSectionCard>

      {/* 3. Redesigned Balance & Credit Terms Card */}
      <FormSectionCard
        title={isCust ? 'Balance & Terms' : 'Opening Balance'}
        subtitle={isCust ? 'Opening balance, credit & discount rules' : 'Starting payable or advance balance'}
        icon="wallet-outline"
        iconBg={lux.amberTint}
        iconColor={lux.amber}
      >
        {/* Nested Opening Balance Box */}
        <View style={st.balBox}>
          <View style={st.balSeg}>
            <Pressable onPress={() => setBalType('Debit')} style={[st.balTab, balType === 'Debit' && st.balTabCollect]}>
              <View style={[st.balDot, { backgroundColor: balType === 'Debit' ? '#D97706' : '#CBD5E1' }]} />
              <T style={[st.balTabTxt, balType === 'Debit' && st.balTabTxtCollect]}>To Collect</T>
            </Pressable>
            <Pressable onPress={() => setBalType('Credit')} style={[st.balTab, balType === 'Credit' && st.balTabPay]}>
              <View style={[st.balDot, { backgroundColor: balType === 'Credit' ? lux.emerald : '#CBD5E1' }]} />
              <T style={[st.balTabTxt, balType === 'Credit' && st.balTabTxtPay]}>To Pay</T>
            </Pressable>
          </View>
          <FormField
            label="OPENING BALANCE"
            value={openBal}
            onChangeText={setOpenBal}
            placeholder="0.00"
            prefix="₹"
            keyboardType="decimal-pad"
            hint={balType === 'Debit'
              ? 'Amount this party already owes you'
              : 'Advance / credit balance you owe this party'}
          />
        </View>

        {isCust && (
          <>
            <View style={st.termsDivider} />
            <FormRow>
              <FormField label="CREDIT LIMIT" value={creditLimit} onChangeText={setCreditLimit} placeholder="0" prefix="₹" keyboardType="decimal-pad" flex={1.15} />
              <FormField label="CREDIT PERIOD" value={creditDays} onChangeText={setCreditDays} placeholder="30" suffix="days" keyboardType="number-pad" flex={0.95} />
            </FormRow>
            <View style={st.discRow}>
              <FormField label="DEFAULT DISCOUNT" value={discountPct} onChangeText={setDiscountPct} placeholder="0" keyboardType="decimal-pad" flex={4} />
              <View style={st.discDropWrap}>
                <T style={st.discDropLbl}>%</T>
                <Pressable onPress={() => setDiscDropOpen(true)} style={st.discDropBtn}>
                  <T style={st.discDropVal}>{discountPct || '0'}%</T>
                  <Ionicons name="chevron-down" size={11} color={lux.inkSoft} />
                </Pressable>
              </View>
            </View>

            <Modal visible={discDropOpen} transparent animationType="fade" onRequestClose={() => setDiscDropOpen(false)}>
              <Pressable style={st.discBackdrop} onPress={() => setDiscDropOpen(false)}>
                <View style={st.discDropCard}>
                  {(['0', '5', '10', '15'] as const).map((pct) => {
                    const on = Number(discountPct || '0') === Number(pct);
                    return (
                      <Pressable
                        key={pct}
                        onPress={() => { setDiscountPct(pct); setDiscDropOpen(false); }}
                        style={[st.discDropItem, on && st.discDropItemOn]}
                      >
                        <T style={[st.discDropItemTxt, on && st.discDropItemTxtOn]}>{pct}%</T>
                        {on && <Ionicons name="checkmark" size={15} color={lux.emerald} />}
                      </Pressable>
                    );
                  })}
                </View>
              </Pressable>
            </Modal>
          </>
        )}
      </FormSectionCard>

      {/* 4. Billing Address Card */}
      <FormSectionCard
        title="Billing Address"
        subtitle="Invoice address details"
        icon="location-outline"
        iconBg={lux.tealTint}
        iconColor={lux.teal}
      >
        <FormField label="ADDRESS LINE 1" value={bLine1} onChangeText={setBLine1} placeholder="Door no., building, street" />
        <FormField label="ADDRESS LINE 2" value={bLine2} onChangeText={setBLine2} placeholder="Landmark / area (optional)" />
        <FormRow>
          <View style={{ flex: 1.2, gap: 4 }}>
            <T style={st.lbl}>STATE</T>
            <Pressable onPress={() => setPickerTarget('bState')} style={st.pickerBtn} accessibilityLabel="Select billing state">
              <T style={[st.pickerTxt, !bState && st.pickerPlaceholder]} numberOfLines={1}>
                {bState || 'Select state'}
              </T>
              <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
            </Pressable>
          </View>
          <FormField label="PINCODE" value={bPincode} onChangeText={setBPincode} placeholder="600001" keyboardType="number-pad" maxLength={6} flex={0.9} />
        </FormRow>
        <View style={{ gap: 4 }}>
          <T style={st.lbl}>CITY</T>
          <Pressable
            onPress={() => {
              if (!bStateISO2) { setError('Select a billing state first to load cities.'); return; }
              setPickerTarget('bCity');
            }}
            style={st.pickerBtn}
            accessibilityLabel="Select billing city"
          >
            <T style={[st.pickerTxt, !bCity && st.pickerPlaceholder]} numberOfLines={1}>
              {bCity || (bStateISO2 ? 'Select city' : 'Select state first')}
            </T>
            <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
          </Pressable>
        </View>
      </FormSectionCard>

      {/* 5. Shipping Address Card */}
      <FormSectionCard
        title="Shipping Address"
        subtitle={sameAsBilling ? 'Same as billing address' : 'Separate delivery address'}
        icon="navigate-outline"
        iconBg={lux.violetTint}
        iconColor={lux.violet}
        right={
          <Pressable
            onPress={() => setSameAsBilling((v) => !v)}
            style={[st.samePill, sameAsBilling && st.samePillOn]}
          >
            <T style={[st.sameTxt, sameAsBilling && st.sameTxtOn]}>
              {sameAsBilling ? 'Same ✓' : 'Copy'}
            </T>
          </Pressable>
        }
      >
        {sameAsBilling ? (
          <T style={st.sameHint}>Using your billing address for shipping. Tap &ldquo;Same ✓&rdquo; above to enter a different delivery address.</T>
        ) : (
          <>
            <FormField label="ADDRESS LINE 1" value={sLine1} onChangeText={setSLine1} placeholder="Door no., building, street" />
            <FormField label="ADDRESS LINE 2" value={sLine2} onChangeText={setSLine2} placeholder="Landmark / area (optional)" />
            <FormRow>
              <View style={{ flex: 1.2, gap: 4 }}>
                <T style={st.lbl}>STATE</T>
                <Pressable onPress={() => setPickerTarget('sState')} style={st.pickerBtn} accessibilityLabel="Select shipping state">
                  <T style={[st.pickerTxt, !sState && st.pickerPlaceholder]} numberOfLines={1}>
                    {sState || 'Select state'}
                  </T>
                  <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
                </Pressable>
              </View>
              <FormField label="PINCODE" value={sPincode} onChangeText={setSPincode} placeholder="600001" keyboardType="number-pad" maxLength={6} flex={0.9} />
            </FormRow>
            <View style={{ gap: 4 }}>
              <T style={st.lbl}>CITY</T>
              <Pressable
                onPress={() => {
                  if (!sStateISO2) { setError('Select a shipping state first to load cities.'); return; }
                  setPickerTarget('sCity');
                }}
                style={st.pickerBtn}
                accessibilityLabel="Select shipping city"
              >
                <T style={[st.pickerTxt, !sCity && st.pickerPlaceholder]} numberOfLines={1}>
                  {sCity || (sStateISO2 ? 'Select city' : 'Select state first')}
                </T>
                <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
              </Pressable>
            </View>
          </>
        )}
      </FormSectionCard>

      {/* 6. Vendor -> Link Customer (create mode only, matches CI3) */}
      {!isCust && !isEdit && (
        <FormSectionCard
          title="Link to Customer"
          subtitle="Optionally map this vendor as a customer too"
          icon="link-outline"
          iconBg={lux.tealTint}
          iconColor={lux.teal}
          collapsible
          defaultExpanded={linkMode !== 'none'}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
            {([
              { key: 'none', label: 'No Link' },
              { key: 'NewCustomer', label: 'Create Customer' },
              { key: 'ExistingCustomer', label: 'Link Existing' },
            ] as const).map((opt) => {
              const on = linkMode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => {
                    setLinkMode(opt.key);
                    if (opt.key !== 'ExistingCustomer') { setLinkCustUID(0); setLinkCustName(''); }
                  }}
                  style={[st.chip, on && st.chipOn]}
                >
                  <T style={[st.chipTxt, on && st.chipTxtOn]}>{opt.label}</T>
                </Pressable>
              );
            })}
          </View>
          {linkMode === 'NewCustomer' && (
            <T style={st.switchSub}>A matching customer account will be created automatically with these same details.</T>
          )}
          {linkMode === 'ExistingCustomer' && (
            <View style={{ gap: 8 }}>
              {linkCustUID > 0 && (
                <View style={st.switchCard}>
                  <Ionicons name="checkmark-circle" size={16} color={lux.emerald} />
                  <T style={[st.switchTitle, { flex: 1 }]} numberOfLines={1}>{linkCustName}</T>
                  <Pressable onPress={() => { setLinkCustUID(0); setLinkCustName(''); }}>
                    <Ionicons name="close-circle" size={18} color={lux.inkSoft} />
                  </Pressable>
                </View>
              )}
              <TextInput
                value={linkCustSearch}
                onChangeText={setLinkCustSearch}
                placeholder="Search customer by name or mobile…"
                placeholderTextColor={lux.inkSoft}
                style={st.linkSearchInp}
              />
              {linkCustLoading ? (
                <ActivityIndicator size="small" color={lux.emerald} />
              ) : linkCustOpts.slice(0, 5).map((opt) => (
                <Pressable
                  key={opt.id}
                  onPress={() => { setLinkCustUID(opt.id); setLinkCustName(opt.name); }}
                  style={[st.linkOpt, linkCustUID === opt.id && st.linkOptOn]}
                >
                  <T style={st.linkOptName} numberOfLines={1}>{opt.name}</T>
                  {!!opt.sub && <T style={st.linkOptSub} numberOfLines={1}>{opt.sub}</T>}
                </Pressable>
              ))}
            </View>
          )}
        </FormSectionCard>
      )}

      {/* 7. Bank & UPI CRUD */}
      <PartyBankSection
        rows={bankRows}
        onChange={setBankRows}
        onDeleteExisting={(uid) => setDelBankIds((prev) => (prev.includes(uid) ? prev : [...prev, uid]))}
      />

      {/* 8. Photos & Attachments (max 3 images / 3 MB) */}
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

      {/* 9. Other Details Card */}
      <FormSectionCard
        title={isCust ? 'Other Details' : 'Notes'}
        subtitle={isCust ? 'Tags, CC emails & internal notes' : 'Optional supplier remarks'}
        icon="pricetag-outline"
        iconBg="#F5EDF0"
        iconColor="#9D174D"
        collapsible
        defaultExpanded={!!(notes || (isCust && (tagsText || ccEmailsText)))}
      >
        {isCust && (
          <>
            <FormField
              label="TAGS"
              value={tagsText}
              onChangeText={setTagsText}
              placeholder="VIP, Regular, Wholesale"
              hint="Separate multiple tags with commas"
            />
            {parsedTags.length > 0 && (
              <View style={st.tagPreview}>
                {parsedTags.map((t, i) => (
                  <View key={`${t}-${i}`} style={st.tagChip}>
                    <T style={st.tagChipTxt}>{t}</T>
                  </View>
                ))}
              </View>
            )}
            <FormField
              label="CC EMAILS"
              value={ccEmailsText}
              onChangeText={setCcEmailsText}
              placeholder="accounts@client.com, boss@client.com"
              keyboardType="email-address"
              autoCapitalize="none"
              hint="Separate multiple emails with commas"
            />
          </>
        )}
        <FormField label="INTERNAL NOTES" value={notes} onChangeText={setNotes} placeholder="Payment terms, preferences, remarks…" multiline />
      </FormSectionCard>

      {/* Pickers */}
      <CountryPickerSheet
        visible={countryPickerOpen}
        countries={countries}
        selectedISO2={countryISO2}
        loading={countriesLoading}
        onSelect={(c) => {
          const dial = c.phonecode.startsWith('+') ? c.phonecode : `+${c.phonecode}`;
          setCountryCode(dial);
          if (c.iso2 !== countryISO2) {
            setCountryISO2(c.iso2);
            setBStateId(0); setBStateISO2(''); setBState('');
            setBCityId(0); setBCity('');
            setSStateId(0); setSStateISO2(''); setSState('');
            setSCityId(0); setSCity('');
          }
        }}
        onClose={() => setCountryPickerOpen(false)}
      />

      <DobPickerSheet
        visible={dobPickerOpen}
        value={dob}
        onSelect={(ymd) => setDob(ymd)}
        onClear={() => setDob('')}
        onClose={() => setDobPickerOpen(false)}
      />

      <LocationPickerSheet
        visible={pickerTarget === 'bState' || pickerTarget === 'sState'}
        title={pickerTarget === 'sState' ? 'Shipping State' : 'Billing State'}
        placeholder="Search state…"
        items={statesList}
        selectedName={pickerTarget === 'sState' ? sState : bState}
        loading={statesLoading}
        onSelect={(item) => {
          if (pickerTarget === 'sState') {
            setSState(item.name); setSStateId(item.id); setSStateISO2(item.iso2 ?? '');
            setSCity(''); setSCityId(0);
          } else {
            setBState(item.name); setBStateId(item.id); setBStateISO2(item.iso2 ?? '');
            setBCity(''); setBCityId(0);
          }
        }}
        onClose={() => setPickerTarget(null)}
      />

      <LocationPickerSheet
        visible={groupPickerOpen}
        title="Customer Group"
        placeholder="Search group…"
        items={[
          { id: 0, name: 'No group' },
          ...groupsList.map((g) => ({ id: g.GroupUID, name: g.GroupName })),
        ]}
        selectedName={groupUID > 0 ? (groupsList.find((g) => g.GroupUID === groupUID)?.GroupName ?? '') : 'No group'}
        loading={false}
        onSelect={(item) => setGroupUID(Number(item.id) || 0)}
        onClose={() => setGroupPickerOpen(false)}
      />

      <LocationPickerSheet
        visible={pickerTarget === 'bCity' || pickerTarget === 'sCity'}
        title={pickerTarget === 'sCity' ? 'Shipping City' : 'Billing City'}
        placeholder="Search city…"
        items={pickerTarget === 'sCity' ? sCities : bCities}
        selectedName={pickerTarget === 'sCity' ? sCity : bCity}
        loading={pickerTarget === 'sCity' ? sCitiesLoading : bCitiesLoading}
        onSelect={(item) => {
          if (pickerTarget === 'sCity') {
            setSCity(item.name); setSCityId(item.id);
          } else {
            setBCity(item.name); setBCityId(item.id);
          }
        }}
        onClose={() => setPickerTarget(null)}
      />
    </MasterFormSheet>
  );
}

const st = StyleSheet.create({
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  numBadge: {
    paddingHorizontal: 9, paddingVertical: 3, borderRadius: 99,
    backgroundColor: '#EDF4F0', borderWidth: 1, borderColor: '#CBE0D5',
  },
  numBadgeTxt: { fontFamily: font.bold, fontSize: 10.5, color: lux.emeraldDeep, letterSpacing: 0.4 },
  linkSearchInp: {
    height: 40, borderRadius: 10, borderWidth: 1, borderColor: '#DCE5DE',
    backgroundColor: '#F7F9F7', paddingHorizontal: 11,
    fontFamily: font.med, fontSize: 13, color: lux.ink,
  },
  linkOpt: {
    paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10,
    backgroundColor: '#F8FAF8', borderWidth: 1, borderColor: '#E3EBE5', gap: 1,
  },
  linkOptOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald },
  linkOptName: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink },
  linkOptSub: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted },
  chipRow: { gap: 7, paddingVertical: 1 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: '#F3F6F4', borderWidth: 1, borderColor: '#DCE5DE' },
  chipOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  chipTxt: { fontFamily: font.semi, fontSize: 12, color: lux.inkSoft },
  chipTxtOn: { color: '#FFFFFF' },

  switchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F4F8F5',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE6DF',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  switchTitle: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink },
  switchSub: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted },

  gstinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F9F7',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#DCE5DE',
    height: 44,
    overflow: 'hidden',
  },
  gstinInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 12,
    fontFamily: font.semi,
    fontSize: 13.5,
    color: lux.ink,
    letterSpacing: 0.6,
  },
  fetchBtn: {
    height: '100%',
    paddingHorizontal: 14,
    backgroundColor: lux.emerald,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 78,
  },
  fetchBtnTxt: { fontFamily: font.bold, fontSize: 12.5, color: '#FFFFFF' },
  gstOkRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  gstOkTxt: { flex: 1, fontFamily: font.semi, fontSize: 11, color: lux.emeraldDeep },
  gstErrRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  gstErrTxt: { flex: 1, fontFamily: font.semi, fontSize: 11, color: lux.red },

  balBox: {
    backgroundColor: '#F5F8F6',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E1EAE3',
    padding: 12,
    gap: 11,
  },
  balSeg: {
    flexDirection: 'row',
    gap: 7,
    backgroundColor: '#E7EFE9',
    borderRadius: 11,
    padding: 3,
  },
  balTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
  },
  balTabCollect: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#F2CFA0' },
  balTabPay: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#B8DAC7' },
  balDot: { width: 7, height: 7, borderRadius: 3.5 },
  balTabTxt: { fontFamily: font.semi, fontSize: 12, color: lux.inkSoft },
  balTabTxtCollect: { fontFamily: font.bold, color: lux.amber },
  balTabTxtPay: { fontFamily: font.bold, color: lux.emeraldDeep },
  termsDivider: { height: 1, backgroundColor: '#ECF0ED', marginVertical: 2 },
  discRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  discDropWrap: { flex: 1, gap: 4 },
  discDropLbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  discDropBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    height: 44, paddingHorizontal: 10, borderRadius: 12,
    backgroundColor: lux.white, borderWidth: 1, borderColor: '#DDE6E0',
  },
  discDropVal: { fontFamily: font.semi, fontSize: 13, color: lux.ink },
  discBackdrop: { flex: 1, backgroundColor: 'rgba(13,27,21,0.38)', justifyContent: 'center', alignItems: 'center' },
  discDropCard: {
    width: 180, backgroundColor: lux.white, borderRadius: 16,
    borderWidth: 1, borderColor: '#E1EAE4', overflow: 'hidden',
  },
  discDropItem: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14 },
  discDropItemOn: { backgroundColor: lux.sageTint },
  discDropItemTxt: { fontFamily: font.semi, fontSize: 14, color: lux.inkSoft },
  discDropItemTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },

  samePill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: lux.white, borderWidth: 1, borderColor: '#CED8D1' },
  samePillOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  sameTxt: { fontFamily: font.bold, fontSize: 10.5, color: lux.inkSoft },
  sameTxtOn: { color: '#FFFFFF' },
  sameHint: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, lineHeight: 17 },

  tagPreview: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -4 },
  tagChip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: '#C9DBD0' },
  tagChipTxt: { fontFamily: font.semi, fontSize: 11, color: lux.emeraldDeep },

  mobileWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F9F7',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#DCE5DE',
    height: 43,
    overflow: 'hidden',
  },
  ccBtn: {
    height: '100%',
    paddingHorizontal: 9,
    backgroundColor: '#ECF2EE',
    borderRightWidth: 1,
    borderRightColor: '#DCE5DE',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ccTxt: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
  mobileIn: { flex: 1, height: '100%', paddingHorizontal: 10, fontFamily: font.med, fontSize: 13.5, color: lux.ink },

  pickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 7,
    backgroundColor: '#F7F9F7',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#DCE5DE',
    paddingHorizontal: 11,
    height: 43,
  },
  pickerTxt: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink },
  pickerPlaceholder: { color: lux.inkFaint },
});
