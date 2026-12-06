# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict PII Isolation**: `/users/{userId}` contains `email` and profile PII. Only the authenticated, email-verified user whose `request.auth.uid == userId` may `get`, `create`, `update`, or `delete` their own document. Blanket `list` on `/users` is forbidden (`allow list: if false`).
2. **Master Gate Relational Sync**: Every subcollection document under `/users/{userId}/tables/{tableId}`, `/users/{userId}/dashboards/{dashboardId}`, `/users/{userId}/integrations/{integrationId}`, and `/users/{userId}/workspaceLogs/{logId}` requires the parent `/users/{userId}` document to exist via `exists(/databases/$(database)/documents/users/$(userId))` and `userId == request.auth.uid`.
3. **Immutable Identity & Temporal Integrity**: `uid`/`ownerId` and `createdAt` are immutable after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
4. **Bounded Fields & Arrays**: Every string enforces `.size()` limits matching `firebase-blueprint.json`. `columnNames` is strictly bounded (`<= 100` entries, first element verified as string when non-empty).
5. **Immutable Audit Logs**: `workspaceLogs` documents cannot be updated after creation (`allow update: if false`).

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Cross-Tenant PII Read**: User B attempts `get /users/userA`.
2. **User Directory Scraping**: Any user attempts `list /users`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts `create /users/{uid}`.
4. **Identity Spoofing on Create**: User A attempts `create /users/userA/tables/tbl_1` with `ownerId: "userB"`.
5. **Shadow / Ghost Field Injection**: User A attempts `create /users/userA` with extra field `isAdmin: true`.
6. **ID Poisoning Attack**: User A attempts `create /users/userA/dashboards/../../../evil$id` or a 200-char ID.
7. **Orphaned Subcollection Write**: User A attempts `create /users/userA/tables/tbl_1` before `/users/userA` exists.
8. **Backdated Timestamp Tampering**: User A supplies a forged `createdAt` timestamp instead of `request.time`.
9. **Immutable Field Mutation**: User A attempts `update /users/userA/dashboards/d_1` modifying `ownerId` or `createdAt`.
10. **Value Poisoning on Update**: User A attempts `update /users/userA/integrations/int_1` with `status: "hacked"` or 1MB `notes`.
11. **Unbounded Array Denial-of-Wallet**: User A attempts `create /users/userA/tables/tbl_1` with 101 `columnNames` or non-string first element.
12. **Audit Log Tampering**: User A attempts `update /users/userA/workspaceLogs/log_1` to alter `status` from `"error"` to `"success"`.
