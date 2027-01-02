import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Dimensions, Easing, Image, Keyboard, KeyboardAvoidingView, Linking, Platform, StyleSheet,
} from 'react-native';

import {
  ApiError, blockedNextStepMessage, getLoginConfig, identify, loginWithPassword, sendOtp, verifyOtp,
  type IdentifiedUser,
} from '@/lib/api';
import { font, greeting } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { ProcessingOverlay } from '@/lib/BrandLoader';
import { canSaveLogin, forgetSavedLogin, getSavedAccount, readSavedLogin, saveLogin } from '@/lib/savedLogin';
import { T } from '@/lib/T';
import { AnimatedView, Ionicons, KEEP_WHITE, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

const R2K_MARK = require('../../assets/images/r2k-logo/r2k-erp-mark.png');

const RAINBOW_BRAND: { ch: string; color: string }[] = [
  { ch: 'R', color: '#22C59B' },
  { ch: '2', color: '#22B8CF' },
  { ch: 'K', color: '#4C82FB' },
  { ch: ' ', color: 'transparent' },
  { ch: 'O', color: '#9C5CFF' },
  { ch: 'n', color: '#EC4899' },
  { ch: 'e', color: '#FFA928' },
];

const RAINBOW_LINE = ['#22C59B', '#22B8CF', '#4C82FB', '#9C5CFF', '#EC4899', '#FFA928'] as const;

type Step = 'user' | 'verify';
type Method = 'otp' | 'password';

/* Quiet-luxury palette scoped to Login until the rest of the app is migrated. */
const lux = {
  heroTop: '#132C22',
  heroMid: '#0E2019',
  heroBot: '#091510',
  heroBorder: 'rgba(200, 169, 107, 0.22)',
  heroHairline: 'rgba(255, 255, 255, 0.08)',
  onlineBg: 'rgba(255, 255, 255, 0.06)',
  onlineBorder: 'rgba(255, 255, 255, 0.14)',
  onlineDot: '#34D399',
  gold: '#C8A96B',
  emerald: '#0F5132',
  emeraldPressed: '#0B3E26',
  emeraldTint: '#E6F0EB',
  ivory: '#FAF9F6',
  white: '#FFFFFF',
  surfaceSoft: '#F3F1EC',
  ink: '#111D17',
  inkSoft: '#43524A',
  inkMuted: '#6E7B74',
  inkFaint: '#96A09B',
  line: '#E7E3D8',
  lineStrong: '#D6D0C2',
  red: '#BE123C',
  redTint: '#FDF0F3',
  green: '#0F7647',
};

/**
 * R2K One sign-in — quiet-luxury mobile identity for shop owners.
 * Flow mirrors the web ERP: identify -> (Email OTP | Password) -> session.
 */
export default function Login() {
  const { establish } = useAuth();

  const [step, setStep] = useState<Step>('user');
  const [method, setMethod] = useState<Method>('password');
  const [orgLogo, setOrgLogo] = useState('');
  const [supportEmail, setSupportEmail] = useState('');

  const [identifier, setIdentifier] = useState('');
  const [user, setUser] = useState<IdentifiedUser | null>(null);

  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const [busy, setBusy] = useState<'' | 'identify' | 'password' | 'sendOtp' | 'verifyOtp' | 'saved'>('');
  const [error, setError] = useState('');
  const [step2Error, setStep2Error] = useState('');
  const [savedAccount, setSavedAccount] = useState<string | null>(null);

  const heroFade = useRef(new Animated.Value(0)).current;
  const sheetRise = useRef(new Animated.Value(28)).current;
  const sheetFade = useRef(new Animated.Value(0)).current;
  const stepFade = useRef(new Animated.Value(1)).current;

  /* Scroll back smoothly on the short Login card when the keyboard dismisses.
   * When the keyboard opens, measure real space against the resting (pre-resize) height:
   * if the Username/Password card fits above the keyboard, lock scrollEnabled so neither
   * Android OS nor accidental drag moves the screen. */
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const restWinHRef = useRef(Dimensions.get('window').height);
  const [lockLoginScroll, setLockLoginScroll] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (e) => {
      const kbH = e?.endCoordinates?.height ?? 0;
      const kbTop = e?.endCoordinates?.screenY ?? 0;
      const visibleH = kbTop > 0 ? kbTop : (restWinHRef.current - kbH);
      // On standard phones (e.g. Samsung S24 ~850px), visibleH above keyboard is ~500px+.
      // Only lock on Username step (fits easily) or tall screens where Verify/Password fits too.
      const fits = step === 'user' ? visibleH >= 460 : visibleH >= 560;
      setLockLoginScroll(fits);
      if (fits) {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      restWinHRef.current = Dimensions.get('window').height;
      setLockLoginScroll(false);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [step]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(heroFade, { toValue: 1, duration: 480, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(sheetFade, { toValue: 1, duration: 440, delay: 90, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(sheetRise, { toValue: 0, duration: 480, delay: 90, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [heroFade, sheetFade, sheetRise]);

  useEffect(() => {
    getLoginConfig()
      .then(c => {
        setOrgLogo(c.orgLogo);
        setSupportEmail(c.supportEmail);
      })
      .catch(() => { /* password path works without config */ });
  }, []);

  useEffect(() => {
    if (canSaveLogin()) getSavedAccount().then(setSavedAccount);
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const emailSupport = () => {
    const body = `Username or Email: ${identifier.trim()}\nPlatform: Mobile\nIssue: `;
    const url = `mailto:${supportEmail}?subject=${encodeURIComponent('Login Help - R2K One')}&body=${encodeURIComponent(body)}`;
    Linking.openURL(url).catch(() => {});
  };

  const swapStep = (fn: () => void) => {
    Animated.sequence([
      Animated.timing(stepFade, { toValue: 0, duration: 120, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      Animated.timing(stepFade, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
    fn();
  };

  const fail = (setter: (v: string) => void, msg: string) => {
    setter(msg);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  const finish = async (r: { token?: string; nextStep?: string; message?: string }) => {
    if (!r.token) {
      throw new ApiError(blockedNextStepMessage(r.nextStep) ?? r.message ?? 'Login did not produce a session.');
    }
    await establish(r.token);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    router.replace('/(tabs)');
  };

  const onContinue = async () => {
    const id = identifier.trim();
    if (!id) {
      fail(setError, 'Enter your username or email.');
      return;
    }
    setBusy('identify');
    setError('');
    try {
      const found = await identify(id);
      setUser(found);
      setMethod('password');
      setPassword('');
      setOtp('');
      setOtpSent(false);
      setStep2Error('');
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      swapStep(() => setStep('verify'));
    } catch (e) {
      fail(setError, e instanceof ApiError ? e.message : 'Could not verify the username.');
    } finally {
      setBusy('');
    }
  };

  const notYou = () => {
    setUser(null);
    setPassword('');
    setOtp('');
    setOtpSent(false);
    setError('');
    setStep2Error('');
    swapStep(() => setStep('user'));
  };

  const onPassword = async () => {
    if (!user || !password) {
      fail(setStep2Error, 'Enter your password.');
      return;
    }
    setBusy('password');
    setStep2Error('');
    try {
      const r = await loginWithPassword(user.loginToken, password);
      // Asked before finish(): signing in leaves this screen
      if (r.token) await offerToSave(identifier.trim(), password);
      await finish(r);
    } catch (e) {
      fail(setStep2Error, e instanceof ApiError ? e.message : 'Sign in failed.');
    } finally {
      setBusy('');
    }
  };

  /** After a correct password, ask once per sign-in whether to keep it behind the fingerprint. */
  const offerToSave = async (id: string, pw: string): Promise<void> => {
    if (!canSaveLogin()) return;
    const saved = await getSavedAccount();
    if (saved?.toLowerCase() === id.toLowerCase()) return;

    const yes = await new Promise<boolean>(resolve => {
      Alert.alert(
        'Enable fingerprint sign-in?',
        'Your username and password will be saved on this phone. Any fingerprint registered on this phone can then open this account.',
        [
          { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Enable', onPress: () => resolve(true) },
        ],
        { cancelable: false },
      );
    });
    if (!yes) return;

    try {
      await saveLogin(id, pw);
    } catch {
      Alert.alert('Not saved', 'Fingerprint sign-in was not enabled. You can enable it at your next password sign-in.');
    }
  };

  const onSavedLogin = async () => {
    setError('');
    let saved: Awaited<ReturnType<typeof readSavedLogin>>;
    try {
      saved = await readSavedLogin();
    } catch {
      return; // prompt cancelled or failed: the saved login stays
    }
    if (!saved) {
      setSavedAccount(null);
      fail(setError, 'Your fingerprints changed on this phone. Sign in with your password once.');
      return;
    }

    setBusy('saved');
    let passwordSent = false;
    try {
      const found = await identify(saved.identifier);
      passwordSent = true;
      const r = await loginWithPassword(found.loginToken, saved.password);
      if (r.nextStep === 'FORCE_PASSWORD_CHANGE') await removeSavedLogin();
      await finish(r);
    } catch (e) {
      // A rejected password must not be retried, or the account gets locked
      if (passwordSent && e instanceof ApiError && (e.status === 401 || e.status === 400)) {
        await removeSavedLogin();
        fail(setError, `${e.message} The saved login was removed.`);
      } else {
        fail(setError, e instanceof ApiError ? e.message : 'Sign in failed.');
      }
    } finally {
      setBusy('');
    }
  };

  const removeSavedLogin = async () => {
    await forgetSavedLogin();
    setSavedAccount(null);
  };

  const onSendOtp = async () => {
    if (!user) return;
    setBusy('sendOtp');
    setStep2Error('');
    try {
      const r = await sendOtp(user.loginToken);
      setOtpSent(true);
      setCooldown(r.cooldown > 0 ? r.cooldown : 60);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (e) {
      fail(setStep2Error, e instanceof ApiError ? e.message : 'Could not send the OTP.');
    } finally {
      setBusy('');
    }
  };

  const onVerifyOtp = async () => {
    if (!user || !/^\d{6}$/.test(otp)) {
      fail(setStep2Error, 'Enter the 6-digit OTP.');
      return;
    }
    setBusy('verifyOtp');
    setStep2Error('');
    try {
      await finish(await verifyOtp(user.loginToken, otp));
    } catch (e) {
      fail(setStep2Error, e instanceof ApiError ? e.message : 'OTP verification failed.');
    } finally {
      setBusy('');
    }
  };

  const firstName = user?.displayName ? user.displayName.split(' ')[0] : '';

  return (
    <View style={st.root}>
      <LinearGradient
        colors={[lux.heroTop, lux.heroMid, lux.heroBot]}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* Subtle ambient glow accents for depth without visual noise */}
      <View style={st.glowTopRight} pointerEvents="none" />
      <View style={st.glowLeft} pointerEvents="none" />

      {/* Fixed top brand header: logo + R2K One + rainbow horizontal rule */}
      <SafeAreaView edges={['top']} style={st.fixedBrandSafe}>
        <Animated.View style={[st.fixedBrand, { opacity: heroFade }]}>
          <View style={st.brandRow}>
            <View style={st.brandLeft}>
              <View style={st.brandLogoWrap}>
                <Image
                  source={R2K_MARK}
                  style={st.brandLogo}
                  resizeMode="contain"
                  accessibilityLabel="R2K One logo"
                />
              </View>
              <View style={st.brandTextCol}>
                <T style={st.brandNameRow} accessibilityLabel="R2K One">
                  {RAINBOW_BRAND.map((item, idx) => (
                    <T
                      key={`${item.ch}-${idx}`}
                      style={[st.brandNameChar, { color: item.color }]}
                    >
                      {item.ch}
                    </T>
                  ))}
                </T>
                <T style={st.brandCompany} numberOfLines={1}>
                  Rishika 2K Enterprises
                </T>
              </View>
            </View>
          </View>

          <LinearGradient
            colors={[...RAINBOW_LINE]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={st.heroRainbowRule}
          />
        </Animated.View>
      </SafeAreaView>

      {/* Only content below the rainbow rule scrolls on field focus / keyboard */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={st.flex}
      >
        <ScrollView
          ref={scrollRef}
          style={st.flex}
          contentContainerStyle={st.scrollContent}
          scrollEnabled={!lockLoginScroll}
          keyboardShouldPersistTaps="always"
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          {/* Editorial greeting copy */}
          <Animated.View style={[st.heroCopyWrap, { opacity: heroFade }]}>
            <View style={st.heroCopy}>
              <T style={st.greeting}>{greeting()}</T>
              <T style={st.headline}>
                {step === 'verify' ? 'Verify access.' : 'Welcome back.'}
              </T>
              <T style={st.subtitle}>
                {step === 'user'
                  ? 'Manage billing, stock, and cashflow in one place.'
                  : firstName
                    ? `Hi ${firstName}, complete this step to open your workspace.`
                    : 'Complete this step to open your workspace.'}
              </T>
            </View>
          </Animated.View>

          {/* Curved warm-ivory sign-in sheet */}
          <AnimatedView
            style={[
              st.sheet,
              { opacity: sheetFade, transform: [{ translateY: sheetRise }] },
            ]}
          >
            <SafeAreaView edges={['bottom']} style={st.sheetInner}>
              <Animated.View style={[st.sheetBody, { opacity: stepFade }]}>
                <T style={st.sheetTitle}>{step === 'user' ? 'Sign in' : 'Verify identity'}</T>
                <T style={st.sheetSub}>
                  {step === 'user'
                    ? 'Enter your account to continue'
                    : 'Use your password or an email OTP'}
                </T>

                {step === 'user' ? (
                  <>
                    <FieldLabel text="USERNAME OR EMAIL" />
                    <LuxField
                      value={identifier}
                      onChangeText={t => {
                        setIdentifier(t);
                        if (error) setError('');
                      }}
                      placeholder="owner@rishikaenterprises.in"
                      leading="person-outline"
                      keyboardType="email-address"
                      autofill="username"
                      onSubmit={onContinue}
                    />
                    <AlertBanner text={error} />
                    <PrimaryBtn
                      label="Continue"
                      icon="arrow-forward"
                      busy={busy === 'identify'}
                      disabled={!identifier.trim()}
                      onPress={onContinue}
                    />
                    {!!savedAccount && (
                      <View style={st.bioSection}>
                        <View style={st.bioOrRow}>
                          <View style={st.bioOrLine} />
                          <T style={st.bioOrTxt}>OR QUICK SIGN IN</T>
                          <View style={st.bioOrLine} />
                        </View>

                        <View style={st.bioCard}>
                          <Pressable
                            onPress={onSavedLogin}
                            style={({ pressed }) => [st.bioMain, pressed && { opacity: 0.78 }]}
                            accessibilityRole="button"
                            accessibilityLabel={`Sign in with fingerprint as ${savedAccount}`}
                          >
                            <View style={st.bioIconRing}>
                              <Ionicons name="finger-print-outline" size={24} color={lux.emerald} />
                            </View>
                            <View style={st.bioTextCol}>
                              <T style={st.bioTitle}>Fingerprint sign in</T>
                              <T style={st.bioUser} numberOfLines={1}>@{savedAccount}</T>
                            </View>
                            <Ionicons name="chevron-forward" size={16} color={lux.emerald} />
                          </Pressable>

                          <View style={st.bioSepV} />

                          <Pressable
                            onPress={removeSavedLogin}
                            style={({ pressed }) => [st.bioRemoveBtn, pressed && { opacity: 0.65 }]}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel="Remove saved login"
                          >
                            <Ionicons name="close" size={17} color={lux.inkMuted} />
                          </Pressable>
                        </View>
                      </View>
                    )}
                    <Pressable
                      onPress={() => router.push('/signup' as never)}
                      style={st.signupRow}
                      accessibilityRole="link"
                    >
                      <T style={st.signupTxt}>New to R2K One? <T style={st.signupLink}>Create an account</T></T>
                    </Pressable>
                    {!!supportEmail && (
                      <Pressable onPress={emailSupport} style={st.helpRow} accessibilityRole="link">
                        <T style={st.signupTxt}>Can't sign in? <T style={st.signupLink}>Email Support</T></T>
                      </Pressable>
                    )}
                  </>
                ) : user && (
                  <>
                    <View style={st.userChip}>
                      <View style={st.userAvatar}>
                        {user.imageUrl ? (
                          <Image
                            source={{ uri: user.imageUrl }}
                            style={st.userAvatarImg}
                            accessibilityLabel={`${user.displayName} photo`}
                          />
                        ) : (
                          <T style={st.userLetter}>{user.avatarLetter}</T>
                        )}
                      </View>
                      <View style={st.userMeta}>
                        <T style={st.userName} numberOfLines={1}>{user.displayName}</T>
                        <T style={st.userHandle} numberOfLines={1}>@{user.username}</T>
                      </View>
                      <Pressable
                        onPress={notYou}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel="Change user"
                      >
                        <T style={st.notYou}>Change</T>
                      </Pressable>
                    </View>

                    <View style={st.segWrap}>
                      <SegTab
                        label="Email OTP"
                        icon="mail-outline"
                        active={method === 'otp'}
                        onPress={() => {
                          setMethod('otp');
                          setStep2Error('');
                        }}
                      />
                      <SegTab
                        label="Password"
                        icon="lock-closed-outline"
                        active={method === 'password'}
                        onPress={() => {
                          setMethod('password');
                          setStep2Error('');
                        }}
                      />
                    </View>

                    {method === 'password' ? (
                      <>
                        <FieldLabel text="PASSWORD" />
                        <LuxField
                          value={password}
                          onChangeText={t => {
                            setPassword(t);
                            if (step2Error) setStep2Error('');
                          }}
                          placeholder="Enter your password"
                          leading="lock-closed-outline"
                          secure={!showPw}
                          autofill="current-password"
                          trailing={showPw ? 'eye-outline' : 'eye-off-outline'}
                          onTrailing={() => setShowPw(v => !v)}
                          trailingLabel={showPw ? 'Hide password' : 'Show password'}
                          onSubmit={onPassword}
                        />
                        <AlertBanner text={step2Error} />
                        <PrimaryBtn
                          label="Sign in"
                          icon="arrow-forward"
                          busy={busy === 'password'}
                          disabled={!password}
                          onPress={onPassword}
                        />
                      </>
                    ) : !otpSent ? (
                      <>
                        <T style={st.otpDesc}>
                          We&apos;ll send a 6-digit verification code to your registered email. It remains valid for 5 minutes.
                        </T>
                        <AlertBanner text={step2Error} />
                        <PrimaryBtn
                          label="Send verification code"
                          icon="paper-plane-outline"
                          busy={busy === 'sendOtp'}
                          onPress={onSendOtp}
                        />
                      </>
                    ) : (
                      <>
                        <View style={st.otpSentBanner}>
                          <Ionicons name="checkmark-circle" size={16} color={lux.green} />
                          <T style={st.otpSentTxt}>Code sent — check your inbox.</T>
                        </View>
                        <FieldLabel text="6-DIGIT OTP CODE" />
                        <OtpRow value={otp} onChange={setOtp} onSubmit={onVerifyOtp} />
                        <View style={st.resendRow}>
                          <T style={st.countdown}>
                            {cooldown > 0 ? `Resend available in ${cooldown}s` : 'Didn’t receive it?'}
                          </T>
                          <Pressable
                            onPress={cooldown === 0 ? onSendOtp : undefined}
                            disabled={cooldown > 0 || busy === 'sendOtp'}
                            hitSlop={8}
                            accessibilityRole="button"
                          >
                            <T style={[st.resend, (cooldown > 0 || busy === 'sendOtp') && st.resendOff]}>
                              Resend code
                            </T>
                          </Pressable>
                        </View>
                        <AlertBanner text={step2Error} />
                        <PrimaryBtn
                          label="Verify & enter"
                          icon="shield-checkmark-outline"
                          busy={busy === 'verifyOtp'}
                          disabled={otp.length !== 6}
                          onPress={onVerifyOtp}
                        />
                      </>
                    )}
                  </>
                )}
              </Animated.View>

              <View style={st.footer}>
                <Ionicons name="shield-checkmark-outline" size={13} color={lux.inkFaint} />
                <T style={st.footerTxt}>Rishika 2K Enterprises · Private Workspace</T>
              </View>
            </SafeAreaView>
          </AnimatedView>
        </ScrollView>
      </KeyboardAvoidingView>

      <ProcessingOverlay
        visible={!!busy}
        message={
          busy === 'identify' ? 'Checking account…' :
          busy === 'sendOtp' ? 'Sending OTP…' :
          busy === 'verifyOtp' ? 'Verifying code…' :
          'Signing in…'
        }
      />
    </View>
  );
}

/* ── UI Sub-components ── */

function FieldLabel({ text }: { text: string }) {
  return <T style={st.label}>{text}</T>;
}

function LuxField(p: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  leading: string;
  secure?: boolean;
  trailing?: string;
  onTrailing?: () => void;
  trailingLabel?: string;
  keyboardType?: 'default' | 'email-address';
  onSubmit?: () => void;
  autofill?: 'username' | 'current-password';
}) {
  const [focus, setFocus] = useState(false);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      style={[st.field, focus && st.fieldFocus]}
    >
      <Ionicons
        name={p.leading as never}
        size={18}
        color={focus ? lux.emerald : lux.inkFaint}
      />
      <TextInput
        ref={inputRef}
        style={st.input}
        value={p.value}
        onChangeText={p.onChangeText}
        placeholder={p.placeholder}
        placeholderTextColor={lux.inkFaint}
        secureTextEntry={p.secure}
        autoComplete={p.autofill}
        textContentType={p.autofill === 'username' ? 'username' : p.autofill ? 'password' : undefined}
        importantForAutofill={p.autofill ? 'yes' : 'auto'}
        keyboardType={p.keyboardType ?? 'default'}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="go"
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        onSubmitEditing={p.onSubmit}
        accessibilityLabel={p.placeholder}
      />
      {p.trailing && p.onTrailing && (
        <Pressable
          onPress={p.onTrailing}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={p.trailingLabel}
        >
          <Ionicons
            name={p.trailing as never}
            size={19}
            color={focus ? lux.emerald : lux.inkFaint}
          />
        </Pressable>
      )}
    </Pressable>
  );
}

function OtpRow({
  value,
  onChange,
  onSubmit,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
}) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} style={st.otpWrap} accessibilityRole="none">
      {Array.from({ length: 6 }).map((_, i) => {
        const filled = i < value.length;
        const active = i === value.length;
        return (
          <View
            key={i}
            style={[st.otpCell, filled && st.otpFilled, active && st.otpActive]}
          >
            <T style={[st.otpDigit, filled && st.otpDigitFilled]}>
              {filled ? value[i] : ''}
            </T>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        style={st.otpHidden}
        value={value}
        onChangeText={t => onChange(t.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        maxLength={6}
        onSubmitEditing={onSubmit}
        accessibilityLabel="6 digit OTP"
      />
    </Pressable>
  );
}

function SegTab({
  label,
  icon,
  active,
  onPress,
}: {
  label: string;
  icon: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[st.segTab, active && st.segTabActive]}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Ionicons
        name={icon as never}
        size={15}
        color={active ? lux.emerald : lux.inkMuted}
      />
      <T style={[st.segTxt, active && st.segTxtActive]}>{label}</T>
    </Pressable>
  );
}

function AlertBanner({ text }: { text: string }) {
  if (!text) return null;
  return (
    <View style={st.alert} accessibilityRole="alert">
      <Ionicons name="alert-circle" size={16} color={lux.red} />
      <T style={st.alertTxt}>{text}</T>
    </View>
  );
}

function PrimaryBtn({
  label,
  icon,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  icon: string;
  busy: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const pop = (to: number) =>
    Animated.spring(scale, { toValue: to, friction: 8, tension: 110, useNativeDriver: true }).start();

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => pop(0.98)}
      onPressOut={() => pop(1)}
      disabled={busy || disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || busy, busy }}
    >
      <Animated.View
        style={[st.cta, disabled && !busy && st.ctaDisabled, { transform: [{ scale }] }]}
      >
        {busy ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <View style={st.ctaInner}>
            <T style={st.ctaTxt}>{label}</T>
            <Ionicons name={icon as never} size={18} color="#FFFFFF" style={st.ctaIcon} />
          </View>
        )}
      </Animated.View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  flex: { flex: 1 },
  root: { flex: 1, backgroundColor: lux.heroMid },
  scrollContent: { flexGrow: 1, justifyContent: 'space-between' },

  glowTopRight: {
    position: 'absolute',
    top: -60,
    right: -40,
    width: 240,
    height: 240,
    borderRadius: 120,
    backgroundColor: 'rgba(16, 130, 82, 0.16)',
  },
  glowLeft: {
    position: 'absolute',
    top: 160,
    left: -90,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(200, 169, 107, 0.06)',
  },

  fixedBrandSafe: { paddingHorizontal: 24, zIndex: 10 },
  fixedBrand: { paddingTop: 14, paddingBottom: 4 },
  heroCopyWrap: { paddingHorizontal: 24, paddingTop: 28, paddingBottom: 30 },

  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  monogram: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: lux.emerald,
    borderWidth: 1,
    borderColor: lux.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monogramTxt: {
    fontFamily: font.serif,
    fontSize: 22,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  brandLogoWrap: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: KEEP_WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    elevation: 5,
  },
  brandLogo: {
    width: 30,
    height: 30,
  },
  brandTextCol: {
    flex: 1,
    justifyContent: 'center',
    gap: 2,
  },
  brandNameRow: {
    fontFamily: font.bold,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: 1.4,
  },
  brandNameChar: {
    fontFamily: font.bold,
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: 1.4,
  },
  brandCompany: {
    fontFamily: font.semi,
    fontSize: 12.5,
    lineHeight: 16,
    letterSpacing: 0.9,
    color: 'rgba(230, 201, 140, 0.92)',
  },
  heroRainbowRule: {
    height: 2,
    borderRadius: 2,
    opacity: 0.72,
    marginTop: 20,
    marginBottom: 0,
  },

  heroCopy: { paddingRight: 16 },
  greeting: {
    fontFamily: font.med,
    fontSize: 13.5,
    color: lux.gold,
    letterSpacing: 0.3,
    marginBottom: 8,
  },
  headline: {
    fontFamily: font.serif,
    fontSize: 42,
    lineHeight: 46,
    letterSpacing: -0.8,
    color: '#FFFFFF',
    marginBottom: 12,
  },
  subtitle: {
    fontFamily: font.reg,
    fontSize: 14.5,
    lineHeight: 22,
    color: 'rgba(255, 255, 255, 0.72)',
  },

  sheet: {
    flexGrow: 1,
    backgroundColor: lux.ivory,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    shadowColor: '#000000',
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -8 },
    elevation: 16,
  },
  sheetInner: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 20,
  },
  sheetBody: { paddingBottom: 24 },
  sheetTitle: {
    fontFamily: font.bold,
    fontSize: 25,
    letterSpacing: -0.4,
    color: lux.ink,
    marginBottom: 4,
  },
  sheetSub: {
    fontFamily: font.reg,
    fontSize: 14,
    color: lux.inkMuted,
    marginBottom: 28,
  },

  label: {
    fontFamily: font.semi,
    fontSize: 11,
    letterSpacing: 0.9,
    color: lux.inkSoft,
    marginBottom: 8,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    height: 54,
    borderRadius: 14,
    paddingHorizontal: 15,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: lux.lineStrong,
  },
  fieldFocus: {
    borderColor: lux.emerald,
    borderWidth: 1.5,
    shadowColor: lux.emerald,
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  input: {
    flex: 1,
    height: '100%',
    fontFamily: font.med,
    fontSize: 15,
    color: lux.ink,
    paddingVertical: 0,
    textAlignVertical: 'center',
  },

  userChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: lux.white,
    borderWidth: 1,
    borderColor: lux.line,
    marginBottom: 20,
  },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: lux.emeraldTint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  userAvatarImg: { width: 40, height: 40 },
  userLetter: { fontFamily: font.bold, fontSize: 16, color: lux.emerald },
  userMeta: { flex: 1, minWidth: 0 },
  userName: { fontFamily: font.bold, fontSize: 14.5, color: lux.ink },
  userHandle: { fontFamily: font.reg, fontSize: 12, color: lux.inkMuted, marginTop: 1 },
  notYou: { fontFamily: font.semi, fontSize: 12.5, color: lux.emerald },

  segWrap: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 12,
    backgroundColor: lux.surfaceSoft,
    borderWidth: 1,
    borderColor: lux.line,
    marginBottom: 20,
  },
  segTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9,
  },
  segTabActive: {
    backgroundColor: lux.white,
    shadowColor: '#111D17',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  segTxt: { fontFamily: font.semi, fontSize: 13, color: lux.inkMuted },
  segTxtActive: { color: lux.ink },

  otpDesc: {
    fontFamily: font.reg,
    fontSize: 13.5,
    lineHeight: 20,
    color: lux.inkMuted,
    marginBottom: 6,
  },
  otpSentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: lux.emeraldTint,
    marginBottom: 16,
  },
  otpSentTxt: { fontFamily: font.semi, fontSize: 13, color: lux.green },

  otpWrap: { flexDirection: 'row', gap: 8, position: 'relative', marginBottom: 4 },
  otpCell: {
    flex: 1,
    aspectRatio: 0.88,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: lux.lineStrong,
    backgroundColor: lux.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpFilled: { borderColor: lux.emerald, backgroundColor: lux.emeraldTint },
  otpActive: { borderColor: lux.emerald, borderWidth: 1.5 },
  otpDigit: { fontFamily: font.serif, fontSize: 24, color: lux.inkFaint },
  otpDigitFilled: { color: lux.ink },
  otpHidden: { position: 'absolute', width: 1, height: 1, opacity: 0 },

  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 2,
  },
  countdown: { fontFamily: font.reg, fontSize: 12, color: lux.inkMuted },
  resend: { fontFamily: font.semi, fontSize: 12.5, color: lux.emerald },
  resendOff: { color: lux.inkFaint },

  alert: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: lux.redTint,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 14,
  },
  alertTxt: { flex: 1, fontFamily: font.med, fontSize: 12.5, lineHeight: 18, color: lux.red },

  cta: {
    height: 54,
    borderRadius: 14,
    backgroundColor: lux.emerald,
    justifyContent: 'center',
    marginTop: 22,
    shadowColor: lux.emerald,
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  ctaDisabled: { opacity: 0.45, shadowOpacity: 0 },
  ctaInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  ctaTxt: {
    fontFamily: font.bold,
    fontSize: 15,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  ctaIcon: { position: 'absolute', right: 18 },

  bioSection: { marginTop: 22, marginBottom: 4, gap: 14 },
  bioOrRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bioOrLine: { flex: 1, height: 1, backgroundColor: lux.line },
  bioOrTxt: {
    fontFamily: font.bold,
    fontSize: 10,
    letterSpacing: 1.0,
    color: lux.inkFaint,
  },
  bioCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: lux.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(15, 81, 50, 0.16)',
    shadowColor: '#111D17',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
    overflow: 'hidden',
  },
  bioMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingLeft: 12,
    paddingRight: 10,
  },
  bioIconRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: lux.emeraldTint,
    borderWidth: 1,
    borderColor: 'rgba(15, 81, 50, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  bioTextCol: { flex: 1, minWidth: 0, gap: 1 },
  bioTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  bioUser: { fontFamily: font.med, fontSize: 12, color: lux.emerald },
  bioSepV: { width: 1, height: 34, backgroundColor: lux.line },
  bioRemoveBtn: {
    width: 44,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
  },

  signupRow: { alignItems: 'center', paddingVertical: 14, marginTop: 6 },
  helpRow: { alignItems: 'center', paddingBottom: 12 },
  signupTxt: { fontFamily: font.med, fontSize: 13.5, color: lux.inkMuted },
  signupLink: { fontFamily: font.bold, color: lux.emerald },

  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: lux.line,
  },
  footerTxt: {
    fontFamily: font.reg,
    fontSize: 11.5,
    color: lux.inkFaint,
    letterSpacing: 0.2,
  },
});
