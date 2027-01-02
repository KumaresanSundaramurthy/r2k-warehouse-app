/**
 * Modular CI3 Profile tab sections:
 * - `ProfileEmergencyTab` (CRUD + Set Primary + Call/Email)
 * - `ProfileDocumentsTab` (Upload with DocType, Open, Delete)
 * - `ProfileSignaturesTab` (Preview image/drawn, Upload, Set Default, Delete)
 * - `ProfileBankTab` (Bank & UPI details)
 * - `ProfileExpensesTab` (Expenses & Reimbursements + Receipts)
 * - `ProfileEduExpTab` (Education & Work Experience CRUD)
 */
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Linking, StyleSheet } from 'react-native';

import {
  ApiError, LocalUploadFile, Session,
  deleteProfileAttachment, deleteProfileEducation, deleteProfileEmergencyContact,
  deleteProfileExpense, deleteProfileExpenseAttachment, deleteProfileExperience,
  deleteProfileSignature, getProfileBankDetails, getProfileEduExp,
  getProfileEmergencyContacts, getProfileExpenseAttachments, getProfileExpenses,
  getProfileSignatures, saveProfileAttachment, saveProfileBankDetails,
  saveProfileEducation, saveProfileEmergencyContact, saveProfileExpense,
  saveProfileExperience, saveProfileSignature, setDefaultProfileSignature,
  setPrimaryProfileContact,
} from '@/lib/api';
import { fmtIndian, font, lux, luxShadow, toDecimalText } from '@/lib/appTheme';
import { BrandLoader } from '@/lib/BrandLoader';
import { FormField, FormRow, FormSectionCard, MasterFormSheet } from '@/lib/MasterFormSheet';
import { DobPickerSheet } from '@/lib/PartyFormPickers';
import { isPdfUrl, usePdfViewer } from '@/lib/PdfViewerModal';
import { T } from '@/lib/T';
import { useToast } from '@/lib/Toast';
import { Ionicons, KEEP_WHITE, Pressable, ScrollView, View } from '@/lib/ThemeUI';

const DOC_TYPES = ['ID Proof', 'Address Proof', 'PAN Card', 'Aadhaar', 'Resume', 'Offer Letter', 'Certificate', 'General'];
const ACCOUNT_TYPES = ['Savings', 'Current', 'Salary'];
const REIMB_TYPES = ['Travel', 'Medical', 'Food & Entertainment', 'Accommodation', 'Communication', 'Office Supplies', 'Others'];

function toUploadFile(asset: ImagePicker.ImagePickerAsset, prefix: string): LocalUploadFile {
  const mime = asset.mimeType || 'image/jpeg';
  const ext = mime.includes('png') ? 'png' : 'jpg';
  const name = asset.fileName || `${prefix}_${Date.now()}.${ext}`;
  return { uri: asset.uri, name, mime, size: asset.fileSize || 0 };
}

async function pickImageFromGallery(): Promise<ImagePicker.ImagePickerAsset | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    Alert.alert('Permission needed', 'Allow photo library access to upload images.');
    return null;
  }
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.85,
  });
  if (res.canceled || !res.assets?.length) return null;
  return res.assets[0];
}

function fmtSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/* ── Shared Empty & Action Helpers ── */
function EmptyCard({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={st.empty}>
      <Ionicons name={icon as never} size={26} color={lux.inkFaint} />
      <T style={st.emptyTxt}>{text}</T>
    </View>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.addBtn, pressed && { opacity: 0.85 }]}>
      <Ionicons name="add" size={16} color="#FFFFFF" />
      <T style={st.addBtnTxt}>{label}</T>
    </Pressable>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. EMERGENCY CONTACTS TAB
 * ═══════════════════════════════════════════════════════════════════════════ */
