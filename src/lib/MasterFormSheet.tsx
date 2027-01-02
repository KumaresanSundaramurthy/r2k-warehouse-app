/**
 * Shared animated Form Sheet overlay for Master CRUD forms
 * (Customers, Vendors, Products).
 *
 * Uses `useBottomSheetMotion` from `ModuleUI` for smooth open/close & swipe-down.
 * Elevated white `FormSectionCard` containers float clearly on a soft sage-ivory
 * canvas so every section stands apart cleanly on mobile.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Animated, Keyboard, KeyboardAvoidingView, Modal, Platform, StyleSheet,
} from 'react-native';

import { font, lux, luxShadow } from '@/lib/appTheme';
import { ProcessingOverlay } from '@/lib/BrandLoader';
import { FormFooter } from '@/lib/FormFooter';
import { ModuleHeader, useBottomSheetMotion } from '@/lib/ModuleUI';
import { FOOT, sheetCurve } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { useKeyboardHeight } from '@/lib/useKeyboardHeight';
import { AnimatedView, Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

export function MasterFormSheet({
  visible,
  title,
  subtitle,
  icon,
  saving = false,
  saveLabel = 'Save',
  error = '',
  onClose,
  onSave,
  children,
  pageMode = false,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  icon: string;
  saving?: boolean;
  saveLabel?: string;
  error?: string;
  onClose: () => void;
  onSave: () => void;
  children: React.ReactNode;
  pageMode?: boolean;
}) {
  const { modalVisible, dismiss, panHandlers, backdropStyle, sheetStyle } = useBottomSheetMotion(visible, onClose);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const keyboard = useKeyboardHeight();

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const s = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const h = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => { s.remove(); h.remove(); };
  }, []);

  if (pageMode) {
    return (
      <View style={st.pageRoot}>
        <ModuleHeader title={title} subtitle={subtitle} badgeIcon={icon} onBack={() => { if (!saving) onClose(); }} />
        <KeyboardAvoidingView style={st.pageKav} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView style={[st.scroll, { flex: 1 }]} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {!!error && (
              <View style={st.errBanner}>
                <Ionicons name="alert-circle" size={16} color={lux.red} />
                <T style={st.errTxt}>{error}</T>
              </View>
            )}
            {children}
          </ScrollView>
          {!keyboardOpen && (
            <FormFooter>
              <View style={st.footRow}>
                <Pressable onPress={onClose} disabled={saving} style={st.cancelBtn}>
                  <T style={st.cancelTxt}>Cancel</T>
                </Pressable>
                <Pressable onPress={onSave} disabled={saving} style={st.saveBtn}>
                  {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <T style={st.saveTxt}>{saveLabel}</T>}
                </Pressable>
              </View>
            </FormFooter>
          )}
        </KeyboardAvoidingView>
        <ProcessingOverlay visible={saving} message="Saving changes…" />
      </View>
    );
  }

  return (
    <Modal visible={modalVisible} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <KeyboardAvoidingView
        style={[st.overlay, Platform.OS === 'android' && { paddingBottom: keyboard }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]} />
        <AnimatedView style={[st.sheet, sheetStyle]}>
          {/* Soft-Sage Header Band */}
          <View style={[st.headBand, sheetCurve.head]} collapsable={false} {...panHandlers}>
            <View style={st.handleHit}>
              <View style={st.handle} />
            </View>
            <View style={st.headRow}>
              <View style={st.headIcon}>
                <Ionicons name={icon as never} size={19} color={lux.emerald} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.title} numberOfLines={1}>{title}</T>
                {!!subtitle && <T style={st.sub} numberOfLines={1}>{subtitle}</T>}
              </View>
              <Pressable onPress={dismiss} disabled={saving} style={st.closeBtn} hitSlop={8}>
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>
          </View>

          <ScrollView style={st.scroll} contentContainerStyle={st.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {!!error && (
              <View style={st.errBanner}>
                <Ionicons name="alert-circle" size={16} color={lux.red} />
                <T style={st.errTxt}>{error}</T>
              </View>
            )}
            {children}
          </ScrollView>

          {!keyboardOpen && (
            <SafeAreaView edges={['bottom']} style={[st.footBand, sheetCurve.foot]}>
              <View style={st.footRow}>
                <Pressable onPress={dismiss} disabled={saving} style={st.cancelBtn}>
                  <T style={st.cancelTxt}>Cancel</T>
                </Pressable>
                <Pressable onPress={onSave} disabled={saving} style={st.saveBtn}>
                  {saving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <T style={st.saveTxt}>{saveLabel}</T>}
                </Pressable>
              </View>
            </SafeAreaView>
          )}
        </AnimatedView>
      </KeyboardAvoidingView>
      <ProcessingOverlay visible={saving} message="Saving changes…" />
    </Modal>
  );
}

