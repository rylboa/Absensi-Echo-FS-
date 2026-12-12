# Firestore Security Specification — Echo F/S Absensi

## Phase 0: Data Invariants & Master Source of Truth

1. **Identity & Authentication Invariant**:
   - Every employee read/write requires an authenticated Firebase session (`request.auth != null`), supporting verified Google accounts on Web and Firebase Anonymous Auth on the Android APK.
   - Admin privileges strictly require a verified Google email (`request.auth != null && request.auth.token.email_verified == true`) and derive exclusively from `/admins/{uid}` existence or the bootstrapped runtime admin email (`rylboa@gmail.com`). Anonymous accounts or unverified emails can never acquire admin access.
2. **Employee Profile Isolation Invariant**:
   - `employees/{userId}` can only be read, created, or updated by `request.auth.uid == userId` (or read/deleted by `isAdmin()`).
   - `list` on `employees` is completely forbidden to prevent cross-employee PII scraping.
   - `uid` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
3. **Meeting Session Control Invariant**:
   - Only `meeting_sessions/current` is readable via `get` by verified users (no PII is stored in `meeting_sessions/current`), and `list` is forbidden.
   - Only verified Admins (`isAdmin()`) can create, update, or delete `meeting_sessions/current`, and `updatedBy` must equal `request.auth.uid` with `updatedAt == request.time`.
4. **Attendance Immutability & Uniqueness Invariant**:
   - `attendance/{recordId}` requires an existing `employees/{request.auth.uid}` profile on create (`exists()`).
   - Employees can only create records with `uid == request.auth.uid`, deterministic `recordId == tanggal + '_' + request.auth.uid`, valid `ECHO-YYYYMMDD-XXXXXX` QR format, `status` in `['HADIR', 'TERLAMBAT']`, and `createdAt == request.time`.
   - Employees cannot update or delete attendance records (`allow update: if isAdmin() ...`, `allow delete: if isAdmin()`).
   - `allow list` on `attendance` strictly checks `resource.data.uid == request.auth.uid || isAdmin()`, preventing employees from listing other employees' attendance records.

## The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)

1. **Shadow/Ghost Field on Employee Create**: `{ uid: "u1", nama: "Budi", departemen: "Ops", jabatan: "Tech", createdAt: serverTimestamp, updatedAt: serverTimestamp, isAdmin: true }` -> Blocked by `hasOnly(...)`.
2. **Identity Spoofing on Employee Create**: User `u1` creates `employees/u2` with `uid: "u2"` -> Blocked by `isOwner(userId)` and `incoming().uid == request.auth.uid`.
3. **Immutable UID Tampering on Employee Update**: User `u1` updates `employees/u1` changing `uid` -> Blocked by `affectedKeys().hasOnly(...)` and `incoming().uid == existing().uid`.
4. **Timestamp Forgery on Employee Create**: User `u1` sets `createdAt` to client `Date` instead of `request.time` -> Blocked by `incoming().createdAt == request.time`.
5. **1MB String Resource Poisoning**: `nama` of length `2000` characters -> Blocked by `data.nama.size() <= 100`.
6. **Path ID Poisoning**: Document ID `"../bad/id!"` or >128 chars -> Blocked by `isValidId()`.
7. **Unverified Email Admin Spoof**: Token with `email: "rylboa@gmail.com"` and `email_verified: false` -> Blocked by `request.auth.token.email_verified == true`.
8. **Non-Admin Modifying Meeting Session**: Regular employee attempts to update `meeting_sessions/current` (`activeQrToken` or `clockOverrideHours`) -> Blocked by `isAdmin()`.
9. **Orphan Attendance Check-In**: Authenticated user without an `employees/{uid}` profile attempts to create `attendance/{recordId}` -> Blocked by `exists(/databases/.../employees/$(request.auth.uid))`.
10. **Invalid QR Token Format on Attendance**: Employee submits `qrCode: "FAKE-123"` -> Blocked by `matches('^ECHO-[0-9]{8}-[A-Z0-9]{6}$')`.
11. **Employee Modifying/Deleting Attendance Status**: Employee attempts to update `attendance/{id}` from `TERLAMBAT` to `HADIR` or delete it -> Blocked by `isAdmin()`.
12. **Blanket List Scraping by Employee**: Employee runs `getDocs(collection(db, 'attendance'))` without `where('uid', '==', auth.uid)` -> Blocked by `allow list: if isVerifiedUser() && (resource.data.uid == request.auth.uid || isAdmin())`.
