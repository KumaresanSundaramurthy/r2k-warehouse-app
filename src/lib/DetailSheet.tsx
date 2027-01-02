/**
 * Common quiet-luxury Detail View Overlay for master modules
 * (Products, Customers, Vendors).
 *
 * Single source of truth: edit the sheet shell, header, footer, or row styles
 * here once and every master detail overlay updates together.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Animated, Image, Linking, Modal, StyleSheet, Switch,
} from 'react-native';

import { font, lux, luxShadow } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { useBottomSheetMotion } from '@/lib/ModuleUI';
import { FOOT, sheetCurve } from '@/lib/sheetCurve';
import { isPdfUrl, usePdfViewer } from '@/lib/PdfViewerModal';
import { T } from '@/lib/T';
import { AnimatedView, Ionicons, Pressable, SafeAreaView, ScrollView, View } from '@/lib/ThemeUI';

export type DetailSheetProps = {
  visible: boolean;
  title: string;
  subtitle?: string;
  badgeText?: string;
  badgeBg?: string;
  badgeFg?: string;
  avatarText?: string;
  avatarBg?: string;
  avatarFg?: string;
  imageUrl?: string | null;
  imageCount?: number;
  onAvatarPress?: () => void;
  icon?: string;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
  onClose: () => void;
  headerBottom?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
};

export function DetailSheet({
  visible,
  title,
  subtitle,
  badgeText,
  badgeBg = lux.sageTint,
  badgeFg = lux.emeraldDeep,
  avatarText,
  avatarBg = lux.sageTint,
  avatarFg = lux.emeraldDeep,
  imageUrl,
  imageCount = 0,
  onAvatarPress,
  icon = 'document-text-outline',
  loading = false,
  error = '',
  onRetry,
  onClose,
  headerBottom,
  footer,
  children,
}: DetailSheetProps) {
  const { modalVisible, dismiss, panHandlers, backdropStyle, sheetStyle } = useBottomSheetMotion(visible, onClose);

  return (
    <Modal visible={modalVisible} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <View style={st.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>
        <AnimatedView style={[st.sheet, sheetStyle]}>
          {/* Soft-Sage Header Band (drag handle or header downward to dismiss) */}
          <View style={[st.headBand, sheetCurve.head]} collapsable={false} {...panHandlers}>
            <View style={st.handleHit}>
              <View style={st.handle} />
            </View>
            <View style={st.headRow}>
              {imageUrl && /^https?:\/\//i.test(imageUrl) ? (
                <Pressable
                  disabled={!onAvatarPress}
                  onPress={onAvatarPress}
                  style={st.headImgWrap}
                  accessibilityRole={onAvatarPress ? 'button' : undefined}
                  accessibilityLabel="Preview images"
                >
                  <Image source={{ uri: imageUrl }} style={st.headImg} resizeMode="cover" />
                  {imageCount > 1 && (
                    <View style={st.headImgBadge}>
                      <T style={st.headImgBadgeTxt}>{imageCount}</T>
                    </View>
                  )}
                </Pressable>
              ) : avatarText ? (
                <View style={[st.headAvatar, { backgroundColor: avatarBg }]}>
                  <T style={[st.headAvatarTxt, { color: avatarFg }]}>{avatarText}</T>
                </View>
              ) : (
                <View style={st.headIcon}>
                  <Ionicons name={icon as never} size={20} color={lux.emerald} />
                </View>
              )}

              <View style={st.headMid}>
                <T style={st.headTitle} numberOfLines={2}>{title}</T>
                <View style={st.headSubRow}>
                  {!!subtitle && <T style={st.headSub} numberOfLines={1}>{subtitle}</T>}
                  {!!badgeText && (
                    <View style={[st.headBadge, { backgroundColor: badgeBg }]}>
                      <T style={[st.headBadgeTxt, { color: badgeFg }]}>{badgeText}</T>
                    </View>
                  )}
                </View>
              </View>

              <Pressable onPress={dismiss} style={st.closeBtn} hitSlop={8} accessibilityLabel="Close details">
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>
            {headerBottom}
          </View>

          {/* Warm-Ivory Scrollable Body */}
          {loading ? (
            <View style={st.center}>
              <BrandLoader message="Loading details…" size={48} />
            </View>
          ) : error ? (
            <View style={st.center}>
              <Ionicons name="cloud-offline-outline" size={28} color={lux.red} />
              <T style={st.errTxt}>{error}</T>
              {onRetry && (
                <Pressable onPress={onRetry} style={st.retryBtn}>
                  <T style={st.retryTxt}>Retry</T>
                </Pressable>
              )}
            </View>
          ) : (
            <ScrollView style={st.scroll} contentContainerStyle={st.body} showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          )}

          {/* Soft-Sage Footer Band (actions differ per module) */}
          {footer && !loading && !error && (
            <SafeAreaView edges={['bottom']} style={[st.footBand, sheetCurve.foot]}>
              <View style={st.footRow}>{footer}</View>
            </SafeAreaView>
          )}
        </AnimatedView>
      </View>
    </Modal>
  );
}

