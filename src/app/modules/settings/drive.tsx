/**
 * My Drive screen (`/modules/settings/drive`) — full CI3 parity using existing
 * NestJS `api/mydrive/*` endpoints:
 * - Super Admin user drive switcher (`getPageData`, `ViewUserUID`)
 * - 100 MB storage quota meter (emerald / amber / red)
 * - Interactive folder breadcrumbs & step-up Back navigation
 * - Search + List / 2-Column Grid toggle (with live image thumbnails)
 * - Create Folder, Upload Any File (`expo-document-picker`), Gallery/Camera Photos
 * - Preview images full-screen, Open/Download files, Rename, Move (folder browser), Delete
 */
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Stack } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Image, Linking, Modal, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError, DriveBreadcrumb, DriveItem, LocalUploadFile,
  createDriveFolder, deleteDriveItem, getDriveItems, getDrivePageData,
  moveDriveItem, renameDriveItem, uploadDriveFiles,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { useAuth } from '@/lib/auth';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { ModuleEmptyState, ModuleHeader, moduleStyles as ms } from '@/lib/ModuleUI';
import { LocationPickerSheet } from '@/lib/PartyFormPickers';
import { isPdfUrl, usePdfViewer } from '@/lib/PdfViewerModal';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { FlatList, Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';

function fmtBytes(b: number): string {
  if (!b || b <= 0) return '0 B';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function isImageItem(item: DriveItem): boolean {
  const m = String(item.mime ?? '').toLowerCase();
  if (m.startsWith('image/')) return true;
  return /\.(png|jpe?g|gif|webp|bmp)$/i.test(item.name);
}

function fileIconMeta(item: DriveItem): { icon: string; bg: string; fg: string } {
  if (item.type === 'Folder') return { icon: 'folder', bg: lux.amberTint, fg: lux.amber };
  const m = String(item.mime ?? '').toLowerCase();
  const n = item.name.toLowerCase();
  if (isImageItem(item)) return { icon: 'image-outline', bg: lux.tealTint, fg: lux.teal };
  if (m.includes('pdf') || n.endsWith('.pdf')) return { icon: 'document-outline', bg: lux.redTint, fg: lux.red };
  if (m.includes('sheet') || m.includes('excel') || m.includes('csv') || /\.(xlsx?|csv)$/i.test(n)) {
    return { icon: 'grid-outline', bg: lux.greenTint, fg: lux.green };
  }
  if (m.includes('word') || /\.(docx?|txt|rtf)$/i.test(n)) {
    return { icon: 'document-text-outline', bg: lux.slateTint, fg: lux.slate };
  }
  if (m.startsWith('video/') || m.startsWith('audio/')) {
    return { icon: 'film-outline', bg: lux.violetTint, fg: lux.violet };
  }
  if (m.includes('zip') || /\.(zip|rar|7z|tar|gz)$/i.test(n)) {
    return { icon: 'archive-outline', bg: lux.surfaceSoft, fg: lux.inkSoft };
  }
  return { icon: 'document-attach-outline', bg: lux.sageTint, fg: lux.emerald };
}

export default function DriveSettings() {
  const { session } = useAuth();
  const toast = useToast();
  const pdfViewer = usePdfViewer();

  /* Super Admin context */
  const [isAdmin, setIsAdmin] = useState(false);
  const [orgUsers, setOrgUsers] = useState<Array<{ UserUID: number; FullName: string }>>([]);
  const [viewUserUID, setViewUserUID] = useState<number>(0);
  const [userPickerOpen, setUserPickerOpen] = useState(false);

  /* Current folder state */
  const [parentUID, setParentUID] = useState(0);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [breadcrumb, setBreadcrumb] = useState<DriveBreadcrumb[]>([]);
  const [used, setUsed] = useState(0);
  const [quota, setQuota] = useState(104857600);
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState('');
  const [error, setError] = useState('');

  /* UI controls */
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [newSheetOpen, setNewSheetOpen] = useState(false);

  /* Create Folder modal */
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderErr, setFolderErr] = useState('');

  /* Item Action menu */
  const [actionItem, setActionItem] = useState<DriveItem | null>(null);

  /* Rename modal */
  const [renameTarget, setRenameTarget] = useState<DriveItem | null>(null);
  const [renameText, setRenameText] = useState('');
  const [renameErr, setRenameErr] = useState('');

  /* Move folder browser modal */
  const [moveTarget, setMoveTarget] = useState<DriveItem | null>(null);
  const [moveFolderUID, setMoveFolderUID] = useState(0);
  const [moveFolders, setMoveFolders] = useState<DriveItem[]>([]);
  const [moveCrumb, setMoveCrumb] = useState<DriveBreadcrumb[]>([]);
  const [moveLoading, setMoveLoading] = useState(false);

  /* Full-screen Image Preview */
  const [previewItem, setPreviewItem] = useState<DriveItem | null>(null);

  /* Load Super Admin metadata once */
  useEffect(() => {
    if (!session) return;
    let alive = true;
    getDrivePageData(session)
      .then((d) => {
        if (!alive) return;
        setIsAdmin(d.isAdmin);
        setOrgUsers(d.orgUsers);
        if (d.quotaBytes > 0) setQuota(d.quotaBytes);
      })
      .catch(() => { /* fallback: own drive */ });
    return () => { alive = false; };
  }, [session]);

  const effectiveViewUID = isAdmin && viewUserUID > 0 ? viewUserUID : undefined;

  const load = useCallback(async (showOverlay = false) => {
    if (!session) return;
    if (showOverlay) setBusyMsg('Refreshing My Drive…');
    else setLoading(true);
    setError('');
    try {
      const res = await getDriveItems(session, parentUID, effectiveViewUID);
      setItems(res.items);
      setBreadcrumb(res.breadcrumb);
      setUsed(res.usedBytes);
      setQuota(res.quotaBytes || 104857600);
    } catch (e: any) {
      setError(e instanceof ApiError ? e.message : 'Failed to load My Drive.');
    } finally {
      setLoading(false);
      setBusyMsg('');
    }
  }, [session, parentUID, effectiveViewUID]);

  useEffect(() => { load(); }, [load]);

  const visibleItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => it.name.toLowerCase().includes(q));
  }, [items, query]);

  const pct = Math.min(100, Math.round((used / Math.max(1, quota)) * 100));
  const quotaColor = pct >= 90 ? lux.red : pct >= 75 ? lux.amber : lux.emerald;
  const folderCount = items.filter((i) => i.type === 'Folder').length;
  const fileCount = items.length - folderCount;
  const activeUserName = effectiveViewUID
    ? (orgUsers.find((u) => Number(u.UserUID) === effectiveViewUID)?.FullName || 'User Drive')
    : 'My Drive';

  const handleStepBack = () => {
    if (breadcrumb.length >= 2) {
      setParentUID(Number(breadcrumb[breadcrumb.length - 2].DriveItemUID));
    } else {
      setParentUID(0);
    }
  };

  /* ── Create Folder ── */
  const handleCreateFolder = async () => {
    if (!session) return;
    const trimmed = folderName.trim();
    if (!trimmed) { setFolderErr('Enter a folder name.'); return; }
    setFolderErr('');
    setBusyMsg('Creating folder…');
    try {
      await createDriveFolder(session, parentUID, trimmed, effectiveViewUID);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(`Folder "${trimmed}" created.`);
      setFolderOpen(false);
      setFolderName('');
      load(true);
    } catch (e: any) {
      setFolderErr(e instanceof ApiError ? e.message : 'Could not create folder.');
    } finally { setBusyMsg(''); }
  };

  /* ── Upload helper ── */
  const runUpload = async (files: LocalUploadFile[]) => {
    if (!session || files.length === 0) return;
    setNewSheetOpen(false);
    setBusyMsg(`Uploading ${files.length} ${files.length === 1 ? 'file' : 'files'}…`);
    try {
      const res = await uploadDriveFiles(session, parentUID, files, effectiveViewUID);
      setUsed(res.usedBytes);
      if (res.added > 0) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        toast.success(`Uploaded ${res.added} ${res.added === 1 ? 'file' : 'files'}.`);
      }
      if (res.errors.length > 0) {
        toast.error(res.errors[0]);
      }
      load(true);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Upload failed.');
    } finally { setBusyMsg(''); }
  };

  const handlePickDocuments = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.length) return;
      const files: LocalUploadFile[] = res.assets.map((a) => ({
        uri: a.uri,
        name: a.name || `file_${Date.now()}`,
        mime: a.mimeType || 'application/octet-stream',
        size: a.size || 0,
      }));
      await runUpload(files);
    } catch {
      toast.error('Could not pick files.');
    }
  };

  const handlePickGallery = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { Alert.alert('Permission needed', 'Allow photo library access.'); return; }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.85,
    });
    if (res.canceled || !res.assets?.length) return;
    const files: LocalUploadFile[] = res.assets.map((a, idx) => ({
      uri: a.uri,
      name: a.fileName || `photo_${Date.now()}_${idx}.jpg`,
      mime: a.mimeType || 'image/jpeg',
      size: a.fileSize || 0,
    }));
    await runUpload(files);
  };

  const handleTakePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) { Alert.alert('Permission needed', 'Allow camera access.'); return; }
    const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
    if (res.canceled || !res.assets?.length) return;
    const a = res.assets[0];
    await runUpload([{
      uri: a.uri,
      name: a.fileName || `camera_${Date.now()}.jpg`,
      mime: a.mimeType || 'image/jpeg',
      size: a.fileSize || 0,
    }]);
  };

  /* ── Open / Preview / Download ── */
  const openItem = (item: DriveItem) => {
    if (item.type === 'Folder') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setQuery('');
      setParentUID(item.uid);
      return;
    }
    if (isImageItem(item) && item.url && /^https?:\/\//i.test(item.url)) {
      setPreviewItem(item);
      return;
    }
    if (isPdfUrl(item.url, item.mime, item.name) && item.url && /^https?:\/\//i.test(item.url)) {
      pdfViewer.open({ url: item.url, title: item.name });
      return;
    }
    if (item.url && /^https?:\/\//i.test(item.url)) {
      Linking.openURL(item.url).catch(() => toast.error('Could not open this file.'));
    } else {
      toast.error('File link is unavailable.');
    }
  };

  /* ── Rename ── */
  const openRename = (item: DriveItem) => {
    setActionItem(null);
    setRenameTarget(item);
    setRenameText(item.name);
    setRenameErr('');
  };

  const handleRename = async () => {
    if (!session || !renameTarget) return;
    const trimmed = renameText.trim();
    if (!trimmed) { setRenameErr('Name cannot be empty.'); return; }
    setRenameErr('');
    setBusyMsg('Renaming…');
    try {
      await renameDriveItem(session, renameTarget.uid, trimmed, effectiveViewUID);
      toast.success('Renamed successfully.');
      setRenameTarget(null);
      load(true);
    } catch (e: any) {
      setRenameErr(e instanceof ApiError ? e.message : 'Rename failed.');
    } finally { setBusyMsg(''); }
  };

  /* ── Move Folder Browser ── */
  const loadMoveFolder = useCallback(async (destUID: number, targetUID: number) => {
    if (!session) return;
    setMoveLoading(true);
    try {
      const res = await getDriveItems(session, destUID, effectiveViewUID);
      setMoveFolderUID(destUID);
      setMoveFolders(res.items.filter((i) => i.type === 'Folder' && i.uid !== targetUID));
      setMoveCrumb(res.breadcrumb);
    } catch {
      toast.error('Could not load folders.');
    } finally { setMoveLoading(false); }
  }, [session, effectiveViewUID, toast]);

  const openMove = (item: DriveItem) => {
    setActionItem(null);
    setMoveTarget(item);
    loadMoveFolder(0, item.uid);
  };

  const handleMove = async () => {
    if (!session || !moveTarget) return;
    setBusyMsg('Moving item…');
    try {
      await moveDriveItem(session, moveTarget.uid, moveFolderUID, effectiveViewUID);
      toast.success('Moved successfully.');
      setMoveTarget(null);
      load(true);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Move failed.');
    } finally { setBusyMsg(''); }
  };

  /* ── Delete ── */
  const confirmDelete = (item: DriveItem) => {
    setActionItem(null);
    const isFolder = item.type === 'Folder';
    Alert.alert(
      `Delete ${isFolder ? 'Folder' : 'File'}`,
      isFolder
        ? `Delete "${item.name}" and everything inside it?`
        : `Delete "${item.name}" permanently?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (!session) return;
            setBusyMsg('Deleting…');
            try {
              const res = await deleteDriveItem(session, item.uid, effectiveViewUID);
              setUsed(res.usedBytes);
              toast.success(res.message);
              if (previewItem?.uid === item.uid) setPreviewItem(null);
              load(true);
            } catch (e: any) {
              toast.error(e instanceof ApiError ? e.message : 'Delete failed.');
            } finally { setBusyMsg(''); }
          },
        },
      ],
    );
  };

  const renderListItem = (item: DriveItem) => {
    const meta = fileIconMeta(item);
    const isImg = isImageItem(item) && !!item.url && /^https?:\/\//i.test(item.url);
    const dateStr = item.createdOn ? String(item.createdOn).slice(0, 10) : '';
    return (
      <Pressable
        onPress={() => openItem(item)}
        style={({ pressed }) => [st.card, pressed && { opacity: 0.85 }]}
      >
        {isImg ? (
          <Image source={{ uri: item.url! }} style={st.thumb} resizeMode="cover" />
        ) : (
          <View style={[st.iconBox, { backgroundColor: meta.bg }]}>
            <Ionicons name={meta.icon as never} size={19} color={meta.fg} />
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T style={st.name} numberOfLines={1}>{item.name}</T>
          <T style={st.meta} numberOfLines={1}>
            {item.type === 'Folder'
              ? `Folder${dateStr ? ` · ${dateStr}` : ''}`
              : `${fmtBytes(Number(item.size ?? 0))}${dateStr ? ` · ${dateStr}` : ''}`}
          </T>
        </View>
        <Pressable
          onPress={() => setActionItem(item)}
          hitSlop={10}
          style={st.moreBtn}
          accessibilityLabel={`Options for ${item.name}`}
        >
          <Ionicons name="ellipsis-vertical" size={16} color={lux.inkMuted} />
        </Pressable>
      </Pressable>
    );
  };

  const renderGridItem = (item: DriveItem) => {
    const meta = fileIconMeta(item);
    const isImg = isImageItem(item) && !!item.url && /^https?:\/\//i.test(item.url);
    return (
      <View style={st.gridCell}>
        <Pressable
          onPress={() => openItem(item)}
          style={({ pressed }) => [st.gridCard, pressed && { opacity: 0.86, transform: [{ scale: 0.98 }] }]}
        >
          <Pressable
            onPress={() => setActionItem(item)}
            hitSlop={8}
            style={st.gridMore}
            accessibilityLabel={`Options for ${item.name}`}
          >
            <Ionicons name="ellipsis-vertical" size={14} color={lux.inkSoft} />
          </Pressable>
          {isImg ? (
            <Image source={{ uri: item.url! }} style={st.gridImg} resizeMode="cover" />
          ) : (
            <View style={[st.gridIconBox, { backgroundColor: meta.bg }]}>
              <Ionicons name={meta.icon as never} size={28} color={meta.fg} />
            </View>
          )}
          <T style={st.gridName} numberOfLines={1}>{item.name}</T>
          <T style={st.gridMeta} numberOfLines={1}>
            {item.type === 'Folder' ? 'Folder' : fmtBytes(Number(item.size ?? 0))}
          </T>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={ms.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <ModuleHeader
        title="My Drive"
        subtitle={`${fmtBytes(used)} of ${fmtBytes(quota)} used`}
        backFallback="/me"
        onBack={parentUID > 0 ? handleStepBack : undefined}
        actionLabel="New"
        actionIcon="add"
        onAction={() => setNewSheetOpen(true)}
        actionAccessibilityLabel="New folder or upload file"
      />

      <View style={ms.pad}>
        {/* Super Admin User Switcher */}
        {isAdmin && orgUsers.length > 0 && (
          <Pressable onPress={() => setUserPickerOpen(true)} style={st.userSwitch}>
            <Ionicons name="people-outline" size={15} color={lux.emerald} />
            <T style={st.userSwitchTxt} numberOfLines={1}>
              {effectiveViewUID ? `Viewing: ${activeUserName}` : 'Viewing: My Drive (Switch user)'}
            </T>
            <Ionicons name="chevron-down" size={14} color={lux.inkMuted} />
          </Pressable>
        )}

        {/* Storage Quota Card */}
        <View style={st.quotaCard}>
          <View style={st.quotaTop}>
            <T style={st.quotaLbl}>STORAGE USAGE</T>
            <T style={[st.quotaPct, { color: quotaColor }]}>{pct}%</T>
          </View>
          <View style={st.track}>
            <View style={[st.fill, { width: `${pct}%`, backgroundColor: quotaColor }]} />
          </View>
          <View style={st.quotaFoot}>
            <T style={st.quotaSub}>{`${fmtBytes(used)} used of ${fmtBytes(quota)}`}</T>
            <T style={st.quotaSub}>{`${folderCount} folders · ${fileCount} files`}</T>
          </View>
        </View>

        {/* Interactive Breadcrumbs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10, flexGrow: 0 }} contentContainerStyle={st.crumbRow}>
          <Pressable
            onPress={() => { setQuery(''); setParentUID(0); }}
            style={[st.crumbPill, parentUID === 0 && st.crumbPillOn]}
          >
            <Ionicons name="home-outline" size={12} color={parentUID === 0 ? '#FFFFFF' : lux.emerald} />
            <T style={[st.crumbTxt, parentUID === 0 && st.crumbTxtOn]}>{effectiveViewUID ? activeUserName : 'My Drive'}</T>
          </Pressable>
          {breadcrumb.map((b, idx) => {
            const isLast = idx === breadcrumb.length - 1;
            return (
              <View key={b.DriveItemUID} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Ionicons name="chevron-forward" size={12} color={lux.inkFaint} />
                <Pressable
                  onPress={() => { setQuery(''); setParentUID(Number(b.DriveItemUID)); }}
                  style={[st.crumbPill, isLast && st.crumbPillOn]}
                >
                  <T style={[st.crumbTxt, isLast && st.crumbTxtOn]} numberOfLines={1}>{b.ItemName}</T>
                </Pressable>
              </View>
            );
          })}
        </ScrollView>

        {/* Search + List / Grid View Toggle */}
        <View style={st.toolbar}>
          <View style={st.searchBox}>
            <Ionicons name="search-outline" size={16} color={lux.inkMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search this folder…"
              placeholderTextColor={lux.inkFaint}
              style={st.searchInput}
              autoCapitalize="none"
            />
            {!!query && (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={lux.inkFaint} />
              </Pressable>
            )}
          </View>
          <Pressable
            onPress={() => setViewMode((m) => (m === 'list' ? 'grid' : 'list'))}
            style={st.viewBtn}
            accessibilityLabel={`Switch to ${viewMode === 'list' ? 'grid' : 'list'} view`}
          >
            <Ionicons name={viewMode === 'list' ? 'grid-outline' : 'list-outline'} size={18} color={lux.emerald} />
          </Pressable>
        </View>
      </View>

      <View style={{ flex: 1, marginTop: 10 }}>
        {loading ? (
          <View style={ms.center}><BrandLoader message="Loading Drive…" /></View>
        ) : error ? (
          <View style={ms.center}>
            <T style={ms.errTxt}>{error}</T>
            <Pressable onPress={() => load()} style={ms.retryBtn}><T style={ms.retryTxt}>Retry</T></Pressable>
          </View>
        ) : (
          <FlatList
            key={viewMode}
            data={visibleItems}
            numColumns={viewMode === 'grid' ? 2 : 1}
            keyExtractor={(r) => `${r.type}-${r.uid}`}
            ItemSeparatorComponent={() => <View style={{ height: viewMode === 'grid' ? 4 : 8 }} />}
            contentContainerStyle={[ms.listBody, viewMode === 'grid' && { paddingHorizontal: 12 }, visibleItems.length === 0 && { flexGrow: 1 }]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={false}
                onRefresh={() => load(true)}
                tintColor="transparent"
                colors={['transparent']}
                progressViewOffset={-100}
              />
            }
            ListEmptyComponent={
              <ModuleEmptyState
                icon="folder-open-outline"
                title={query ? 'No matching items' : 'Folder is empty'}
                subtitle={query ? `Nothing matches “${query}”` : 'Tap + New to create a folder or upload files'}
                actionLabel={query ? 'Clear search' : 'New / Upload'}
                onAction={query ? () => setQuery('') : () => setNewSheetOpen(true)}
              />
            }
            renderItem={({ item }) => (viewMode === 'grid' ? renderGridItem(item) : renderListItem(item))}
          />
        )}
      </View>

      {/* ── + New Action Sheet ── */}
      <Modal visible={newSheetOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setNewSheetOpen(false)}>
        <View style={st.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setNewSheetOpen(false)} />
          <SafeAreaView edges={['bottom']} style={st.actionSheet}>
            <T style={st.sheetTitle}>Add to My Drive</T>
            <ActionRow icon="folder-outline" bg={lux.amberTint} fg={lux.amber} label="New Folder" sub="Organize files inside this folder" onPress={() => { setNewSheetOpen(false); setFolderName(''); setFolderErr(''); setFolderOpen(true); }} />
            <ActionRow icon="document-attach-outline" bg={lux.slateTint} fg={lux.slate} label="Upload Files" sub="PDF, Excel, Word, CSV, ZIP, images" onPress={handlePickDocuments} />
            <ActionRow icon="images-outline" bg={lux.tealTint} fg={lux.teal} label="Upload Photos" sub="Pick multiple images from gallery" onPress={handlePickGallery} />
            <ActionRow icon="camera-outline" bg={lux.sageTint} fg={lux.emerald} label="Take Photo" sub="Scan a document or snap a photo" onPress={handleTakePhoto} />
          </SafeAreaView>
        </View>
      </Modal>

      {/* ── Item Options Sheet (⋮) ── */}
      <Modal visible={!!actionItem} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setActionItem(null)}>
        <View style={st.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setActionItem(null)} />
          {actionItem && (
            <SafeAreaView edges={['bottom']} style={st.actionSheet}>
              <T style={st.sheetTitle} numberOfLines={1}>{actionItem.name}</T>
              <ActionRow
                icon={actionItem.type === 'Folder' ? 'folder-open-outline' : 'open-outline'}
                bg={lux.sageTint} fg={lux.emerald}
                label={actionItem.type === 'Folder' ? 'Open Folder' : isImageItem(actionItem) ? 'Preview Image' : 'Open / Download'}
                onPress={() => { const it = actionItem; setActionItem(null); openItem(it); }}
              />
              {actionItem.type === 'File' && !!actionItem.url && (
                <ActionRow
                  icon="download-outline"
                  bg={lux.tealTint} fg={lux.teal}
                  label="Download File"
                  sub={fmtBytes(Number(actionItem.size ?? 0))}
                  onPress={() => {
                    const u = actionItem.url!;
                    setActionItem(null);
                    Linking.openURL(u).catch(() => toast.error('Could not download file.'));
                  }}
                />
              )}
              <ActionRow icon="create-outline" bg={lux.slateTint} fg={lux.slate} label="Rename" onPress={() => openRename(actionItem)} />
              <ActionRow icon="move-outline" bg={lux.amberTint} fg={lux.amber} label="Move to Folder" onPress={() => openMove(actionItem)} />
              <ActionRow icon="trash-outline" bg={lux.redTint} fg={lux.red} label="Delete" onPress={() => confirmDelete(actionItem)} />
            </SafeAreaView>
          )}
        </View>
      </Modal>

      {/* ── Create Folder Sheet ── */}
      <MasterFormSheet
        visible={folderOpen}
        title="New Folder"
        subtitle={breadcrumb.length > 0 ? `Inside ${breadcrumb[breadcrumb.length - 1].ItemName}` : 'Inside My Drive root'}
        icon="folder-outline"
        saving={!!busyMsg}
        saveLabel="Create Folder"
        error={folderErr}
        onClose={() => setFolderOpen(false)}
        onSave={handleCreateFolder}
      >
        <FormSectionCard title="Folder Details" icon="folder-outline" iconBg={lux.amberTint} iconColor={lux.amber}>
          <FormField label="FOLDER NAME" value={folderName} onChangeText={setFolderName} placeholder="e.g. GST Bills 2026" required maxLength={255} />
        </FormSectionCard>
      </MasterFormSheet>

      {/* ── Rename Sheet ── */}
      <MasterFormSheet
        visible={!!renameTarget}
        title="Rename Item"
        subtitle={renameTarget?.type === 'Folder' ? 'Folder name' : 'File name'}
        icon="create-outline"
        saving={!!busyMsg}
        saveLabel="Rename"
        error={renameErr}
        onClose={() => setRenameTarget(null)}
        onSave={handleRename}
      >
        <FormSectionCard title="New Name" icon="text-outline">
          <FormField label="NAME" value={renameText} onChangeText={setRenameText} placeholder="Enter new name" required maxLength={255} />
        </FormSectionCard>
      </MasterFormSheet>

      {/* ── Move to Folder Browser Sheet ── */}
      <MasterFormSheet
        visible={!!moveTarget}
        title="Move to Folder"
        subtitle={moveTarget ? `Moving: ${moveTarget.name}` : undefined}
        icon="move-outline"
        saving={!!busyMsg}
        saveLabel="Move Here"
        onClose={() => setMoveTarget(null)}
        onSave={handleMove}
      >
        <FormSectionCard title="Destination Folder" subtitle={moveCrumb.length > 0 ? `My Drive › ${moveCrumb.map((c) => c.ItemName).join(' › ')}` : 'My Drive (Root)'} icon="folder-open-outline">
          {moveFolderUID > 0 && (
            <Pressable
              onPress={() => moveTarget && loadMoveFolder(moveCrumb.length >= 2 ? Number(moveCrumb[moveCrumb.length - 2].DriveItemUID) : 0, moveTarget.uid)}
              style={st.moveRow}
            >
              <Ionicons name="arrow-up-outline" size={16} color={lux.emerald} />
              <T style={[st.moveTxt, { color: lux.emeraldDeep }]}>Up one level</T>
            </Pressable>
          )}
          {moveLoading ? (
            <View style={{ paddingVertical: 20, alignItems: 'center' }}><BrandLoader size={24} /></View>
          ) : moveFolders.length === 0 ? (
            <T style={st.meta}>No subfolders here — tap “Move Here” to place in this folder.</T>
          ) : moveFolders.map((f) => (
            <Pressable key={f.uid} onPress={() => moveTarget && loadMoveFolder(f.uid, moveTarget.uid)} style={st.moveRow}>
              <Ionicons name="folder" size={18} color={lux.amber} />
              <T style={[st.moveTxt, { flex: 1 }]} numberOfLines={1}>{f.name}</T>
              <Ionicons name="chevron-forward" size={15} color={lux.inkFaint} />
            </Pressable>
          ))}
        </FormSectionCard>
      </MasterFormSheet>

      {/* ── Super Admin User Picker ── */}
      <LocationPickerSheet
        visible={userPickerOpen}
        title="Switch User Drive"
        placeholder="Search user…"
        items={[
          { id: 0, name: 'My Drive (Own)' },
          ...orgUsers.map((u) => ({ id: Number(u.UserUID), name: String(u.FullName || '').trim() })).filter((x) => x.id > 0 && x.name),
        ]}
        selectedName={effectiveViewUID ? activeUserName : 'My Drive (Own)'}
        loading={false}
        onSelect={(it) => {
          setViewUserUID(it.id);
          setParentUID(0);
          setQuery('');
        }}
        onClose={() => setUserPickerOpen(false)}
      />

      {/* ── Full-Screen Image Preview ── */}
      <Modal visible={!!previewItem} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPreviewItem(null)}>
        <View style={st.previewBg}>
          <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
            <View style={st.previewHead}>
              <T style={st.previewTitle} numberOfLines={1}>{previewItem?.name}</T>
              <Pressable onPress={() => setPreviewItem(null)} style={st.previewClose} hitSlop={8}>
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 14 }}>
              {previewItem?.url && (
                <Image source={{ uri: previewItem.url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
              )}
            </View>
            {previewItem && (
              <View style={st.previewFoot}>
                <Pressable onPress={() => Linking.openURL(previewItem.url!).catch(() => {})} style={st.previewBtn}>
                  <Ionicons name="download-outline" size={18} color="#FFFFFF" />
                  <T style={st.previewBtnTxt}>Download</T>
                </Pressable>
                <Pressable onPress={() => confirmDelete(previewItem)} style={[st.previewBtn, { backgroundColor: lux.red }]}>
                  <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
                  <T style={st.previewBtnTxt}>Delete</T>
                </Pressable>
              </View>
            )}
          </SafeAreaView>
        </View>
      </Modal>

      <ProcessingOverlay visible={!!busyMsg} message={busyMsg || 'Working…'} />
    </View>
  );
}

function ActionRow({
  icon, bg, fg, label, sub, onPress,
}: {
  icon: string; bg: string; fg: string; label: string; sub?: string; onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.actRow, pressed && { opacity: 0.8 }]}>
      <View style={[st.actIcon, { backgroundColor: bg }]}>
        <Ionicons name={icon as never} size={18} color={fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={st.actLbl}>{label}</T>
        {!!sub && <T style={st.actSub} numberOfLines={1}>{sub}</T>}
      </View>
      <Ionicons name="chevron-forward" size={16} color={lux.inkFaint} />
    </Pressable>
  );
}

const st = StyleSheet.create({
  userSwitch: {
    flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  userSwitchTxt: { flex: 1, fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep },

  quotaCard: {
    backgroundColor: lux.white, borderRadius: 15, padding: 12, marginTop: 10,
    borderWidth: 1, borderColor: lux.line, gap: 6, ...luxShadow,
  },
  quotaTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quotaLbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.8, color: lux.inkMuted },
  quotaPct: { fontFamily: font.bold, fontSize: 12 },
  track: { height: 6, borderRadius: 3, backgroundColor: '#EDF1EE', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  quotaFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  quotaSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },

  crumbRow: { gap: 5, alignItems: 'center', paddingRight: 10 },
  crumbPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 99,
    backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line, maxWidth: 150,
  },
  crumbPillOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  crumbTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  crumbTxtOn: { color: '#FFFFFF' },

  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  searchBox: {
    flex: 1, height: 42, borderRadius: 12, backgroundColor: lux.white,
    borderWidth: 1, borderColor: lux.line, flexDirection: 'row', alignItems: 'center',
    gap: 8, paddingHorizontal: 11,
  },
  searchInput: { flex: 1, fontFamily: font.med, fontSize: 13, color: lux.ink, padding: 0, height: '100%' },
  viewBtn: {
    width: 42, height: 42, borderRadius: 12, backgroundColor: lux.white,
    borderWidth: 1, borderColor: lux.line, alignItems: 'center', justifyContent: 'center',
  },

  card: {
    flexDirection: 'row', alignItems: 'center', gap: 11,
    backgroundColor: lux.white, borderRadius: 15, padding: 11,
    borderWidth: 1, borderColor: lux.line, ...luxShadow,
  },
  iconBox: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 42, height: 42, borderRadius: 12, backgroundColor: '#EDF1EE' },
  name: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  meta: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },
  moreBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },

  gridCell: { width: '50%', padding: 4 },
  gridCard: {
    backgroundColor: lux.white, borderRadius: 16, padding: 11, gap: 6,
    borderWidth: 1, borderColor: lux.line, position: 'relative', ...luxShadow,
  },
  gridMore: {
    position: 'absolute', top: 8, right: 6, zIndex: 2,
    width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.85)',
  },
  gridImg: { width: '100%', height: 96, borderRadius: 11, backgroundColor: '#EDF1EE' },
  gridIconBox: { width: '100%', height: 96, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  gridName: { fontFamily: font.bold, fontSize: 12.5, color: lux.ink },
  gridMeta: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(15, 23, 19, 0.45)', justifyContent: 'flex-end' },
  actionSheet: {
    backgroundColor: lux.white, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 16, paddingTop: 18, paddingBottom: 14, gap: 6,
  },
  sheetTitle: { fontFamily: font.serif, fontSize: 22, color: lux.ink, marginBottom: 6, paddingHorizontal: 4 },
  actRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12,
  },
  actIcon: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  actLbl: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  actSub: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },

  moveRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: 11,
    backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  moveTxt: { fontFamily: font.semi, fontSize: 13, color: lux.ink },

  previewBg: { flex: 1, backgroundColor: 'rgba(9, 15, 12, 0.96)' },
  previewHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  previewTitle: { flex: 1, fontFamily: font.bold, fontSize: 14, color: '#FFFFFF' },
  previewClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  previewFoot: { flexDirection: 'row', gap: 10, padding: 16 },
  previewBtn: {
    flex: 1, height: 46, borderRadius: 13, backgroundColor: lux.emerald,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
  },
  previewBtnTxt: { fontFamily: font.bold, fontSize: 13.5, color: '#FFFFFF' },
});
