/**
 * Single source of truth for full-width in-app PDF viewing across R2K One.
 *
 * Mount `<PdfViewerProvider>` once at the root (`src/app/_layout.tsx`), then
 * call `usePdfViewer().open({ url, title })` from any screen (My Drive, Invoices,
 * Transactions, Profile Documents, DetailSheet attachments, etc.).
 *
 * - iOS: renders natively in WebView (PDFKit).
 * - Android: fetches PDF bytes natively (zero CORS issues) and renders every page
 *   at full 100% width & HD pixel density using PDF.js inside WebView — zero
 *   Google Docs dark margins, zero external pop-out button, full pinch-zoom.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Linking, Modal, Platform, StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

import { font, lux } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { T } from '@/lib/T';
import { Ionicons, Pressable, SafeAreaView, View } from '@/lib/ThemeUI';

export type PdfDoc = {
  url: string;
  title?: string;
};

type PdfViewerCtx = {
  open: (doc: PdfDoc) => void;
  close: () => void;
};

const Ctx = createContext<PdfViewerCtx>({
  open: () => {},
  close: () => {},
});

/** Detects whether a file/URL is a PDF using MIME type, filename, or URL path. */
export function isPdfUrl(url?: string | null, mime?: string | null, name?: string | null): boolean {
  const m = String(mime ?? '').toLowerCase();
  if (m.includes('application/pdf') || m === 'pdf') return true;
  const n = String(name ?? '').trim().toLowerCase();
  if (n.endsWith('.pdf')) return true;
  const u = String(url ?? '').split('?')[0].split('#')[0].trim().toLowerCase();
  return u.endsWith('.pdf');
}

/* Chunked pure-JS ArrayBuffer → base64 (safe for large PDFs, no extra native dep). */
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/* Full-width HD PDF.js HTML wrapper — zero margins, crisp Retina text & QR codes. */
function buildPdfJsHtml(base64: string): string {
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes" />
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    min-height: 100%;
    background: #FFFFFF;
    -webkit-overflow-scrolling: touch;
  }
  #pages {
    width: 100%;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    background: #E7ECE9;
  }
  canvas {
    width: 100% !important;
    height: auto !important;
    display: block;
    background: #FFFFFF;
  }
