/**
 * Reusable Export Client & Bottom Sheet (CSV, Excel, PDF).
 *
 * Calls the NestJS streaming export endpoints directly with the active JWT,
 * saves real `.csv` / `.xlsx` / `.pdf` files using `expo-file-system/legacy`
 * (zero extra native packages required).
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import React from 'react';
import {
  Alert, Animated, Modal, NativeModules, Platform, Share, StyleSheet, TurboModuleRegistry,
} from 'react-native';

import { getAccessToken } from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { API_BASE_URL } from '@/lib/config';
import { useBottomSheetMotion } from '@/lib/ModuleUI';
import { sheetCurve } from '@/lib/sheetCurve';
import { T } from '@/lib/T';
import { AnimatedView, Ionicons, Pressable, SafeAreaView, View } from '@/lib/ThemeUI';

/**
 * Safely resolves `react-native-blob-util` ONLY when running inside a native
 * standalone APK / dev build. Returns `null` inside Expo Go so it never crashes.
 */
function getNativeBlobUtil(): any | null {
  if (Platform.OS !== 'android') return null;
  const linked =
    TurboModuleRegistry.get?.('ReactNativeBlobUtil')
    ?? NativeModules?.ReactNativeBlobUtil;
  if (!linked) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('react-native-blob-util');
    return mod?.default ?? mod ?? null;
  } catch {
    return null;
  }
}

/**
 * Single source of truth for saving/sharing ANY exported file (PDF, CSV, Excel, Statement).
 * - Web: instant browser download via Blob.
 * - Android standalone APK / dev build: saves DIRECTLY to the phone's public `Downloads`
 *   folder via MediaStore (`react-native-blob-util`) with zero folder picker, registers it
 *   in the Downloads app, and posts a Chrome-style "Download complete" notification.
 * - Expo Go & iOS: writes directly to app cache and opens the native OS open/save/share sheet.
 */
