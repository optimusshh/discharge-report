# DischAI Firestore Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` belongs strictly to the authenticated, email-verified Google user whose `request.auth.uid == userId`.
2. Users cannot assign or mutate privilege fields (`role`, `isAdmin`, `permissions`). Admin access is strictly checked against the verified runtime email (`jiwanarchana@gmail.com` with `email_verified == true`).
3. Every `/users/{userId}/summaries/{summaryId}` document must have `ownerId == userId == request.auth.uid`, an allowlisted `specialty`, bounded string lengths on all fields, native Map structures for `hospitalDetails` and `patientDetails` with strict key allowlists, and `request.time` timestamps.
4. `ownerId` and `createdAt` are immutable after creation.
5. No blanket `isSignedIn()` reads or list queries exist anywhere in the ruleset.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Unauthenticated read** of `/users/u1/summaries/s1` -> `PERMISSION_DENIED`.
2. **Cross-user profile read** by `u2` on `/users/u1` -> `PERMISSION_DENIED`.
3. **Spoofed `email_verified: false`** claiming `jiwanarchana@gmail.com` reading `/users/u1` -> `PERMISSION_DENIED`.
4. **Self-assigned role** creating `/users/u1` with `{ ..., isAdmin: true }` -> `PERMISSION_DENIED`.
5. **Identity spoofing** creating `/users/u1/summaries/s1` with `ownerId: "u2"` -> `PERMISSION_DENIED`.
6. **Shadow/ghost field** creating `/users/u1/summaries/s1` with `{ ..., approvedByServer: true }` -> `PERMISSION_DENIED`.
7. **ID poisoning** creating `/users/u1/summaries/bad$id!...` -> `PERMISSION_DENIED`.
8. **Invalid specialty enum** creating summary with `specialty: "UnknownDept"` -> `PERMISSION_DENIED`.
9. **Client-spoofed `createdAt`** timestamp (not `request.time`) -> `PERMISSION_DENIED`.
10. **Mutating immutable `ownerId` or `createdAt`** during update -> `PERMISSION_DENIED`.
11. **Oversized field poisoning** (`corrected_transcript` > 35,000 chars) -> `PERMISSION_DENIED`.
12. **Unscoped cross-user list query** by `u2` on `/users/u1/summaries` -> `PERMISSION_DENIED`.
