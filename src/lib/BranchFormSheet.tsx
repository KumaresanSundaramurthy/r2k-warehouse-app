/**
 * Branch Create / Edit Form Sheet — full CI3 parity (`views/settings/branches/view.php`
 * & `api/branches/save`), organized into elevated quiet-luxury mobile cards:
 * 1. Branch Identity (Name *, Code *, Branch Type, Description)
 * 2. Contact Information (Contact Person, Country Code + Mobile, Alternate, Email)
 * 3. Tax & GSTIN (GSTIN + Fetch autofill, PAN)
 * 4. Address & Location (Address 1 & 2, State/City cached pickers, Pincode, Landmark)
 * 5. Capabilities & Head Office (Warehouse, Dispatch, Sales, Service, Mark as HQ)
 */
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch } from 'react-native';

import {
  ApiError,
  type BranchTypeItem,
  type CityItem,
  type CountryItem,
  type Session,
  type StateItem,
  fetchGstinDetails,
  getBranchTypes,
  getCitiesOfState,
  getCountries,
  getStatesOfCountry,
  saveBranch,
} from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { CountryPickerSheet, LocationPickerSheet, type LocationOption } from '@/lib/PartyFormPickers';
import { T } from '@/lib/T';
import { Ionicons, Pressable, TextInput, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';
import { validateEmail, validateGSTIN, validateMobileNumber, validatePAN } from '@/lib/validation';

export function BranchFormSheet({
  visible,
  session,
  editRow,
  onClose,
  onSaved,
  pageMode = false,
}: {
  visible: boolean;
  session: Session | null;
  editRow: Record<string, any> | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  pageMode?: boolean;
}) {
  const toast = useToast();
  const isEdit = !!(editRow && Number(editRow.BranchUID) > 0);

  /* Core form state */
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [shortDesc, setShortDesc] = useState('');
  const [branchTypeUID, setBranchTypeUID] = useState(0);

  const [contactPerson, setContactPerson] = useState('');
  const [countryISO2, setCountryISO2] = useState('IN');
  const [countryCode, setCountryCode] = useState('+91');
  const [mobile, setMobile] = useState('');
  const [altNumber, setAltNumber] = useState('');
  const [email, setEmail] = useState('');

  const [gstin, setGstin] = useState('');
  const [gstinVerified, setGstinVerified] = useState(false);
  const [gstinLoading, setGstinLoading] = useState(false);
  const [pan, setPan] = useState('');

  const [addr1, setAddr1] = useState('');
  const [addr2, setAddr2] = useState('');
  const [stateId, setStateId] = useState('');
  const [stateText, setStateText] = useState('');
  const [cityId, setCityId] = useState('');
  const [cityText, setCityText] = useState('');
  const [pincode, setPincode] = useState('');
  const [landmark, setLandmark] = useState('');

  const [isWarehouse, setIsWarehouse] = useState(false);
  const [isDispatchPoint, setIsDispatchPoint] = useState(false);
  const [isSalesPoint, setIsSalesPoint] = useState(false);
  const [isServiceCenter, setIsServiceCenter] = useState(false);
  const [isHeadOffice, setIsHeadOffice] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  /* Lookups & picker modals */
  const [branchTypes, setBranchTypes] = useState<BranchTypeItem[]>([]);
  const [countries, setCountries] = useState<CountryItem[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [loadingStates, setLoadingStates] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);

  const [typePickerOpen, setTypePickerOpen] = useState(false);
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [statePickerOpen, setStatePickerOpen] = useState(false);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);

  /* Load lookups once when sheet opens */
  useEffect(() => {
    if (!visible) return;
    getBranchTypes().then(setBranchTypes).catch(() => {});
    getCountries().then(setCountries).catch(() => {});
  }, [visible]);

  /* Populate or reset fields on open */
  useEffect(() => {
    if (!visible) return;
    setError('');
    setGstinVerified(false);
    if (editRow && Number(editRow.BranchUID) > 0) {
      setName(String(editRow.Name ?? editRow.BranchName ?? ''));
      setCode(String(editRow.BranchCode ?? ''));
      setShortDesc(String(editRow.ShortDescription ?? ''));
      setBranchTypeUID(Number(editRow.BranchTypeUID ?? 0));
      setContactPerson(String(editRow.ContactPerson ?? ''));
      setCountryISO2(String(editRow.CountryISO2 ?? 'IN').toUpperCase() || 'IN');
      const rawCC = String(editRow.CountryCode ?? '+91').trim() || '+91';
      setCountryCode(rawCC.startsWith('+') ? rawCC : `+${rawCC}`);
      setMobile(String(editRow.MobileNumber ?? ''));
      setAltNumber(String(editRow.AlternateNumber ?? ''));
      setEmail(String(editRow.EmailAddress ?? ''));
      setGstin(String(editRow.GSTIN ?? ''));
      setPan(String(editRow.PANNumber ?? ''));
      setAddr1(String(editRow.AddressLine1 ?? ''));
      setAddr2(String(editRow.AddressLine2 ?? ''));
      setStateId(String(editRow.StateId ?? ''));
      setStateText(String(editRow.StateText ?? editRow.State ?? ''));
      setCityId(String(editRow.CityId ?? ''));
      setCityText(String(editRow.CityText ?? editRow.City ?? ''));
      setPincode(String(editRow.Pincode ?? ''));
      setLandmark(String(editRow.Landmark ?? ''));
      setIsWarehouse(Number(editRow.IsWarehouse ?? 0) === 1);
      setIsDispatchPoint(Number(editRow.IsDispatchPoint ?? 0) === 1);
      setIsSalesPoint(Number(editRow.IsSalesPoint ?? 0) === 1);
      setIsServiceCenter(Number(editRow.IsServiceCenter ?? 0) === 1);
      setIsHeadOffice(Number(editRow.IsHeadOffice ?? 0) === 1);
    } else {
      setName('');
      setCode('');
      setShortDesc('');
      setBranchTypeUID(0);
      setContactPerson('');
      setCountryISO2('IN');
      setCountryCode('+91');
      setMobile('');
      setAltNumber('');
      setEmail('');
      setGstin('');
      setPan('');
      setAddr1('');
      setAddr2('');
      setStateId('');
      setStateText('');
      setCityId('');
      setCityText('');
      setPincode('');
      setLandmark('');
      setIsWarehouse(false);
      setIsDispatchPoint(false);
      setIsSalesPoint(false);
      setIsServiceCenter(false);
      setIsHeadOffice(false);
    }
  }, [visible, editRow]);

  /* Load states when country changes */
  useEffect(() => {
    if (!visible || !countryISO2) return;
    let alive = true;
    setLoadingStates(true);
    getStatesOfCountry(countryISO2)
      .then((list) => { if (alive) setStates(list); })
      .catch(() => { if (alive) setStates([]); })
      .finally(() => { if (alive) setLoadingStates(false); });
    return () => { alive = false; };
  }, [visible, countryISO2]);

  /* Resolve stateISO2 for city lookup */
  const activeStateISO2 = useMemo(() => {
    if (!states.length) return '';
    const byId = stateId ? states.find((s) => String(s.id) === String(stateId) || s.iso2 === stateId.toUpperCase()) : undefined;
    if (byId) return byId.iso2;
    const byName = stateText ? states.find((s) => s.name.toLowerCase() === stateText.trim().toLowerCase()) : undefined;
    return byName?.iso2 ?? '';
  }, [states, stateId, stateText]);

  /* Load cities when state changes */
  useEffect(() => {
    if (!visible || !countryISO2 || !activeStateISO2) {
      setCities([]);
      return;
    }
    let alive = true;
    setLoadingCities(true);
    getCitiesOfState(countryISO2, activeStateISO2)
      .then((list) => { if (alive) setCities(list); })
      .catch(() => { if (alive) setCities([]); })
      .finally(() => { if (alive) setLoadingCities(false); });
    return () => { alive = false; };
  }, [visible, countryISO2, activeStateISO2]);

  const branchTypeOptions: LocationOption[] = useMemo(
    () => [
      { id: 0, name: 'None' },
      ...branchTypes.map((bt) => ({ id: bt.BranchTypeUID, name: bt.Name })),
    ],
    [branchTypes],
  );
  const selectedTypeName = useMemo(
    () => branchTypes.find((bt) => bt.BranchTypeUID === branchTypeUID)?.Name ?? '',
    [branchTypes, branchTypeUID],
  );

  const stateOptions: LocationOption[] = useMemo(
    () => states.map((s) => ({ id: s.id, name: s.name, iso2: s.iso2 })),
    [states],
  );
  const cityOptions: LocationOption[] = useMemo(
    () => cities.map((c) => ({ id: c.id, name: c.name })),
    [cities],
  );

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
      if (!name.trim() && (d.TradeName || d.LegalName)) {
        setName(String(d.TradeName || d.LegalName));
      }
      if (d.PAN) setPan(String(d.PAN).toUpperCase());
      else if (cleaned.length === 15) setPan(cleaned.slice(2, 12));
      if (d.AddressLine1) setAddr1(String(d.AddressLine1));
      if (d.AddressLine2) setAddr2(String(d.AddressLine2));
      if (d.Pincode) setPincode(String(d.Pincode));
      if (d.StateName) {
        const matched = states.find((s) => s.name.toLowerCase() === String(d.StateName).toLowerCase());
        setStateText(matched?.name ?? String(d.StateName));
        setStateId(matched ? String(matched.id) : '');
      }
      if (d.City) setCityText(String(d.City));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success('GSTIN details fetched successfully.');
    } catch (e: any) {
      setGstinVerified(false);
      setError(e instanceof ApiError ? e.message : 'Failed to fetch GSTIN details.');
    } finally {
      setGstinLoading(false);
    }
  };

  /* Validate & Submit */
  const handleSave = async () => {
    if (!session) return;
    const cleanName = name.trim();
    const cleanCode = code.trim().toUpperCase();

    if (!cleanName) { setError('Branch name is required.'); return; }
    if (!cleanCode) { setError('Branch code is required.'); return; }

    const mChk = validateMobileNumber(mobile, countryCode);
    if (!mChk.isValid) { setError(mChk.message); return; }

    const eChk = validateEmail(email);
    if (!eChk.isValid) { setError(eChk.message); return; }

    const pChk = validatePAN(pan);
    if (!pChk.isValid) { setError(pChk.message); return; }

    const gChk = validateGSTIN(gstin);
    if (!gChk.isValid) { setError(gChk.message); return; }

    setError('');
    setSaving(true);
    try {
      const payload = {
        BranchUID: isEdit ? Number(editRow!.BranchUID) : 0,
        Name: cleanName,
        BranchCode: cleanCode,
        ShortDescription: shortDesc.trim(),
        BranchTypeUID: branchTypeUID || '',
        ContactPerson: contactPerson.trim(),
        MobileNumber: mobile.trim(),
        AlternateNumber: altNumber.trim(),
        CountryCode: countryCode,
        CountryISO2: countryISO2,
        EmailAddress: email.trim(),
        PANNumber: pan.trim().toUpperCase(),
        GSTIN: gstin.trim().toUpperCase(),
        AddressLine1: addr1.trim(),
        AddressLine2: addr2.trim(),
        Pincode: pincode.trim(),
        StateId: stateId,
        StateText: stateText.trim(),
        CityId: cityId,
        CityText: cityText.trim(),
        Landmark: landmark.trim(),
        IsWarehouse: isWarehouse ? 1 : 0,
        IsDispatchPoint: isDispatchPoint ? 1 : 0,
        IsSalesPoint: isSalesPoint ? 1 : 0,
        IsServiceCenter: isServiceCenter ? 1 : 0,
        IsHeadOffice: isHeadOffice ? 1 : 0,
      };
      const res = await saveBranch(session, payload);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSaved(String(res.Message ?? (isEdit ? 'Branch updated.' : 'Branch created.')));
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to save branch.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <MasterFormSheet
        visible={visible}
        pageMode={pageMode}
        title={isEdit ? 'Edit Branch' : 'New Branch'}
        subtitle={isEdit ? `Code: ${code || '—'}` : 'Add an office, store, or warehouse location'}
        icon="business-outline"
        saving={saving}
        saveLabel={isEdit ? 'Update' : 'Save'}
        error={error}
        onClose={() => { if (!saving) onClose(); }}
        onSave={handleSave}
      >
        {/* 1. Branch Identity */}
        <FormSectionCard
          title="Branch Identity"
          subtitle="Name, unique short code & branch type"
          icon="storefront-outline"
        >
          <FormRow>
            <FormField
              flex={1.4}
              label="BRANCH NAME"
              required
              value={name}
              onChangeText={setName}
              placeholder="e.g. Chennai Branch"
              maxLength={100}
            />
            <FormField
              flex={1}
              label="BRANCH CODE"
              required
              value={code}
              onChangeText={(t) => setCode(t.toUpperCase())}
              autoCapitalize="characters"
              placeholder="e.g. CHN"
              maxLength={20}
              hint="Unique code"
            />
          </FormRow>

          <View style={{ gap: 4 }}>
            <T style={st.lbl}>BRANCH TYPE</T>
            <Pressable onPress={() => setTypePickerOpen(true)} style={st.pickerBtn}>
              <Ionicons name="layers-outline" size={16} color={lux.emerald} />
              <T style={[st.pickerTxt, !selectedTypeName && { color: lux.inkFaint }]} numberOfLines={1}>
                {selectedTypeName || 'Select branch type (optional)'}
              </T>
              <Ionicons name="chevron-down" size={16} color={lux.inkMuted} />
            </Pressable>
          </View>

          <FormField
            label="SHORT DESCRIPTION"
            value={shortDesc}
            onChangeText={setShortDesc}
            placeholder="Optional description"
            maxLength={100}
          />
        </FormSectionCard>

        {/* 2. Contact Information */}
        <FormSectionCard
          title="Contact Information"
          subtitle="Manager & branch communication details"
          icon="call-outline"
          iconBg={lux.tealTint}
          iconColor={lux.teal}
        >
          <FormField
            label="CONTACT PERSON"
            value={contactPerson}
            onChangeText={setContactPerson}
            placeholder="Branch manager name"
            maxLength={100}
          />

          <View style={{ gap: 4 }}>
            <T style={st.lbl}>MOBILE NUMBER</T>
            <View style={st.phoneRow}>
              <Pressable onPress={() => setCountryPickerOpen(true)} style={st.ccBtn}>
                <T style={st.ccTxt}>{countryCode}</T>
                <Ionicons name="chevron-down" size={12} color={lux.emeraldDeep} />
              </Pressable>
              <TextInput
                value={mobile}
                onChangeText={setMobile}
                placeholder="Branch phone number"
                placeholderTextColor={lux.inkFaint}
                keyboardType="phone-pad"
                maxLength={20}
                style={st.phoneInput}
              />
            </View>
          </View>

          <FormRow>
            <FormField
              flex={1}
              label="ALTERNATE NUMBER"
              value={altNumber}
              onChangeText={setAltNumber}
              placeholder="Phone / landline"
              keyboardType="phone-pad"
              maxLength={20}
            />
            <FormField
              flex={1.1}
              label="EMAIL ADDRESS"
              value={email}
              onChangeText={setEmail}
              placeholder="branch@company.com"
              keyboardType="email-address"
              autoCapitalize="none"
              maxLength={100}
            />
          </FormRow>
        </FormSectionCard>

        {/* 3. Tax & GSTIN */}
        <FormSectionCard
          title="Tax & GSTIN"
          subtitle="Autofill branch address & PAN from GSTIN"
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
                maxLength={20}
                style={st.gstInput}
              />
              <Pressable
                onPress={handleFetchGstin}
                disabled={gstinLoading}
                style={st.fetchBtn}
                accessibilityRole="button"
              >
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

          <FormField
            label="PAN NUMBER"
            value={pan}
            onChangeText={(t) => setPan(t.toUpperCase())}
            placeholder="ABCDE1234F"
            autoCapitalize="characters"
            maxLength={10}
          />
        </FormSectionCard>

        {/* 4. Address & Location */}
        <FormSectionCard
          title="Address & Location"
          subtitle="State & City loaded from cached location directory"
          icon="location-outline"
          iconBg={lux.amberTint}
          iconColor={lux.amber}
        >
          <FormField
            label="ADDRESS LINE 1"
            value={addr1}
            onChangeText={setAddr1}
            placeholder="Door no., street name"
            maxLength={200}
          />
          <FormField
            label="ADDRESS LINE 2"
            value={addr2}
            onChangeText={setAddr2}
            placeholder="Area / locality"
            maxLength={200}
          />

          <FormRow>
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>STATE</T>
              <Pressable onPress={() => setStatePickerOpen(true)} style={st.pickerBtn}>
                <T style={[st.pickerTxt, !stateText && { color: lux.inkFaint }]} numberOfLines={1}>
                  {stateText || 'Select state'}
                </T>
                <Ionicons name="chevron-down" size={15} color={lux.inkMuted} />
              </Pressable>
            </View>

            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>CITY</T>
              <Pressable
                onPress={() => {
                  if (!activeStateISO2) {
                    toast.info('Select a state first.');
                    return;
                  }
                  setCityPickerOpen(true);
                }}
                style={st.pickerBtn}
              >
                <T style={[st.pickerTxt, !cityText && { color: lux.inkFaint }]} numberOfLines={1}>
                  {cityText || 'Select city'}
                </T>
                <Ionicons name="chevron-down" size={15} color={lux.inkMuted} />
              </Pressable>
            </View>
          </FormRow>

          <FormRow>
            <FormField
              flex={1}
              label="PINCODE"
              value={pincode}
              onChangeText={setPincode}
              placeholder="600001"
              keyboardType="number-pad"
              maxLength={10}
            />
            <FormField
              flex={1.4}
              label="LANDMARK"
              value={landmark}
              onChangeText={setLandmark}
              placeholder="Near bus stand, opp…"
              maxLength={100}
            />
          </FormRow>
        </FormSectionCard>

        {/* 5. Branch Capabilities & Head Office */}
        <FormSectionCard
          title="Capabilities & Head Office"
          subtitle="Define what operations run from this branch"
          icon="options-outline"
          iconBg={lux.slateTint}
          iconColor={lux.slate}
        >
          <ToggleRow
            icon="cube-outline"
            title="Warehouse"
            sub="Stores inventory stock"
            value={isWarehouse}
            onValueChange={setIsWarehouse}
          />
          <ToggleRow
            icon="send-outline"
            title="Dispatch Point"
            sub="Handles shipments & challans"
            value={isDispatchPoint}
            onValueChange={setIsDispatchPoint}
            divided
          />
          <ToggleRow
            icon="cart-outline"
            title="Sales Point"
            sub="Raises customer invoices"
            value={isSalesPoint}
            onValueChange={setIsSalesPoint}
            divided
          />
          <ToggleRow
            icon="construct-outline"
            title="Service Center"
            sub="Handles repairs & service"
            value={isServiceCenter}
            onValueChange={setIsServiceCenter}
            divided
          />

          <View style={st.hqBox}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="ribbon-outline" size={16} color={lux.goldDeep} />
                <T style={st.hqTitle}>Mark as Head Office (HQ)</T>
              </View>
              <T style={st.hqSub}>
                Marking this as HQ will automatically unmark the current HQ.
              </T>
            </View>
            <Switch
              value={isHeadOffice}
              onValueChange={setIsHeadOffice}
              trackColor={{ false: '#CBD5D0', true: lux.gold }}
              thumbColor="#FFFFFF"
            />
          </View>
        </FormSectionCard>
      </MasterFormSheet>

      {/* Pickers */}
      <LocationPickerSheet
        visible={typePickerOpen}
        title="Branch Type"
        placeholder="Search branch types…"
        items={branchTypeOptions}
        selectedName={selectedTypeName}
        onSelect={(item) => setBranchTypeUID(item.id)}
        onClose={() => setTypePickerOpen(false)}
      />

      <CountryPickerSheet
        visible={countryPickerOpen}
        countries={countries}
        selectedISO2={countryISO2}
        onSelect={(c) => {
          const dial = c.phonecode.startsWith('+') ? c.phonecode : `+${c.phonecode}`;
          setCountryISO2(c.iso2);
          setCountryCode(dial);
          setStateId('');
          setStateText('');
          setCityId('');
          setCityText('');
        }}
        onClose={() => setCountryPickerOpen(false)}
      />

      <LocationPickerSheet
        visible={statePickerOpen}
        title="Select State"
        placeholder="Search states…"
        items={stateOptions}
        selectedName={stateText}
        loading={loadingStates}
        onSelect={(s) => {
          setStateId(String(s.id));
          setStateText(s.name);
          setCityId('');
          setCityText('');
        }}
        onClose={() => setStatePickerOpen(false)}
      />

      <LocationPickerSheet
        visible={cityPickerOpen}
        title="Select City"
        placeholder="Search cities…"
        items={cityOptions}
        selectedName={cityText}
        loading={loadingCities}
        onSelect={(c) => {
          setCityId(String(c.id));
          setCityText(c.name);
        }}
        onClose={() => setCityPickerOpen(false)}
      />
    </>
  );
}