async function saveFileToDevice({
  fileName,
  mime,
  data,
  encoding,
}: {
  fileName: string;
  mime: string;
  data: string;
  encoding: 'utf8' | 'base64';
}): Promise<{ saved: boolean; fileName: string; cancelled?: boolean; savedToDownloads?: boolean }> {
  if (Platform.OS === 'web') {
    let blob: Blob;
    if (encoding === 'base64') {
      const bin = atob(data);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      blob = new Blob([bytes], { type: mime });
    } else {
      blob = new Blob([data], { type: `${mime};charset=utf-8` });
    }
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(blobUrl);
    return { saved: true, fileName };
  }

  const fsEnc = encoding === 'base64' ? FileSystem.EncodingType.Base64 : FileSystem.EncodingType.UTF8;
  const safeName = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  const fileUri = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? ''}${safeName}`;
  await FileSystem.writeAsStringAsync(fileUri, data, { encoding: fsEnc });

  /* Android APK: direct Chrome-style save into public Downloads + system notification */
  const BlobUtil = getNativeBlobUtil();
  if (Platform.OS === 'android' && BlobUtil?.media?.copyToMediaStore) {
    try {
      const localPath = fileUri.replace(/^file:\/\//, '');
      await BlobUtil.media.copyToMediaStore(
        { name: safeName, parentFolder: '', mime },
        'Download',
        localPath,
      );

      /* Register with Android Downloads app & trigger "Download complete" notification */
      try {
        const publicPath = BlobUtil?.fs?.dirs?.LegacyDownloadDir
          ? `${BlobUtil.fs.dirs.LegacyDownloadDir}/${safeName}`
          : localPath;
        await BlobUtil.android.addCompleteDownload({
          title: fileName,
          description: 'Downloaded from R2K One',
          mime,
          path: publicPath,
          notification: true,
        });
      } catch {
        /* File is already safely stored in public Downloads via MediaStore */
      }

      Alert.alert('Downloaded', `${fileName}\n\nSaved to your Downloads folder.`);
      return { saved: true, fileName, savedToDownloads: true };
    } catch {
      /* Fall through cleanly to expo-sharing if MediaStore write fails */
    }
  }

  /* Expo Go & iOS: open native OS open / save / share sheet (zero folder picker) */
  const canShare = await Sharing.isAvailableAsync().catch(() => false);
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: mime,
      dialogTitle: fileName,
      UTI: mime === 'application/pdf' ? 'com.adobe.pdf' : undefined,
    });
  } else {
    await Share.share({ url: fileUri, title: fileName });
  }
  return { saved: true, fileName };
}

export type ExportFormat = 'CSV' | 'Excel' | 'Pdf';

const FORMAT_META: Record<ExportFormat, { ext: string; mime: string; label: string; sub: string; icon: string; bg: string; fg: string }> = {
  CSV: {
    ext: 'csv',
    mime: 'text/csv',
    label: 'CSV File',
    sub: 'Lightweight comma-separated data',
    icon: 'document-text-outline',
    bg: lux.sageTint,
    fg: lux.emerald,
  },
  Excel: {
    ext: 'xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    label: 'Excel Workbook',
    sub: 'Formatted .xlsx with org header',
    icon: 'grid-outline',
    bg: lux.tealTint,
    fg: lux.teal,
  },
  Pdf: {
    ext: 'pdf',
    mime: 'application/pdf',
    label: 'PDF Report',
    sub: 'Print-ready A4 landscape document',
    icon: 'document-outline',
    bg: lux.redTint,
    fg: lux.red,
  },
};

/* Save an in-memory text file (e.g. generated Statement CSV). */
export async function saveTextFile({
  fileName,
  mime = 'text/csv',
  content,
}: {
  fileName: string;
  mime?: string;
  content: string;
}): Promise<{ saved: boolean; fileName: string; cancelled?: boolean }> {
  return saveFileToDevice({ fileName, mime, data: content, encoding: 'utf8' });
}

/* Save a base64 binary file (e.g. server-generated Invoice PDF). */
export async function saveBase64File({
  fileName,
  mime = 'application/pdf',
  base64,
}: {
  fileName: string;
  mime?: string;
  base64: string;
}): Promise<{ saved: boolean; fileName: string; cancelled?: boolean }> {
  return saveFileToDevice({ fileName, mime, data: base64, encoding: 'base64' });
}

/* Pure JS ArrayBuffer -> base64 converter (works on Hermes without Node Buffer). */
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += chars[(triple >> 18) & 63];
    out += chars[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? chars[triple & 63] : '=';
  }
  return out;
}

function fileNameFromHeader(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const m = disposition.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  return m?.[1] ? decodeURIComponent(m[1]) : fallback;
}

export async function exportAndSaveFile({
  path,
  type,
  fileBaseName,
  body,
  method = 'POST',
  query,
}: {
  path: string;
  type: ExportFormat;
  fileBaseName: string;
  body?: Record<string, unknown>;
  method?: 'POST' | 'GET';
  query?: Record<string, unknown>;
}): Promise<{ saved: boolean; fileName: string; cancelled?: boolean }> {
  const meta = FORMAT_META[type];
  let url = API_BASE_URL.replace(/\/+$/, '') + '/' + path.replace(/^\/+/, '');
  if (method === 'GET' && query) {
    const parts: string[] = [];
    for (const [k, v] of Object.entries({ ...query, Type: type })) {
      if (v === undefined || v === null) continue;
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(typeof v === 'object' ? JSON.stringify(v) : String(v))}`);
    }
    if (parts.length) url += '?' + parts.join('&');
  }
  const token = getAccessToken();

  const res = await fetch(url, {
    method,
    headers: {
      ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
      'X-R2K-Client': 'app',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(method === 'POST' ? { body: JSON.stringify({ ...(body ?? {}), Type: type }) } : {}),
  });

  if (!res.ok) {
    let msg = `Export failed (${res.status})`;
    try {
      const json = await res.json();
      msg = json.Message || json.message || msg;
    } catch { /* non-JSON error */ }
    throw new Error(msg);
  }

  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  const fallbackName = `${fileBaseName}.${meta.ext}`;
  const fileName = fileNameFromHeader(res.headers.get('content-disposition'), fallbackName);

  if (ct.includes('application/json')) {
    const json = await res.json();
    if (json.Error) throw new Error(json.Message || 'Export failed.');
    if (typeof json.HtmlData === 'string' && json.HtmlData.trim()) {
      const pdfName = `${fileBaseName}.pdf`;
      if (Platform.OS === 'web') {
        await Print.printAsync({ html: json.HtmlData });
        return { saved: true, fileName: pdfName };
      }
      const printed = await Print.printToFileAsync({ html: json.HtmlData });
      const base64Pdf = await FileSystem.readAsStringAsync(printed.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return saveFileToDevice({ fileName: pdfName, mime: 'application/pdf', data: base64Pdf, encoding: 'base64' });
    }
    throw new Error('Server returned an unexpected export response.');
  }

  const arrayBuffer = await res.arrayBuffer();
  const base64 = bufferToBase64(arrayBuffer);
  return saveFileToDevice({ fileName, mime: meta.mime, data: base64, encoding: 'base64' });
}

/* Unified CI3 list export (`POST api/exports/exportData`): supports documents 101–113, 201–204, Activity Log 700. */
export async function exportListData({
  moduleUID,
  type,
  fileBaseName,
  orgId,
  userId,
  branchId,
  filter,
}: {
  moduleUID: number;
  type: ExportFormat;
  fileBaseName: string;
  orgId: number;
  userId: number;
  branchId: number;
  filter?: Record<string, unknown>;
}): Promise<{ saved: boolean; fileName: string; cancelled?: boolean }> {
  const meta = FORMAT_META[type];
  const url = API_BASE_URL.replace(/\/+$/, '') + '/api/exports/exportData';
  const token = getAccessToken();

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-R2K-Client': 'app',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      orgId,
      userId,
      branchId,
      moduleUID,
      format: type.toLowerCase(),
      Filter: filter ?? {},
    }),
  });

  if (!res.ok) {
    let msg = `Export failed (${res.status})`;
    try {
      const json = await res.json();
      msg = json.Message || json.message || msg;
    } catch { /* non-JSON error */ }
    throw new Error(msg);
  }

  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  const fallbackName = `${fileBaseName}.${meta.ext}`;
  const fileName = fileNameFromHeader(res.headers.get('content-disposition'), fallbackName);

  if (ct.includes('application/json')) {
    const json = await res.json();
    if (json.Error) throw new Error(json.Message || 'Export failed.');
    const html = json.HtmlData || json.Html;
    if (typeof html === 'string' && html.trim()) {
      const pdfName = `${fileBaseName}.pdf`;
      if (Platform.OS === 'web') {
        await Print.printAsync({ html });
        return { saved: true, fileName: pdfName };
      }
      const printed = await Print.printToFileAsync({ html });
      const base64Pdf = await FileSystem.readAsStringAsync(printed.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return saveFileToDevice({ fileName: pdfName, mime: 'application/pdf', data: base64Pdf, encoding: 'base64' });
    }
    throw new Error('Server returned an unexpected export response.');
  }

  const arrayBuffer = await res.arrayBuffer();
  const base64 = bufferToBase64(arrayBuffer);
  return saveFileToDevice({ fileName, mime: meta.mime, data: base64, encoding: 'base64' });
}

