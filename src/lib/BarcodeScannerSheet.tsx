/**
 * Quiet-luxury continuous POS Barcode & QR Scanner (`BarcodeScannerSheet`).
 *
 * Scans product codes (`PartNumber`, ProductUID, or ItemName via `searchInvoiceProducts`),
 * adds matched items straight into the invoice / quotation / purchase cart with instant
 * haptic feedback, live cart summary dock, torch toggle, and manual code entry fallback.
 */
import { CameraView, useCameraPermissions, type BarcodeType } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
} from 'react-native';

import { type InvoiceProduct, type Session, searchInvoiceProducts } from '@/lib/api';
import { font, lux } from '@/lib/appTheme';
import { inr2 } from '@/lib/invoiceKit';
import { T } from '@/lib/T';
import { Ionicons, KEEP_DARK, KEEP_GOLD, Pressable, SafeAreaView, View } from '@/lib/ThemeUI';

const BARCODE_TYPES: BarcodeType[] = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'code93',
  'itf14',
  'codabar',
  'qr',
  'pdf417',
  'datamatrix',
];

const SAME_CODE_COOLDOWN_MS = 2200;
const FRAME_W = 272;
const FRAME_H = 196;

type ScanFeedback =
  | { kind: 'idle' }
  | { kind: 'loading'; code: string }
  | { kind: 'added'; product: InvoiceProduct; qty: number; code: string }
  | { kind: 'multiple'; code: string; matches: InvoiceProduct[] }
  | { kind: 'notfound'; code: string }
  | { kind: 'error'; message: string };