export function ProfileEmergencyTab({ session }: { session: Session }) {
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  const [uid, setUid] = useState(0);
  const [name, setName] = useState('');
  const [rel, setRel] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [addr1, setAddr1] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('India');
  const [isPrimary, setIsPrimary] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await getProfileEmergencyContacts(session)); }
    catch { setRows([]); }
    finally { setLoading(false); }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const openNew = () => {
    setUid(0); setName(''); setRel(''); setPhone(''); setEmail('');
    setAddr1(''); setCity(''); setState(''); setCountry('India'); setIsPrimary(rows.length === 0);
    setErr(''); setFormOpen(true);
  };

  const openEdit = (r: Record<string, any>) => {
    setUid(Number(r.EmgContactUID || 0));
    setName(String(r.Name ?? '')); setRel(String(r.Relationship ?? ''));
    setPhone(String(r.PhoneNumber ?? '')); setEmail(String(r.EmailAddress ?? ''));
    setAddr1(String(r.AddressLine1 ?? '')); setCity(String(r.City ?? ''));
    setState(String(r.State ?? '')); setCountry(String(r.Country ?? 'India'));
    setIsPrimary(Number(r.IsPrimary) === 1);
    setErr(''); setFormOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim() || !rel.trim() || !phone.trim()) {
      setErr('Name, relationship, and phone number are required.'); return;
    }
    setSaving(true); setErr('');
    try {
      const res = await saveProfileEmergencyContact(session, {
        EmgContactUID: uid, Name: name.trim(), Relationship: rel.trim(),
        PhoneNumber: phone.trim(), EmailAddress: email.trim(),
        AddressLine1: addr1.trim(), City: city.trim(), State: state.trim(), Country: country.trim(),
        IsPrimary: isPrimary ? 1 : 0,
      });
      if (Array.isArray(res.Contacts)) setRows(res.Contacts);
      else load();
      toast.success(uid > 0 ? 'Contact updated.' : 'Contact added.');
      setFormOpen(false);
    } catch (e: any) {
      setErr(e instanceof ApiError ? e.message : 'Could not save contact.');
    } finally { setSaving(false); }
  };

  const handleDelete = (id: number) => {
    Alert.alert('Delete contact', 'Remove this emergency contact?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            const res = await deleteProfileEmergencyContact(session, id);
            if (Array.isArray(res.Contacts)) setRows(res.Contacts);
            else load();
            toast.success('Contact deleted.');
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
        },
      },
    ]);
  };

  const handlePrimary = async (id: number) => {
    try {
      const res = await setPrimaryProfileContact(session, id);
      if (Array.isArray(res.Contacts)) setRows(res.Contacts);
      else load();
      toast.success('Primary contact updated.');
    } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Update failed.'); }
  };

  if (loading) return <View style={st.center}><BrandLoader message="Loading contacts…" size={42} /></View>;

  return (
    <View style={{ gap: 12 }}>
      <View style={st.tabTopRow}>
        <T style={st.tabHeading}>Emergency Contacts ({rows.length})</T>
        <AddButton label="Add" onPress={openNew} />
      </View>

      {rows.length === 0 ? (
        <EmptyCard icon="call-outline" text="No emergency contacts added yet." />
      ) : rows.map((r) => {
        const id = Number(r.EmgContactUID);
        const primary = Number(r.IsPrimary) === 1;
        return (
          <View key={id} style={st.card}>
            <View style={st.cardHeadRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <T style={st.cardTitle} numberOfLines={1}>{r.Name}</T>
                  {primary && <View style={st.badge}><T style={st.badgeTxt}>Primary</T></View>}
                </View>
                <T style={st.cardSub}>{r.Relationship} · {r.PhoneNumber}</T>
              </View>
            </View>
            {!!r.EmailAddress && <T style={st.cardMeta}>{r.EmailAddress}</T>}
            {(r.AddressLine1 || r.City || r.State) && (
              <T style={st.cardMeta}>{[r.AddressLine1, r.City, r.State, r.Country].filter(Boolean).join(', ')}</T>
            )}
            <View style={st.actionRow}>
              <Pressable onPress={() => Linking.openURL(`tel:${r.PhoneNumber}`).catch(() => {})} style={st.miniBtn}>
                <Ionicons name="call-outline" size={14} color={lux.emerald} />
                <T style={st.miniBtnTxt}>Call</T>
              </Pressable>
              {!primary && (
                <Pressable onPress={() => handlePrimary(id)} style={st.miniBtn}>
                  <Ionicons name="star-outline" size={14} color={lux.amber} />
                  <T style={st.miniBtnTxt}>Set Primary</T>
                </Pressable>
              )}
              <Pressable onPress={() => openEdit(r)} style={st.miniBtn}>
                <Ionicons name="create-outline" size={14} color={lux.slate} />
                <T style={st.miniBtnTxt}>Edit</T>
              </Pressable>
              <Pressable onPress={() => handleDelete(id)} style={st.miniBtn}>
                <Ionicons name="trash-outline" size={14} color={lux.red} />
              </Pressable>
            </View>
          </View>
        );
      })}

      <MasterFormSheet
        visible={formOpen}
        title={uid > 0 ? 'Edit Contact' : 'New Emergency Contact'}
        subtitle="Primary contact is called first"
        icon="call-outline"
        saving={saving}
        saveLabel={uid > 0 ? 'Update' : 'Save Contact'}
        error={err}
        onClose={() => setFormOpen(false)}
        onSave={handleSave}
      >
        <FormSectionCard title="Contact Details" icon="person-outline">
          <FormField label="FULL NAME" value={name} onChangeText={setName} placeholder="Contact name" required />
          <FormRow>
            <FormField label="RELATIONSHIP" value={rel} onChangeText={setRel} placeholder="e.g. Spouse" required flex={1} />
            <FormField label="PHONE" value={phone} onChangeText={setPhone} placeholder="98400 00000" keyboardType="phone-pad" required flex={1} />
          </FormRow>
          <FormField label="EMAIL" value={email} onChangeText={setEmail} placeholder="Optional email" keyboardType="email-address" autoCapitalize="none" />
          <FormField label="ADDRESS" value={addr1} onChangeText={setAddr1} placeholder="Street / area" />
          <FormRow>
            <FormField label="CITY" value={city} onChangeText={setCity} placeholder="City" flex={1} />
            <FormField label="STATE" value={state} onChangeText={setState} placeholder="State" flex={1} />
          </FormRow>
          <Pressable onPress={() => setIsPrimary((v) => !v)} style={[st.togglePillRow, isPrimary && st.togglePillRowOn]}>
            <Ionicons name={isPrimary ? 'star' : 'star-outline'} size={16} color={isPrimary ? lux.emerald : lux.inkMuted} />
            <T style={[st.togglePillTxt, isPrimary && { color: lux.emeraldDeep }]}>Set as primary emergency contact</T>
          </Pressable>
        </FormSectionCard>
      </MasterFormSheet>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. DOCUMENTS / ATTACHMENTS TAB
 * ═══════════════════════════════════════════════════════════════════════════ */
export function ProfileDocumentsTab({
  session,
  attachments,
  onChange,
}: {
  session: Session;
  attachments: Record<string, any>[];
  onChange: (rows: Record<string, any>[]) => void;
}) {
  const toast = useToast();
  const pdfViewer = usePdfViewer();
  const [docType, setDocType] = useState('ID Proof');
  const [uploading, setUploading] = useState(false);

  const handleUpload = async () => {
    const asset = await pickImageFromGallery();
    if (!asset) return;
    if ((asset.fileSize || 0) > 5 * 1024 * 1024) {
      toast.error('File must be under 5 MB.'); return;
    }
    setUploading(true);
    try {
      const res = await saveProfileAttachment(session, toUploadFile(asset, 'doc'), docType);
      if (Array.isArray(res.Attachments)) onChange(res.Attachments);
      toast.success('Document uploaded.');
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Upload failed.');
    } finally { setUploading(false); }
  };

  const handleDelete = (id: number) => {
    Alert.alert('Delete document', 'Remove this document?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            const res = await deleteProfileAttachment(session, id);
            if (Array.isArray(res.Attachments)) onChange(res.Attachments);
            toast.success('Document deleted.');
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
        },
      },
    ]);
  };

  return (
    <View style={{ gap: 12 }}>
      <FormSectionCard title="Upload Document" subtitle="Images under 5 MB" icon="cloud-upload-outline" iconBg={lux.slateTint} iconColor={lux.slate}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipRow}>
          {DOC_TYPES.map((dt) => (
            <Pressable key={dt} onPress={() => setDocType(dt)} style={[st.chip, docType === dt && st.chipOn]}>
              <T style={[st.chipTxt, docType === dt && st.chipTxtOn]}>{dt}</T>
            </Pressable>
          ))}
        </ScrollView>
        <Pressable onPress={handleUpload} disabled={uploading} style={st.uploadBtn}>
          {uploading ? <BrandLoader size={22} /> : (
            <>
              <Ionicons name="image-outline" size={18} color={lux.emerald} />
              <T style={st.uploadBtnTxt}>Choose & Upload {docType}</T>
            </>
          )}
        </Pressable>
      </FormSectionCard>

      <T style={st.tabHeading}>Uploaded Documents ({attachments.length})</T>
      {attachments.length === 0 ? (
        <EmptyCard icon="folder-open-outline" text="No documents uploaded yet." />
      ) : attachments.map((a) => {
        const id = Number(a.AttachUID);
        const url = String(a.Url ?? '');
        const isImg = String(a.FileType ?? '').startsWith('image/');
        return (
          <View key={id} style={st.card}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
              {isImg && /^https?:\/\//i.test(url) ? (
                <Image source={{ uri: url }} style={st.docThumb} />
              ) : (
                <View style={st.docIconBox}><Ionicons name="document-text-outline" size={20} color={lux.emerald} /></View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.cardTitle} numberOfLines={1}>{a.FileName || 'Document'}</T>
                <T style={st.cardSub}>{a.DocType || 'General'}{a.FileSize ? ` · ${fmtSize(Number(a.FileSize))}` : ''}</T>
              </View>
              {/^https?:\/\//i.test(url) && (
                <Pressable
                  onPress={() => {
                    if (isPdfUrl(url, String(a.FileType ?? ''), String(a.FileName ?? ''))) {
                      pdfViewer.open({ url, title: String(a.FileName || 'Document') });
                    } else {
                      Linking.openURL(url).catch(() => {});
                    }
                  }}
                  style={st.iconAction}
                >
                  <Ionicons name="open-outline" size={17} color={lux.emerald} />
                </Pressable>
              )}
              <Pressable onPress={() => handleDelete(id)} style={st.iconAction}>
                <Ionicons name="trash-outline" size={17} color={lux.red} />
              </Pressable>
            </View>
          </View>
        );
      })}
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. SIGNATURES TAB
 * ═══════════════════════════════════════════════════════════════════════════ */