/* Open the native mobile Print Preview dialog directly from a base64 PDF. */
export async function printPdfBase64({
  fileName,
  base64,
}: {
  fileName: string;
  base64: string;
}): Promise<void> {
  if (Platform.OS === 'web') {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, '_blank');
    if (win) {
      win.focus();
    } else {
      await Print.printAsync({ uri: url });
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }

  const safe = fileName.replace(/[^A-Za-z0-9._-]/g, '_');
  const cacheUri = `${FileSystem.cacheDirectory ?? ''}${safe.endsWith('.pdf') ? safe : `${safe}.pdf`}`;
  await FileSystem.writeAsStringAsync(cacheUri, base64, { encoding: FileSystem.EncodingType.Base64 });
  await Print.printAsync({ uri: cacheUri });
}

/* ── Reusable Print / PDF Bottom Sheet for Invoices & Transaction Docs ── */
export function DocPrintPdfSheet({
  visible,
  title = 'Print / PDF',
  subtitle = 'Choose how to view or save this document',
  busy = null,
  onPrint,
  onPdf,
  onClose,
}: {
  visible: boolean;
  title?: string;
  subtitle?: string;
  busy?: 'print' | 'pdf' | null;
  onPrint: () => void;
  onPdf: () => void;
  onClose: () => void;
}) {
  const { modalVisible, dismiss, panHandlers, backdropStyle, sheetStyle } = useBottomSheetMotion(visible, () => {
    if (!busy) onClose();
  });

  return (
    <Modal visible={modalVisible} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <View style={st.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>

        <AnimatedView style={[st.sheet, sheetStyle]}>
          <View style={[st.headBand, sheetCurve.head]} collapsable={false} {...panHandlers}>
            <View style={st.handle} />
            <View style={st.headRow}>
              <View style={st.headIcon}>
                <Ionicons name="print-outline" size={18} color={lux.emerald} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.title}>{title}</T>
                <T style={st.sub} numberOfLines={1}>{subtitle}</T>
              </View>
              <Pressable onPress={dismiss} disabled={!!busy} style={st.closeBtn} hitSlop={8}>
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>
          </View>

          <SafeAreaView edges={['bottom']} style={st.body}>
            {busy ? (
              <View style={st.busyWrap}>
                <BrandLoader message={busy === 'print' ? 'Opening print preview…' : 'Saving PDF…'} size={50} />
              </View>
            ) : (
              <>
                <Pressable
                  onPress={onPrint}
                  style={({ pressed }) => [st.row, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
                  accessibilityRole="button"
                  accessibilityLabel="Print document"
                >
                  <View style={[st.rowIcon, { backgroundColor: lux.sageTint }]}>
                    <Ionicons name="print-outline" size={20} color={lux.emerald} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.rowTitle}>Print</T>
                    <T style={st.rowSub}>Open mobile print preview &amp; printers</T>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={lux.inkSoft} />
                </Pressable>

                <Pressable
                  onPress={onPdf}
                  style={({ pressed }) => [st.row, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
                  accessibilityRole="button"
                  accessibilityLabel="Download PDF"
                >
                  <View style={[st.rowIcon, { backgroundColor: lux.redTint }]}>
                    <Ionicons name="document-outline" size={20} color={lux.red} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.rowTitle}>PDF</T>
                    <T style={st.rowSub}>Open, save or share A4 PDF directly</T>
                  </View>
                  <View style={st.extPill}>
                    <T style={st.extTxt}>.PDF</T>
                  </View>
                </Pressable>
              </>
            )}
          </SafeAreaView>
        </AnimatedView>
      </View>
    </Modal>
  );
}

/* ── Reusable Export Bottom Sheet ── */
export function ExportSheet({
  visible,
  title = 'Export Data',
  subtitle = 'Matches your current search & active filter',
  formats = ['CSV', 'Excel', 'Pdf'],
  exporting,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title?: string;
  subtitle?: string;
  formats?: ExportFormat[];
  exporting: ExportFormat | null;
  onSelect: (format: ExportFormat) => void;
  onClose: () => void;
}) {
  const { modalVisible, dismiss, panHandlers, backdropStyle, sheetStyle } = useBottomSheetMotion(visible, () => {
    if (!exporting) onClose();
  });

  return (
    <Modal visible={modalVisible} transparent animationType="none" statusBarTranslucent onRequestClose={dismiss}>
      <View style={st.overlay}>
        <Animated.View style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismiss} />
        </Animated.View>

        <AnimatedView style={[st.sheet, sheetStyle]}>
          <View style={[st.headBand, sheetCurve.head]} collapsable={false} {...panHandlers}>
            <View style={st.handle} />
            <View style={st.headRow}>
              <View style={st.headIcon}>
                <Ionicons name="download-outline" size={18} color={lux.emerald} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.title}>{title}</T>
                <T style={st.sub} numberOfLines={1}>{subtitle}</T>
              </View>
              <Pressable onPress={dismiss} disabled={!!exporting} style={st.closeBtn} hitSlop={8}>
                <Ionicons name="close" size={18} color={lux.inkSoft} />
              </Pressable>
            </View>
          </View>

          <SafeAreaView edges={['bottom']} style={st.body}>
            {exporting ? (
              <View style={st.busyWrap}>
                <BrandLoader message={`Preparing ${FORMAT_META[exporting].label}…`} size={50} />
              </View>
            ) : (
              formats.map((fmt) => {
                const m = FORMAT_META[fmt];
                return (
                  <Pressable
                    key={fmt}
                    onPress={() => onSelect(fmt)}
                    style={({ pressed }) => [st.row, pressed && { opacity: 0.85, transform: [{ scale: 0.99 }] }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Export ${m.label}`}
                  >
                    <View style={[st.rowIcon, { backgroundColor: m.bg }]}>
                      <Ionicons name={m.icon as never} size={20} color={m.fg} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T style={st.rowTitle}>{m.label}</T>
                      <T style={st.rowSub}>{m.sub}</T>
                    </View>
                    <View style={st.extPill}>
                      <T style={st.extTxt}>.{m.ext.toUpperCase()}</T>
                    </View>
                  </Pressable>
                );
              })
            )}
          </SafeAreaView>
        </AnimatedView>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(9, 21, 16, 0.45)' },
  sheet: {
    backgroundColor: lux.canvas,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    overflow: 'hidden',
  },
  headBand: {
    backgroundColor: lux.sageBand,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E1EAE3',
  },
  handle: { alignSelf: 'center', width: 42, height: 4, borderRadius: 3, backgroundColor: '#BFD0C4', marginBottom: 10 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  headIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: lux.sageTint, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: font.serif, fontSize: 22, lineHeight: 25, color: lux.ink },
  sub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted, marginTop: 1 },
  closeBtn: { width: 34, height: 34, borderRadius: 11, backgroundColor: lux.white, borderWidth: 1, borderColor: '#DCE5DE', alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, gap: 10 },
  busyWrap: { paddingVertical: 28, alignItems: 'center', justifyContent: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: lux.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: lux.line,
    padding: 13,
    ...luxShadow,
  },
  rowIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: font.bold, fontSize: 14, color: lux.ink },
  rowSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted, marginTop: 2 },
  extPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: '#F3F6F4', borderWidth: 1, borderColor: '#E1E8E3' },
  extTxt: { fontFamily: font.bold, fontSize: 10, color: lux.inkSoft },
});