</style>
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
</head>
<body>
<div id="pages"></div>
<script>
(function () {
  function post(msg) {
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    } catch (e) {}
  }
  try {
    if (!window.pdfjsLib) { post({ type: 'fallback' }); return; }
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    var raw = atob('${base64}');
    var bytes = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);

    pdfjsLib.getDocument({ data: bytes }).promise.then(function (pdf) {
      var container = document.getElementById('pages');
      var targetW = Math.max(window.innerWidth || 390, 360);
      var dpr = Math.min(Math.max(window.devicePixelRatio || 2, 2), 3);
      var chain = Promise.resolve();

      for (var p = 1; p <= pdf.numPages; p++) {
        (function (pageNum) {
          chain = chain.then(function () {
            return pdf.getPage(pageNum).then(function (page) {
              var baseVp = page.getViewport({ scale: 1 });
              var scale = (targetW * dpr) / baseVp.width;
              var vp = page.getViewport({ scale: scale });
              var canvas = document.createElement('canvas');
              canvas.width = Math.ceil(vp.width);
              canvas.height = Math.ceil(vp.height);
              container.appendChild(canvas);
              return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
            });
          });
        })(p);
      }

      chain.then(function () {
        post({ type: 'ready', pages: pdf.numPages });
      }).catch(function () {
        post({ type: 'error' });
      });
    }).catch(function () {
      post({ type: 'fallback' });
    });
  } catch (err) {
    post({ type: 'fallback' });
  }
})();
</script>
</body>
</html>`;
}

export function PdfViewerProvider({ children }: { children: React.ReactNode }) {
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [html, setHtml] = useState<string | null>(null);
  const [useFallback, setUseFallback] = useState(false);
  const [pageCount, setPageCount] = useState<number>(0);

  const open = useCallback((next: PdfDoc) => {
    if (!next?.url) return;
    setLoading(true);
    setFailed(false);
    setHtml(null);
    setUseFallback(false);
    setPageCount(0);
    setReloadKey((k) => k + 1);
    setDoc(next);
  }, []);

  const close = useCallback(() => {
    setDoc(null);
    setHtml(null);
    setUseFallback(false);
    setPageCount(0);
    setLoading(true);
    setFailed(false);
  }, []);

  const reload = useCallback(() => {
    setLoading(true);
    setFailed(false);
    setHtml(null);
    setUseFallback(false);
    setReloadKey((k) => k + 1);
  }, []);

  /* On Android, fetch PDF bytes natively so PDF.js renders full 100% width with zero CORS issues. */
  useEffect(() => {
    if (!doc?.url || Platform.OS !== 'android' || useFallback) return;
    let alive = true;
    setLoading(true);
    setFailed(false);
    fetch(doc.url)
      .then((res) => {
        if (!res.ok) throw new Error('HTTP error');
        return res.arrayBuffer();
      })
      .then((buf) => {
        if (!alive) return;
        setHtml(buildPdfJsHtml(bufferToBase64(buf)));
      })
      .catch(() => {
        if (!alive) return;
        // Fallback to embedded Google Docs viewer if direct fetch fails
        setUseFallback(true);
      });
    return () => { alive = false; };
  }, [doc, reloadKey, useFallback]);

  const fallbackUri = useMemo(() => {
    if (!doc?.url) return '';
    if (Platform.OS === 'android') {
      return `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(doc.url)}`;
    }
    return doc.url;
  }, [doc]);

  const value = useMemo<PdfViewerCtx>(() => ({ open, close }), [open, close]);

  const showPdfJs = Platform.OS === 'android' && !useFallback && !!html;
  const showUriView = (Platform.OS !== 'android' || useFallback) && !!fallbackUri;

  return (
    <Ctx.Provider value={value}>
      {children}

      <Modal
        visible={!!doc}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={close}
      >
        <View style={st.root}>
          <SafeAreaView edges={['top']} style={st.headerSafe}>
            <View style={st.header}>
              <Pressable onPress={close} style={st.iconBtn} hitSlop={8} accessibilityLabel="Close PDF viewer">
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.title} numberOfLines={1}>{doc?.title || 'PDF Document'}</T>
                <T style={st.sub} numberOfLines={1}>
                  {pageCount > 0 ? `${pageCount} ${pageCount === 1 ? 'page' : 'pages'} · 100% width` : 'In-app PDF Viewer'}
                </T>
              </View>
              <Pressable onPress={reload} style={st.iconBtn} hitSlop={8} accessibilityLabel="Reload PDF">
                <Ionicons name="refresh" size={18} color="#FFFFFF" />
              </Pressable>
              {!!doc?.url && (
                <Pressable
                  onPress={() => Linking.openURL(doc.url).catch(() => {})}
                  style={st.iconBtn}
                  hitSlop={8}
                  accessibilityLabel="Download PDF"
                >
                  <Ionicons name="download-outline" size={18} color={lux.gold} />
                </Pressable>
              )}
            </View>
          </SafeAreaView>

          <SafeAreaView edges={['bottom']} style={st.body}>
            {!failed && showPdfJs && (
              <WebView
                key={`pdfjs-${reloadKey}`}
                source={{ html: html! }}
                style={st.web}
                originWhitelist={['*']}
                javaScriptEnabled
                domStorageEnabled
                scalesPageToFit={false}
                setSupportMultipleWindows={false}
                showsVerticalScrollIndicator
                onMessage={(e) => {
                  try {
                    const data = JSON.parse(e.nativeEvent.data);
                    if (data.type === 'ready') {
                      setPageCount(Number(data.pages || 0));
                      setLoading(false);
                    } else if (data.type === 'fallback') {
                      setUseFallback(true);
                    } else if (data.type === 'error') {
                      setLoading(false);
                      setFailed(true);
                    }
                  } catch { /* ignore */ }
                }}
                onError={() => setUseFallback(true)}
              />
            )}

            {!failed && showUriView && (
              <WebView
                key={`uri-${reloadKey}-${fallbackUri}`}
                source={{ uri: fallbackUri }}
                style={st.web}
                originWhitelist={['*']}
                javaScriptEnabled
                domStorageEnabled
                scalesPageToFit
                builtInZoomControls
                displayZoomControls={false}
                setSupportMultipleWindows={false}
                onLoadStart={() => { setLoading(true); setFailed(false); }}
                onLoadEnd={() => setLoading(false)}
                onError={() => { setLoading(false); setFailed(true); }}
                onHttpError={(e) => {
                  if ((e.nativeEvent?.statusCode ?? 0) >= 400) {
                    setLoading(false);
                    setFailed(true);
                  }
                }}
              />
            )}

            {loading && !failed && (
              <View style={st.overlay}>
                <BrandLoader message="Opening PDF…" size={52} />
              </View>
            )}

            {failed && (
              <View style={st.overlay}>
                <View style={st.errIcon}>
                  <Ionicons name="document-outline" size={28} color={lux.red} />
                </View>
                <T style={st.errTitle}>Could not preview PDF</T>
                <T style={st.errSub}>Check your connection or tap Retry to load again.</T>
                <Pressable onPress={reload} style={st.retryBtn}>
                  <Ionicons name="refresh" size={16} color="#FFFFFF" />
                  <T style={st.retryTxt}>Retry</T>
                </Pressable>
              </View>
            )}
          </SafeAreaView>
        </View>
      </Modal>
    </Ctx.Provider>
  );
}

export function usePdfViewer() {
  return useContext(Ctx);
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  headerSafe: {
    backgroundColor: lux.heroMid,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(200, 169, 107, 0.28)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.11)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: font.bold, fontSize: 14.5, color: '#FFFFFF' },
  sub: { fontFamily: font.med, fontSize: 10.5, color: lux.gold, marginTop: 1 },
  body: { flex: 1, position: 'relative', backgroundColor: '#FFFFFF' },
  web: { flex: 1, width: '100%', backgroundColor: '#FFFFFF' },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(246, 244, 238, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 10,
  },
  errIcon: {
    width: 56, height: 56, borderRadius: 18,
    backgroundColor: lux.redTint, alignItems: 'center', justifyContent: 'center',
  },
  errTitle: { fontFamily: font.serif, fontSize: 22, color: lux.ink },
  errSub: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted, textAlign: 'center' },
  retryBtn: {
    marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 18, height: 42, borderRadius: 12, backgroundColor: lux.emerald,
  },
  retryTxt: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
});
