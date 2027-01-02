/* Existing and newly picked images of a category or brand form. */
import { useEffect, useState } from 'react';

import { LocalUploadFile, Session, getProductEntityAttachments } from '@/lib/api';
import { ExistingAttachment } from '@/lib/PartyBankAndAttach';

export function useAttachmentField(session: Session, entity: 'Category' | 'Brand', uid: number, onError: (msg: string) => void) {
  const [existing, setExisting] = useState<ExistingAttachment[]>([]);
  const [deleted, setDeleted] = useState<number[]>([]);
  const [pending, setPending] = useState<LocalUploadFile[]>([]);

  useEffect(() => {
    if (!uid) return;
    getProductEntityAttachments(session, entity, uid)
      .then((atts) => setExisting(
        atts
          .map((a) => ({ uid: Number(a.AttachUID ?? 0), url: String(a.Url ?? a.FilePath ?? '').trim(), name: String(a.FileName ?? 'Image'), size: Number(a.FileSize ?? 0) }))
          .filter((a) => a.uid > 0 && /^https?:\/\//i.test(a.url)),
      ))
      .catch(() => onError('Could not load the existing images.'));
  }, [uid]);

  return {
    deleted,
    pending,
    sectionProps: {
      existing,
      pending,
      onRemoveExisting: (id: number) => {
        setExisting((p) => p.filter((x) => x.uid !== id));
        setDeleted((p) => (p.includes(id) ? p : [...p, id]));
      },
      onAddPending: (f: LocalUploadFile[]) => setPending((p) => [...p, ...f]),
      onRemovePending: (idx: number) => setPending((p) => p.filter((_, i) => i !== idx)),
    },
  };
}
