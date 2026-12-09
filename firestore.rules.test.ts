/**
 * Security Rules Specification & Red-Team Attack Matrix for SIM Izin & Cuti Pegawai
 * Pesantren Islam Internasional Al-Andalus
 *
 * Covers the Dirty Dozen attack payloads against /firestore.rules:
 * 1. Unsigned submission bypass (ttdPemohonUrl == '' on MENUNGGU PERSETUJUAN ATASAN) -> DENY
 * 2. Self-approval bypass (applicant creates with statusPermohonan == 'DISETUJUI') -> DENY
 * 3. Role escalation in /employees_private (self-setting role to 'ADMIN SDM') -> DENY
 * 4. Cross-employee PII harvesting (/employees_private list for other email) -> DENY
 * 5. Cross-request snooping (/leave_requests get by non-participant) -> DENY
 * 6. Unauthorized Atasan approval (non-supervisor email attempts Action 2) -> DENY
 * 7. Approving unsigned leave request (Atasan approves when existing.ttdPemohonUrl == '') -> DENY
 * 8. Forged Mudir signature (Mudir approves with ttdMudirUrl == '') -> DENY
 * 9. Subcollection orphan/spoof (/leave_requests/{reqId}/approvals create by outsider) -> DENY
 * 10. Arbitrary field injection (extra undocumented key on update/create) -> DENY
 * 11. Client timestamp spoofing (createdAt != request.time on create) -> DENY
 * 12. Admin allowlist tampering (non-bootstrap user creating /admins/{uid}) -> DENY
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: 'anonymous' | 'applicant' | 'supervisor' | 'mudir' | 'outsider' | 'admin_sdm';
  expected: 'ALLOW' | 'DENY';
  invariant: string;
}

export const DIRTY_DOZEN_SECURITY_MATRIX: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Reject unsigned submission to Atasan',
    collectionPath: '/leave_requests/PRM-2026-0099',
    operation: 'create',
    actor: 'applicant',
    expected: 'DENY',
    invariant: 'isValidSignatureImage(incoming().ttdPemohonUrl) required for MENUNGGU PERSETUJUAN ATASAN',
  },
  {
    id: 'DD-02',
    name: 'Reject self-approved leave request on create',
    collectionPath: '/leave_requests/PRM-2026-0099',
    operation: 'create',
    actor: 'applicant',
    expected: 'DENY',
    invariant: 'Non-admin create restricted to DRAFT or MENUNGGU PERSETUJUAN ATASAN',
  },
  {
    id: 'DD-03',
    name: 'Reject role self-escalation in employees_private',
    collectionPath: '/employees_private/PEG-001',
    operation: 'update',
    actor: 'applicant',
    expected: 'DENY',
    invariant: 'Non-admin update on employees_private may only touch [ownerUid, updatedAt]',
  },
  {
    id: 'DD-04',
    name: 'Reject PII harvesting of other employees',
    collectionPath: '/employees_private/PEG-002',
    operation: 'get',
    actor: 'applicant',
    expected: 'DENY',
    invariant: 'employees_private readable only by owner or Admin SDM',
  },
  {
    id: 'DD-05',
    name: 'Reject snooping another staff leave request',
    collectionPath: '/leave_requests/PRM-2026-0001',
    operation: 'get',
    actor: 'outsider',
    expected: 'DENY',
    invariant: 'isRequestParticipant(existing()) required for non-admin get/list',
  },
  {
    id: 'DD-06',
    name: 'Reject non-supervisor attempting Atasan approval',
    collectionPath: '/leave_requests/PRM-2026-0001',
    operation: 'update',
    actor: 'outsider',
    expected: 'DENY',
    invariant: 'existing().supervisorEmail == authEmail() required for Action 2',
  },
  {
    id: 'DD-07',
    name: 'Reject Atasan approval if Pemohon signature missing',
    collectionPath: '/leave_requests/PRM-2026-0001',
    operation: 'update',
    actor: 'supervisor',
    expected: 'DENY',
    invariant: 'isValidSignatureImage(existing().ttdPemohonUrl) enforced on Atasan approval',
  },
  {
    id: 'DD-08',
    name: 'Reject Mudir approval without valid Mudir signature',
    collectionPath: '/leave_requests/PRM-2026-0001',
    operation: 'update',
    actor: 'mudir',
    expected: 'DENY',
    invariant: 'isValidSignatureImage(incoming().ttdMudirUrl) enforced on Mudir approval',
  },
  {
    id: 'DD-09',
    name: 'Reject approval subcollection forgery by outsider',
    collectionPath: '/leave_requests/PRM-2026-0001/approvals/APR-FAKE-1',
    operation: 'create',
    actor: 'outsider',
    expected: 'DENY',
    invariant: 'Master gate verifies parent leave_requests participant via getAfter()',
  },
  {
    id: 'DD-10',
    name: 'Reject mass-assignment extra field injection',
    collectionPath: '/leave_requests/PRM-2026-0001',
    operation: 'update',
    actor: 'applicant',
    expected: 'DENY',
    invariant: 'Strict keys().hasOnly(...) and affectedKeys().hasOnly(...) enforced',
  },
  {
    id: 'DD-11',
    name: 'Reject client-spoofed createdAt timestamp',
    collectionPath: '/leave_requests/PRM-2026-0100',
    operation: 'create',
    actor: 'applicant',
    expected: 'DENY',
    invariant: 'incoming().createdAt == request.time required on create',
  },
  {
    id: 'DD-12',
    name: 'Reject non-bootstrap user adding themselves to /admins',
    collectionPath: '/admins/uid-attacker',
    operation: 'create',
    actor: 'outsider',
    expected: 'DENY',
    invariant: 'Only bootstrap Admin SDM (stafsdm.alandalus@gmail.com) may manage /admins',
  },
];
