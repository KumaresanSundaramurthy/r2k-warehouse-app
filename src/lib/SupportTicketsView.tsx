/**
 * Support Tickets tab inside Help & Support (`/modules/settings/help`).
 *
 * Connected to the dedicated `Support` DB contract (`api/support/*`).
 * Includes:
 * - Status StatsRibbon (All | Open | InProgress | Resolved | Closed)
 * - Search bar & pull-to-refresh list with unread dot, priority & status pills
 * - Graceful "API not connected yet" banner when backend isn't deployed
 * - `+ Raise Ticket` form sheet (module picker, category, priority, subject,
 *   description, up to 5 attachments @ 5 MB each, auto DiagnosticsJson)
 * - Ticket DetailSheet with chat-style reply thread, inline image lightbox &
 *   in-app PDF viewer, reply composer with attachments, Close/Reopen, and
 *   1–5 star CSAT rating card once Resolved/Closed.
 */
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Image, Linking, Modal, Platform, RefreshControl, StyleSheet,
} from 'react-native';

import {
  ApiError,
  type LocalUploadFile,
  type Session,
  type SupportAttachment,
  type SupportMessage,
  type SupportStats,
  type SupportTicket,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
  createSupportTicket,
  getSupportTicketDetail,
  getSupportTickets,
  rateSupportTicket,
  replySupportTicket,
  updateSupportTicketStatus,
  supportFileType,
} from '@/lib/api';
import { font, lux, luxShadow } from '@/lib/appTheme';
import { BrandLoader, ProcessingOverlay } from '@/lib/BrandLoader';
import { DetailInfoRow, DetailSection, DetailSheet } from '@/lib/DetailSheet';
import { HELP_GUIDES } from '@/lib/helpCatalog';
import { FormField, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { ModuleEmptyState, SearchFilterRow, StatsRibbon, type StatsRibbonItem } from '@/lib/ModuleUI';
import { LocationPickerSheet, type LocationOption } from '@/lib/PartyFormPickers';
import { isPdfUrl, usePdfViewer } from '@/lib/PdfViewerModal';
import { RowAvatar } from '@/lib/RowAvatar';
import { T } from '@/lib/T';
import { Ionicons, Pressable, SafeAreaView, ScrollView, TextInput, View } from '@/lib/ThemeUI';
import { useToast } from '@/lib/Toast';

type StatusFilter = 'All' | 'Open' | 'InProgress' | 'WaitingOnUser' | 'Resolved' | 'Closed';

const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const REOPEN_DAYS = 14;

const CATEGORIES: Array<{ key: SupportTicketCategory; label: string; icon: string }> = [
  { key: 'Bug', label: 'Bug', icon: 'bug-outline' },
  { key: 'Question', label: 'Question', icon: 'help-circle-outline' },
  { key: 'Billing', label: 'Billing', icon: 'card-outline' },
  { key: 'DataSync', label: 'Data Sync', icon: 'sync-outline' },
  { key: 'Printing', label: 'Printing', icon: 'print-outline' },
  { key: 'Access', label: 'Access', icon: 'lock-closed-outline' },
  { key: 'Feature', label: 'Feature', icon: 'sparkles-outline' },
  { key: 'Other', label: 'Other', icon: 'ellipsis-horizontal-circle-outline' },
];

const PRIORITIES: Array<{ key: SupportTicketPriority; label: string; bg: string; fg: string; dot: string }> = [
  { key: 'Low', label: 'Low', bg: lux.slateTint, fg: lux.slate, dot: '#64748B' },
  { key: 'Medium', label: 'Medium', bg: lux.tealTint, fg: lux.teal, dot: lux.teal },
  { key: 'High', label: 'High', bg: lux.amberTint, fg: lux.amber, dot: '#D97706' },
  { key: 'Urgent', label: 'Urgent', bg: lux.redTint, fg: lux.red, dot: lux.red },
];

const STATUS_META: Record<SupportTicketStatus, { label: string; bg: string; fg: string; dot: string }> = {
  Open: { label: 'Open', bg: lux.slateTint, fg: lux.slate, dot: lux.slate },
  InProgress: { label: 'In Progress', bg: lux.tealTint, fg: lux.teal, dot: lux.teal },
  WaitingOnUser: { label: 'Reply Needed', bg: lux.amberTint, fg: lux.amber, dot: '#D97706' },
  Resolved: { label: 'Resolved', bg: lux.sageTint, fg: lux.emeraldDeep, dot: lux.emerald },
  Closed: { label: 'Closed', bg: '#EEF1EF', fg: lux.inkMuted, dot: '#94A3B8' },
};

const PRIORITY_META = Object.fromEntries(PRIORITIES.map((p) => [p.key, p])) as Record<
  SupportTicketPriority,
  (typeof PRIORITIES)[number]
>;

const MODULE_OPTIONS: LocationOption[] = [
  { id: 0, name: 'General / Other', iso2: 'general' },
  ...HELP_GUIDES.map((g, idx) => ({ id: idx + 1, name: g.title, iso2: g.key })),
];

const moduleTitleFor = (key?: string): string => {
  if (!key || key === 'general') return 'General';
  return HELP_GUIDES.find((g) => g.key === key)?.title ?? key;
};

const fmtSize = (bytes: number) => {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const fmtDate = (raw?: string | null) => {
  if (!raw) return '—';
  const d = new Date(`${raw.replace(' ', 'T')}+05:30`);
  if (Number.isNaN(d.getTime())) return raw;
  const now = Date.now();
  const diffMin = Math.floor((now - d.getTime()) / 60000);
  if (diffMin >= 0 && diffMin < 1) return 'Just now';
  if (diffMin >= 1 && diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr >= 1 && diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const reopenExpired = (t: SupportTicket) =>
  t.Status === 'Closed' && !!t.ClosedOn
  && Date.now() - new Date(`${t.ClosedOn.replace(' ', 'T')}+05:30`).getTime() > REOPEN_DAYS * 86400000;

const isImageFile = (name?: string, mime?: string, url?: string) => {
  const m = String(mime ?? '').toLowerCase();
  if (m.startsWith('image/')) return true;
  const s = `${name ?? ''} ${url ?? ''}`.split('?')[0].toLowerCase();
  return /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(s);
};

export function SupportTicketsView({
  session,
  createTick,
  onEmailSupport,
}: {
  session: Session | null;
  createTick: number;
  onEmailSupport: (subject?: string) => void;
}) {
  const toast = useToast();
  const pdfViewer = usePdfViewer();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [query, setQuery] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [rows, setRows] = useState<SupportTicket[]>([]);
  const [stats, setStats] = useState<SupportStats>({
    All: 0, Open: 0, InProgress: 0, WaitingOnUser: 0, Resolved: 0, Closed: 0, Unread: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [apiMissing, setApiMissing] = useState(false);
  const [busyMsg, setBusyMsg] = useState('');

  /* Create ticket form */
  const [createOpen, setCreateOpen] = useState(false);
  const [modulePickerOpen, setModulePickerOpen] = useState(false);
  const [formModuleKey, setFormModuleKey] = useState('general');
  const [formCategory, setFormCategory] = useState<SupportTicketCategory>('Question');
  const [formPriority, setFormPriority] = useState<SupportTicketPriority>('Medium');
  const [formSubject, setFormSubject] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formFiles, setFormFiles] = useState<LocalUploadFile[]>([]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const lastCreateTick = useRef(createTick);
  /* Same id on a retry, so one form never makes two tickets */
  const requestId = useRef('');
  const [parentUID, setParentUID] = useState<number | null>(null);

  /* Ticket detail overlay */
  const [selectedUID, setSelectedUID] = useState<number | null>(null);
  const [detailTicket, setDetailTicket] = useState<SupportTicket | null>(null);
  const [detailAttachments, setDetailAttachments] = useState<SupportAttachment[]>([]);
  const [detailMessages, setDetailMessages] = useState<SupportMessage[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  /* Reply composer */
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState<LocalUploadFile[]>([]);
  const [sendingReply, setSendingReply] = useState(false);

  /* CSAT Rating */
  const [ratingVal, setRatingVal] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);

  /* Image preview lightbox */
  const [previewImg, setPreviewImg] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(query.trim()), 280);
    return () => clearTimeout(t);
  }, [query]);

  const resetForm = useCallback(() => {
    setFormModuleKey('general');
    setFormCategory('Question');
    setFormPriority('Medium');
    setFormSubject('');
    setFormDesc('');
    setFormFiles([]);
    setFormError('');
    setParentUID(null);
    requestId.current = '';
  }, []);

  useEffect(() => {
    if (createTick !== lastCreateTick.current) {
      lastCreateTick.current = createTick;
      resetForm();
      setCreateOpen(true);
    }
  }, [createTick, resetForm]);

  const loadList = useCallback(async (opts?: { isRefresh?: boolean }) => {
    if (!session) return;
    if (opts?.isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');
    setApiMissing(false);
    try {
      const res = await getSupportTickets(session, {
        status: statusFilter,
        search: debouncedQ || undefined,
        pageNo: 1,
        rowLimit: 50,
      });
      setRows(res.rows);
      setStats(res.stats);
    } catch (e: any) {
      const msg = e instanceof ApiError ? e.message : 'Unable to load support tickets.';
      const missing = e instanceof ApiError && (e.status === 404 || e.status === 501);
      setApiMissing(missing);
      setError(msg);
      setRows([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [session, statusFilter, debouncedQ]);

  useEffect(() => { loadList(); }, [loadList]);

  const openTicket = useCallback(async (ticketUID: number) => {
    if (!session) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setSelectedUID(ticketUID);
    setDetailLoading(true);
    setDetailError('');
    setReplyText('');
    setReplyFiles([]);
    setRatingVal(0);
    setRatingComment('');
    try {
      const res = await getSupportTicketDetail(session, ticketUID);
      setDetailTicket(res.ticket);
      setDetailAttachments(res.attachments);
      setDetailMessages(res.messages);
      setRatingVal(res.ticket.SatisfactionRating || 0);
      setRatingComment(res.ticket.SatisfactionComment || '');
      /* Clear unread dot locally in the list */
      setRows((prev) => prev.map((r) => (r.TicketUID === ticketUID ? { ...r, UnreadByUser: 0 } : r)));
    } catch (e: any) {
      setDetailError(e instanceof ApiError ? e.message : 'Could not load ticket details.');
    } finally {
      setDetailLoading(false);
    }
  }, [session]);

  const closeDetail = useCallback(() => {
    setSelectedUID(null);
    setDetailTicket(null);
    setDetailAttachments([]);
    setDetailMessages([]);
    setDetailError('');
  }, []);

  /* Attachment helpers (shared by create form & reply composer) */
  const appendValidatedFiles = (
    current: LocalUploadFile[],
    incoming: LocalUploadFile[],
    setter: (next: LocalUploadFile[]) => void,
  ) => {
    const allowedSlots = MAX_FILES - current.length;
    if (allowedSlots <= 0) {
      toast.warning(`Maximum ${MAX_FILES} attachments allowed.`);
      return;
    }
    const accepted: LocalUploadFile[] = [];
    for (const f of incoming) {
      if (f.size && f.size > MAX_FILE_BYTES) {
        toast.warning(`${f.name} exceeds 5 MB limit.`);
        continue;
      }
      if (!supportFileType(f)) {
        toast.warning(`${f.name}: only images, PDF, TXT, CSV or XLSX files are allowed.`);
        continue;
      }
      accepted.push(f);
      if (accepted.length >= allowedSlots) break;
    }
    if (accepted.length > 0) setter([...current, ...accepted]);
  };

  const pickAttachmentMenu = (current: LocalUploadFile[], setter: (next: LocalUploadFile[]) => void) => {
    if (current.length >= MAX_FILES) {
      toast.warning(`Maximum ${MAX_FILES} attachments allowed.`);
      return;
    }
    Alert.alert('Add Attachment', 'Choose a file source (max 5 MB each)', [
      {
        text: 'Photo Gallery',
        onPress: async () => {
          const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
          if (!perm.granted) { Alert.alert('Permission needed', 'Allow photo library access.'); return; }
          const res = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            allowsMultipleSelection: true,
            quality: 0.85,
          });
          if (res.canceled || !res.assets?.length) return;
          appendValidatedFiles(
            current,
            res.assets.map((a, idx) => ({
              uri: a.uri,
              name: a.fileName || `screenshot_${Date.now()}_${idx}.jpg`,
              mime: a.mimeType || 'image/jpeg',
              size: a.fileSize || 0,
            })),
            setter,
          );
        },
      },
      {
        text: 'Take Photo',
        onPress: async () => {
          const perm = await ImagePicker.requestCameraPermissionsAsync();
          if (!perm.granted) { Alert.alert('Permission needed', 'Allow camera access.'); return; }
          const res = await ImagePicker.launchCameraAsync({ quality: 0.85 });
          if (res.canceled || !res.assets?.length) return;
          const a = res.assets[0];
          appendValidatedFiles(
            current,
            [{ uri: a.uri, name: a.fileName || `photo_${Date.now()}.jpg`, mime: a.mimeType || 'image/jpeg', size: a.fileSize || 0 }],
            setter,
          );
        },
      },
      {
        text: 'Files / PDF',
        onPress: async () => {
          try {
            const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
            if (res.canceled || !res.assets?.length) return;
            appendValidatedFiles(
              current,
              res.assets.map((a) => ({
                uri: a.uri,
                name: a.name || `file_${Date.now()}`,
                mime: a.mimeType || 'application/octet-stream',
                size: a.size || 0,
              })),
              setter,
            );
          } catch {
            toast.error('Could not pick file.');
          }
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const openAttachment = (att: SupportAttachment) => {
    if (!att.Url) return;
    if (isPdfUrl(att.Url, att.FileType, att.FileName)) {
      pdfViewer.open({ url: att.Url, title: att.FileName || 'Attachment' });
      return;
    }
    if (isImageFile(att.FileName, att.FileType, att.Url)) {
      setPreviewImg({ url: att.Url, name: att.FileName });
      return;
    }
    Linking.openURL(att.Url).catch(() => toast.error('Could not open attachment.'));
  };

  /* Create ticket submit */
  const handleCreate = async () => {
    if (!session) return;
    const subj = formSubject.trim();
    const desc = formDesc.trim();
    if (subj.length < 3) {
      setFormError('Please enter a subject (at least 3 characters).');
      return;
    }
    if (desc.length < 5) {
      setFormError('Please describe the issue (at least 5 characters).');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const diagnostics = JSON.stringify({
        platform: Platform.OS,
        osVersion: String(Platform.Version),
        appVersion: '1.0.0',
        org: session.Org.OrgName,
        branch: session.Org.BranchName,
        role: session.User.RoleName,
        user: session.User.UserName,
      });
      requestId.current ||= `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await createSupportTicket(
        session,
        {
          ClientRequestId: requestId.current,
          ...(parentUID ? { ParentTicketUID: parentUID } : {}),
          ModuleKey: formModuleKey,
          Category: formCategory,
          Priority: formPriority,
          Subject: subj,
          Description: desc,
          DiagnosticsJson: diagnostics,
        },
        formFiles,
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setCreateOpen(false);
      resetForm();
      toast.success(res.Ticket?.TicketNumber ? `Ticket ${res.Ticket.TicketNumber} created.` : 'Support ticket created.');
      loadList();
    } catch (e: any) {
      setFormError(e instanceof ApiError ? e.message : 'Failed to create ticket. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  /* Reply submit */
  const handleSendReply = async () => {
    if (!session || !detailTicket) return;
    const msg = replyText.trim();
    if (!msg && replyFiles.length === 0) return;
    setSendingReply(true);
    try {
      await replySupportTicket(session, detailTicket.TicketUID, msg || 'Sent attachment(s).', replyFiles);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setReplyText('');
      setReplyFiles([]);
      await openTicket(detailTicket.TicketUID);
      loadList({ isRefresh: true });
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Could not send reply.');
      if (e instanceof ApiError && e.data.redirectTicketUID) await openTicket(Number(e.data.redirectTicketUID));
      else if (e instanceof ApiError && e.data.followUpTicketUID) await openTicket(detailTicket.TicketUID);
    } finally {
      setSendingReply(false);
    }
  };

  /* Close / Reopen */
  const handleStatusChange = async (next: SupportTicketStatus) => {
    if (!session || !detailTicket) return;
    const isClosing = next === 'Closed';
    Alert.alert(
      isClosing ? 'Close Ticket?' : 'Reopen Ticket?',
      isClosing
        ? `Mark ${detailTicket.TicketNumber} as closed? You can reopen it within ${REOPEN_DAYS} days.`
        : `Reopen ${detailTicket.TicketNumber} so our team can assist further?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isClosing ? 'Close' : 'Reopen',
          style: isClosing ? 'destructive' : 'default',
          onPress: async () => {
            setBusyMsg(isClosing ? 'Closing ticket…' : 'Reopening ticket…');
            try {
              await updateSupportTicketStatus(session, detailTicket.TicketUID, next);
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
              toast.success(isClosing ? 'Ticket closed.' : 'Ticket reopened.');
              await openTicket(detailTicket.TicketUID);
              loadList({ isRefresh: true });
            } catch (e: any) {
              toast.error(e instanceof ApiError ? e.message : 'Could not update status.');
            } finally {
              setBusyMsg('');
            }
          },
        },
      ],
    );
  };

  const startFollowUp = (from: SupportTicket) => {
    resetForm();
    setParentUID(from.TicketUID);
    setFormModuleKey(from.ModuleKey || 'general');
    setFormCategory(from.Category);
    setFormPriority(from.Priority);
    setFormSubject(`Follow-up: ${from.Subject}`.slice(0, 140));
    closeDetail();
    // Let the detail sheet finish closing before the form opens
    setTimeout(() => setCreateOpen(true), 350);
  };

  /* CSAT Rating submit */
  const handleRate = async () => {
    if (!session || !detailTicket || ratingVal < 1) return;
    setSubmittingRating(true);
    try {
      await rateSupportTicket(session, detailTicket.TicketUID, ratingVal, ratingComment.trim() || undefined);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success('Thank you for your feedback!');
      await openTicket(detailTicket.TicketUID);
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Could not submit rating.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const ribbonItems: StatsRibbonItem<StatusFilter>[] = useMemo(() => [
    {
      key: 'All',
      label: 'All',
      dot: lux.inkSoft,
      value: String(stats.All ?? 0),
      sub: stats.Unread > 0 ? `${stats.Unread} unread` : 'Total',
    },
    {
      key: 'Open',
      label: 'Open',
      dot: lux.slate,
      value: String(stats.Open ?? 0),
      sub: 'New',
    },
    {
      key: 'InProgress',
      label: 'Active',
      dot: lux.teal,
      value: String(stats.InProgress ?? 0),
      sub: 'Working',
    },
    {
      key: 'WaitingOnUser',
      label: 'Waiting',
      dot: '#D97706',
      value: String(stats.WaitingOnUser ?? 0),
      sub: 'Your reply',
    },
    {
      key: 'Resolved',
      label: 'Resolved',
      dot: lux.emerald,
      value: String(stats.Resolved ?? 0),
      sub: 'Done',
    },
    {
      key: 'Closed',
      label: 'Closed',
      dot: '#94A3B8',
      value: String(stats.Closed ?? 0),
      sub: 'Archived',
    },
  ], [stats]);

  const activeModuleTitle = useMemo(
    () => MODULE_OPTIONS.find((m) => m.iso2 === formModuleKey)?.name ?? 'General / Other',
    [formModuleKey],
  );

  const visibleMessages = useMemo(
    () => detailMessages.filter((m) => !m.IsInternalNote),
    [detailMessages],
  );

  const myUID = session?.User.UserUID;
  const mergedUID = detailTicket?.MergedIntoTicketUID ?? null;
  const expired = !!detailTicket && reopenExpired(detailTicket);
  const isDone = detailTicket?.Status === 'Resolved' || detailTicket?.Status === 'Closed';
  // Only the person who raised it can rate
  const canRate = !!detailTicket && isDone && (!!detailTicket.SatisfactionRating || detailTicket.CreatedByUserUID === myUID);
  const isClosed = detailTicket?.Status === 'Closed';
  const canClose = detailTicket && !mergedUID && !isClosed;
  const canReopen = detailTicket && !mergedUID && isDone && !expired;

  return (
    <View style={{ flex: 1 }}>
      {/* Status Ribbon + Search */}
      <View style={st.topPad}>
        <StatsRibbon
          items={ribbonItems}
          activeKey={statusFilter}
          loaded={!loading || rows.length > 0}
          onSelect={(k) => {
            Haptics.selectionAsync().catch(() => {});
            setStatusFilter(k);
          }}
          marginTop={0}
        />
        <View style={{ marginTop: 10 }}>
          <SearchFilterRow
            value={query}
            onChangeText={setQuery}
            placeholder="Search ticket #, subject, module…"
            accessibilityLabel="Search support tickets"
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={st.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadList({ isRefresh: true })}
            colors={[lux.emerald]}
            tintColor={lux.emerald}
          />
        }
      >
        {loading ? (
          <View style={st.centerBox}>
            <BrandLoader message="Loading your tickets…" size={44} />
          </View>
        ) : error ? (
          <View style={st.fallbackCard}>
            <View style={st.fallbackIcon}>
              <Ionicons name={apiMissing ? 'construct-outline' : 'cloud-offline-outline'} size={24} color={lux.amber} />
            </View>
            <T style={st.fallbackTitle}>
              {apiMissing ? 'Ticket API Not Connected Yet' : 'Could Not Load Tickets'}
            </T>
            <T style={st.fallbackSub}>
              {apiMissing
                ? 'The mobile ticket UI is ready and wired to api/support/*. Once the Support database and NestJS endpoints are deployed, your tickets will appear here automatically.'
                : error}
            </T>
            <View style={st.fallbackBtns}>
              <Pressable onPress={() => loadList()} style={st.fallbackPriBtn}>
                <Ionicons name="refresh" size={15} color="#FFFFFF" />
                <T style={st.fallbackPriTxt}>Retry</T>
              </Pressable>
              <Pressable onPress={() => onEmailSupport('R2K One Support Ticket')} style={st.fallbackSecBtn}>
                <Ionicons name="mail-outline" size={15} color={lux.emeraldDeep} />
                <T style={st.fallbackSecTxt}>Email Support</T>
              </Pressable>
            </View>
          </View>
        ) : rows.length === 0 ? (
          <ModuleEmptyState
            icon="ticket-outline"
            title={statusFilter === 'All' && !debouncedQ ? 'No tickets yet' : 'No matching tickets'}
            subtitle={
              statusFilter === 'All' && !debouncedQ
                ? 'Need help with billing, GST, stock, or a bug? Raise a ticket and track every reply here.'
                : 'Try clearing your search or switching the status tab above.'
            }
            actionLabel={statusFilter === 'All' && !debouncedQ ? 'Raise a Ticket' : 'Clear Filter'}
            onAction={() => {
              if (statusFilter === 'All' && !debouncedQ) {
                resetForm();
                setCreateOpen(true);
              } else {
                setStatusFilter('All');
                setQuery('');
              }
            }}
          />
        ) : (
          <View style={{ gap: 10 }}>
            {rows.map((item) => {
              const sm = STATUS_META[item.Status] ?? STATUS_META.Open;
              const pm = PRIORITY_META[item.Priority] ?? PRIORITY_META.Medium;
              const mine = item.CreatedByUserUID === myUID;
              const unread = mine && Number(item.UnreadByUser) === 1;
              return (
                <Pressable
                  key={item.TicketUID}
                  onPress={() => openTicket(item.TicketUID)}
                  style={({ pressed }) => [st.card, unread && st.cardUnread, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Ticket ${item.TicketNumber}: ${item.Subject}`}
                >
                  <View style={st.cardTop}>
                    <View style={st.numRow}>
                      {unread && <View style={st.unreadDot} />}
                      <T style={st.ticketNum}>{item.TicketNumber}</T>
                      <View style={[st.priPill, { backgroundColor: pm.bg }]}>
                        <View style={[st.miniDot, { backgroundColor: pm.dot }]} />
                        <T style={[st.priTxt, { color: pm.fg }]}>{pm.label}</T>
                      </View>
                    </View>
                    <View style={[st.statusPill, { backgroundColor: sm.bg }]}>
                      <View style={[st.miniDot, { backgroundColor: sm.dot }]} />
                      <T style={[st.statusTxt, { color: sm.fg }]}>{sm.label}</T>
                    </View>
                  </View>

                  <View style={st.subjectRow}>
                    <RowAvatar images={item.Images ?? []} name={item.Subject} />
                    <T style={[st.cardSubject, st.subjectText]} numberOfLines={2}>{item.Subject}</T>
                  </View>

                  <View style={st.cardMeta}>
                    <View style={st.metaChip}>
                      <Ionicons name="layers-outline" size={12} color={lux.inkMuted} />
                      <T style={st.metaTxt} numberOfLines={1}>
                        {moduleTitleFor(item.ModuleKey)}{!mine && item.CreatedByName ? ` · ${item.CreatedByName}` : ''}
                      </T>
                    </View>
                    <View style={st.metaRight}>
                      {Number(item.ReplyCount ?? 0) > 0 && (
                        <View style={st.metaChip}>
                          <Ionicons name="chatbubble-ellipses-outline" size={12} color={lux.emerald} />
                          <T style={[st.metaTxt, { color: lux.emeraldDeep }]}>{item.ReplyCount}</T>
                        </View>
                      )}
                      <T style={st.metaDate}>{fmtDate(item.LastReplyOn || item.CreatedOn)}</T>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* ── Raise New Ticket Sheet ── */}
      <MasterFormSheet
        visible={createOpen}
        title="Raise Support Ticket"
        subtitle="We’ll respond inside this thread"
        icon="ticket-outline"
        saving={saving}
        saveLabel="Submit Ticket"
        error={formError}
        onClose={() => { if (!saving) setCreateOpen(false); }}
        onSave={handleCreate}
      >
        <FormSectionCard
          title="Issue Classification"
          subtitle="Helps route your ticket to the right specialist"
          icon="albums-outline"
        >
          <View style={{ gap: 5 }}>
            <T style={st.fieldLbl}>MODULE</T>
            <Pressable onPress={() => setModulePickerOpen(true)} style={st.pickerBtn}>
              <Ionicons name="layers-outline" size={16} color={lux.emerald} />
              <T style={st.pickerTxt} numberOfLines={1}>{activeModuleTitle}</T>
              <Ionicons name="chevron-down" size={16} color={lux.inkMuted} />
            </Pressable>
          </View>

          <View style={{ gap: 6 }}>
            <T style={st.fieldLbl}>CATEGORY</T>
            <View style={st.chipWrap}>
              {CATEGORIES.map((c) => {
                const on = formCategory === c.key;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => setFormCategory(c.key)}
                    style={[st.chip, on && st.chipOn]}
                  >
                    <Ionicons name={c.icon as never} size={13} color={on ? '#FFFFFF' : lux.inkSoft} />
                    <T style={[st.chipTxt, on && st.chipTxtOn]}>{c.label}</T>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: 6 }}>
            <T style={st.fieldLbl}>PRIORITY</T>
            <View style={st.priRow}>
              {PRIORITIES.map((p) => {
                const on = formPriority === p.key;
                return (
                  <Pressable
                    key={p.key}
                    onPress={() => setFormPriority(p.key)}
                    style={[
                      st.priChoice,
                      on && { backgroundColor: p.bg, borderColor: p.dot },
                    ]}
                  >
                    <View style={[st.miniDot, { backgroundColor: p.dot }]} />
                    <T style={[st.priChoiceTxt, on && { color: p.fg }]}>{p.label}</T>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </FormSectionCard>

        <FormSectionCard
          title="Describe the Problem"
          subtitle="Be specific so we can fix it faster"
          icon="create-outline"
          iconBg={lux.tealTint}
          iconColor={lux.teal}
        >
          <FormField
            label="SUBJECT"
            required
            value={formSubject}
            onChangeText={setFormSubject}
            placeholder="e.g. Thermal print misaligned on invoice"
            maxLength={140}
          />
          <FormField
            label="DESCRIPTION"
            required
            multiline
            value={formDesc}
            onChangeText={setFormDesc}
            placeholder="Steps to reproduce, invoice/record number, or what you expected to happen…"
            maxLength={2000}
          />
        </FormSectionCard>

        <FormSectionCard
          title="Screenshots & Files"
          subtitle={`${formFiles.length}/${MAX_FILES} attached · Max 5 MB each`}
          icon="attach-outline"
          iconBg={lux.amberTint}
          iconColor={lux.amber}
        >
          <Pressable
            onPress={() => pickAttachmentMenu(formFiles, setFormFiles)}
            style={st.attachBtn}
          >
            <Ionicons name="cloud-upload-outline" size={18} color={lux.emerald} />
            <T style={st.attachBtnTxt}>Add Screenshot, Photo, or PDF</T>
          </Pressable>

          {formFiles.length > 0 && (
            <View style={{ gap: 7 }}>
              {formFiles.map((f, idx) => (
                <View key={`${f.uri}-${idx}`} style={st.fileChip}>
                  <Ionicons
                    name={isPdfUrl(f.uri, f.mime, f.name) ? 'document-text-outline' : 'image-outline'}
                    size={16}
                    color={lux.emerald}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T style={st.fileName} numberOfLines={1}>{f.name}</T>
                    {!!f.size && <T style={st.fileSize}>{fmtSize(f.size)}</T>}
                  </View>
                  <Pressable
                    onPress={() => setFormFiles((prev) => prev.filter((_, i) => i !== idx))}
                    hitSlop={8}
                  >
                    <Ionicons name="close-circle" size={18} color={lux.red} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          <T style={st.diagHint}>
            Device platform, app version, org &amp; branch details are included automatically for faster debugging.
          </T>
        </FormSectionCard>
      </MasterFormSheet>

      <LocationPickerSheet
        visible={modulePickerOpen}
        title="Select Module"
        placeholder="Search ERP modules…"
        items={MODULE_OPTIONS}
        selectedName={activeModuleTitle}
        onSelect={(item) => setFormModuleKey(item.iso2 || 'general')}
        onClose={() => setModulePickerOpen(false)}
      />

      {/* ── Ticket Detail Overlay ── */}
      <DetailSheet
        visible={selectedUID !== null}
        title={detailTicket?.TicketNumber ?? 'Support Ticket'}
        subtitle={detailTicket ? moduleTitleFor(detailTicket.ModuleKey) : undefined}
        badgeText={detailTicket ? (STATUS_META[detailTicket.Status]?.label ?? detailTicket.Status) : undefined}
        badgeBg={detailTicket ? STATUS_META[detailTicket.Status]?.bg : lux.sageTint}
        badgeFg={detailTicket ? STATUS_META[detailTicket.Status]?.fg : lux.emeraldDeep}
        icon="ticket-outline"
        loading={detailLoading}
        error={detailError}
        onRetry={selectedUID ? () => openTicket(selectedUID) : undefined}
        onClose={closeDetail}
        footer={detailTicket ? (
          <View style={st.sheetFoot}>
            {!!mergedUID && (
              <Pressable onPress={() => openTicket(mergedUID)} style={st.footSecBtn}>
                <Ionicons name="git-merge-outline" size={16} color={lux.emeraldDeep} />
                <T style={st.footSecTxt}>Open Merged Ticket</T>
              </Pressable>
            )}
            {expired && !mergedUID && (
              <Pressable onPress={() => startFollowUp(detailTicket)} style={st.footSecBtn}>
                <Ionicons name="add-circle-outline" size={16} color={lux.emeraldDeep} />
                <T style={st.footSecTxt}>Create Follow-up Ticket</T>
              </Pressable>
            )}
            {canReopen && (
              <Pressable onPress={() => handleStatusChange('Open')} style={st.footSecBtn}>
                <Ionicons name="refresh-outline" size={16} color={lux.emeraldDeep} />
                <T style={st.footSecTxt}>Reopen</T>
              </Pressable>
            )}
            {canClose && (
              <Pressable onPress={() => handleStatusChange('Closed')} style={st.footCloseBtn}>
                <Ionicons name="checkmark-done-outline" size={16} color="#FFFFFF" />
                <T style={st.footCloseTxt}>Close Ticket</T>
              </Pressable>
            )}
          </View>
        ) : undefined}
      >
        {detailTicket && (
          <View style={{ gap: 12 }}>
            {/* Subject & Meta */}
            <DetailSection
              title="TICKET DETAILS"
              rightBadge={PRIORITY_META[detailTicket.Priority]?.label ?? detailTicket.Priority}
            >
              <T style={st.detailSubject}>{detailTicket.Subject}</T>
              <DetailInfoRow label="Category" value={detailTicket.Category} divided />
              <DetailInfoRow label="Created" value={fmtDate(detailTicket.CreatedOn)} divided />
              {!!detailTicket.AssignedToName && (
                <DetailInfoRow label="Assigned To" value={detailTicket.AssignedToName} divided />
              )}
              {!!detailTicket.ResolutionDueOn && detailTicket.Status !== 'Closed' && detailTicket.Status !== 'Resolved' && (
                <DetailInfoRow label="SLA Due" value={fmtDate(detailTicket.ResolutionDueOn)} divided />
              )}
            </DetailSection>

            {/* Initial Description & Attachments */}
            <DetailSection title="DESCRIPTION">
              <T style={st.descTxt}>{detailTicket.Description}</T>
              {detailAttachments.length > 0 && (
                <View style={st.attList}>
                  {detailAttachments.map((att) => (
                    <Pressable key={att.AttachUID} onPress={() => openAttachment(att)} style={st.attChip}>
                      <Ionicons
                        name={isPdfUrl(att.Url, att.FileType, att.FileName) ? 'document-text-outline' : 'image-outline'}
                        size={16}
                        color={lux.emerald}
                      />
                      <T style={st.attName} numberOfLines={1}>{att.FileName}</T>
                      <Ionicons name="open-outline" size={14} color={lux.inkMuted} />
                    </Pressable>
                  ))}
                </View>
              )}
            </DetailSection>

            {/* Conversation Thread */}
            <DetailSection title="CONVERSATION" rightBadge={String(visibleMessages.length)}>
              {visibleMessages.length === 0 ? (
                <T style={st.emptyThread}>No replies yet. Our support team will respond soon.</T>
              ) : (
                <View style={{ gap: 10 }}>
                  {visibleMessages.map((m) => {
                    if (m.SenderType === 'System') {
                      return (
                        <View key={m.MessageUID} style={st.sysPill}>
                          <T style={st.sysTxt}>{m.Message} · {fmtDate(m.CreatedOn)}</T>
                        </View>
                      );
                    }
                    const mine = m.SenderType === 'User' && m.SenderUserUID === myUID;
                    return (
                      <View key={m.MessageUID} style={[st.bubbleWrap, mine ? st.bubbleMineWrap : st.bubbleSuppWrap]}>
                        <View style={[st.bubble, mine ? st.bubbleMine : st.bubbleSupp]}>
                          <View style={st.bubbleHead}>
                            <T style={[st.bubbleAuthor, mine && { color: lux.emeraldDeep }]}>
                              {mine ? 'You' : (m.SenderName || 'R2K Support')}
                            </T>
                            <T style={st.bubbleTime}>{fmtDate(m.CreatedOn)}</T>
                          </View>
                          <T style={st.bubbleMsg}>{m.Message}</T>
                          {m.Attachments && m.Attachments.length > 0 && (
                            <View style={{ gap: 5, marginTop: 6 }}>
                              {m.Attachments.map((att) => (
                                <Pressable
                                  key={att.AttachUID}
                                  onPress={() => openAttachment(att)}
                                  style={st.msgAtt}
                                >
                                  <Ionicons
                                    name={isPdfUrl(att.Url, att.FileType, att.FileName) ? 'document-text-outline' : 'image-outline'}
                                    size={14}
                                    color={lux.emerald}
                                  />
                                  <T style={st.msgAttTxt} numberOfLines={1}>{att.FileName}</T>
                                </Pressable>
                              ))}
                            </View>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Reply Composer (enabled while not Closed) */}
              {!isClosed && !mergedUID && (
                <View style={st.composer}>
                  {replyFiles.length > 0 && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 8 }}>
                      {replyFiles.map((f, idx) => (
                        <View key={`${f.uri}-${idx}`} style={st.replyFilePill}>
                          <T style={st.replyFileTxt} numberOfLines={1}>{f.name}</T>
                          <Pressable onPress={() => setReplyFiles((p) => p.filter((_, i) => i !== idx))} hitSlop={6}>
                            <Ionicons name="close" size={13} color={lux.red} />
                          </Pressable>
                        </View>
                      ))}
                    </ScrollView>
                  )}
                  <View style={st.composerRow}>
                    <Pressable
                      onPress={() => pickAttachmentMenu(replyFiles, setReplyFiles)}
                      style={st.composerAttach}
                      accessibilityLabel="Attach file to reply"
                    >
                      <Ionicons name="attach-outline" size={20} color={lux.emerald} />
                    </Pressable>
                    <TextInput
                      value={replyText}
                      onChangeText={setReplyText}
                      placeholder="Write a reply…"
                      placeholderTextColor={lux.inkFaint}
                      multiline
                      style={st.composerInput}
                    />
                    <Pressable
                      onPress={handleSendReply}
                      disabled={sendingReply || (!replyText.trim() && replyFiles.length === 0)}
                      style={[
                        st.composerSend,
                        (!replyText.trim() && replyFiles.length === 0) && { opacity: 0.45 },
                      ]}
                      accessibilityLabel="Send reply"
                    >
                      {sendingReply ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <Ionicons name="send" size={16} color="#FFFFFF" />
                      )}
                    </Pressable>
                  </View>
                </View>
              )}
            </DetailSection>

            {/* CSAT 1–5 Star Rating Card */}
            {canRate && (
              <DetailSection title="RATE YOUR SUPPORT EXPERIENCE">
                {detailTicket.SatisfactionRating ? (
                  <View style={{ gap: 6 }}>
                    <View style={{ flexDirection: 'row', gap: 4 }}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Ionicons
                          key={star}
                          name={star <= (detailTicket.SatisfactionRating || 0) ? 'star' : 'star-outline'}
                          size={22}
                          color={lux.gold}
                        />
                      ))}
                    </View>
                    {!!detailTicket.SatisfactionComment && (
                      <T style={st.ratedComment}>“{detailTicket.SatisfactionComment}”</T>
                    )}
                    <T style={st.ratedNote}>Thank you for rating our support team.</T>
                  </View>
                ) : (
                  <View style={{ gap: 10 }}>
                    <View style={st.starRow}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Pressable key={star} onPress={() => setRatingVal(star)} hitSlop={6}>
                          <Ionicons
                            name={star <= ratingVal ? 'star' : 'star-outline'}
                            size={28}
                            color={star <= ratingVal ? '#D99B26' : lux.inkFaint}
                          />
                        </Pressable>
                      ))}
                    </View>
                    <TextInput
                      value={ratingComment}
                      onChangeText={setRatingComment}
                      placeholder="Optional feedback comment…"
                      placeholderTextColor={lux.inkFaint}
                      multiline
                      style={st.rateInput}
                    />
                    <Pressable
                      onPress={handleRate}
                      disabled={ratingVal < 1 || submittingRating}
                      style={[st.rateBtn, ratingVal < 1 && { opacity: 0.45 }]}
                    >
                      {submittingRating ? (
                        <ActivityIndicator size="small" color="#FFFFFF" />
                      ) : (
                        <T style={st.rateBtnTxt}>Submit Rating</T>
                      )}
                    </Pressable>
                  </View>
                )}
              </DetailSection>
            )}
          </View>
        )}
      </DetailSheet>

      {/* Full-screen Image Lightbox */}
      <Modal
        visible={!!previewImg}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewImg(null)}
      >
        <View style={st.lbOverlay}>
          <SafeAreaView edges={['top']} style={st.lbTop}>
            <T style={st.lbTitle} numberOfLines={1}>{previewImg?.name || 'Attachment'}</T>
            <Pressable onPress={() => setPreviewImg(null)} style={st.lbClose} hitSlop={8}>
              <Ionicons name="close" size={20} color="#FFFFFF" />
            </Pressable>
          </SafeAreaView>
          <View style={st.lbCenter}>
            {previewImg && (
              <Image source={{ uri: previewImg.url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
            )}
          </View>
        </View>
      </Modal>

      <ProcessingOverlay visible={!!busyMsg} message={busyMsg} />
    </View>
  );
}

const st = StyleSheet.create({
  topPad: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  scroll: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 120, gap: 10 },
  centerBox: { paddingVertical: 56, alignItems: 'center', justifyContent: 'center' },

  fallbackCard: {
    backgroundColor: lux.white, borderRadius: 18, padding: 20, borderWidth: 1, borderColor: lux.line,
    alignItems: 'center', gap: 10, marginTop: 10, ...luxShadow,
  },
  fallbackIcon: {
    width: 48, height: 48, borderRadius: 15, backgroundColor: lux.amberTint,
    alignItems: 'center', justifyContent: 'center',
  },
  fallbackTitle: { fontFamily: font.bold, fontSize: 15, color: lux.ink, textAlign: 'center' },
  fallbackSub: { fontFamily: font.med, fontSize: 12.5, lineHeight: 18, color: lux.inkMuted, textAlign: 'center' },
  fallbackBtns: { flexDirection: 'row', gap: 10, marginTop: 6 },
  fallbackPriBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 16,
    borderRadius: 11, backgroundColor: lux.emerald,
  },
  fallbackPriTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
  fallbackSecBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14,
    borderRadius: 11, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  fallbackSecTxt: { fontFamily: font.bold, fontSize: 13, color: lux.emeraldDeep },

  card: {
    backgroundColor: lux.white, borderRadius: 16, padding: 13, borderWidth: 1, borderColor: lux.line,
    gap: 8, ...luxShadow,
  },
  cardUnread: { borderColor: lux.emerald, borderLeftWidth: 3 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  numRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexShrink: 1 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: lux.emeraldBright },
  ticketNum: { fontFamily: font.bold, fontSize: 12, color: lux.emeraldDeep, letterSpacing: 0.3 },
  priPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 999 },
  priTxt: { fontFamily: font.bold, fontSize: 10 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusTxt: { fontFamily: font.bold, fontSize: 10.5 },
  miniDot: { width: 6, height: 6, borderRadius: 3 },
  subjectRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  subjectText: { flex: 1 },
  cardSubject: { fontFamily: font.bold, fontSize: 14, lineHeight: 19, color: lux.ink },
  cardMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  metaRight: { flexDirection: 'row', alignItems: 'center', gap: 10, flexShrink: 0 },
  metaTxt: { fontFamily: font.med, fontSize: 11.5, color: lux.inkMuted },
  metaDate: { fontFamily: font.med, fontSize: 11, color: lux.inkFaint },

  /* Form controls */
  fieldLbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  pickerBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 9, height: 44, paddingHorizontal: 12,
    borderRadius: 11, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  pickerTxt: { flex: 1, fontFamily: font.semi, fontSize: 13.5, color: lux.ink },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 34,
    borderRadius: 999, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DE',
  },
  chipOn: { backgroundColor: lux.emerald, borderColor: lux.emerald },
  chipTxt: { fontFamily: font.semi, fontSize: 12, color: lux.inkSoft },
  chipTxtOn: { color: '#FFFFFF' },
  priRow: { flexDirection: 'row', gap: 7 },
  priChoice: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    height: 36, borderRadius: 10, backgroundColor: '#F4F7F5', borderWidth: 1, borderColor: '#DCE5DE',
  },
  priChoiceTxt: { fontFamily: font.bold, fontSize: 11.5, color: lux.inkSoft },
  attachBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    height: 44, borderRadius: 11, backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  attachBtnTxt: { fontFamily: font.bold, fontSize: 13, color: lux.emeraldDeep },
  fileChip: {
    flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 10, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  fileName: { fontFamily: font.semi, fontSize: 12.5, color: lux.ink },
  fileSize: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted },
  diagHint: { fontFamily: font.med, fontSize: 11, lineHeight: 15, color: lux.inkFaint },

  /* Detail overlay */
  detailSubject: { fontFamily: font.bold, fontSize: 15, lineHeight: 21, color: lux.ink, marginBottom: 4 },
  descTxt: { fontFamily: font.med, fontSize: 13, lineHeight: 19, color: lux.inkSoft },
  attList: { gap: 7, marginTop: 8 },
  attChip: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 9, borderRadius: 10,
    backgroundColor: lux.canvas, borderWidth: 1, borderColor: lux.line,
  },
  attName: { flex: 1, fontFamily: font.semi, fontSize: 12, color: lux.ink },
  emptyThread: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted, fontStyle: 'italic' },
  sysPill: {
    alignSelf: 'center', paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999,
    backgroundColor: lux.surfaceSoft,
  },
  sysTxt: { fontFamily: font.med, fontSize: 10.5, color: lux.inkMuted, textAlign: 'center' },
  bubbleWrap: { width: '100%' },
  bubbleMineWrap: { alignItems: 'flex-end' },
  bubbleSuppWrap: { alignItems: 'flex-start' },
  bubble: { maxWidth: '88%', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1 },
  bubbleMine: { backgroundColor: lux.sageTint, borderColor: lux.sageLine },
  bubbleSupp: { backgroundColor: lux.canvas, borderColor: lux.line },
  bubbleHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 3 },
  bubbleAuthor: { fontFamily: font.bold, fontSize: 11, color: lux.ink },
  bubbleTime: { fontFamily: font.med, fontSize: 10, color: lux.inkFaint },
  bubbleMsg: { fontFamily: font.med, fontSize: 12.5, lineHeight: 18, color: lux.inkSoft },
  msgAtt: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 5,
    borderRadius: 8, backgroundColor: lux.white, borderWidth: 1, borderColor: lux.line,
  },
  msgAttTxt: { flex: 1, fontFamily: font.semi, fontSize: 11.5, color: lux.emeraldDeep },

  /* Reply composer */
  composer: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: lux.line },
  replyFilePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 170,
    paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine,
  },
  replyFileTxt: { fontFamily: font.semi, fontSize: 11, color: lux.emeraldDeep, maxWidth: 130 },
  composerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  composerAttach: {
    width: 40, height: 40, borderRadius: 11, backgroundColor: lux.sageTint,
    borderWidth: 1, borderColor: lux.sageLine, alignItems: 'center', justifyContent: 'center',
  },
  composerInput: {
    flex: 1, minHeight: 40, maxHeight: 100, borderRadius: 11,
    backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
    paddingHorizontal: 11, paddingVertical: 9, fontFamily: font.med, fontSize: 13, color: lux.ink,
  },
  composerSend: {
    width: 40, height: 40, borderRadius: 11, backgroundColor: lux.emerald,
    alignItems: 'center', justifyContent: 'center',
  },

  /* CSAT Rating */
  starRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rateInput: {
    minHeight: 56, borderRadius: 11, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
    paddingHorizontal: 11, paddingVertical: 8, fontFamily: font.med, fontSize: 12.5, color: lux.ink,
    textAlignVertical: 'top',
  },
  rateBtn: {
    height: 40, borderRadius: 11, backgroundColor: lux.emerald, alignItems: 'center', justifyContent: 'center',
  },
  rateBtnTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },
  ratedComment: { fontFamily: font.med, fontSize: 12.5, color: lux.inkSoft, fontStyle: 'italic' },
  ratedNote: { fontFamily: font.med, fontSize: 11, color: lux.inkMuted },

  /* DetailSheet footer (flex: 1 prevents collapse!) */
  sheetFoot: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  footSecBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 44, paddingHorizontal: 16, borderRadius: 12,
    backgroundColor: lux.sageTint, borderWidth: 1, borderColor: lux.sageLine, flexShrink: 0,
  },
  footSecTxt: { fontFamily: font.bold, fontSize: 13, color: lux.emeraldDeep },
  footCloseBtn: {
    flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    height: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: lux.emerald,
  },
  footCloseTxt: { fontFamily: font.bold, fontSize: 13, color: '#FFFFFF' },

  /* Lightbox */
  lbOverlay: { flex: 1, backgroundColor: 'rgba(9, 21, 16, 0.96)' },
  lbTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 12, gap: 10 },
  lbTitle: { flex: 1, fontFamily: font.bold, fontSize: 14, color: '#FFFFFF' },
  lbClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  lbCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 12 },
});