export function BarcodeScannerSheet({
  visible,
  session,
  cartCount,
  cartTotal,
  priceMode = 'sale',
  getItemQty,
  onAddProduct,
  onClose,
}: {
  visible: boolean;
  session: Session;
  cartCount: number;
  cartTotal: number;
  priceMode?: 'sale' | 'purchase';
  getItemQty?: (productUID: number) => number;
  onAddProduct: (product: InvoiceProduct) => void;
  onClose: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [manualMode, setManualMode] = useState(Platform.OS === 'web');
  const [manualCode, setManualCode] = useState('');
  const [feedback, setFeedback] = useState<ScanFeedback>({ kind: 'idle' });
  const [recentCount, setRecentCount] = useState(0);

  const busyRef = useRef(false);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scanLine = useRef(new Animated.Value(0)).current;
  const flashAnim = useRef(new Animated.Value(0)).current;

  /* Reset state when opened */
  useEffect(() => {
    if (visible) {
      setFeedback({ kind: 'idle' });
      setManualCode('');
      setManualMode(Platform.OS === 'web');
      setTorch(false);
      setRecentCount(0);
      busyRef.current = false;
      lastScanRef.current = { code: '', at: 0 };
      if (Platform.OS !== 'web' && permission && !permission.granted && permission.canAskAgain) {
        requestPermission().catch(() => {});
      }
    } else if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  }, [visible]);

  /* Smooth vertical laser sweep */
  useEffect(() => {
    if (!visible || manualMode || feedback.kind === 'multiple') return;
    scanLine.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLine, {
          toValue: 1,
          duration: 1900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(scanLine, {
          toValue: 0,
          duration: 1900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, manualMode, feedback.kind, scanLine]);

  const pulseBorder = useCallback(() => {
    flashAnim.setValue(1);
    Animated.timing(flashAnim, {
      toValue: 0,
      duration: 520,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  }, [flashAnim]);

  const commitProduct = useCallback((product: InvoiceProduct, code: string) => {
    const prevQty = getItemQty ? getItemQty(product.id) : 0;
    onAddProduct(product);
    setRecentCount((n) => n + 1);
    setFeedback({ kind: 'added', product, qty: prevQty + 1, code });
    pulseBorder();
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [getItemQty, onAddProduct, pulseBorder]);

  const lookupCode = useCallback(async (raw: string, bypassCooldown = false) => {
    const code = String(raw ?? '').trim();
    if (!code || busyRef.current) return;

    const now = Date.now();
    if (
      !bypassCooldown
      && lastScanRef.current.code.toLowerCase() === code.toLowerCase()
      && now - lastScanRef.current.at < SAME_CODE_COOLDOWN_MS
    ) {
      return;
    }

    busyRef.current = true;
    lastScanRef.current = { code, at: now };
    if (resetTimerRef.current) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    setFeedback({ kind: 'loading', code });

    try {
      const list = await searchInvoiceProducts(session, code);
      const low = code.toLowerCase();

      /* Exact priority match: PartNumber -> ProductUID -> ItemName -> single result */
      const exactPart = list.find((p) => String(p.partNumber ?? '').trim().toLowerCase() === low);
      const exactId = list.find((p) => String(p.id) === code);
      const exactName = list.find((p) => String(p.itemName ?? '').trim().toLowerCase() === low);
      const match = exactPart ?? exactId ?? exactName ?? (list.length === 1 ? list[0] : null);

      if (match) {
        commitProduct(match, code);
      } else if (list.length > 1) {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        setFeedback({ kind: 'multiple', code, matches: list.slice(0, 8) });
      } else {
        pulseBorder();
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setFeedback({ kind: 'notfound', code });
        resetTimerRef.current = setTimeout(() => {
          setFeedback((cur) => (cur.kind === 'notfound' ? { kind: 'idle' } : cur));
        }, 2400);
      }
    } catch (e: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setFeedback({ kind: 'error', message: e?.message ?? 'Could not look up product code.' });
    } finally {
      busyRef.current = false;
    }
  }, [session, commitProduct, pulseBorder]);

  const handleBarcodeScanned = useCallback(({ data }: { data: string }) => {
    if (manualMode || feedback.kind === 'multiple') return;
    lookupCode(data);
  }, [manualMode, feedback.kind, lookupCode]);

  const submitManual = () => {
    const code = manualCode.trim();
    if (!code) return;
    setManualCode('');
    lookupCode(code, true);
  };

  const displayPrice = (p: InvoiceProduct) => {
    if (priceMode === 'purchase') {
      return Number(p.purchasePrice ?? p.unitPrice ?? 0);
    }
    return Number(p.sellingPrice ?? p.unitPrice ?? 0);
  };

  const beamTranslate = scanLine.interpolate({
    inputRange: [0, 1],
    outputRange: [12, FRAME_H - 16],
  });

  const isErrorFlash = feedback.kind === 'notfound' || feedback.kind === 'error';
  const accentColor = isErrorFlash ? '#F87171' : feedback.kind === 'added' ? '#34D399' : KEEP_GOLD;
  const cameraReady = Platform.OS !== 'web' && !!permission?.granted && !manualMode;

  return (
    <Modal visible={visible} animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={st.root}>
        {/* Live Camera Layer */}
        {cameraReady && (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
            onBarcodeScanned={handleBarcodeScanned}
          />
        )}

        {/* Dark Vignette Overlay */}
        <View style={[StyleSheet.absoluteFill, cameraReady ? st.cameraDim : st.solidBg]} pointerEvents="none" />

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {/* Top Glass Header */}
          <SafeAreaView edges={['top']} style={st.topSafe}>
            <View style={st.topBar}>
              <Pressable
                onPress={onClose}
                style={st.glassBtn}
                accessibilityRole="button"
                accessibilityLabel="Close scanner"
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>

              <View style={st.topTitleWrap}>
                <T style={st.topTitle}>Scan to Cart</T>
                <View style={st.topSubRow}>
                  <View style={st.liveDot} />
                  <T style={st.topSub}>
                    {manualMode ? 'Enter product code' : 'Continuous auto-add'}
                  </T>
                </View>
              </View>

              <View style={st.topRight}>
                {Platform.OS !== 'web' && (
                  <Pressable
                    onPress={() => setManualMode((v) => !v)}
                    style={[st.glassBtn, manualMode && st.glassBtnOn]}
                    accessibilityRole="button"
                    accessibilityLabel={manualMode ? 'Use camera scanner' : 'Enter code manually'}
                  >
                    <Ionicons
                      name={manualMode ? 'scan-outline' : 'keypad-outline'}
                      size={18}
                      color={manualMode ? KEEP_DARK : '#FFFFFF'}
                    />
                  </Pressable>
                )}
                {cameraReady && (
                  <Pressable
                    onPress={() => setTorch((v) => !v)}
                    style={[st.glassBtn, torch && st.glassBtnOn]}
                    accessibilityRole="button"
                    accessibilityLabel="Toggle flashlight"
                  >
                    <Ionicons
                      name={torch ? 'flash' : 'flash-outline'}
                      size={18}
                      color={torch ? KEEP_DARK : '#FFFFFF'}
                    />
                  </Pressable>
                )}
              </View>
            </View>
          </SafeAreaView>

          {/* Center Area: Reticle OR Permission Prompt OR Manual Code Entry */}
          <View style={st.center}>
            {manualMode ? (
              <View style={st.manualCard}>
                <View style={st.manualIcon}>
                  <Ionicons name="barcode-outline" size={26} color={KEEP_GOLD} />
                </View>
                <T style={st.manualTitle}>Enter Product Code</T>
                <T style={st.manualSub}>Type Part #, SKU, or item name to add straight to cart.</T>
                <View style={st.manualRow}>
                  <TextInput
                    value={manualCode}
                    onChangeText={setManualCode}
                    placeholder="e.g. BRG-5206 or item name"
                    placeholderTextColor="rgba(255,255,255,0.42)"
                    style={st.manualInput}
                    autoFocus
                    autoCapitalize="characters"
                    returnKeyType="search"
                    onSubmitEditing={submitManual}
                  />
                  <Pressable onPress={submitManual} style={st.manualGo} accessibilityRole="button" accessibilityLabel="Search and add product">
                    <Ionicons name="add" size={20} color={KEEP_DARK} />
                  </Pressable>
                </View>
              </View>
            ) : !permission?.granted ? (
              <View style={st.permCard}>
                <View style={st.permIcon}>
                  <Ionicons name="camera-outline" size={28} color={KEEP_GOLD} />
                </View>
                <T style={st.permTitle}>Camera Access Needed</T>
                <T style={st.permSub}>
                  Allow camera permission to scan barcodes and QR codes right into your invoice.
                </T>
                <Pressable
                  onPress={() => requestPermission().catch(() => {})}
                  style={st.permBtn}
                  accessibilityRole="button"
                >
                  <Ionicons name="camera" size={16} color={KEEP_DARK} />
                  <T style={st.permBtnTxt}>Allow Camera</T>
                </Pressable>
                <Pressable
                  onPress={() => setManualMode(true)}
                  style={st.permAltBtn}
                  accessibilityRole="button"
                >
                  <T style={st.permAltTxt}>Enter code manually instead</T>
                </Pressable>
              </View>
            ) : (
              <View style={st.reticleWrap}>
                <View style={st.frame}>
                  {/* Animated Corner Pulse */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      StyleSheet.absoluteFill,
                      st.pulseGlow,
                      {
                        borderColor: accentColor,
                        opacity: flashAnim,
                      },
                    ]}
                  />
                  {/* Corner Brackets */}
                  <View style={[st.corner, st.cTL, { borderColor: accentColor }]} />
                  <View style={[st.corner, st.cTR, { borderColor: accentColor }]} />
                  <View style={[st.corner, st.cBL, { borderColor: accentColor }]} />
                  <View style={[st.corner, st.cBR, { borderColor: accentColor }]} />

                  {/* Sweeping Laser Beam */}
                  {feedback.kind !== 'multiple' && (
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        st.laser,
                        {
                          backgroundColor: accentColor,
                          transform: [{ translateY: beamTranslate }],
                        },
                      ]}
                    />
                  )}
                </View>

                <View style={st.hintPill}>
                  <Ionicons name="scan-outline" size={13} color={KEEP_GOLD} />
                  <T style={st.hintTxt}>
                    {feedback.kind === 'loading'
                      ? `Looking up ${feedback.code}…`
                      : 'Align product barcode or QR inside frame'}
                  </T>
                </View>
              </View>
            )}
          </View>

          {/* Bottom Floating Feedback + Cart Dock */}
          <SafeAreaView edges={['bottom']} style={st.dockSafe}>
            <View style={st.dock}>
              {/* Live Scan Result Card */}
              {feedback.kind === 'loading' && (
                <View style={st.statusCard}>
                  <ActivityIndicator size="small" color={KEEP_GOLD} />
                  <T style={st.statusLoadingTxt} numberOfLines={1}>Finding "{feedback.code}"…</T>
                </View>
              )}

              {feedback.kind === 'added' && (
                <View style={[st.statusCard, st.addedCard]}>
                  <View style={st.addedIcon}>
                    <Ionicons name="checkmark" size={18} color="#062116" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={st.addedTopRow}>
                      <View style={st.addedBadge}>
                        <T style={st.addedBadgeTxt}>
                          {feedback.qty > 1 ? `QTY → ${feedback.qty}` : 'ADDED TO CART'}
                        </T>
                      </View>
                      {!!feedback.product.partNumber && (
                        <T style={st.addedCode} numberOfLines={1}>{feedback.product.partNumber}</T>
                      )}
                    </View>
                    <T style={st.addedName} numberOfLines={1}>{feedback.product.itemName}</T>
                    <T style={st.addedMeta}>
                      {inr2(displayPrice(feedback.product))}
                      {feedback.product.primaryUnit ? ` / ${feedback.product.primaryUnit}` : ''}
                      {typeof feedback.product.availableQuantity === 'number'
                        ? `  ·  Stock ${feedback.product.availableQuantity}`
                        : ''}
                    </T>
                  </View>
                  <Pressable
                    onPress={() => commitProduct(feedback.product, feedback.code)}
                    style={st.plusOneBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Add another ${feedback.product.itemName}`}
                  >
                    <T style={st.plusOneTxt}>+1</T>
                  </Pressable>
                </View>
              )}

              {feedback.kind === 'notfound' && (
                <View style={[st.statusCard, st.errCard]}>
                  <View style={st.errIcon}>
                    <Ionicons name="alert-circle-outline" size={18} color="#FCA5A5" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.errTitle}>No match for "{feedback.code}"</T>
                    <T style={st.errSub}>Check the product Part # or try manual search.</T>
                  </View>
                </View>
              )}

              {feedback.kind === 'error' && (
                <View style={[st.statusCard, st.errCard]}>
                  <View style={st.errIcon}>
                    <Ionicons name="warning-outline" size={18} color="#FCA5A5" />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.errTitle}>Lookup failed</T>
                    <T style={st.errSub} numberOfLines={2}>{feedback.message}</T>
                  </View>
                </View>
              )}

              {feedback.kind === 'multiple' && (
                <View style={st.multiCard}>
                  <View style={st.multiHead}>
                    <T style={st.multiTitle} numberOfLines={1}>
                      {feedback.matches.length} matches for "{feedback.code}"
                    </T>
                    <Pressable onPress={() => setFeedback({ kind: 'idle' })} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color="rgba(255,255,255,0.6)" />
                    </Pressable>
                  </View>
                  <ScrollView style={{ maxHeight: 170 }} showsVerticalScrollIndicator={false}>
                    {feedback.matches.map((p) => (
                      <Pressable
                        key={p.id}
                        onPress={() => commitProduct(p, feedback.code)}
                        style={({ pressed }) => [st.multiRow, pressed && { backgroundColor: 'rgba(255,255,255,0.08)' }]}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <T style={st.multiName} numberOfLines={1}>{p.itemName}</T>
                          <T style={st.multiMeta} numberOfLines={1}>
                            {[p.partNumber, p.categoryName].filter(Boolean).join(' · ') || 'Product'}
                          </T>
                        </View>
                        <T style={st.multiPrice}>{inr2(displayPrice(p))}</T>
                        <View style={st.multiAdd}><Ionicons name="add" size={14} color={KEEP_DARK} /></View>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Cart Summary & Done Button */}
              <View style={st.summaryRow}>
                <View style={st.cartSummary}>
                  <View style={st.cartIconBox}>
                    <Ionicons name="cart" size={17} color="#34D399" />
                    {cartCount > 0 && (
                      <View style={st.cartDotBadge}>
                        <T style={st.cartDotTxt}>{cartCount > 99 ? '99+' : String(cartCount)}</T>
                      </View>
                    )}
                  </View>
                  <View style={{ minWidth: 0 }}>
                    <T style={st.cartLabel}>
                      {cartCount} {cartCount === 1 ? 'item' : 'items'} in cart
                      {recentCount > 0 ? `  ·  +${recentCount} scanned` : ''}
                    </T>
                    <T style={st.cartTotal} numberOfLines={1}>{inr2(cartTotal)}</T>
                  </View>
                </View>

                <Pressable
                  onPress={onClose}
                  style={({ pressed }) => [st.doneBtn, pressed && { opacity: 0.88, transform: [{ scale: 0.97 }] }]}
                  accessibilityRole="button"
                  accessibilityLabel="Done scanning"
                >
                  <T style={st.doneTxt}>Done</T>
                  <Ionicons name="arrow-forward" size={15} color={KEEP_DARK} />
                </Pressable>
              </View>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#07130E' },
  cameraDim: { backgroundColor: 'rgba(6, 17, 13, 0.36)' },
  solidBg: { backgroundColor: '#07130E' },

  topSafe: { zIndex: 10 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
  },
  glassBtn: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(10, 26, 20, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  glassBtnOn: {
    backgroundColor: KEEP_GOLD,
    borderColor: KEEP_GOLD,
  },
  topTitleWrap: { flex: 1, minWidth: 0 },
  topTitle: { fontFamily: font.serif, fontSize: 22, lineHeight: 25, color: '#FFFFFF' },
  topSubRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 1 },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#34D399' },
  topSub: { fontFamily: font.med, fontSize: 11, color: 'rgba(255,255,255,0.72)' },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  reticleWrap: { alignItems: 'center', gap: 18 },
  frame: {
    width: FRAME_W,
    height: FRAME_H,
    borderRadius: 22,
    position: 'relative',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    overflow: 'hidden',
  },
  pulseGlow: {
    borderRadius: 22,
    borderWidth: 3,
    backgroundColor: 'rgba(52, 211, 153, 0.10)',
  },
  corner: { position: 'absolute', width: 32, height: 32, borderWidth: 3.5 },
  cTL: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 22 },
  cTR: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 22 },
  cBL: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 22 },
  cBR: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 22 },
  laser: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 2.5,
    borderRadius: 2,
    opacity: 0.92,
    shadowColor: '#34D399',
    shadowOpacity: 0.9,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  hintPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(10, 26, 20, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.34)',
  },
  hintTxt: { fontFamily: font.semi, fontSize: 11.5, color: 'rgba(255,255,255,0.9)' },

  manualCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: 'rgba(14, 32, 25, 0.96)',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.30)',
    alignItems: 'center',
  },
  manualIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: 'rgba(200, 169, 107, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  manualTitle: { fontFamily: font.serif, fontSize: 22, color: '#FFFFFF' },
  manualSub: { fontFamily: font.med, fontSize: 12, color: 'rgba(255,255,255,0.68)', textAlign: 'center', marginTop: 4 },
  manualRow: { flexDirection: 'row', gap: 8, marginTop: 16, width: '100%' },
  manualInput: {
    flex: 1,
    height: 46,
    borderRadius: 13,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    color: '#FFFFFF',
    fontFamily: font.semi,
    fontSize: 14,
  },
  manualGo: {
    width: 46,
    height: 46,
    borderRadius: 13,
    backgroundColor: KEEP_GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },

  permCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: 'rgba(14, 32, 25, 0.96)',
    borderRadius: 22,
    padding: 22,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.28)',
    alignItems: 'center',
  },
  permIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: 'rgba(200, 169, 107, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  permTitle: { fontFamily: font.serif, fontSize: 23, color: '#FFFFFF' },
  permSub: { fontFamily: font.med, fontSize: 12.5, color: 'rgba(255,255,255,0.72)', textAlign: 'center', marginTop: 5, lineHeight: 18 },
  permBtn: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: KEEP_GOLD,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 13,
  },
  permBtnTxt: { fontFamily: font.bold, fontSize: 13.5, color: KEEP_DARK },
  permAltBtn: { marginTop: 12, paddingVertical: 6 },
  permAltTxt: { fontFamily: font.semi, fontSize: 12, color: KEEP_GOLD },

  dockSafe: {
    backgroundColor: 'rgba(8, 22, 17, 0.94)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderTopColor: 'rgba(200, 169, 107, 0.24)',
  },
  dock: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 12 },

  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  statusLoadingTxt: { fontFamily: font.semi, fontSize: 13, color: '#FFFFFF', flex: 1 },

  addedCard: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(52, 211, 153, 0.42)',
  },
  addedIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: '#34D399',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addedTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  addedBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 5,
    backgroundColor: 'rgba(52, 211, 153, 0.22)',
  },
  addedBadgeTxt: { fontFamily: font.bold, fontSize: 9, color: '#6EE7B7', letterSpacing: 0.5 },
  addedCode: { fontFamily: font.med, fontSize: 10.5, color: 'rgba(255,255,255,0.6)', flexShrink: 1 },
  addedName: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
  addedMeta: { fontFamily: font.med, fontSize: 11, color: 'rgba(255,255,255,0.72)', marginTop: 1 },
  plusOneBtn: {
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 10,
    backgroundColor: '#34D399',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusOneTxt: { fontFamily: font.bold, fontSize: 12.5, color: '#052216' },

  errCard: {
    backgroundColor: 'rgba(225, 29, 72, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.42)',
  },
  errIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(248, 113, 113, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errTitle: { fontFamily: font.bold, fontSize: 13, color: '#FECACA' },
  errSub: { fontFamily: font.med, fontSize: 11, color: 'rgba(254, 202, 202, 0.78)', marginTop: 1 },

  multiCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(200, 169, 107, 0.3)',
    overflow: 'hidden',
  },
  multiHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  multiTitle: { fontFamily: font.bold, fontSize: 12, color: KEEP_GOLD, flex: 1 },
  multiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  multiName: { fontFamily: font.semi, fontSize: 13, color: '#FFFFFF' },
  multiMeta: { fontFamily: font.med, fontSize: 10.5, color: 'rgba(255,255,255,0.58)', marginTop: 1 },
  multiPrice: { fontFamily: font.bold, fontSize: 12.5, color: '#FFFFFF' },
  multiAdd: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: KEEP_GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },

  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  cartSummary: { flexDirection: 'row', alignItems: 'center', gap: 11, flex: 1, minWidth: 0 },
  cartIconBox: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.30)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cartDotBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: KEEP_GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cartDotTxt: { fontFamily: font.bold, fontSize: 9.5, color: KEEP_DARK },
  cartLabel: { fontFamily: font.med, fontSize: 11, color: 'rgba(255,255,255,0.68)' },
  cartTotal: { fontFamily: font.serif, fontSize: 21, lineHeight: 24, color: '#FFFFFF' },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: KEEP_GOLD,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
  },
  doneTxt: { fontFamily: font.bold, fontSize: 13.5, color: KEEP_DARK },
});

export { lux };