export function ProfileSignaturesTab({ session }: { session: Session }) {
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [label, setLabel] = useState('My Signature');
  const [file, setFile] = useState<LocalUploadFile | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await getProfileSignatures(session)); }
    catch { setRows([]); }
    finally { setLoading(false); }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const pickSig = async () => {
    const asset = await pickImageFromGallery();
    if (!asset) return;
    setFile(toUploadFile(asset, 'signature'));
  };

  const handleSave = async () => {
    if (!file) { setErr('Choose a signature image first.'); return; }
    setSaving(true); setErr('');
    try {
      await saveProfileSignature(session, { SignatureType: 'Upload', Label: label.trim() || 'My Signature' }, file);
      toast.success('Signature saved.');
      setFormOpen(false); setFile(null); setLabel('My Signature');
      load();
    } catch (e: any) {
      setErr(e instanceof ApiError ? e.message : 'Could not save signature.');
    } finally { setSaving(false); }
  };

  const handleDefault = async (id: number) => {
    try { await setDefaultProfileSignature(session, id); toast.success('Default signature updated.'); load(); }
    catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Update failed.'); }
  };

  const handleDelete = (id: number) => {
    Alert.alert('Delete signature', 'Remove this signature?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try { await deleteProfileSignature(session, id); toast.success('Signature deleted.'); load(); }
          catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
        },
      },
    ]);
  };

  if (loading) return <View style={st.center}><BrandLoader message="Loading signatures…" size={42} /></View>;

  return (
    <View style={{ gap: 12 }}>
      <View style={st.tabTopRow}>
        <T style={st.tabHeading}>Signatures ({rows.length})</T>
        <AddButton label="Upload" onPress={() => { setLabel('My Signature'); setFile(null); setErr(''); setFormOpen(true); }} />
      </View>

      {rows.length === 0 ? (
        <EmptyCard icon="pencil-outline" text="No signatures uploaded yet." />
      ) : rows.map((s) => {
        const id = Number(s.SignatureUID);
        const isDef = Number(s.IsDefault) === 1;
        const src = String(s.DrawData || s.ImagePath || '');
        return (
          <View key={id} style={st.card}>
            <View style={st.cardHeadRow}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <T style={st.cardTitle}>{s.Label || 'Signature'}</T>
                  {isDef && <View style={st.badge}><T style={st.badgeTxt}>Default</T></View>}
                </View>
                <T style={st.cardSub}>{s.SignatureType || 'Upload'}</T>
              </View>
            </View>
            {!!src && (
              <View style={st.sigPreview}>
                <Image source={{ uri: src }} style={st.sigImg} resizeMode="contain" />
              </View>
            )}
            <View style={st.actionRow}>
              {!isDef && (
                <Pressable onPress={() => handleDefault(id)} style={st.miniBtn}>
                  <Ionicons name="checkmark-circle-outline" size={14} color={lux.emerald} />
                  <T style={st.miniBtnTxt}>Set Default</T>
                </Pressable>
              )}
              <Pressable onPress={() => handleDelete(id)} style={st.miniBtn}>
                <Ionicons name="trash-outline" size={14} color={lux.red} />
                <T style={[st.miniBtnTxt, { color: lux.red }]}>Delete</T>
              </Pressable>
            </View>
          </View>
        );
      })}

      <MasterFormSheet
        visible={formOpen}
        title="Upload Signature"
        subtitle="Used on invoices & printed documents"
        icon="pencil-outline"
        saving={saving}
        saveLabel="Save Signature"
        error={err}
        onClose={() => setFormOpen(false)}
        onSave={handleSave}
      >
        <FormSectionCard title="Signature Image" icon="image-outline">
          <FormField label="LABEL" value={label} onChangeText={setLabel} placeholder="My Signature" />
          <Pressable onPress={pickSig} style={st.uploadBtn}>
            <Ionicons name="image-outline" size={18} color={lux.emerald} />
            <T style={st.uploadBtnTxt}>{file ? file.name : 'Choose signature image'}</T>
          </Pressable>
          {file && (
            <View style={st.sigPreview}>
              <Image source={{ uri: file.uri }} style={st.sigImg} resizeMode="contain" />
            </View>
          )}
        </FormSectionCard>
      </MasterFormSheet>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. BANK & UPI TAB
 * ═══════════════════════════════════════════════════════════════════════════ */
export function ProfileBankTab({ session }: { session: Session }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [uid, setUid] = useState(0);
  const [bankName, setBankName] = useState('');
  const [branch, setBranch] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [accNo, setAccNo] = useState('');
  const [accType, setAccType] = useState('Savings');
  const [holder, setHolder] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiNum, setUpiNum] = useState('');

  useEffect(() => {
    let alive = true;
    getProfileBankDetails(session)
      .then((d) => {
        if (!alive || !d) return;
        setUid(Number(d.BankDetailUID || 0));
        setBankName(String(d.BankName ?? ''));
        setBranch(String(d.BranchName ?? ''));
        setIfsc(String(d.IFSCCode ?? ''));
        setAccNo(String(d.AccountNumber ?? ''));
        setAccType(String(d.AccountType || 'Savings'));
        setHolder(String(d.AccountHolder ?? ''));
        setUpiId(String(d.UpiId ?? ''));
        setUpiNum(String(d.UpiNumber ?? ''));
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [session]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveProfileBankDetails(session, {
        BankDetailUID: uid, BankName: bankName.trim(), BranchName: branch.trim(),
        IFSCCode: ifsc.trim().toUpperCase(), AccountNumber: accNo.trim(),
        AccountType: accType, AccountHolder: holder.trim(),
        UpiId: upiId.trim(), UpiNumber: upiNum.trim(),
      });
      if (res.Data?.BankDetailUID) setUid(Number(res.Data.BankDetailUID));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success('Bank details saved.');
    } catch (e: any) {
      toast.error(e instanceof ApiError ? e.message : 'Could not save bank details.');
    } finally { setSaving(false); }
  };

  if (loading) return <View style={st.center}><BrandLoader message="Loading bank details…" size={42} /></View>;

  return (
    <View style={{ gap: 12 }}>
      <FormSectionCard title="Bank Account" subtitle="Salary / reimbursement account" icon="card-outline" iconBg={lux.emeraldTint} iconColor={lux.emerald}>
        <FormField label="ACCOUNT HOLDER" value={holder} onChangeText={setHolder} placeholder="Full name as in bank" />
        <FormRow>
          <FormField label="BANK NAME" value={bankName} onChangeText={setBankName} placeholder="e.g. HDFC Bank" flex={1} />
          <FormField label="BRANCH" value={branch} onChangeText={setBranch} placeholder="Branch name" flex={1} />
        </FormRow>
        <FormRow>
          <FormField label="ACCOUNT NUMBER" value={accNo} onChangeText={setAccNo} placeholder="Account number" keyboardType="number-pad" flex={1.3} />
          <FormField label="IFSC CODE" value={ifsc} onChangeText={(t) => setIfsc(t.toUpperCase())} placeholder="HDFC0000123" autoCapitalize="characters" maxLength={11} flex={1} />
        </FormRow>
        <View style={{ gap: 5 }}>
          <T style={st.lbl}>ACCOUNT TYPE</T>
          <View style={{ flexDirection: 'row', gap: 7 }}>
            {ACCOUNT_TYPES.map((t) => (
              <Pressable key={t} onPress={() => setAccType(t)} style={[st.chip, { flex: 1, alignItems: 'center' }, accType === t && st.chipOn]}>
                <T style={[st.chipTxt, accType === t && st.chipTxtOn]}>{t}</T>
              </Pressable>
            ))}
          </View>
        </View>
      </FormSectionCard>

      <FormSectionCard title="UPI Details" subtitle="Instant payout info" icon="phone-portrait-outline" iconBg={lux.violetTint} iconColor={lux.violet}>
        <FormField label="UPI ID" value={upiId} onChangeText={setUpiId} placeholder="name@okhdfcbank" autoCapitalize="none" />
        <FormField label="UPI NUMBER" value={upiNum} onChangeText={setUpiNum} placeholder="98400 00000" keyboardType="phone-pad" />
      </FormSectionCard>

      <Pressable onPress={handleSave} disabled={saving} style={st.saveBtn}>
        <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
        <T style={st.saveBtnTxt}>{saving ? 'Saving…' : 'Save Bank Details'}</T>
      </Pressable>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 5. EXPENSES & REIMBURSEMENTS TAB
 * ═══════════════════════════════════════════════════════════════════════════ */
export function ProfileExpensesTab({ session }: { session: Session }) {
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [dateOpen, setDateOpen] = useState(false);

  const [uid, setUid] = useState(0);
  const [type, setType] = useState('Travel');
  const [category, setCategory] = useState('');
  const [merchant, setMerchant] = useState('');
  const [amount, setAmount] = useState('');
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ref, setRef] = useState('');
  const [desc, setDesc] = useState('');
  const [receipts, setReceipts] = useState<LocalUploadFile[]>([]);
  const [existingReceipts, setExistingReceipts] = useState<Record<string, any>[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try { setRows(await getProfileExpenses(session)); }
    catch { setRows([]); }
    finally { setLoading(false); }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const openNew = () => {
    setUid(0); setType('Travel'); setCategory(''); setMerchant('');
    setAmount(''); setExpDate(new Date().toISOString().slice(0, 10));
    setRef(''); setDesc(''); setReceipts([]); setExistingReceipts([]);
    setErr(''); setFormOpen(true);
  };

  const openEdit = async (r: Record<string, any>) => {
    const id = Number(r.ExpenseUID || 0);
    setUid(id); setType(String(r.ReimbursementType || 'Travel'));
    setCategory(String(r.Category ?? '')); setMerchant(String(r.Merchant ?? ''));
    setAmount(toDecimalText(r.Amount, Number(session.GenSettings?.DecimalPoints ?? 2))); setExpDate(String(r.ExpenseDate ?? '').slice(0, 10));
    setRef(String(r.Reference ?? '')); setDesc(String(r.Description ?? ''));
    setReceipts([]); setExistingReceipts([]); setErr(''); setFormOpen(true);
    if (id > 0) {
      try { setExistingReceipts(await getProfileExpenseAttachments(session, id)); } catch { /* ignore */ }
    }
  };

  const addReceipt = async () => {
    const asset = await pickImageFromGallery();
    if (!asset) return;
    setReceipts((prev) => [...prev, toUploadFile(asset, 'receipt')]);
  };

  const handleSave = async () => {
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) { setErr('Enter a valid amount greater than zero.'); return; }
    if (!expDate) { setErr('Expense date is required.'); return; }
    setSaving(true); setErr('');
    try {
      const res = await saveProfileExpense(session, {
        ExpenseUID: uid, ReimbursementType: type, Category: category.trim(),
        Merchant: merchant.trim(), Amount: amt, ExpenseDate: expDate,
        Reference: ref.trim(), Description: desc.trim(),
      }, receipts);
      if (Array.isArray(res.Data)) setRows(res.Data);
      else load();
      toast.success('Expense saved.');
      setFormOpen(false);
    } catch (e: any) {
      setErr(e instanceof ApiError ? e.message : 'Could not save expense.');
    } finally { setSaving(false); }
  };

  const handleDelete = (id: number) => {
    Alert.alert('Delete expense', 'Remove this reimbursement claim?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            const res = await deleteProfileExpense(session, id);
            if (Array.isArray(res.Data)) setRows(res.Data);
            else load();
            toast.success('Expense deleted.');
          } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
        },
      },
    ]);
  };

  const removeExistingReceipt = async (attachUID: number) => {
    if (!uid) return;
    try {
      await deleteProfileExpenseAttachment(session, uid, attachUID);
      setExistingReceipts((prev) => prev.filter((x) => Number(x.AttachUID) !== attachUID));
      toast.success('Receipt deleted.');
    } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Could not delete receipt.'); }
  };

  if (loading) return <View style={st.center}><BrandLoader message="Loading expenses…" size={42} /></View>;

  return (
    <View style={{ gap: 12 }}>
      <View style={st.tabTopRow}>
        <T style={st.tabHeading}>Expenses ({rows.length})</T>
        <AddButton label="Add Claim" onPress={openNew} />
      </View>

      {rows.length === 0 ? (
        <EmptyCard icon="receipt-outline" text="No expense claims submitted yet." />
      ) : rows.map((r) => {
        const id = Number(r.ExpenseUID);
        return (
          <View key={id} style={st.card}>
            <View style={st.cardHeadRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T style={st.cardTitle} numberOfLines={1}>{r.Merchant || r.ReimbursementType}</T>
                <T style={st.cardSub}>{r.ReimbursementType} · {String(r.ExpenseDate ?? '').slice(0, 10)}</T>
              </View>
              <T style={st.amtTxt}>₹{fmtIndian(Number(r.Amount || 0))}</T>
            </View>
            {!!r.Description && <T style={st.cardMeta} numberOfLines={2}>{r.Description}</T>}
            <View style={st.actionRow}>
              <Pressable onPress={() => openEdit(r)} style={st.miniBtn}>
                <Ionicons name="create-outline" size={14} color={lux.slate} />
                <T style={st.miniBtnTxt}>Edit</T>
              </Pressable>
              <Pressable onPress={() => handleDelete(id)} style={st.miniBtn}>
                <Ionicons name="trash-outline" size={14} color={lux.red} />
                <T style={[st.miniBtnTxt, { color: lux.red }]}>Delete</T>
              </Pressable>
            </View>
          </View>
        );
      })}

      <MasterFormSheet
        visible={formOpen}
        title={uid > 0 ? 'Edit Expense' : 'New Expense Claim'}
        subtitle="Reimbursement & receipts"
        icon="receipt-outline"
        saving={saving}
        saveLabel={uid > 0 ? 'Update' : 'Save Expense'}
        error={err}
        onClose={() => setFormOpen(false)}
        onSave={handleSave}
      >
        <FormSectionCard title="Expense Details" icon="wallet-outline">
          <View style={{ gap: 5 }}>
            <T style={st.lbl}>REIMBURSEMENT TYPE</T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chipRow}>
              {REIMB_TYPES.map((rt) => (
                <Pressable key={rt} onPress={() => setType(rt)} style={[st.chip, type === rt && st.chipOn]}>
                  <T style={[st.chipTxt, type === rt && st.chipTxtOn]}>{rt}</T>
                </Pressable>
              ))}
            </ScrollView>
          </View>
          <FormRow>
            <FormField label="AMOUNT" value={amount} onChangeText={setAmount} placeholder="0.00" keyboardType="decimal-pad" prefix="₹" required flex={1} />
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>DATE *</T>
              <Pressable onPress={() => setDateOpen(true)} style={st.pickerBtn}>
                <Ionicons name="calendar-outline" size={15} color={lux.emerald} />
                <T style={st.pickerTxt}>{expDate || 'Select date'}</T>
              </Pressable>
            </View>
          </FormRow>
          <FormRow>
            <FormField label="MERCHANT" value={merchant} onChangeText={setMerchant} placeholder="Vendor / shop" flex={1} />
            <FormField label="CATEGORY" value={category} onChangeText={setCategory} placeholder="Optional" flex={1} />
          </FormRow>
          <FormField label="REFERENCE" value={ref} onChangeText={setRef} placeholder="Bill / receipt number" />
          <FormField label="DESCRIPTION" value={desc} onChangeText={setDesc} placeholder="Notes…" multiline />
          <Pressable onPress={addReceipt} style={st.uploadBtn}>
            <Ionicons name="attach-outline" size={18} color={lux.emerald} />
            <T style={st.uploadBtnTxt}>Attach Receipt ({receipts.length} new)</T>
          </Pressable>
          {existingReceipts.map((att) => (
            <View key={att.AttachUID} style={st.receiptRow}>
              <T style={[st.cardSub, { flex: 1 }]} numberOfLines={1}>{att.FileName}</T>
              <Pressable onPress={() => removeExistingReceipt(Number(att.AttachUID))}>
                <Ionicons name="trash-outline" size={15} color={lux.red} />
              </Pressable>
            </View>
          ))}
        </FormSectionCard>
        <DobPickerSheet
          visible={dateOpen}
          value={expDate}
          onSelect={(d) => { setExpDate(d); setDateOpen(false); }}
          onClear={() => { setExpDate(''); setDateOpen(false); }}
          onClose={() => setDateOpen(false)}
        />
      </MasterFormSheet>
    </View>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 6. EDUCATION & EXPERIENCE TAB
 * ═══════════════════════════════════════════════════════════════════════════ */
export function ProfileEduExpTab({ session }: { session: Session }) {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [edu, setEdu] = useState<Record<string, any>[]>([]);
  const [exp, setExp] = useState<Record<string, any>[]>([]);

  const [eduOpen, setEduOpen] = useState(false);
  const [expOpen, setExpOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [dateTarget, setDateTarget] = useState<null | 'edu' | 'start' | 'end'>(null);

  const [eduUid, setEduUid] = useState(0);
  const [inst, setInst] = useState('');
  const [degree, setDegree] = useState('');
  const [field, setField] = useState('');
  const [cgpa, setCgpa] = useState('');
  const [eduDate, setEduDate] = useState('');

  const [expUid, setExpUid] = useState(0);
  const [employer, setEmployer] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [jobDesc, setJobDesc] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await getProfileEduExp(session);
      setEdu(r.education); setExp(r.experience);
    } finally { setLoading(false); }
  }, [session]);

  useEffect(() => { load(); }, [load]);

  const saveEdu = async () => {
    if (!inst.trim()) { setErr('Institution name is required.'); return; }
    setSaving(true); setErr('');
    try {
      const res = await saveProfileEducation(session, {
        EduUID: eduUid, Institution: inst.trim(), Degree: degree.trim(),
        FieldOfStudy: field.trim(), CGPA: cgpa.trim(), DateOfCompletion: eduDate,
      });
      if (Array.isArray(res.Education)) setEdu(res.Education); else load();
      toast.success('Education saved.'); setEduOpen(false);
    } catch (e: any) { setErr(e instanceof ApiError ? e.message : 'Save failed.'); }
    finally { setSaving(false); }
  };

  const delEdu = (id: number) => Alert.alert('Delete education', 'Remove this record?', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: async () => {
        try {
          const res = await deleteProfileEducation(session, id);
          if (Array.isArray(res.Education)) setEdu(res.Education); else load();
          toast.success('Deleted.');
        } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
      },
    },
  ]);

  const saveExp = async () => {
    if (!employer.trim()) { setErr('Employer name is required.'); return; }
    setSaving(true); setErr('');
    try {
      const res = await saveProfileExperience(session, {
        ExpUID: expUid, EmployerName: employer.trim(), JobTitle: jobTitle.trim(),
        StartDate: startDate, EndDate: endDate, JobDescription: jobDesc.trim(),
      });
      if (Array.isArray(res.Experience)) setExp(res.Experience); else load();
      toast.success('Experience saved.'); setExpOpen(false);
    } catch (e: any) { setErr(e instanceof ApiError ? e.message : 'Save failed.'); }
    finally { setSaving(false); }
  };

  const delExp = (id: number) => Alert.alert('Delete experience', 'Remove this record?', [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: async () => {
        try {
          const res = await deleteProfileExperience(session, id);
          if (Array.isArray(res.Experience)) setExp(res.Experience); else load();
          toast.success('Deleted.');
        } catch (e: any) { toast.error(e instanceof ApiError ? e.message : 'Delete failed.'); }
      },
    },
  ]);

  if (loading) return <View style={st.center}><BrandLoader message="Loading records…" size={42} /></View>;

  return (
    <View style={{ gap: 16 }}>
      {/* Education */}
      <View style={{ gap: 10 }}>
        <View style={st.tabTopRow}>
          <T style={st.tabHeading}>Education ({edu.length})</T>
          <AddButton label="Add" onPress={() => {
            setEduUid(0); setInst(''); setDegree(''); setField(''); setCgpa(''); setEduDate(''); setErr(''); setEduOpen(true);
          }} />
        </View>
        {edu.length === 0 ? <EmptyCard icon="school-outline" text="No education records yet." /> : edu.map((r) => (
          <View key={r.EduUID} style={st.card}>
            <T style={st.cardTitle}>{r.Degree || r.Institution}</T>
            <T style={st.cardSub}>{[r.Institution, r.FieldOfStudy].filter(Boolean).join(' · ')}</T>
            <T style={st.cardMeta}>{[r.CGPA ? `CGPA: ${r.CGPA}` : '', r.DateOfCompletion ? String(r.DateOfCompletion).slice(0, 10) : ''].filter(Boolean).join(' · ')}</T>
            <View style={st.actionRow}>
              <Pressable onPress={() => {
                setEduUid(Number(r.EduUID)); setInst(String(r.Institution ?? '')); setDegree(String(r.Degree ?? ''));
                setField(String(r.FieldOfStudy ?? '')); setCgpa(String(r.CGPA ?? '')); setEduDate(String(r.DateOfCompletion ?? '').slice(0, 10));
                setErr(''); setEduOpen(true);
              }} style={st.miniBtn}>
                <Ionicons name="create-outline" size={14} color={lux.slate} /><T style={st.miniBtnTxt}>Edit</T>
              </Pressable>
              <Pressable onPress={() => delEdu(Number(r.EduUID))} style={st.miniBtn}>
                <Ionicons name="trash-outline" size={14} color={lux.red} />
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      {/* Experience */}
      <View style={{ gap: 10 }}>
        <View style={st.tabTopRow}>
          <T style={st.tabHeading}>Work Experience ({exp.length})</T>
          <AddButton label="Add" onPress={() => {
            setExpUid(0); setEmployer(''); setJobTitle(''); setStartDate(''); setEndDate(''); setJobDesc(''); setErr(''); setExpOpen(true);
          }} />
        </View>
        {exp.length === 0 ? <EmptyCard icon="briefcase-outline" text="No experience records yet." /> : exp.map((r) => (
          <View key={r.ExpUID} style={st.card}>
            <T style={st.cardTitle}>{r.JobTitle || r.EmployerName}</T>
            <T style={st.cardSub}>{r.EmployerName}</T>
            <T style={st.cardMeta}>{[r.StartDate ? String(r.StartDate).slice(0, 10) : '', r.EndDate ? String(r.EndDate).slice(0, 10) : 'Present'].filter(Boolean).join(' → ')}</T>
            {!!r.JobDescription && <T style={st.cardMeta} numberOfLines={2}>{r.JobDescription}</T>}
            <View style={st.actionRow}>
              <Pressable onPress={() => {
                setExpUid(Number(r.ExpUID)); setEmployer(String(r.EmployerName ?? '')); setJobTitle(String(r.JobTitle ?? ''));
                setStartDate(String(r.StartDate ?? '').slice(0, 10)); setEndDate(String(r.EndDate ?? '').slice(0, 10));
                setJobDesc(String(r.JobDescription ?? '')); setErr(''); setExpOpen(true);
              }} style={st.miniBtn}>
                <Ionicons name="create-outline" size={14} color={lux.slate} /><T style={st.miniBtnTxt}>Edit</T>
              </Pressable>
              <Pressable onPress={() => delExp(Number(r.ExpUID))} style={st.miniBtn}>
                <Ionicons name="trash-outline" size={14} color={lux.red} />
              </Pressable>
            </View>
          </View>
        ))}
      </View>

      <MasterFormSheet visible={eduOpen} title={eduUid > 0 ? 'Edit Education' : 'Add Education'} icon="school-outline" saving={saving} error={err} onClose={() => setEduOpen(false)} onSave={saveEdu}>
        <FormSectionCard title="Qualification" icon="school-outline">
          <FormField label="INSTITUTION" value={inst} onChangeText={setInst} placeholder="University / school" required />
          <FormRow>
            <FormField label="DEGREE" value={degree} onChangeText={setDegree} placeholder="B.E / MBA" flex={1} />
            <FormField label="FIELD OF STUDY" value={field} onChangeText={setField} placeholder="CS / Finance" flex={1} />
          </FormRow>
          <FormRow>
            <FormField label="CGPA / %" value={cgpa} onChangeText={setCgpa} placeholder="8.5" flex={1} />
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>COMPLETED ON</T>
              <Pressable onPress={() => setDateTarget('edu')} style={st.pickerBtn}>
                <T style={st.pickerTxt}>{eduDate || 'Select'}</T>
              </Pressable>
            </View>
          </FormRow>
        </FormSectionCard>
      </MasterFormSheet>

      <MasterFormSheet visible={expOpen} title={expUid > 0 ? 'Edit Experience' : 'Add Experience'} icon="briefcase-outline" saving={saving} error={err} onClose={() => setExpOpen(false)} onSave={saveExp}>
        <FormSectionCard title="Previous Role" icon="briefcase-outline">
          <FormField label="EMPLOYER" value={employer} onChangeText={setEmployer} placeholder="Company name" required />
          <FormField label="JOB TITLE" value={jobTitle} onChangeText={setJobTitle} placeholder="Role / designation" />
          <FormRow>
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>START DATE</T>
              <Pressable onPress={() => setDateTarget('start')} style={st.pickerBtn}>
                <T style={st.pickerTxt}>{startDate || 'Select'}</T>
              </Pressable>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <T style={st.lbl}>END DATE</T>
              <Pressable onPress={() => setDateTarget('end')} style={st.pickerBtn}>
                <T style={st.pickerTxt}>{endDate || 'Present'}</T>
              </Pressable>
            </View>
          </FormRow>
          <FormField label="DESCRIPTION" value={jobDesc} onChangeText={setJobDesc} placeholder="Key responsibilities…" multiline />
        </FormSectionCard>
      </MasterFormSheet>

      <DobPickerSheet
        visible={!!dateTarget}
        value={dateTarget === 'edu' ? eduDate : dateTarget === 'start' ? startDate : endDate}
        onSelect={(d) => {
          if (dateTarget === 'edu') setEduDate(d);
          else if (dateTarget === 'start') setStartDate(d);
          else if (dateTarget === 'end') setEndDate(d);
          setDateTarget(null);
        }}
        onClear={() => {
          if (dateTarget === 'edu') setEduDate('');
          else if (dateTarget === 'start') setStartDate('');
          else if (dateTarget === 'end') setEndDate('');
          setDateTarget(null);
        }}
        onClose={() => setDateTarget(null)}
      />
    </View>
  );
}

const st = StyleSheet.create({
  center: { paddingVertical: 40, alignItems: 'center' },
  tabTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tabHeading: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: lux.emerald,
  },
  addBtnTxt: { fontFamily: font.bold, fontSize: 12, color: '#FFFFFF' },
  empty: {
    alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 28,
    backgroundColor: lux.white, borderRadius: 16, borderWidth: 1, borderColor: lux.line,
  },
  emptyTxt: { fontFamily: font.med, fontSize: 12.5, color: lux.inkMuted },
  card: {
    backgroundColor: lux.white, borderRadius: 16, borderWidth: 1, borderColor: lux.line,
    padding: 13, gap: 6, ...luxShadow,
  },
  cardHeadRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  cardTitle: { fontFamily: font.bold, fontSize: 13.5, color: lux.ink },
  cardSub: { fontFamily: font.med, fontSize: 11.5, color: lux.inkSoft },
  cardMeta: { fontFamily: font.reg, fontSize: 11, color: lux.inkMuted },
  amtTxt: { fontFamily: font.serif, fontSize: 20, color: lux.emeraldDeep },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 99, backgroundColor: lux.sageTint },
  badgeTxt: { fontFamily: font.bold, fontSize: 9.5, color: lux.emeraldDeep },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  miniBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, backgroundColor: '#F3F6F4',
  },
  miniBtnTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  lbl: { fontFamily: font.bold, fontSize: 10, letterSpacing: 0.65, color: '#566A60' },
  chipRow: { gap: 7, paddingRight: 10 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: '#F3F6F4', borderWidth: 1, borderColor: '#DCE5DE' },
  chipOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald, borderWidth: 1.5 },
  chipTxt: { fontFamily: font.semi, fontSize: 11.5, color: lux.inkSoft },
  chipTxtOn: { fontFamily: font.bold, color: lux.emeraldDeep },
  uploadBtn: {
    height: 44, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: lux.emerald,
    backgroundColor: lux.sageTint, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7,
  },
  uploadBtnTxt: { fontFamily: font.bold, fontSize: 12.5, color: lux.emeraldDeep },
  docThumb: { width: 44, height: 44, borderRadius: 10 },
  docIconBox: { width: 44, height: 44, borderRadius: 10, backgroundColor: lux.sageTint, alignItems: 'center', justifyContent: 'center' },
  iconAction: { padding: 6 },
  sigPreview: {
    height: 90, borderRadius: 12, backgroundColor: KEEP_WHITE, borderWidth: 1, borderColor: lux.line,
    alignItems: 'center', justifyContent: 'center', padding: 8,
  },
  sigImg: { width: '100%', height: '100%' },
  pickerBtn: {
    height: 42, borderRadius: 11, backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
    paddingHorizontal: 11, flexDirection: 'row', alignItems: 'center', gap: 6,
  },
  pickerTxt: { fontFamily: font.semi, fontSize: 13, color: lux.ink },
  togglePillRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 11, borderRadius: 11,
    backgroundColor: '#F7F9F7', borderWidth: 1, borderColor: '#DCE5DE',
  },
  togglePillRowOn: { backgroundColor: lux.sageTint, borderColor: lux.emerald },
  togglePillTxt: { fontFamily: font.semi, fontSize: 12.5, color: lux.inkSoft },
  receiptRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: 9, backgroundColor: '#F3F6F4',
  },
  saveBtn: {
    height: 48, borderRadius: 14, backgroundColor: lux.emerald,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 4,
  },
  saveBtnTxt: { fontFamily: font.bold, fontSize: 14.5, color: '#FFFFFF' },
});