function ToggleRow({
  icon, title, sub, value, onValueChange, divided = false,
}: {
  icon: string;
  title: string;
  sub: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  divided?: boolean;
}) {
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      style={[st.toggleRow, divided && st.toggleDivided]}
    >
      <View style={st.toggleIcon}>
        <Ionicons name={icon as never} size={16} color={lux.emerald} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={st.toggleTitle}>{title}</T>
        <T style={st.toggleSub}>{sub}</T>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: '#CBD5D0', true: lux.emerald }}
        thumbColor="#FFFFFF"
      />
    </Pressable>
  );
}

const st = StyleSheet.create({
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  pickerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8, height: 43, paddingHorizontal: 12,
    borderRadius: 11, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  pickerTxt: { flex: 1, fontFamily: font.med, fontSize: 13.5, color: lux.ink },

  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ccBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, height: 43, paddingHorizontal: 11,
    borderRadius: 11, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  ccTxt: { fontFamily: font.bold, fontSize: 13, color: lux.emeraldDeep },
  phoneInput: {
    flex: 1, height: 43, paddingHorizontal: 12, borderRadius: 11,
    backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
    fontFamily: font.med, fontSize: 13.5, color: lux.ink,
  },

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

  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  toggleDivided: { borderTopWidth: 1, borderTopColor: '#EDF1EE', paddingTop: 10 },
  toggleIcon: {
    width: 34, height: 34, borderRadius: 10, backgroundColor: lux.sageTint,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  toggleTitle: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  toggleSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },

  hqBox: {
    flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, padding: 12,
    borderRadius: 13, backgroundColor: lux.goldSoft, borderWidth: 1, borderColor: lux.goldLine,
  },
  hqTitle: { fontFamily: font.bold, fontSize: 13, color: lux.goldDeep },
  hqSub: { fontFamily: font.med, fontSize: 11, lineHeight: 15, color: lux.inkSoft, marginTop: 3 },
});
