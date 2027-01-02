/**
 * Full CI3-parity Staff / User Create & Edit form (`api/users/saveUser`).
 * Designed for dedicated `pageMode` screens (`users-new.tsx` & `users-edit.tsx`):
 * 1. Personal & Contact (First Name *, Last Name, Country Code + Mobile, Email)
 * 2. Login Access & Role (toggle, Username *, Role *, Active, Locked, Expiry)
 * 3. Employment Details (Emp Code, Department *, Designation *, DOJ, Status)
 * 4. Compensation (only when `lookups.canSeeSalary` is true)
 * 5. Branch Access (multi-select branches + default branch star)
 * 6. Current & Permanent Addresses (with "Copy Current → Permanent")
 */
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch } from 'react-native';

import {
  ApiError,
  type CityItem,
  type CountryItem,
  type Session,
  type StateItem,
  getCitiesOfState,
  getCountries,
  getStatesOfCountry,
  saveUser,
} from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { CountryPickerSheet, DobPickerSheet, LocationPickerSheet, type LocationOption } from '@/lib/PartyFormPickers';
import { T } from '@/lib/T';
import { Ionicons, Pressable, TextInput, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';
import { validateEmail, validateMobileNumber } from '@/lib/validation';

export type UserFormLookups = {
  roles: Array<Record<string, any>>;
  departments: Array<Record<string, any>>;
  designations: Array<Record<string, any>>;
  branches: Array<Record<string, any>>;
  nextEmpCode: string;
  canSeeSalary: boolean;
};

const EMP_STATUSES = ['Active', 'OnLeave', 'Resigned', 'Terminated'] as const;
const SALARY_TYPES = ['Monthly', 'Daily', 'Hourly'] as const;

type AddrKind = 'curr' | 'perm';

export function UserFormSheet({
  visible,
  session,
  lookups,
  editUser,
  initialBranchAccess,
  onClose,
  onSaved,
  pageMode = false,
}: {
  visible: boolean;
  session: Session | null;
  lookups: UserFormLookups;
  editUser: Record<string, any> | null;
  initialBranchAccess: Array<Record<string, any>>;
  onClose: () => void;
  onSaved: (message: string) => void;
  pageMode?: boolean;
}) {
  const toast = useToast();
  const isEdit = !!(editUser && Number(editUser.UserUID) > 0);

  /* Personal & Contact */
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [countryISO2, setCountryISO2] = useState('IN');
  const [countryCode, setCountryCode] = useState('+91');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');

  /* Login Access */
  const [hasLogin, setHasLogin] = useState(true);
  const [userName, setUserName] = useState('');
  const [roleUID, setRoleUID] = useState(0);
  const [isActive, setIsActive] = useState(true);
  const [isLocked, setIsLocked] = useState(false);
  const [loginExpiry, setLoginExpiry] = useState('');

  /* Employment */
  const [empCode, setEmpCode] = useState('');
  const [deptUID, setDeptUID] = useState(0);
  const [desigUID, setDesigUID] = useState(0);
  const [doj, setDoj] = useState('');
  const [empStatus, setEmpStatus] = useState<string>('Active');

  /* Salary */
  const [salaryType, setSalaryType] = useState<string>('Monthly');
  const [basicSalary, setBasicSalary] = useState('');
  const [allowances, setAllowances] = useState('');
  const [incentives, setIncentives] = useState('');
  const [fixedDeductions, setFixedDeductions] = useState('');

  /* Branch Access */
  const [selectedBranches, setSelectedBranches] = useState<number[]>([]);
  const [defaultBranchUID, setDefaultBranchUID] = useState(0);

  /* Addresses */
  const [currLine1, setCurrLine1] = useState('');
  const [currLine2, setCurrLine2] = useState('');
  const [currState, setCurrState] = useState('');
  const [currCity, setCurrCity] = useState('');
  const [currPin, setCurrPin] = useState('');

  const [permLine1, setPermLine1] = useState('');
  const [permLine2, setPermLine2] = useState('');
  const [permState, setPermState] = useState('');
  const [permCity, setPermCity] = useState('');
  const [permPin, setPermPin] = useState('');

  /* Lookups & Pickers */
  const [countries, setCountries] = useState<CountryItem[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);
  const [cities, setCities] = useState<CityItem[]>([]);
  const [loadingCities, setLoadingCities] = useState(false);

  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [pickerKind, setPickerKind] = useState<'role' | 'dept' | 'desig' | null>(null);
  const [dojPickerOpen, setDojPickerOpen] = useState(false);
  const [stateTarget, setStateTarget] = useState<AddrKind | null>(null);
  const [cityTarget, setCityTarget] = useState<AddrKind | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!visible) return;
    getCountries().then(setCountries).catch(() => {});
    getStatesOfCountry('IN').then(setStates).catch(() => {});
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    setError('');
    if (editUser && Number(editUser.UserUID) > 0) {
      setFirstName(String(editUser.FirstName ?? ''));
      setLastName(String(editUser.LastName ?? ''));
      setCountryISO2(String(editUser.CountryISO2 ?? 'IN').toUpperCase() || 'IN');
      const rawCC = String(editUser.CountryCode ?? '+91').trim() || '+91';
      setCountryCode(rawCC.startsWith('+') ? rawCC : `+${rawCC}`);
      setMobile(String(editUser.MobileNumber ?? ''));
      setEmail(String(editUser.EmailAddress ?? ''));
      setHasLogin(Number(editUser.HasLoginAccess ?? 0) === 1);
      setUserName(String(editUser.UserName ?? ''));
      setRoleUID(Number(editUser.RoleUID ?? 0));
      setIsActive(Number(editUser.IsActive ?? 1) === 1);
      setIsLocked(Number(editUser.IsLocked ?? 0) === 1);
      setLoginExpiry(String(editUser.LoginExpiryDateTime ?? '').slice(0, 10));
      setEmpCode(String(editUser.EmployeeCode ?? ''));
      setDeptUID(Number(editUser.DepartmentUID ?? 0));
      setDesigUID(Number(editUser.DesignationUID ?? 0));
      setDoj(String(editUser.DateOfJoining ?? '').slice(0, 10));
      setEmpStatus(String(editUser.EmployeeStatus ?? 'Active') || 'Active');
      setSalaryType(String(editUser.SalaryType ?? 'Monthly') || 'Monthly');
      setBasicSalary(editUser.BasicSalary != null ? String(editUser.BasicSalary) : '');
      setAllowances(editUser.Allowances != null ? String(editUser.Allowances) : '');
      setIncentives(editUser.Incentives != null ? String(editUser.Incentives) : '');
      setFixedDeductions(editUser.FixedDeductions != null ? String(editUser.FixedDeductions) : '');

      const ba = initialBranchAccess ?? [];
      const bIds = ba.map((b) => Number(b.BranchUID)).filter((n) => n > 0);
      setSelectedBranches(bIds);
      const def = ba.find((b) => Number(b.IsDefault ?? 0) > 0);
      setDefaultBranchUID(def ? Number(def.BranchUID) : (bIds[0] ?? 0));

      const addrs = Array.isArray(editUser.Addresses) ? editUser.Addresses : [];
      const curr = addrs.find((a: any) => String(a.AddressType).toLowerCase() === 'current');
      const perm = addrs.find((a: any) => String(a.AddressType).toLowerCase() === 'permanent');
      setCurrLine1(String(curr?.AddressLine1 ?? ''));
      setCurrLine2(String(curr?.AddressLine2 ?? ''));
      setCurrState(String(curr?.State ?? ''));
      setCurrCity(String(curr?.City ?? ''));
      setCurrPin(String(curr?.PinCode ?? ''));
      setPermLine1(String(perm?.AddressLine1 ?? ''));
      setPermLine2(String(perm?.AddressLine2 ?? ''));
      setPermState(String(perm?.State ?? ''));
      setPermCity(String(perm?.City ?? ''));
      setPermPin(String(perm?.PinCode ?? ''));
    } else {
      setFirstName('');
      setLastName('');
      setCountryISO2('IN');
      setCountryCode('+91');
      setMobile('');
      setEmail('');
      setHasLogin(true);
      setUserName('');
      setRoleUID(0);
      setIsActive(true);
      setIsLocked(false);
      setLoginExpiry('');
      setEmpCode(lookups.nextEmpCode || '');
      setDeptUID(0);
      setDesigUID(0);
      setDoj('');
      setEmpStatus('Active');
      setSalaryType('Monthly');
      setBasicSalary('');
      setAllowances('');
      setIncentives('');
      setFixedDeductions('');
      const fallbackBranch = session?.Org.BranchUID ? Number(session.Org.BranchUID) : Number(lookups.branches[0]?.BranchUID ?? 0);
      setSelectedBranches(fallbackBranch > 0 ? [fallbackBranch] : []);
      setDefaultBranchUID(fallbackBranch);
      setCurrLine1('');
      setCurrLine2('');
      setCurrState('');
      setCurrCity('');
      setCurrPin('');
      setPermLine1('');
      setPermLine2('');
      setPermState('');
      setPermCity('');
      setPermPin('');
    }
  }, [visible, editUser, initialBranchAccess, lookups.nextEmpCode, lookups.branches, session]);

  const roleOptions: LocationOption[] = useMemo(
    () => lookups.roles.map((r) => ({ id: Number(r.RoleUID), name: String(r.Name ?? '') })),
    [lookups.roles],
  );
  const deptOptions: LocationOption[] = useMemo(
    () => lookups.departments.map((d) => ({ id: Number(d.DepartmentUID), name: String(d.DepartmentName ?? d.Name ?? '') })),
    [lookups.departments],
  );
  const desigOptions: LocationOption[] = useMemo(
    () => lookups.designations.map((d) => ({ id: Number(d.DesignationUID), name: String(d.DesignationName ?? d.Name ?? '') })),
    [lookups.designations],
  );
  const stateOptions: LocationOption[] = useMemo(
    () => states.map((s) => ({ id: s.id, name: s.name, iso2: s.iso2 })),
    [states],
  );
  const cityOptions: LocationOption[] = useMemo(
    () => cities.map((c) => ({ id: c.id, name: c.name })),
    [cities],
  );

  const labelById = (list: LocationOption[], id: number) => list.find((i) => i.id === id)?.name ?? '';

  const openCity = async (kind: AddrKind) => {
    const stName = kind === 'curr' ? currState : permState;
    const match = states.find((s) => s.name.toLowerCase() === stName.trim().toLowerCase());
    if (!match) {
      toast.info('Select a state first.');
      return;
    }
    setCityTarget(kind);
    setLoadingCities(true);
    setCities([]);
    try {
      setCities(await getCitiesOfState('IN', match.iso2));
    } catch {
      setCities([]);
    } finally {
      setLoadingCities(false);
    }
  };

  const toggleBranch = (bUid: number) => {
    setSelectedBranches((prev) => {
      if (prev.includes(bUid)) {
        const next = prev.filter((id) => id !== bUid);
        if (defaultBranchUID === bUid) setDefaultBranchUID(next[0] ?? 0);
        return next;
      }
      if (prev.length === 0) setDefaultBranchUID(bUid);
      return [...prev, bUid];
    });
  };

  const copyCurrentToPerm = () => {
    setPermLine1(currLine1);
    setPermLine2(currLine2);
    setPermState(currState);
    setPermCity(currCity);
    setPermPin(currPin);
    toast.info('Copied current address to permanent.');
  };

  const handleSave = async () => {
    if (!session) return;
    const fName = firstName.trim();
    if (!fName) { setError('First name is required.'); return; }

    const mChk = validateMobileNumber(mobile, countryCode);
    if (!mChk.isValid) { setError(mChk.message); return; }

    const eChk = validateEmail(email);
    if (!eChk.isValid) { setError(eChk.message); return; }

    if (hasLogin) {
      if (!isEdit && !userName.trim()) { setError('Username is required for login users.'); return; }
      if (!isEdit && !email.trim()) { setError('Email address is required for login users.'); return; }
      if (!roleUID) { setError('Role is required for login users.'); return; }
    }
    if (!deptUID) { setError('Please select a Department.'); return; }
    if (!desigUID) { setError('Please select a Designation.'); return; }

    const branchAccess = selectedBranches.map((bUid) => ({
      BranchUID: bUid,
      IsDefault: bUid === defaultBranchUID ? 1 : 0,
    }));

    setError('');
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        UserUID: isEdit ? Number(editUser!.UserUID) : 0,
        FirstName: fName,
        LastName: lastName.trim(),
        Mobile: mobile.trim(),
        CountryCode: countryCode,
        CountryISO2: countryISO2,
        Email: email.trim(),
        HasLoginAccess: hasLogin ? 1 : 0,
        UserName: hasLogin ? userName.trim() : '',
        RoleUID: hasLogin ? roleUID : '',
        IsActive: isActive ? 1 : 0,
        IsLocked: isLocked ? 1 : 0,
        LoginExpiryDateTime: hasLogin && loginExpiry.trim() ? loginExpiry.trim() : '',
        EmployeeCode: empCode.trim(),
        DepartmentUID: deptUID,
        DesignationUID: desigUID,
        DateOfJoining: doj.trim(),
        EmployeeStatus: empStatus,
        SalaryType: salaryType,
        ...(lookups.canSeeSalary
          ? {
            BasicSalary: Number(basicSalary || 0),
            Allowances: Number(allowances || 0),
            Incentives: Number(incentives || 0),
            FixedDeductions: Number(fixedDeductions || 0),
          }
          : {}),
        CurrAddressLine1: currLine1.trim(),
        CurrAddressLine2: currLine2.trim(),
        CurrState: currState.trim(),
        CurrCity: currCity.trim(),
        CurrPinCode: currPin.trim(),
        PermAddressLine1: permLine1.trim(),
        PermAddressLine2: permLine2.trim(),
        PermState: permState.trim(),
        PermCity: permCity.trim(),
        PermPinCode: permPin.trim(),
        BranchAccessJson: JSON.stringify(branchAccess),
      };
      const res = await saveUser(session, payload);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onSaved(String(res.Message ?? (isEdit ? 'Staff updated.' : 'Staff created.')));
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to save staff member.');
    } finally {
      setSaving(false);
    }
  };

  const activePickerList = pickerKind === 'role' ? roleOptions : pickerKind === 'dept' ? deptOptions : desigOptions;
  const activePickerTitle = pickerKind === 'role' ? 'Select Role' : pickerKind === 'dept' ? 'Select Department' : 'Select Designation';
  const activePickerVal = pickerKind === 'role'
    ? labelById(roleOptions, roleUID)
    : pickerKind === 'dept'
      ? labelById(deptOptions, deptUID)
      : labelById(desigOptions, desigUID);

  return (
    <>
      <MasterFormSheet
        visible={visible}
        pageMode={pageMode}
        title={isEdit ? 'Edit Staff / User' : 'New Staff / User'}
        subtitle={isEdit ? (empCode || 'Update staff record & access') : `Next Code: ${lookups.nextEmpCode || 'Auto'}`}
        icon="person-add-outline"
        saving={saving}
        saveLabel={isEdit ? 'Update' : 'Save'}
        error={error}
        onClose={() => { if (!saving) onClose(); }}
        onSave={handleSave}
      >
        {/* 1. Personal & Contact */}
        <FormSectionCard title="Personal & Contact" subtitle="Staff name, mobile & email" icon="person-outline">
          <FormRow>
            <FormField flex={1} label="FIRST NAME" required value={firstName} onChangeText={setFirstName} placeholder="First name" maxLength={80} />
            <FormField flex={1} label="LAST NAME" value={lastName} onChangeText={setLastName} placeholder="Last name" maxLength={80} />
          </FormRow>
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
                placeholder="10-digit mobile"
                placeholderTextColor={lux.inkFaint}
                keyboardType="phone-pad"
                maxLength={15}
                style={st.phoneInput}
              />
            </View>
          </View>
          <FormField
            label="EMAIL ADDRESS"
            required={hasLogin && !isEdit}
            value={email}
            onChangeText={setEmail}
            placeholder="staff@company.com"
            keyboardType="email-address"
            autoCapitalize="none"
            maxLength={120}
            hint={hasLogin && !isEdit ? 'Password setup link will be emailed here' : undefined}
          />
        </FormSectionCard>

        {/* 2. Login Access & Role */}
        <FormSectionCard title="Login Access & Role" subtitle="Control app sign-in & permissions" icon="shield-checkmark-outline" iconBg={lux.violetTint} iconColor={lux.violet}>
          <ToggleLine
            title="Allow Login Access"
            sub="Let this staff member sign in to R2K One & web"
            value={hasLogin}
            onValueChange={setHasLogin}
          />
          {hasLogin && (
            <>
              <FormField
                label="USERNAME"
                required={!isEdit}
                editable={!isEdit}
                value={userName}
                onChangeText={setUserName}
                placeholder="e.g. ramesh.k"
                autoCapitalize="none"
                maxLength={60}
              />
              <PickerRow
                label="ROLE"
                required
                value={labelById(roleOptions, roleUID)}
                placeholder="Select role"
                onPress={() => setPickerKind('role')}
              />
              <ToggleLine
                title="Active Account"
                sub="Inactive users cannot sign in"
                value={isActive}
                onValueChange={setIsActive}
                divided
              />
              {isEdit && (
                <ToggleLine
                  title="Lock Account"
                  sub="Temporarily lock login access"
                  value={isLocked}
                  onValueChange={setIsLocked}
                  divided
                />
              )}
              <FormField
                label="LOGIN EXPIRY DATE (OPTIONAL)"
                value={loginExpiry}
                onChangeText={setLoginExpiry}
                placeholder="YYYY-MM-DD"
                maxLength={10}
                hint="Leave blank for no expiry"
              />
            </>
          )}
        </FormSectionCard>

        {/* 3. Employment Details */}
        <FormSectionCard title="Employment Details" subtitle="Department, designation & status" icon="briefcase-outline" iconBg={lux.tealTint} iconColor={lux.teal}>
          <FormRow>
            <FormField
              flex={1}
              label="EMPLOYEE CODE"
              editable={isEdit}
              value={empCode}
              onChangeText={setEmpCode}
              placeholder="Auto-generated"
            />
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>DATE OF JOINING</T>
              <Pressable onPress={() => setDojPickerOpen(true)} style={st.pickerBtn}>
                <Ionicons name="calendar-outline" size={15} color={lux.emerald} />
                <T style={[st.pickerTxt, !doj && { color: lux.inkFaint }]} numberOfLines={1}>
                  {doj || 'Select date'}
                </T>
              </Pressable>
            </View>
          </FormRow>
          <PickerRow
            label="DEPARTMENT"
            required
            value={labelById(deptOptions, deptUID)}
            placeholder="Select department"
            onPress={() => setPickerKind('dept')}
          />
          <PickerRow
            label="DESIGNATION"
            required
            value={labelById(desigOptions, desigUID)}
            placeholder="Select designation"
            onPress={() => setPickerKind('desig')}
          />
          <View style={{ gap: 6 }}>
            <T style={st.lbl}>EMPLOYEE STATUS</T>
            <View style={st.chipRow}>
              {EMP_STATUSES.map((s) => {
                const on = empStatus === s;
                return (
                  <Pressable key={s} onPress={() => setEmpStatus(s)} style={[st.chip, on && st.chipOn]}>
                    <T style={[st.chipTxt, on && st.chipTxtOn]}>{s === 'OnLeave' ? 'On Leave' : s}</T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </FormSectionCard>

        {/* 4. Salary (only if authorized) */}
        {lookups.canSeeSalary && (
          <FormSectionCard title="Compensation" subtitle="Visible only to Admin / Super Admin" icon="wallet-outline" iconBg={lux.amberTint} iconColor={lux.amber}>
            <View style={{ gap: 6 }}>
              <T style={st.lbl}>SALARY TYPE</T>
              <View style={st.chipRow}>
                {SALARY_TYPES.map((t) => {
                  const on = salaryType === t;
                  return (
                    <Pressable key={t} onPress={() => setSalaryType(t)} style={[st.chip, on && st.chipOn]}>
                      <T style={[st.chipTxt, on && st.chipTxtOn]}>{t}</T>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            <FormRow>
              <FormField flex={1} label="BASIC SALARY" value={basicSalary} onChangeText={setBasicSalary} keyboardType="numeric" prefix="₹" placeholder="0" />
              <FormField flex={1} label="ALLOWANCES" value={allowances} onChangeText={setAllowances} keyboardType="numeric" prefix="₹" placeholder="0" />
            </FormRow>
            <FormRow>
              <FormField flex={1} label="INCENTIVES" value={incentives} onChangeText={setIncentives} keyboardType="numeric" prefix="₹" placeholder="0" />
              <FormField flex={1} label="FIXED DEDUCTIONS" value={fixedDeductions} onChangeText={setFixedDeductions} keyboardType="numeric" prefix="₹" placeholder="0" />
            </FormRow>
          </FormSectionCard>
        )}

        {/* 5. Branch Access */}
        {lookups.branches.length > 0 && (
          <FormSectionCard title="Branch Access" subtitle="Assign branches & tap star for default" icon="git-branch-outline" iconBg={lux.slateTint} iconColor={lux.slate}>
            <View style={{ gap: 8 }}>
              {lookups.branches.map((b) => {
                const bUid = Number(b.BranchUID);
                const on = selectedBranches.includes(bUid);
                const isDef = on && defaultBranchUID === bUid;
                return (
                  <View key={bUid} style={[st.branchRow, on && st.branchRowOn]}>
                    <Pressable onPress={() => toggleBranch(bUid)} style={st.branchMain}>
                      <Ionicons
                        name={on ? 'checkbox' : 'square-outline'}
                        size={20}
                        color={on ? lux.emerald : lux.inkFaint}
                      />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <T style={st.branchName} numberOfLines={1}>{String(b.Name ?? b.BranchName ?? 'Branch')}</T>
                        {!!b.BranchCode && <T style={st.branchCode}>{String(b.BranchCode)}</T>}
                      </View>
                    </Pressable>
                    {on && (
                      <Pressable
                        onPress={() => setDefaultBranchUID(bUid)}
                        style={[st.defBtn, isDef && st.defBtnOn]}
                      >
                        <Ionicons name={isDef ? 'star' : 'star-outline'} size={13} color={isDef ? lux.goldDeep : lux.inkMuted} />
                        <T style={[st.defTxt, isDef && { color: lux.goldDeep }]}>{isDef ? 'Default' : 'Set Default'}</T>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          </FormSectionCard>
        )}

        {/* 6. Addresses */}
        <FormSectionCard title="Current Address" subtitle="Residential address" icon="home-outline" collapsible defaultExpanded={false}>
          <FormField label="ADDRESS LINE 1" value={currLine1} onChangeText={setCurrLine1} placeholder="Door no., street" />
          <FormField label="ADDRESS LINE 2" value={currLine2} onChangeText={setCurrLine2} placeholder="Area / locality" />
          <FormRow>
            <View style={{ flex: 1 }}>
              <PickerRow label="STATE" value={currState} placeholder="Select state" onPress={() => setStateTarget('curr')} />
            </View>
            <View style={{ flex: 1 }}>
              <PickerRow label="CITY" value={currCity} placeholder="Select city" onPress={() => openCity('curr')} />
            </View>
          </FormRow>
          <FormField label="PINCODE" value={currPin} onChangeText={setCurrPin} keyboardType="number-pad" placeholder="600001" maxLength={10} />
        </FormSectionCard>

        <FormSectionCard
          title="Permanent Address"
          subtitle="Home / permanent address"
          icon="location-outline"
          collapsible
          defaultExpanded={false}
          right={
            <Pressable onPress={copyCurrentToPerm} style={st.copyBtn}>
              <T style={st.copyTxt}>Same as current</T>
            </Pressable>
          }
        >
          <FormField label="ADDRESS LINE 1" value={permLine1} onChangeText={setPermLine1} placeholder="Door no., street" />
          <FormField label="ADDRESS LINE 2" value={permLine2} onChangeText={setPermLine2} placeholder="Area / locality" />
          <FormRow>
            <View style={{ flex: 1 }}>
              <PickerRow label="STATE" value={permState} placeholder="Select state" onPress={() => setStateTarget('perm')} />
            </View>
            <View style={{ flex: 1 }}>
              <PickerRow label="CITY" value={permCity} placeholder="Select city" onPress={() => openCity('perm')} />
            </View>
          </FormRow>
          <FormField label="PINCODE" value={permPin} onChangeText={setPermPin} keyboardType="number-pad" placeholder="600001" maxLength={10} />
        </FormSectionCard>
      </MasterFormSheet>

      <CountryPickerSheet
        visible={countryPickerOpen}
        countries={countries}
        selectedISO2={countryISO2}
        onSelect={(c) => {
          setCountryISO2(c.iso2);
          setCountryCode(c.phonecode.startsWith('+') ? c.phonecode : `+${c.phonecode}`);
        }}
        onClose={() => setCountryPickerOpen(false)}
      />

      <LocationPickerSheet
        visible={pickerKind !== null}
        title={activePickerTitle}
        placeholder="Search…"
        items={activePickerList}
        selectedName={activePickerVal}
        onSelect={(it) => {
          if (pickerKind === 'role') setRoleUID(it.id);
          else if (pickerKind === 'dept') setDeptUID(it.id);
          else if (pickerKind === 'desig') setDesigUID(it.id);
        }}
        onClose={() => setPickerKind(null)}
      />

      <DobPickerSheet
        visible={dojPickerOpen}
        value={doj}
        onSelect={setDoj}
        onClear={() => setDoj('')}
        onClose={() => setDojPickerOpen(false)}
      />

      <LocationPickerSheet
        visible={stateTarget !== null}
        title="Select State"
        placeholder="Search states…"
        items={stateOptions}
        selectedName={stateTarget === 'curr' ? currState : permState}
        onSelect={(s) => {
          if (stateTarget === 'curr') { setCurrState(s.name); setCurrCity(''); }
          else { setPermState(s.name); setPermCity(''); }
        }}
        onClose={() => setStateTarget(null)}
      />

      <LocationPickerSheet
        visible={cityTarget !== null}
        title="Select City"
        placeholder="Search cities…"
        items={cityOptions}
        selectedName={cityTarget === 'curr' ? currCity : permCity}
        loading={loadingCities}
        onSelect={(c) => {
          if (cityTarget === 'curr') setCurrCity(c.name);
          else setPermCity(c.name);
        }}
        onClose={() => setCityTarget(null)}
      />
    </>
  );
}

function ToggleLine({
  title, sub, value, onValueChange, divided = false,
}: {
  title: string; sub: string; value: boolean; onValueChange: (v: boolean) => void; divided?: boolean;
}) {
  return (
    <Pressable onPress={() => onValueChange(!value)} style={[st.toggleRow, divided && st.toggleDiv]}>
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

function PickerRow({
  label, value, placeholder, required, onPress,
}: {
  label: string; value: string; placeholder: string; required?: boolean; onPress: () => void;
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
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  toggleDiv: { borderTopWidth: 1, borderTopColor: '#EDF1EE', paddingTop: 10 },
  toggleTitle: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  toggleSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    paddingHorizontal: 12, height: 34, borderRadius: 999, justifyContent: 'center',
    backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DE',
  },
  chipOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  chipTxt: { fontFamily: font.semi, fontSize: 12, color: lux.inkSoft },
  chipTxtOn: { color: '#FFFFFF' },
  branchRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: 12,
    backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  branchRowOn: { backgroundColor: lux.sageTint, borderColor: lux.sageLine },
  branchMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, minWidth: 0 },
  branchName: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  branchCode: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted },
  defBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: 999, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line,
  },
  defBtnOn: { backgroundColor: lux.goldSoft, borderColor: lux.goldLine },
  defTxt: { fontFamily: font.bold, fontSize: 10, color: lux.inkMuted },
  copyBtn: {
    paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  copyTxt: { fontFamily: font.bold, fontSize: 10.5, color: lux.emeraldDeep },
});