/* ── Shared Content Building Blocks ── */

export function DetailHeroCard({
  label,
  value,
  valueColor = lux.ink,
  statusText,
  statusBg = lux.sageTint,
  statusFg = lux.emeraldDeep,
  kpis,
}: {
  label: string;
  value: string;
  valueColor?: string;
  statusText?: string;
  statusBg?: string;
  statusFg?: string;
  kpis?: Array<{ label: string; value: string; color?: string }>;
}) {
  return (
    <View style={st.card}>
      <View style={st.heroTop}>
        <View style={{ flex: 1 }}>
          <T style={st.overline}>{label}</T>
          <T style={[st.heroVal, { color: valueColor }]} numberOfLines={1}>{value}</T>
        </View>
        {!!statusText && (
          <View style={[st.statusPill, { backgroundColor: statusBg }]}>
            <T style={[st.statusTxt, { color: statusFg }]}>{statusText}</T>
          </View>
        )}
      </View>
      {kpis && kpis.length > 0 && (
        <View style={st.kpiRow}>
          {kpis.map((k, idx) => (
            <View key={k.label} style={[st.kpiCell, idx > 0 && st.kpiSep]}>
              <T style={st.kpiLbl} numberOfLines={1}>{k.label}</T>
              <T style={[st.kpiVal, k.color ? { color: k.color } : null]} numberOfLines={1}>{k.value}</T>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export function DetailSection({
  title,
  rightBadge,
  children,
}: {
  title: string;
  rightBadge?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={st.card}>
      <View style={st.secHead}>
        <T style={st.overline}>{title}</T>
        {!!rightBadge && (
          <View style={st.secBadge}>
            <T style={st.secBadgeTxt}>{rightBadge}</T>
          </View>
        )}
      </View>
      {children}
    </View>
  );
}

export function DetailInfoRow({
  label,
  value,
  icon,
  divided = false,
}: {
  label: string;
  value?: string | number | null;
  icon?: string;
  divided?: boolean;
}) {
  const txt = String(value ?? '').trim();
  if (!txt) return null;
  return (
    <View style={[st.infoRow, divided && st.rowDivided]}>
      <View style={st.infoLeft}>
        {!!icon && <Ionicons name={icon as never} size={14} color={lux.inkMuted} />}
        <T style={st.infoLbl}>{label}</T>
      </View>
      <T style={st.infoVal}>{txt}</T>
    </View>
  );
}

export function DetailAddressBlock({
  label,
  addr,
}: {
  label: string;
  addr?: Record<string, any> | null;
}) {
  if (!addr) return null;
  const line = [addr.Line1, addr.Line2, addr.CityText ?? addr.City, addr.StateText ?? addr.State, addr.Pincode]
    .map((x) => String(x ?? '').trim())
    .filter(Boolean)
    .join(', ');
  if (!line) return null;
  return (
    <View style={st.addrBox}>
      <T style={st.addrLbl}>{label}</T>
      <T style={st.addrTxt}>{line}</T>
    </View>
  );
}

function pickUrl(obj: Record<string, any>): string {
  const candidates = [obj.Url, obj.FileUrl, obj.AttachmentUrl, obj.ImageUrl, obj.FilePath, obj.Path];
  for (const c of candidates) {
    const s = String(c ?? '').trim();
    if (/^https?:\/\//i.test(s)) return s;
  }
  return '';
}

function isImg(obj: Record<string, any>, url: string): boolean {
  const mime = String(obj.MimeType ?? obj.ContentType ?? '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|gif|bmp|heic)(\?.*)?$/i.test(String(obj.FileName ?? url));
}

export type CarouselImage = { url: string; name?: string };

export function extractImageAttachments(attachments: Array<Record<string, any>>): CarouselImage[] {
  const out: CarouselImage[] = [];
  const seen = new Set<string>();
  attachments.forEach((a, i) => {
    const url = pickUrl(a);
    if (!url || seen.has(url) || !isImg(a, url)) return;
    seen.add(url);
    out.push({ url, name: String(a.FileName ?? a.OriginalName ?? a.name ?? `Image ${i + 1}`) });
  });
  return out;
}

/**
 * Full-screen image preview carousel with 3-second auto-advance,
 * play/pause toggle, prev/next arrows, and tappable progress dots.
 */
export function ImageCarouselModal({
  visible,
  images,
  title = 'Images',
  initialIndex = 0,
  intervalMs = 3000,
  onClose,
}: {
  visible: boolean;
  images: CarouselImage[];
  title?: string;
  initialIndex?: number;
  intervalMs?: number;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(initialIndex);
  const [playing, setPlaying] = useState(true);
  const count = images.length;

  useEffect(() => {
    if (visible) {
      setIdx(initialIndex < count ? initialIndex : 0);
      setPlaying(count > 1);
    }
  }, [visible, initialIndex, count]);

  useEffect(() => {
    if (!visible || !playing || count <= 1) return;
    const t = setInterval(() => {
      setIdx((prev) => (prev + 1) % count);
    }, intervalMs);
    return () => clearInterval(t);
  }, [visible, playing, count, intervalMs, idx]);

  if (!visible || count === 0) return null;
  const current = images[idx] ?? images[0];

  const go = (next: number) => setIdx((next + count) % count);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={st.lbOverlay}>
        <SafeAreaView style={{ flex: 1 }}>
          <View style={st.lbTop}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T style={st.lbTitle} numberOfLines={1}>{current?.name || title}</T>
              {count > 1 && (
                <T style={st.lbSub}>{`${idx + 1} / ${count}  ·  ${playing ? `Auto ${Math.round(intervalMs / 1000)}s` : 'Paused'}`}</T>
              )}
            </View>
            {count > 1 && (
              <Pressable
                onPress={() => setPlaying((p) => !p)}
                style={st.lbClose}
                hitSlop={8}
                accessibilityLabel={playing ? 'Pause slideshow' : 'Play slideshow'}
              >
                <Ionicons name={playing ? 'pause' : 'play'} size={18} color="#FFFFFF" />
              </Pressable>
            )}
            <Pressable onPress={onClose} style={st.lbClose} hitSlop={10} accessibilityLabel="Close preview">
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </Pressable>
          </View>

          <View style={st.lbCenter}>
            {current?.url && (
              <Image source={{ uri: current.url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
            )}
            {count > 1 && (
              <>
                <Pressable onPress={() => go(idx - 1)} style={[st.lbNav, st.lbNavLeft]} hitSlop={10} accessibilityLabel="Previous image">
                  <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
                </Pressable>
                <Pressable onPress={() => go(idx + 1)} style={[st.lbNav, st.lbNavRight]} hitSlop={10} accessibilityLabel="Next image">
                  <Ionicons name="chevron-forward" size={22} color="#FFFFFF" />
                </Pressable>
              </>
            )}
          </View>

          {count > 1 && (
            <View style={st.lbDots}>
              {images.map((im, i) => (
                <Pressable key={`${im.url}-${i}`} onPress={() => setIdx(i)} hitSlop={8}>
                  <View style={[st.lbDot, i === idx && st.lbDotOn]} />
                </Pressable>
              ))}
            </View>
          )}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

export function DetailGallery({ attachments }: { attachments: Array<Record<string, any>> }) {
  const pdfViewer = usePdfViewer();
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const imgs: Array<{ key: string; url: string; name: string }> = [];
  const docs: Array<{ key: string; url: string; name: string }> = [];

  attachments.forEach((a, i) => {
    const url = pickUrl(a);
    if (!url) return;
    const name = String(a.FileName ?? a.OriginalName ?? `File ${i + 1}`);
    const entry = { key: `${a.AttachUID ?? a.AttachmentUID ?? i}`, url, name };
    if (isImg(a, url)) imgs.push(entry);
    else docs.push(entry);
  });

  if (imgs.length === 0 && docs.length === 0) return null;

  return (
    <DetailSection title="ATTACHMENTS" rightBadge={`${imgs.length + docs.length}`}>
      {imgs.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.imgStrip}>
          {imgs.map((im) => (
            <Pressable key={im.key} onPress={() => setPreview(im)} style={st.imgTile}>
              <Image source={{ uri: im.url }} style={st.imgThumb} resizeMode="cover" />
              <View style={st.imgExpand}><Ionicons name="expand-outline" size={12} color="#FFFFFF" /></View>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {docs.length > 0 && (
        <View style={{ gap: 7, marginTop: imgs.length > 0 ? 8 : 0 }}>
          {docs.map((doc) => (
            <Pressable
              key={doc.key}
              onPress={() => {
                if (isPdfUrl(doc.url, null, doc.name)) pdfViewer.open({ url: doc.url, title: doc.name });
                else Linking.openURL(doc.url).catch(() => {});
              }}
              style={st.docChip}
            >
              <Ionicons name="document-text-outline" size={15} color={lux.emerald} />
              <T style={st.docName} numberOfLines={1}>{doc.name}</T>
              <Ionicons name="open-outline" size={13} color={lux.inkFaint} />
            </Pressable>
          ))}
        </View>
      )}

      <Modal visible={!!preview} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPreview(null)}>
        <View style={st.lbOverlay}>
          <SafeAreaView style={{ flex: 1 }}>
            <View style={st.lbTop}>
              <T style={st.lbTitle} numberOfLines={1}>{preview?.name ?? 'Image'}</T>
              <Pressable onPress={() => setPreview(null)} style={st.lbClose} hitSlop={10}>
                <Ionicons name="close" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={st.lbCenter}>
              {preview?.url && <Image source={{ uri: preview.url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />}
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </DetailSection>
  );
}

export const detailFooterStyles = StyleSheet.create({
  btnPrimary: {
    flex: 1, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.emerald,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
  },
  btnPrimaryTxt: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
  btnSecondary: {
    flex: 1, height: FOOT.btn, borderRadius: FOOT.radius, backgroundColor: lux.white,
    borderWidth: 1, borderColor: '#C6D4CB',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
  },
  btnSecondaryTxt: { fontFamily: font.bold, fontSize: 13.5, color: lux.emeraldDeep },
});

export function DetailStatusToggle({
  active,
  busy = false,
  disabled = false,
  entityLabel = 'Account',
  onToggle,
}: {
  active: boolean;
  busy?: boolean;
  disabled?: boolean;
  entityLabel?: string;
  onToggle: (next: boolean) => void;
}) {
  return (
    <View style={[st.statusCard, !active && st.statusCardOff]}>
      <View style={[st.statusDot, { backgroundColor: active ? lux.emerald : '#94A3B8' }]} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T style={st.statusTitle}>{active ? 'Active' : 'Inactive'}</T>
        <T style={st.statusSub} numberOfLines={1}>
          {active ? `${entityLabel} is visible for new transactions` : `${entityLabel} is paused from new selections`}
        </T>
      </View>
      {busy ? (
        <ActivityIndicator size="small" color={lux.emerald} />
      ) : (
        <Switch
          value={active}
          disabled={disabled || busy}
          onValueChange={onToggle}
          trackColor={{ false: '#CBD5E1', true: '#7EC4A0' }}
          thumbColor={active ? lux.emerald : '#FFFFFF'}
          accessibilityLabel={`Toggle ${entityLabel.toLowerCase()} active status`}
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  statusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F3F8F5',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#D6E6DC',
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  statusCardOff: {
    backgroundColor: '#F4F5F6',
    borderColor: '#DFE3E8',
  },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  statusTitle: { fontFamily: font.bold, fontSize: 13, color: lux.ink },
  statusSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(17, 29, 23, 0.42)' },
  sheet: { backgroundColor: '#FAF9F6', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '88%', overflow: 'hidden' },
  headBand: { backgroundColor: lux.sageBand, paddingHorizontal: 18, paddingTop: 4, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: lux.sageLine },
  handleHit: { width: '100%', alignItems: 'center', paddingTop: 8, paddingBottom: 12 },
  handle: { width: 42, height: 4.5, borderRadius: 3, backgroundColor: '#A9BEB1' },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  headImgWrap: { position: 'relative' },
  headImg: { width: 44, height: 44, borderRadius: 14, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.sageLine },
  headImgBadge: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: lux.emerald,
    borderWidth: 1.5,
    borderColor: lux.sageBand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headImgBadgeTxt: { fontFamily: font.bold, fontSize: 9.5, color: '#FFFFFF' },
  headAvatar: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  headAvatarTxt: { fontFamily: font.bold, fontSize: 15 },
  headIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: '#DCEAE2', borderWidth: 1, borderColor: '#C5D8CD', alignItems: 'center', justifyContent: 'center' },
  headMid: { flex: 1, minWidth: 0, gap: 3 },
  headTitle: { fontFamily: font.serif, fontSize: 23, lineHeight: 26, color: lux.ink, letterSpacing: -0.3 },
  headSubRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  headSub: { fontFamily: font.med, fontSize: 12, color: '#586E62' },
  headBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  headBadgeTxt: { fontFamily: font.bold, fontSize: 9.5 },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.sageLine, alignItems: 'center', justifyContent: 'center' },
  center: { paddingVertical: 54, alignItems: 'center', justifyContent: 'center', gap: 10 },
  loadingTxt: { fontFamily: font.med, fontSize: 13, color: lux.inkMuted },
  errTxt: { fontFamily: font.med, fontSize: 13, color: lux.red, textAlign: 'center', paddingHorizontal: 24 },
  retryBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 12, backgroundColor: lux.emerald },
  retryTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
  scroll: { backgroundColor: '#FAF9F6' },
  body: { padding: 16, paddingBottom: 22, gap: 11 },
  footBand: { backgroundColor: lux.sageBand, borderTopWidth: 1, borderTopColor: lux.sageLine },
  footRow: { flexDirection: 'row', gap: 10, paddingHorizontal: FOOT.padX, paddingTop: FOOT.padTop, paddingBottom: FOOT.padBottom },

  card: { backgroundColor: lux.white, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: lux.line, gap: 8, ...luxShadow },
  overline: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.9, color: lux.inkMuted },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heroVal: { fontFamily: font.serif, fontSize: 30, lineHeight: 34, marginTop: 1 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  statusTxt: { fontFamily: font.bold, fontSize: 11 },
  kpiRow: { flexDirection: 'row', backgroundColor: lux.canvas, borderRadius: 12, borderWidth: 1, borderColor: lux.line, overflow: 'hidden' },
  kpiCell: { flex: 1, paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center', gap: 2 },
  kpiSep: { borderLeftWidth: 1, borderLeftColor: lux.line },
  kpiLbl: { fontFamily: font.semi, fontSize: 9.5, color: lux.inkMuted },
  kpiVal: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink },
  secHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  secBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: lux.sageTint },
  secBadgeTxt: { fontFamily: font.bold, fontSize: 10, color: lux.emeraldDeep },
  infoRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingVertical: 2 },
  rowDivided: { borderTopWidth: 1, borderTopColor: '#F0F3F0', paddingTop: 8 },
  infoLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  infoLbl: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted },
  infoVal: { flex: 1, fontFamily: font.semi, fontSize: 12.5, color: lux.ink, textAlign: 'right' },
  addrBox: { backgroundColor: lux.canvas, borderRadius: 11, padding: 10, borderWidth: 1, borderColor: lux.line, gap: 3 },
  addrLbl: { fontFamily: font.bold, fontSize: 9.5, letterSpacing: 0.7, color: lux.emeraldDeep },
  addrTxt: { fontFamily: font.med, fontSize: 12.5, lineHeight: 18, color: lux.inkSoft },
  imgStrip: { gap: 9, paddingTop: 2 },
  imgTile: { width: 76, height: 76, borderRadius: 12, overflow: 'hidden', backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line },
  imgThumb: { width: '100%', height: '100%' },
  imgExpand: { position: 'absolute', right: 4, bottom: 4, width: 20, height: 20, borderRadius: 6, backgroundColor: 'rgba(17,29,23,0.55)', alignItems: 'center', justifyContent: 'center' },
  docChip: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9, borderRadius: 10, backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line },
  docName: { flex: 1, fontFamily: font.semi, fontSize: 12, color: lux.ink },
  lbOverlay: { flex: 1, backgroundColor: 'rgba(9, 21, 16, 0.96)' },
  lbTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12, gap: 10 },
  lbTitle: { flexShrink: 1, fontFamily: font.bold, fontSize: 14, color: '#FFFFFF' },
  lbSub: { fontFamily: font.med, fontSize: 11, color: 'rgba(255,255,255,0.68)', marginTop: 2 },
  lbClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  lbCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12, position: 'relative' },
  lbNav: {
    position: 'absolute',
    top: '50%',
    marginTop: -21,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(0,0,0,0.48)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lbNavLeft: { left: 14 },
  lbNavRight: { right: 14 },
  lbDots: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingBottom: 24, paddingTop: 6 },
  lbDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.34)' },
  lbDotOn: { width: 22, backgroundColor: lux.gold },
});
