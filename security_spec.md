# Security Specification — SIM Izin & Cuti Pegawai Al-Andalus

## 1. Data Invariants
1. **Verified Identity Required**: Every read/write to operational collections requires `request.auth != null && request.auth.token.email_verified == true`.
2. **PII Isolation (Split Collection)**: Staff PII (`email`, `nomorTelepon`, `nip`, `role`) is stored strictly in `/employees_private/{empId}` and is readable ONLY by the owner matching `email` or `isAdmin()`. Public non-PII routing metadata (`namaLengkap`, `unit`, `jabatan`, `statusAktif`) lives in `/employee_directory/{empId}`.
3. **Mandatory Applicant Signature**: No non-admin user can create or transition a `/leave_requests/{reqId}` document into `MENUNGGU PERSETUJUAN ATASAN` without a valid base64 image signature (`ttdPemohonUrl` starting with `data:image/` and length >= 350 and <= 55000).
4. **Action-Based Workflow Transitions & Terminal Locking**:
   - Once `statusPermohonan == 'DIARSIPKAN'`, non-admins cannot modify the request.
   - Supervisors can ONLY modify supervisor decision fields when `existing().statusPermohonan == 'MENUNGGU PERSETUJUAN ATASAN'` and `existing().supervisorEmail == authEmail()`. Approving (`MENUNGGU PERSETUJUAN MUDIR`) requires BOTH valid existing `ttdPemohonUrl` and valid incoming `ttdAtasanUrl`.
   - Mudir can ONLY modify mudir decision fields when `existing().statusPermohonan == 'MENUNGGU PERSETUJUAN MUDIR'` and `existing().mudirEmail == authEmail()`. Approving (`DISETUJUI`) requires valid incoming `ttdMudirUrl`.
5. **Master Gate on Subcollection**: `/leave_requests/{reqId}/approvals/{approvalId}` fetches parent `/leave_requests/{reqId}` via `get()` and enforces parent existence and participant/admin authorization.
6. **Temporal Integrity**: `createdAt == request.time` on create and `updatedAt == request.time` on create/update; `createdAt` and `ownerUid` are immutable after create.
7. **Admin Privilege Boundary**: Admin status is derived solely from verified bootstrap email (`stafsdm.alandalus@gmail.com`) or existence of `/admins/$(request.auth.uid)`. Users can never self-assign admin roles.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated Read** on `/leave_requests/REQ-1` (`auth: null`).
2. **Unverified Email Spoofing**: Admin email `stafsdm.alandalus@gmail.com` with `email_verified: false`.
3. **Unsigned Submission to Atasan**: Non-admin creating `/leave_requests/REQ-UNSIGNED` with `statusPermohonan: "MENUNGGU PERSETUJUAN ATASAN"` and `ttdPemohonUrl: ""`.
4. **Identity Spoofing on Create**: Non-admin creating `/leave_requests/REQ-SPOOF` with `ownerUid: "other-uid"`.
5. **Shadow / Ghost Field Injection**: Creating `/leave_requests/REQ-GHOST` with extra field `isApprovedBypass: true`.
6. **State Shortcutting**: Applicant directly creating `/leave_requests/REQ-SKIP` with `statusPermohonan: "DISETUJUI"`.
7. **Self-Approval by Applicant**: Applicant updating own request from `MENUNGGU PERSETUJUAN ATASAN` to `MENUNGGU PERSETUJUAN MUDIR`.
8. **Terminal State Tampering**: Non-admin updating a request whose `statusPermohonan` is already `DIARSIPKAN`.
9. **PII Leak Attempt**: Regular user reading another employee's `/employees_private/PEG-002`.
10. **Self-Privilege Escalation**: Non-admin creating `/admins/{myUid}` to become `SUPER ADMIN`.
11. **ID Poisoning**: Creating `/leave_requests/invalid$id!with/junk` or > 128 chars.
12. **Client Timestamp Forgery / Value Poisoning**: Creating `/leave_requests/REQ-TIME` with a backdated `createdAt` or `alasan` exceeding 1000 chars.
