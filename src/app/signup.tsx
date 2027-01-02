import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, StyleSheet } from 'react-native';

import {
  ApiError, getSignupFormData, isSignupValueFree, registerOrganisation, sendSignupOtp, verifySignupOtp,
  type SignupFormData,
} from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { FormField, FormRow, FormSectionCard } from '@/lib/MasterFormSheet';
import { LocationPickerSheet } from '@/lib/PartyFormPickers';
import { ScreenStatusBar } from '@/lib/ScreenStatusBar';
import { FOOT } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { Ionicons, Pressable, SafeAreaView, ScrollView, View } from '@/lib/ThemeUI';

const STEPS = [
  { title: 'Your business', sub: 'Organisation details' },
  { title: 'Contact & address', sub: 'Verify your email to continue' },
  { title: 'Admin account', sub: 'You will sign in with this' },
  { title: 'Choose a plan', sub: 'Start free, upgrade later on the website' },
];

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export default function Signup() {
  const { establish } = useAuth();
  const [step, setStep] = useState(0);
  const [data, setData] = useState<SignupFormData | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [picker, setPicker] = useState<null | 'state' | 'timezone'>(null);

  const [orgName, setOrgName] = useState('');
  const [brandName, setBrandName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [gstin, setGstin] = useState('');

  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSentTo, setOtpSentTo] = useState('');
  const [verified, setVerified] = useState({ email: '', token: '' });
  const [cooldown, setCooldown] = useState(0);
  const [line1, setLine1] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');
  const [stateIdx, setStateIdx] = useState(0);
  const [tzUID, setTzUID] = useState(0);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  const [planUID, setPlanUID] = useState(0);

  const cleanEmail = email.trim().toLowerCase();
  const emailVerified = !!verified.token && verified.email === cleanEmail;
  const state = data?.states[stateIdx - 1];
  const timezone = data?.timezones.find((t) => Number(t.TimezoneUID) === tzUID);

  const load = () => {
    setLoadError('');
    getSignupFormData()
      .then((res) => {
        setData(res);
        const india = res.timezones.find((t) => /kolkata|calcutta/i.test(t.Timezone));
        if (india) setTzUID(Number(india.TimezoneUID));
        if (res.plans.length === 1) setPlanUID(Number(res.plans[0].SectorPlanUID));
      })
      .catch((e) => setLoadError(e instanceof ApiError ? e.message : 'Could not load the signup form.'));
  };
  useEffect(load, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const goBack = () => {
    setError('');
    if (step > 0) setStep(step - 1);
    else router.back();
  };

  /* Android hardware back walks the steps before leaving the screen */
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 0) return false;
      setError('');
      setStep(step - 1);
      return true;
    });
    return () => sub.remove();
  }, [step]);

  /* Suggest short code and brand name from the organisation name, as the website does */
  const onOrgName = (value: string) => {
    const suggest = (name: string) => {
      const words = name.trim().split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
      const initials = words.map((w) => w.replace(/[^A-Za-z]/g, '')[0]).join('');
      return (initials.length >= 3 ? initials : name.replace(/[^A-Za-z]/g, '')).slice(0, 3).toUpperCase();
    };
    if (shortCode === suggest(orgName)) setShortCode(suggest(value));
    if (brandName === orgName) setBrandName(value);
    setOrgName(value);
  };

  const run = async (label: string, job: () => Promise<void>) => {
    setBusy(label);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy('');
    }
  };

  const onSendOtp = () => {
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) { setError('Enter a valid email address.'); return; }
    run('Sending code…', async () => {
      const r = await sendSignupOtp(cleanEmail);
      setOtpSentTo(cleanEmail);
      setOtp('');
      setCooldown(r.cooldown);
    });
  };

  const onVerifyOtp = () => {
    if (!/^\d{6}$/.test(otp)) { setError('Enter the 6-digit code.'); return; }
    run('Verifying code…', async () => {
      const token = await verifySignupOtp(cleanEmail, otp);
      setVerified({ email: cleanEmail, token });
    });
  };

  const problem = (): string => {
    if (step === 0) {
      if (orgName.trim().length < 3) return 'Organisation name must be at least 3 characters.';
      if (brandName.trim().length < 3) return 'Brand name must be at least 3 characters.';
      if (!/^[A-Z]{3}$/.test(shortCode)) return 'Short code must be exactly 3 letters.';
      if (gstin && !GSTIN_PATTERN.test(gstin)) return 'GSTIN format is invalid.';
    }
    if (step === 1) {
      if (!/^\d{10}$/.test(mobile)) return 'Mobile number must be 10 digits.';
      if (!emailVerified) return 'Please verify your email address.';
      if (!state) return 'Select your state.';
      if (!tzUID) return 'Select your timezone.';
    }
    if (step === 2) {
      if (firstName.trim().length < 3) return 'First name must be at least 3 characters.';
      if (!username.trim()) return 'Username is required.';
      if (password.length < 8 || ![/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].every((r) => r.test(password))) {
        return 'Password needs 8+ characters with uppercase, lowercase, number and special character.';
      }
      if (password !== confirm) return 'Passwords do not match.';
    }
    if (step === 3 && !planUID) return 'Select a plan to continue.';
    return '';
  };

  const onNext = () => {
    const message = problem();
    if (message) { setError(message); return; }

    run(step === 3 ? 'Creating your account…' : 'Checking…', async () => {
      if (step === 0 && gstin && !(await isSignupValueFree('gstin', gstin))) {
        throw new ApiError('This GSTIN is already registered.');
      }
      if (step === 1 && !(await isSignupValueFree('mobile', mobile))) {
        throw new ApiError('This mobile number is already registered.');
      }
      if (step === 2 && !(await isSignupValueFree('username', username.trim()))) {
        throw new ApiError('This username is already taken.');
      }
      if (step < 3) { setStep(step + 1); return; }

      const r = await registerOrganisation({
        verifyToken: verified.token,
        OrgName: orgName.trim(),
        BrandName: brandName.trim(),
        ShortCode: shortCode,
        GSTIN: gstin,
        OrgMobile: mobile,
        StateCode: state?.iso2,
        StateName: state?.name,
        TimezoneUID: tzUID,
        AddrLine1: line1.trim(),
        AddrCity: city.trim(),
        AddrPincode: pincode,
        AdminFirstName: firstName.trim(),
        AdminLastName: lastName.trim(),
        AdminUsername: username.trim().toLowerCase(),
        AdminPassword: password,
        ConfirmPassword: confirm,
        SectorPlanUID: planUID,
      });
      if (!r.token) throw new ApiError('Account created. Please sign in.');
      await establish(r.token);
      router.replace('/(tabs)');
    });
  };

  return (
    <View style={st.root}>
      <SafeAreaView edges={['top']} style={st.head}>
        <ScreenStatusBar style="dark" />
        <View style={st.headRow}>
          <Pressable onPress={goBack} style={st.backBtn} hitSlop={8} accessibilityLabel="Back">
            <Ionicons name="chevron-back" size={22} color={lux.inkSoft} />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T style={st.title}>{STEPS[step].title}</T>
            <T style={st.sub}>{STEPS[step].sub}</T>
          </View>
          <T style={st.count}>{step + 1} of {STEPS.length}</T>
        </View>
        <View style={st.track}>
          {STEPS.map((s, i) => <View key={s.title} style={[st.bar, i <= step && st.barOn]} />)}
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={st.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {!data ? (
            <View style={st.loading}>
              {loadError ? (
                <>
                  <T style={st.errTxt}>{loadError}</T>
                  <Pressable onPress={load} style={st.smallBtn}><T style={st.smallBtnTxt}>Retry</T></Pressable>
                </>
              ) : <BrandLoader message="Loading…" size={44} />}
            </View>
          ) : step === 0 ? (
            <FormSectionCard title="Business" subtitle="As it appears on your bills" icon="business-outline">
              <FormField label="ORGANISATION NAME" value={orgName} onChangeText={onOrgName} required maxLength={150} />
              <FormField label="BRAND NAME" value={brandName} onChangeText={setBrandName} required maxLength={150} />
              <FormField label="SHORT CODE" value={shortCode} onChangeText={(v) => setShortCode(v.replace(/[^A-Za-z]/g, '').toUpperCase())} required maxLength={3} autoCapitalize="characters" hint="3 letters, used as your document prefix" />
              <FormField label="GSTIN (OPTIONAL)" value={gstin} onChangeText={(v) => setGstin(v.toUpperCase().trim())} maxLength={15} autoCapitalize="characters" />
            </FormSectionCard>
          ) : step === 1 ? (
            <>
              <FormSectionCard title="Contact" subtitle="We email you a verification code" icon="mail-outline">
                <FormField label="MOBILE NUMBER" value={mobile} onChangeText={(v) => setMobile(v.replace(/\D/g, ''))} keyboardType="number-pad" prefix="+91" required maxLength={10} />
                <FormField label="EMAIL ADDRESS" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" required />
                {emailVerified ? (
                  <View style={st.okRow}>
                    <Ionicons name="checkmark-circle" size={16} color={lux.emerald} />
                    <T style={st.okTxt}>Email verified</T>
                  </View>
                ) : otpSentTo === cleanEmail && !!cleanEmail ? (
                  <>
                    <FormField label="6-DIGIT CODE" value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} />
                    <FormRow>
                      <Pressable onPress={onVerifyOtp} style={[st.smallBtn, st.flexBtn]}><T style={st.smallBtnTxt}>Verify code</T></Pressable>
                      <Pressable onPress={onSendOtp} disabled={cooldown > 0} style={[st.ghostBtn, st.flexBtn]}>
                        <T style={st.ghostTxt}>{cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}</T>
                      </Pressable>
                    </FormRow>
                  </>
                ) : (
                  <Pressable onPress={onSendOtp} style={st.smallBtn}><T style={st.smallBtnTxt}>Send verification code</T></Pressable>
                )}
              </FormSectionCard>

              <FormSectionCard title="Address" subtitle="Billing location" icon="location-outline">
                <Picker label="STATE *" value={state?.name} placeholder="Select state" onPress={() => setPicker('state')} />
                <Picker label="TIMEZONE *" value={timezone?.Timezone} placeholder="Select timezone" onPress={() => setPicker('timezone')} />
                <FormField label="ADDRESS (OPTIONAL)" value={line1} onChangeText={setLine1} maxLength={100} />
                <FormRow>
                  <FormField label="CITY" value={city} onChangeText={setCity} flex={1} />
                  <FormField label="PIN CODE" value={pincode} onChangeText={(v) => setPincode(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} flex={1} />
                </FormRow>
              </FormSectionCard>
            </>
          ) : step === 2 ? (
            <FormSectionCard title="Administrator" subtitle="Full access to your organisation" icon="person-outline">
              <FormRow>
                <FormField label="FIRST NAME" value={firstName} onChangeText={setFirstName} required maxLength={80} flex={1} />
                <FormField label="LAST NAME" value={lastName} onChangeText={setLastName} maxLength={80} flex={1} />
              </FormRow>
              <FormField label="USERNAME" value={username} onChangeText={(v) => setUsername(v.replace(/\s/g, ''))} autoCapitalize="none" required maxLength={80} />
              <FormField label="PASSWORD" value={password} onChangeText={setPassword} autoCapitalize="none" secureTextEntry required maxLength={64} hint="8+ characters with A-Z, a-z, 0-9 and a symbol" />
              <FormField label="CONFIRM PASSWORD" value={confirm} onChangeText={setConfirm} autoCapitalize="none" secureTextEntry required maxLength={64} />
            </FormSectionCard>
          ) : data.plans.length === 0 ? (
            <T style={st.empty}>No free plan is available right now. Please sign up on the website.</T>
          ) : (
            data.plans.map((p) => {
              const on = planUID === Number(p.SectorPlanUID);
              return (
                <Pressable key={String(p.SectorPlanUID)} onPress={() => setPlanUID(Number(p.SectorPlanUID))} style={[st.plan, on && st.planOn]}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.planName}>{p.PlanName}</T>
                    <T style={st.sub}>
                      Free for {p.DurationDays} days
                      {Number(p.MaxUsers) > 0 ? `, ${p.MaxUsers} users` : ''}
                      {Number(p.MaxBranches) > 0 ? `, ${p.MaxBranches} branches` : ''}
                    </T>
                  </View>
                  <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? lux.emerald : lux.inkSoft} />
                </Pressable>
              );
            })
          )}
        </ScrollView>

        <SafeAreaView edges={['bottom']} style={st.foot}>
          {!!error && (
            <View style={st.errRow}>
              <Ionicons name="alert-circle" size={16} color={lux.red} />
              <T style={st.errTxt}>{error}</T>
            </View>
          )}
          <Pressable onPress={onNext} disabled={!data || !!busy} style={[st.nextBtn, !data && { opacity: 0.5 }]}>
            <T style={st.nextTxt}>{step === 3 ? 'Create account' : 'Next'}</T>
          </Pressable>
        </SafeAreaView>
      </KeyboardAvoidingView>

      <LocationPickerSheet
        visible={picker === 'state'}
        title="Select State"
        placeholder="Search state…"
        items={(data?.states ?? []).map((s, i) => ({ id: i + 1, name: s.name }))}
        selectedName={state?.name ?? ''}
        loading={false}
        onSelect={(it) => setStateIdx(it.id)}
        onClose={() => setPicker(null)}
      />
      <LocationPickerSheet
        visible={picker === 'timezone'}
        title="Select Timezone"
        placeholder="Search timezone…"
        items={(data?.timezones ?? []).map((t) => ({ id: Number(t.TimezoneUID), name: t.Timezone }))}
        selectedName={timezone?.Timezone ?? ''}
        loading={false}
        onSelect={(it) => setTzUID(it.id)}
        onClose={() => setPicker(null)}
      />
      <ProcessingOverlay visible={!!busy} message={busy} />
    </View>
  );
}

