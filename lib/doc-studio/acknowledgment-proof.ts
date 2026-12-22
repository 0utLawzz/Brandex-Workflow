import type { AcknowledgmentProofRecord } from './stage1-model';
import type { DocumentAttachment } from '../standalone-db';

/** Case identity and document ID take precedence over legacy filenames. */
export function hydrateAcknowledgmentProofs(caseId: number, proofs: AcknowledgmentProofRecord[], docs: DocumentAttachment[]): AcknowledgmentProofRecord[] {
  const sameCase = docs.filter(row => row.record_id === caseId);
  return proofs.map(proof => {
    if (proof.fileUrl && !proof.fileUrl.startsWith('data:')) return proof;
    const matches = proof.documentId != null
      ? sameCase.filter(row => row.id === proof.documentId)
      : sameCase.filter(row => row.file_name === proof.fileName && row.file_type === proof.fileType);
    const match = matches.length === 1 ? matches[0] : undefined;
    return match?.file_url ? { ...proof, documentId: match.id, fileUrl: match.file_url } : proof;
  });
}

/** Same name is never proof that a new upload was saved. */
export function findUploadedProof(caseId: number, dataUrl: string, docs: DocumentAttachment[]): DocumentAttachment | undefined {
  const matches = docs.filter(row => row.record_id === caseId && row.file_url === dataUrl);
  return matches.length === 1 ? matches[0] : undefined;
}