/**
 * Distinct elevated card section with colored icon badge, title,
 * optional subtitle, right-side action slot, and optional collapse toggle.
 */
export function FormSectionCard({
  title,
  subtitle,
  icon,
  iconBg = lux.sageTint,
  iconColor = lux.emerald,
  right,
  collapsible = false,
  defaultExpanded = true,
  children,
}: {
  title: string;
  subtitle?: string;
  icon: string;
  iconBg?: string;
  iconColor?: string;
  right?: React.ReactNode;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultExpanded);

  return (
    <View style={st.card}>
      <Pressable
        disabled={!collapsible}
        onPress={() => setOpen((o) => !o)}
        style={st.cardHead}
      >
        <View style={[st.cardIcon, { backgroundColor: iconBg }]}>
          <Ionicons name={icon as never} size={16} color={iconColor} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T style={st.cardTitle} numberOfLines={1}>{title}</T>
          {!!subtitle && <T style={st.cardSub} numberOfLines={1}>{subtitle}</T>}
        </View>
        {right}
        {collapsible && (
          <View style={st.chevWrap}>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={15} color={lux.inkSoft} />
          </View>
        )}
      </Pressable>
      {open && <View style={st.cardBody}>{children}</View>}
    </View>
  );
}

export function FormField({
  label,
  value,
  onChangeText,
  placeholder,
  required,
  keyboardType,
  autoCapitalize = 'sentences',
  multiline,
  flex,
  prefix,
  suffix,
  hint,
  maxLength,
  editable = true,
  secureTextEntry = false,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  required?: boolean;
  keyboardType?: any;
  autoCapitalize?: any;
  multiline?: boolean;
  flex?: number;
  prefix?: string;
  suffix?: string;
  hint?: string;
  maxLength?: number;
  editable?: boolean;
  secureTextEntry?: boolean;
}) {
  const hasAddon = !multiline && (!!prefix || !!suffix);

  return (
    <View style={[st.field, flex ? { flex } : null]}>
      <T style={st.label}>
        {label}
        {required ? <T style={{ color: lux.red }}> *</T> : null}
      </T>

      {hasAddon ? (
        <View style={st.addonWrap}>
          {!!prefix && (
            <View style={st.addonPrefix}>
              <T style={st.addonTxt}>{prefix}</T>
            </View>
          )}
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={lux.inkFaint}
            keyboardType={keyboardType}
            autoCapitalize={autoCapitalize}
            maxLength={maxLength}
            editable={editable}
            secureTextEntry={secureTextEntry}
            style={st.addonInput}
          />
          {!!suffix && (
            <View style={st.addonSuffix}>
              <T style={st.addonTxt}>{suffix}</T>
            </View>
          )}
        </View>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={lux.inkFaint}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          editable={editable}
          secureTextEntry={secureTextEntry}
          multiline={multiline}
          scrollEnabled={multiline ? false : undefined}
          maxLength={maxLength}
          style={[st.input, multiline && st.inputMulti]}
        />
      )}

      {!!hint && <T style={st.hint}>{hint}</T>}
    </View>
  );
}

export function FormRow({ children }: { children: React.ReactNode }) {
  return <View style={st.row}>{children}</View>;
}

export function FormSectionTitle({ title }: { title: string }) {
  return <T style={st.secTitle}>{title}</T>;
}

