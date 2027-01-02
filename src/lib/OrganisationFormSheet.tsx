/**
 * Organisation Edit Form Sheet — full CI3 parity (`views/organisation/view.php`
 * & `api/organisation/updateOrgForm`), organized into elevated quiet-luxury cards:
 * 1. Brand Logo & Identity (Logo upload, Company Name *, Brand Name *, Short Code *, Description)
 * 2. Business Classification (Business Type *, Industry Type, Registration Type)
 * 3. Contact & Tax (Mobile, Alternate, Email read-only, Website, GSTIN + Fetch, PAN)
 * 4. Billing Address (Line 1 & 2, cached State/City pickers, Pincode)
 * 5. Shipping / Dispatch Addresses (add/edit/delete up to `maxShipping`)
 */
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, StyleSheet } from 'react-native';

import {
  ApiError,
  type CityItem,
  type LocalUploadFile,
  type OrgLookupOption,
  type Session,
  type StateItem,
  fetchGstinDetails,
  getCitiesOfState,
  getOrgBusRegTypes,
  getOrgBusinessTypes,
  getOrgIndustryTypes,
  getStatesOfCountry,
  updateOrganisationForm,
} from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { LocationPickerSheet, type LocationOption } from '@/lib/PartyFormPickers';
import { T } from '@/lib/T';
import { Ionicons, KEEP_WHITE, Pressable, TextInput, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';
import { validateGSTIN, validateMobileNumber, validatePAN } from '@/lib/validation';

type ShipDraft = {
  UID: number;
  Line1: string;
  Line2: string;
  Pincode: string;
  StateId: string;
  StateName: string;
  StateISO2: string;
  CityId: string;
  CityName: string;
};

type AddrTarget = { kind: 'billing' } | { kind: 'shipping'; index: number };

export function OrganisationFormSheet({
  visible,
  session,
  org,
  billing,
  shipping,
  maxShipping,
  onClose,
  onSaved,
  pageMode = false,
}: {
  visible: boolean;
  session: Session | null;
  org: Record<string, any>;
  billing: Record<string, any> | null;
  shipping: Array<Record<string, any>>;
  maxShipping: number;
  onClose: () => void;
  onSaved: (message: string) => void;
  pageMode?: boolean;
}) {
  const toast = useToast();

  /* Identity */
  const [name, setName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [description, setDescription] = useState('');
  const [logoUri, setLogoUri] = useState('');
  const [logoFile, setLogoFile] = useState<LocalUploadFile | null>(null);

  /* Classification */
  const [bussTypeUID, setBussTypeUID] = useState(0);
  const [indTypeUID, setIndTypeUID] = useState(0);
  const [regTypeUID, setRegTypeUID] = useState(0);

  /* Contact & Tax */
  const [mobile, setMobile] = useState('');
  const [altNumber, setAltNumber] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [gstin, setGstin] = useState('');
  const [gstinVerified, setGstinVerified] = useState(false);
  const [gstinLoading, setGstinLoading] = useState(false);
  const [pan, setPan] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [stateName, setStateName] = useState('');

  /* Billing Address */
  const [billUID, setBillUID] = useState(0);
  const [billLine1, setBillLine1] = useState('');
  const [billLine2, setBillLine2] = useState('');
  const [billPincode, setBillPincode] = useState('');
  const [billStateId, setBillStateId] = useState('');
  const [billStateText, setBillStateText] = useState('');
  const [billCityId, setBillCityId] = useState('');
  const [billCityText, setBillCityText] = useState('');

  /* Shipping Addresses */
  const [shipList, setShipList] = useState<ShipDraft[]>([]);
  const [delShipUIDs, setDelShipUIDs] = useState<number[]>([]);

  /* Lookups */
  const [bussTypes, setBussTypes] = useState<OrgLookupOption[]>([]);
  const [indTypes, setIndTypes] = useState<OrgLookupOption[]>([]);
  const [regTypes, setRegTypes] = useState<OrgLookupOption[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);

  /* Pickers */
  const [lookupPicker, setLookupPicker] = useState<'buss' | 'ind' | 'reg' | null>(null);
  const [stateTarget, setStateTarget] = useState<AddrTarget | null>(null);
  const [cityTarget, setCityTarget] = useState<AddrTarget | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  /* Load lookups once when opened */
  useEffect(() => {
    if (!visible) return;
    getOrgBusinessTypes().then(setBussTypes).catch(() => {});
    getOrgIndustryTypes().then(setIndTypes).catch(() => {});
    getOrgBusRegTypes().then(setRegTypes).catch(() => {});
    getStatesOfCountry('IN').then(setStates).catch(() => {});
  }, [visible]);

  /* Populate form fields when opened */
  useEffect(() => {
    if (!visible) return;
    setError('');
    setGstinVerified(false);
    setLogoFile(null);
    setDelShipUIDs([]);

    setName(String(org.Name ?? ''));
    setBrandName(String(org.BrandName ?? ''));
    setShortCode(String(org.ShortCode ?? '').toUpperCase());
    setDescription(String(org.ShortDescription ?? org.Description ?? ''));
    setLogoUri(String(org.Logo ?? ''));

    setBussTypeUID(Number(org.OrgBussTypeUID ?? 0));
    setIndTypeUID(Number(org.OrgIndTypeUID ?? org.OrgIndusTypeUID ?? 0));
    setRegTypeUID(Number(org.OrgBusRegTypeUID ?? 0));

    setMobile(String(org.MobileNumber ?? ''));
    setAltNumber(String(org.AlternateNumber ?? ''));
    setEmail(String(org.EmailAddress ?? ''));
    setWebsite(String(org.Website ?? ''));
    setGstin(String(org.GSTIN ?? ''));
    setPan(String(org.PANNumber ?? ''));
    setStateCode(String(org.StateCode ?? ''));
    setStateName(String(org.StateName ?? ''));

    setBillUID(Number(billing?.OrgAddressUID ?? 0));
    setBillLine1(String(billing?.Line1 ?? ''));
    setBillLine2(String(billing?.Line2 ?? ''));
    setBillPincode(String(billing?.Pincode ?? ''));
    setBillStateId(String(billing?.State ?? ''));
    setBillStateText(String(billing?.StateText ?? ''));
    setBillCityId(String(billing?.City ?? ''));
    setBillCityText(String(billing?.CityText ?? ''));

    setShipList(
      (shipping ?? []).map((s) => ({
        UID: Number(s.OrgAddressUID ?? s.UID ?? 0),
        Line1: String(s.Line1 ?? ''),
        Line2: String(s.Line2 ?? ''),
        Pincode: String(s.Pincode ?? ''),
        StateId: String(s.State ?? s.StateId ?? ''),
        StateName: String(s.StateText ?? s.StateName ?? ''),
        StateISO2: '',
        CityId: String(s.City ?? s.CityId ?? ''),
        CityName: String(s.CityText ?? s.CityName ?? ''),
      })),
    );
  }, [visible, org, billing, shipping]);

  const resolveStateISO2 = (id: string, text: string) => {
    const byId = id ? states.find((s) => String(s.id) === String(id) || s.iso2 === id.toUpperCase()) : undefined;
    if (byId) return byId.iso2;
    const byName = text ? states.find((s) => s.name.toLowerCase() === text.trim().toLowerCase()) : undefined;
    return byName?.iso2 ?? '';
  };

  /* Open city picker with loaded cities for the active address */
  const openCityPicker = async (target: AddrTarget) => {
    const sId = target.kind === 'billing' ? billStateId : shipList[target.index]?.StateId ?? '';
    const sText = target.kind === 'billing' ? billStateText : shipList[target.index]?.StateName ?? '';
    const iso2 = target.kind === 'shipping' && shipList[target.index]?.StateISO2
      ? shipList[target.index].StateISO2
      : resolveStateISO2(sId, sText);
    if (!iso2) {
      toast.info('Select a state first.');
      return;
    }
    setCityTarget(target);
    setLoadingCities(true);
    setCities([]);
    try {
      setCities(await getCitiesOfState('IN', iso2));
    } catch {
      setCities([]);
    } finally {
      setLoadingCities(false);
    }
  };

  /* Logo picker (Gallery / Camera) */
  const pickLogo = () => {
    Alert.alert('Organisation Logo', 'Choose an image source', [
      {
        text: 'Photo Gallery',
        onPress: async () => {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) { Alert.alert('Permission needed', 'Allow photo library access.'); return; }
          const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.85,
          });
          if (res.canceled || !res.assets?.length) return;
          const a = res.assets[0];
          setLogoUri(a.uri);
          setLogoFile({
            uri: a.uri,
            name: a.fileName || `org_logo_${Date.now()}.jpg`,
            mime: a.mimeType || 'image/jpeg',
            size: a.fileSize || 0,
          });
        },
      },
      {
        text: 'Take Photo',
        onPress: async () => {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) { Alert.alert('Permission needed', 'Allow camera access.'); return; }
          const res = await ImagePicker.launchCameraAsync({
            allowsEditing: true,
            aspect: [1, 1],
            quality: 0.85,
          });
          if (res.canceled || !res.assets?.length) return;
          const a = res.assets[0];
          setLogoUri(a.uri);
          setLogoFile({
            uri: a.uri,
            name: a.fileName || `org_logo_${Date.now()}.jpg`,
            mime: a.mimeType || 'image/jpeg',
            size: a.fileSize || 0,
          });
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  /* GSTIN Fetch autofill */
  const handleFetchGstin = async () => {
    if (!session) return;
    const cleaned = gstin.trim().toUpperCase();
    const chk = validateGSTIN(cleaned);
    if (!cleaned || !chk.isValid) {
      setError(cleaned ? chk.message : 'Enter a 15-character GSTIN to fetch details.');
      return;
    }
    setError('');
    setGstinLoading(true);
    try {
      const d = await fetchGstinDetails(session, cleaned);
      setGstin(cleaned);
      setGstinVerified(true);
      if (!name.trim() && d.LegalName) setName(String(d.LegalName));
      if (!brandName.trim() && (d.TradeName || d.LegalName)) setBrandName(String(d.TradeName || d.LegalName));
      if (d.PAN) setPan(String(d.PAN).toUpperCase());
      else setPan(cleaned.slice(2, 12));
      setStateCode(cleaned.slice(0, 2));
      if (d.StateName) {
        setStateName(String(d.StateName));
        const matched = states.find((s) => s.name.toLowerCase() === String(d.StateName).toLowerCase());
        setBillStateText(matched?.name ?? String(d.StateName));
        setBillStateId(matched ? String(matched.id) : '');
      }
      if (d.AddressLine1) setBillLine1(String(d.AddressLine1));
      if (d.AddressLine2) setBillLine2(String(d.AddressLine2));
      if (d.Pincode) setBillPincode(String(d.Pincode));
      if (d.City) setBillCityText(String(d.City));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success('GSTIN details fetched.');
    } catch (e: any) {
      setGstinVerified(false);
      setError(e instanceof ApiError ? e.message : 'Failed to fetch GSTIN details.');
    } finally {
      setGstinLoading(false);
    }
  };

  /* Shipping address helpers */
  const addShipAddr = () => {
    if (shipList.length >= maxShipping) {
      toast.warning(`Maximum ${maxShipping} shipping addresses allowed.`);
      return;
    }
    setShipList((prev) => [
      ...prev,
      { UID: 0, Line1: '', Line2: '', Pincode: '', StateId: '', StateName: '', StateISO2: '', CityId: '', CityName: '' },
    ]);
  };

  const updateShipField = (index: number, patch: Partial<ShipDraft>) => {
    setShipList((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };

  const removeShipAddr = (index: number) => {
    const target = shipList[index];
    if (target && target.UID > 0) setDelShipUIDs((prev) => [...prev, target.UID]);
    setShipList((prev) => prev.filter((_, i) => i !== index));
  };

  /* Validate & submit matching NestJS `orgFormValidator` */
  const handleSave = async () => {
    if (!session) return;
    const cleanName = name.trim();
    const cleanBrand = brandName.trim();
    const cleanCode = shortCode.trim().toUpperCase();

    if (cleanName.length < 6) { setError('Company Name must be at least 6 characters.'); return; }
    if (cleanBrand.length < 6) { setError('Brand Name must be at least 6 characters.'); return; }
    if (!/^[A-Z0-9]{3}$/.test(cleanCode)) { setError('Short Code must be exactly 3 letters or digits.'); return; }
    if (!bussTypeUID) { setError('Please select a Business Type.'); return; }

    const mChk = validateMobileNumber(mobile, '+91');
    if (!mChk.isValid) { setError(mChk.message); return; }

    const gChk = validateGSTIN(gstin);
    if (!gChk.isValid) { setError(gChk.message); return; }

    const pChk = validatePAN(pan);
    if (!pChk.isValid) { setError(pChk.message); return; }

    setError('');
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        Name: cleanName,
        BrandName: cleanBrand,
        ShortCode: cleanCode,
        Description: description.trim(),
        CountryCode: '+91',
        CountryISO2: 'IN',
        MobileNumber: mobile.trim(),
        AlternateNumber: altNumber.trim(),
        EmailAddress: email.trim(),
        Website: website.trim(),
        GSTIN: gstin.trim().toUpperCase(),
        PANNumber: pan.trim().toUpperCase(),
        OrgBussTypeUID: bussTypeUID,
        OrgIndusTypeUID: indTypeUID || '',
        OrgBusRegTypeUID: regTypeUID || '',
        TimezoneUID: org.TimezoneUID || '',
        StateCode: stateCode || (gstin.trim().length >= 2 ? gstin.trim().slice(0, 2) : ''),
        StateName: stateName || billStateText,
        BillOrgAddressUID: billUID || '',
        BillAddrLine1: billLine1.trim(),
        BillAddrLine2: billLine2.trim(),
        BillAddrPincode: billPincode.trim(),
        BillAddrState: billStateId,
        BillAddrStateText: billStateText.trim(),
        BillAddrCity: billCityId,
        BillAddrCityText: billCityText.trim(),
        ShipAddresses: JSON.stringify(shipList.filter((s) => s.Line1.trim())),
        DelShipUIDs: JSON.stringify(delShipUIDs),
      };
      const res = await updateOrganisationForm(session, payload, logoFile);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSaved(String(res.Message ?? 'Organisation updated successfully.'));
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to update organisation.');
    } finally {
      setSaving(false);
    }
  };

  const stateOptions: LocationOption[] = useMemo(
    () => states.map((s) => ({ id: s.id, name: s.name, iso2: s.iso2 })),
    [states],
  );
  const cityOptions: LocationOption[] = useMemo(
    () => cities.map((c) => ({ id: c.id, name: c.name })),
    [cities],
  );
  const activeLookupItems: LocationOption[] = useMemo(() => {
    if (lookupPicker === 'buss') return bussTypes;
    if (lookupPicker === 'ind') return [{ id: 0, name: 'None' }, ...indTypes];
    if (lookupPicker === 'reg') return [{ id: 0, name: 'None' }, ...regTypes];
    return [];
  }, [lookupPicker, bussTypes, indTypes, regTypes]);

  const labelOf = (list: OrgLookupOption[], id: number) =>
    list.find((it) => it.id === id)?.name ?? '';

  return (
    <>
      <MasterFormSheet
        visible={visible}
        pageMode={pageMode}
        title="Edit Organisation"
        subtitle="Business profile, tax & addresses"
        icon="business-outline"
        saving={saving}
        saveLabel="Update"
        error={error}
        onClose={() => { if (!saving) onClose(); }}
        onSave={handleSave}
      >
        {/* 1. Brand Logo & Identity */}
        <FormSectionCard title="Logo & Identity" subtitle="Displayed on invoices & headers" icon="image-outline">
          <View style={st.logoRow}>
            <Pressable onPress={pickLogo} style={st.logoBox}>
              {logoUri ? (
                <Image source={{ uri: logoUri }} style={st.logoImg} resizeMode="contain" />
              ) : (
                <Ionicons name="business-outline" size={26} color={lux.emerald} />
              )}
            </Pressable>
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.logoTitle}>Organisation Logo</T>
              <T style={st.logoSub}>Square PNG or JPG recommended</T>
              <Pressable onPress={pickLogo} style={st.changeLogoBtn}>
                <Ionicons name="camera-outline" size={14} color={lux.emeraldDeep} />
                <T style={st.changeLogoTxt}>{logoUri ? 'Change Logo' : 'Upload Logo'}</T>
              </Pressable>
            </View>
          </View>

          <FormField
            label="COMPANY NAME"
            required
            value={name}
            onChangeText={setName}
            placeholder="Legal business name (min 6 chars)"
            maxLength={100}
          />
          <FormRow>
            <FormField
              flex={1.5}
              label="BRAND NAME"
              required
              value={brandName}
              onChangeText={setBrandName}
              placeholder="Display name (min 6 chars)"
              maxLength={100}
            />
            <FormField
              flex={0.9}
              label="SHORT CODE"
              required
              value={shortCode}
              onChangeText={(t) => setShortCode(t.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 3))}
              autoCapitalize="characters"
              placeholder="R2K"
              maxLength={3}
              hint="3 chars"
            />
          </FormRow>
          <FormField
            label="SHORT DESCRIPTION"
            value={description}
            onChangeText={setDescription}
            placeholder="Brief business tagline or description"
            maxLength={100}
          />
        </FormSectionCard>

        {/* 2. Business Classification */}
        <FormSectionCard
          title="Business Classification"
          subtitle="Type, industry & registration category"
          icon="briefcase-outline"
          iconBg={lux.tealTint}
          iconColor={lux.teal}
        >
          <PickerRow
            label="BUSINESS TYPE"
            required
            value={labelOf(bussTypes, bussTypeUID)}
            placeholder="Select business type"
            onPress={() => setLookupPicker('buss')}
          />
          <PickerRow
            label="INDUSTRY TYPE"
            value={labelOf(indTypes, indTypeUID)}
            placeholder="Select industry (optional)"
            onPress={() => setLookupPicker('ind')}
          />
          <PickerRow
            label="REGISTRATION TYPE"
            value={labelOf(regTypes, regTypeUID)}
            placeholder="Select registration type (optional)"
            onPress={() => setLookupPicker('reg')}
          />
        </FormSectionCard>

        {/* 3. Contact & Tax */}
        <FormSectionCard
          title="Contact & Tax"
          subtitle="GSTIN fetch autofills tax & billing address"
          icon="shield-checkmark-outline"
          iconBg={lux.violetTint}
          iconColor={lux.violet}
        >
          <View style={{ gap: 4 }}>
            <T style={st.lbl}>GSTIN</T>
            <View style={st.gstRow}>
              <TextInput
                value={gstin}
                onChangeText={(t) => {
                  setGstin(t.toUpperCase());
                  if (gstinVerified) setGstinVerified(false);
                }}
                placeholder="33AAAAA0000A1Z5"
                placeholderTextColor={lux.inkFaint}
                autoCapitalize="characters"
                maxLength={15}
                style={st.gstInput}
              />
              <Pressable onPress={handleFetchGstin} disabled={gstinLoading} style={st.fetchBtn}>
                {gstinLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="cloud-download-outline" size={15} color="#FFFFFF" />
                    <T style={st.fetchTxt}>Fetch</T>
                  </>
                )}
              </Pressable>
            </View>
            {gstinVerified && (
              <View style={st.verifiedRow}>
                <Ionicons name="checkmark-circle" size={14} color={lux.emerald} />
                <T style={st.verifiedTxt}>GSTIN is validated</T>
              </View>
            )}
          </View>

          <FormRow>
            <FormField
              flex={1}
              label="PAN NUMBER"
              value={pan}
              onChangeText={(t) => setPan(t.toUpperCase())}
              autoCapitalize="characters"
              placeholder="ABCDE1234F"
              maxLength={10}
            />
            <FormField
              flex={1}
              label="MOBILE (+91)"
              value={mobile}
              onChangeText={setMobile}
              keyboardType="phone-pad"
              placeholder="10-digit mobile"
              maxLength={15}
            />
          </FormRow>

          <FormRow>
            <FormField
              flex={1}
              label="ALTERNATE NUMBER"
              value={altNumber}
              onChangeText={setAltNumber}
              keyboardType="phone-pad"
              placeholder="Landline / alt phone"
              maxLength={20}
            />
            <FormField
              flex={1}
              label="WEBSITE"
              value={website}
              onChangeText={setWebsite}
              autoCapitalize="none"
              placeholder="https://…"
              maxLength={255}
            />
          </FormRow>

          <FormField
            label="EMAIL ADDRESS (READ-ONLY)"
            value={email}
            onChangeText={() => {}}
            editable={false}
            hint="Registered organisation email cannot be changed here"
          />
        </FormSectionCard>

        {/* 4. Billing Address */}
        <FormSectionCard
          title="Billing Address"
          subtitle="Printed on tax invoices & receipts"
          icon="location-outline"
          iconBg={lux.amberTint}
          iconColor={lux.amber}
        >
          <FormField
            label="ADDRESS LINE 1"
            value={billLine1}
            onChangeText={setBillLine1}
            placeholder="Door no., street name"
            maxLength={200}
          />
          <FormField
            label="ADDRESS LINE 2"
            value={billLine2}
            onChangeText={setBillLine2}
            placeholder="Area / locality"
            maxLength={200}
          />
          <FormRow>
            <View style={{ flex: 1 }}>
              <PickerRow
                label="STATE"
                value={billStateText}
                placeholder="Select state"
                onPress={() => setStateTarget({ kind: 'billing' })}
              />
            </View>
            <View style={{ flex: 1 }}>
              <PickerRow
                label="CITY"
                value={billCityText}
                placeholder="Select city"
                onPress={() => openCityPicker({ kind: 'billing' })}
              />
            </View>
          </FormRow>
          <FormField
            label="PINCODE"
            value={billPincode}
            onChangeText={setBillPincode}
            keyboardType="number-pad"
            placeholder="600001"
            maxLength={10}
          />
        </FormSectionCard>

        {/* 5. Shipping / Dispatch Addresses */}
        <FormSectionCard
          title="Shipping / Dispatch Addresses"
          subtitle={`${shipList.length}/${maxShipping} addresses`}
          icon="send-outline"
          iconBg={lux.slateTint}
          iconColor={lux.slate}
          right={
            shipList.length < maxShipping ? (
              <Pressable onPress={addShipAddr} style={st.addShipBtn}>
                <Ionicons name="add" size={14} color={lux.emeraldDeep} />
                <T style={st.addShipTxt}>Add</T>
              </Pressable>
            ) : undefined
          }
        >
          {shipList.length === 0 ? (
            <T style={st.emptyShip}>No dispatch addresses added yet. Tap + Add if needed.</T>
          ) : (
            <View style={{ gap: 12 }}>
              {shipList.map((addr, idx) => (
                <View key={`${addr.UID}-${idx}`} style={st.shipCard}>
                  <View style={st.shipHead}>
                    <T style={st.shipTitle}>DISPATCH ADDRESS {idx + 1}</T>
                    <Pressable onPress={() => removeShipAddr(idx)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={lux.red} />
                    </Pressable>
                  </View>
                  <FormField
                    label="ADDRESS LINE 1"
                    value={addr.Line1}
                    onChangeText={(t) => updateShipField(idx, { Line1: t })}
                    placeholder="Street / building"
                    maxLength={200}
                  />
                  <FormField
                    label="ADDRESS LINE 2"
                    value={addr.Line2}
                    onChangeText={(t) => updateShipField(idx, { Line2: t })}
                    placeholder="Area / locality"
                    maxLength={200}
                  />
                  <FormRow>
                    <View style={{ flex: 1 }}>
                      <PickerRow
                        label="STATE"
                        value={addr.StateName}
                        placeholder="State"
                        onPress={() => setStateTarget({ kind: 'shipping', index: idx })}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <PickerRow
                        label="CITY"
                        value={addr.CityName}
                        placeholder="City"
                        onPress={() => openCityPicker({ kind: 'shipping', index: idx })}
                      />
                    </View>
                  </FormRow>
                  <FormField
                    label="PINCODE"
                    value={addr.Pincode}
                    onChangeText={(t) => updateShipField(idx, { Pincode: t })}
                    keyboardType="number-pad"
                    placeholder="600001"
                    maxLength={10}
                  />
                </View>
              ))}
            </View>
          )}
        </FormSectionCard>
      </MasterFormSheet>

      {/* Classification Lookup Picker */}
      <LocationPickerSheet
        visible={lookupPicker !== null}
        title={lookupPicker === 'buss' ? 'Business Type' : lookupPicker === 'ind' ? 'Industry Type' : 'Registration Type'}
        placeholder="Search options…"
        items={activeLookupItems}
        selectedName={
          lookupPicker === 'buss'
            ? labelOf(bussTypes, bussTypeUID)
            : lookupPicker === 'ind'
              ? labelOf(indTypes, indTypeUID)
              : labelOf(regTypes, regTypeUID)
        }
        onSelect={(item) => {
          if (lookupPicker === 'buss') setBussTypeUID(item.id);
          else if (lookupPicker === 'ind') setIndTypeUID(item.id);
          else if (lookupPicker === 'reg') setRegTypeUID(item.id);
        }}
        onClose={() => setLookupPicker(null)}
      />

      {/* State Picker */}
      <LocationPickerSheet
        visible={stateTarget !== null}
        title="Select State"
        placeholder="Search states…"
        items={stateOptions}
        selectedName={stateTarget?.kind === 'billing' ? billStateText : (stateTarget ? shipList[stateTarget.index]?.StateName ?? '' : '')}
        onSelect={(s) => {
          if (!stateTarget) return;
          if (stateTarget.kind === 'billing') {
            setBillStateId(String(s.id));
            setBillStateText(s.name);
            setStateName(s.name);
            setBillCityId('');
            setBillCityText('');
          } else {
            updateShipField(stateTarget.index, {
              StateId: String(s.id),
              StateName: s.name,
              StateISO2: s.iso2 ?? '',
              CityId: '',
              CityName: '',
            });
          }
        }}
        onClose={() => setStateTarget(null)}
      />

      {/* City Picker */}
      <LocationPickerSheet
        visible={cityTarget !== null}
        title="Select City"
        placeholder="Search cities…"
        items={cityOptions}
        selectedName={cityTarget?.kind === 'billing' ? billCityText : (cityTarget ? shipList[cityTarget.index]?.CityName ?? '' : '')}
        loading={loadingCities}
        onSelect={(c) => {
          if (!cityTarget) return;
          if (cityTarget.kind === 'billing') {
            setBillCityId(String(c.id));
            setBillCityText(c.name);
          } else {
            updateShipField(cityTarget.index, { CityId: String(c.id), CityName: c.name });
          }
        }}
        onClose={() => setCityTarget(null)}
      />
    </>
  );
}

function PickerRow({
  label, value, placeholder, required, onPress,
}: {
  label: string;
  value: string;
  placeholder: string;
  required?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={{ gap: 4 }}>
      <T style={st.lbl}>
        {label}
        {required ? <T style={{ color: lux.red }}> *</T> : null}
      </T>
      <Pressable onPress={onPress} style={st.pickerBtn}>
        <T style={[st.pickerTxt, !value && { color: lux.inkFaint }]} numberOfLines={1}>
          {value || placeholder}
        </T>
        <Ionicons name="chevron-down" size={15} color={lux.inkMuted} />
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  pickerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 43, paddingHorizontal: 12,
    borderRadius: 11, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  pickerTxt: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink },

  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  logoBox: {
    width: 68, height: 68, borderRadius: 16, backgroundColor: KEEP_WHITE,
    borderWidth: 1, borderColor: lux.line, alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
  },
  logoImg: { width: '100%', height: '100%' },
  logoTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  logoSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  changeLogoBtn: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2,
    paddingHorizontal: 11, height: 30, borderRadius: 9,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  changeLogoTxt: { fontFamily: font.bold, fontSize: 11.5, color: lux.emeraldDeep },

  gstRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gstInput: {
    flex: 1, height: 43, paddingHorizontal: 12, borderRadius: 11,
    backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
    fontFamily: font.med, fontSize: 13.5, color: lux.ink,
  },
  fetchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5, height: 43, paddingHorizontal: 14,
    borderRadius: 11, backgroundColor: lux.emerald, justifyContent: 'center',
  },
  fetchTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
  verifiedRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  verifiedTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.emerald },

  addShipBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 10, height: 28,
    borderRadius: 8, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  addShipTxt: { fontFamily: font.bold, fontSize: 11.5, color: lux.emeraldDeep },
  emptyShip: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted, fontStyle: 'italic' },
  shipCard: {
    padding: 11, borderRadius: 13, backgroundColor: '#F9FBF9',
    borderWidth: 1, borderColor: '#E1E8E3', gap: 9,
  },
  shipHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  shipTitle: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.8, color: lux.emeraldDeep },
});