function Picker({ label, value, placeholder, onPress }: { label: string; value?: string; placeholder: string; onPress: () => void }) {
  return (
    <View style={{ gap: 4 }}>
      <T style={st.lbl}>{label}</T>
      <Pressable onPress={onPress} style={st.picker}>
        <T style={[st.pickerTxt, !value && { color: lux.inkSoft }]} numberOfLines={1}>{value || placeholder}</T>
        <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F1F5F2' },
  head: { backgroundColor: lux.sageTint, paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: lux.sageLine },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingTop: 8 },
  backBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.sageLine, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.serif, fontSize: 22, color: lux.ink },
  sub: { fontFamily: font.med, fontSize: 12, color: lux.inkMuted },
  count: { fontFamily: font.semi, fontSize: 12, color: lux.inkSoft },
  track: { flexDirection: 'row', gap: 5, marginTop: 12 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: '#C5D8CD' },
  barOn: { backgroundColor: lux.emerald },
  body: { padding: 16, gap: 14 },
  loading: { paddingVertical: 60, alignItems: 'center', gap: 14 },
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  picker: { height: 44, borderRadius: 11, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE', paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  pickerTxt: { flex: 1, fontFamily: font.semi, fontSize: 13.5, color: lux.ink },
  smallBtn: { minHeight: 42, borderRadius: 11, backgroundColor: lux.emerald, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  smallBtnTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
  ghostBtn: { minHeight: 42, borderRadius: 11, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE', alignItems: 'center', justifyContent: 'center' },
  ghostTxt: { fontFamily: font.semi, fontSize: 13, color: lux.inkSoft },
  flexBtn: { flex: 1 },
  okRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  okTxt: { fontFamily: font.semi, fontSize: 13, color: lux.emerald },
  plan: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE' },
  planOn: { borderColor: lux.emerald, borderWidth: 1.5, backgroundColor: lux.sageTint },
  planName: { fontFamily: font.bold, fontSize: 15, color: lux.ink },
  empty: { fontFamily: font.med, fontSize: 13.5, color: lux.inkMuted, textAlign: 'center', padding: 24 },
  foot: { backgroundColor: lux.sageTint, borderTopWidth: 1, borderTopColor: lux.sageLine, gap: 8, paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },
  errRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  errTxt: { flexShrink: 1, fontFamily: font.med, fontSize: 12.5, color: lux.red },
  nextBtn: { height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.emerald, alignItems: 'center', justifyContent: 'center' },
  nextTxt: { fontFamily: font.bold, fontSize: 15, color: '#FFFFFF' },
});