const st = StyleSheet.create({
  pageRoot: { flex: 1, backgroundColor: '#F1F5F2' },
  pageKav: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(17, 29, 23, 0.44)' },
  sheet: { backgroundColor: '#F1F5F2', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '92%', flexShrink: 1, overflow: 'hidden' },
  headBand: { backgroundColor: lux.sageTint, paddingHorizontal: 18, paddingTop: 4, paddingBottom: 13, borderBottomWidth: 1, borderBottomColor: lux.sageLine },
  handleHit: { width: '100%', alignItems: 'center', paddingTop: 8, paddingBottom: 10 },
  handle: { width: 42, height: 4.5, borderRadius: 3, backgroundColor: '#A9BEB1' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  headIcon: { width: 40, height: 40, borderRadius: 13, backgroundColor: '#DCEAE2', borderWidth: 1, borderColor: '#C5D8CD', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.serif, fontSize: 23, lineHeight: 27, color: lux.ink },
  sub: { fontFamily: font.med, fontSize: 12, color: '#586E62' },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.sageLine, alignItems: 'center', justifyContent: 'center' },

  scroll: { backgroundColor: '#F1F5F2' },
  body: { padding: 14, paddingBottom: 28, gap: 12 },

  card: {
    backgroundColor: lux.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E1E8E3',
    overflow: 'hidden',
    ...luxShadow,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F7FAF8',
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#EAEFEA',
  },
  cardIcon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  cardTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  cardSub: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted, marginTop: 1 },
  chevWrap: { width: 26, height: 26, borderRadius: 8, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DDE5DF', alignItems: 'center', justifyContent: 'center' },
  cardBody: { padding: 13, gap: 11 },

  errBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 12, backgroundColor: lux.redTint, borderWidth: 1, borderColor: 'rgba(190,18,60,0.2)' },
  errTxt: { flex: 1, fontFamily: font.semi, fontSize: 12.5, color: lux.red },
  footBand: { backgroundColor: lux.sageTint, borderTopWidth: 1, borderTopColor: lux.sageLine },
  footRow: { flexDirection: 'row', gap: 10, paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },
  cancelBtn: { height: FOOT.btn, paddingHorizontal: 20, borderRadius: FOOT.radius, backgroundColor: lux.white, borderWidth: 1, borderColor: '#C6D4CB', alignItems: 'center', justifyContent: 'center' },
  cancelTxt: { fontFamily: font.bold, fontSize: 14, color: lux.inkSoft },
  saveBtn: { flex: 1, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.emerald, alignItems: 'center', justifyContent: 'center' },
  saveTxt: { fontFamily: font.bold, fontSize: 14, color: '#FFFFFF' },

  field: { gap: 4 },
  label: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  input: {
    backgroundColor: '#F7F9F7',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#DCE5DE',
    paddingHorizontal: 12,
    height: 43,
    fontFamily: font.med,
    fontSize: 13.5,
    color: lux.ink,
  },
  inputMulti: { minHeight: 74, textAlignVertical: 'top', paddingTop: 10, paddingBottom: 10, height: undefined },

  addonWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7F9F7',
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#DCE5DE',
    height: 43,
    overflow: 'hidden',
  },
  addonPrefix: {
    height: '100%',
    paddingHorizontal: 10,
    backgroundColor: '#ECF2EE',
    borderRightWidth: 1,
    borderRightColor: '#DCE5DE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addonSuffix: {
    height: '100%',
    paddingHorizontal: 10,
    backgroundColor: '#ECF2EE',
    borderLeftWidth: 1,
    borderLeftColor: '#DCE5DE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addonTxt: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },
  addonInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 10,
    fontFamily: font.med,
    fontSize: 13.5,
    color: lux.ink,
  },
  hint: { fontFamily: font.med, fontSize: 10, color: lux.inkFaint, marginTop: 1 },

  row: { flexDirection: 'row', gap: 10 },
  secTitle: { fontFamily: font.bold, fontSize: 10.5, letterSpacing: 0.9, color: lux.emeraldDeep, marginTop: 6 },
});
