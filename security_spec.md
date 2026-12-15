# Security Specification — Adivaani Shoonya Platform

## 1. Data Invariants
1. **Identity Integrity**: Every user-created record (`datasets`, `dataset_versions`, `projects`, `processing_jobs`, `files`, `annotations`, `reviews`, `superchecks`, `audit_logs`, `dictionary_entries`, `saved_phrases`, `language_resources`, `jago_messages`) must bind `ownerId` / `userId` / `authorId` / `reviewerId` / `supercheckerId` / `actorId` directly to `request.auth.uid`.
2. **Email Verification Gate**: All authenticated writes require `request.auth.token.email_verified == true`.
3. **Anti-Privilege-Escalation**: Non-admin users creating `/users/{userId}` can only register with `role: "Annotator"` and cannot modify `role` or `active`. Only verified Administrators can assign or modify user roles.
4. **Strict Key Allowlisting & Size Bounds**: Every collection validates required keys (`hasAll`), allowed keys (`hasOnly`), string max lengths, numeric bounds, and enum allowlists in `isValid[Entity]()`, plus `affectedKeys().hasOnly(...)` on every update action.
5. **PII Isolation**: User email addresses reside solely in `/users/{userId}`, readable only by the document owner or verified Administrators. Public collaborator lookup uses `/user_directory/{userId}` with zero PII.
6. **Temporal Integrity**: `createdAt` equals `request.time` on creation and is immutable on update; `updatedAt` equals `request.time` on update.
7. **Terminal State Locking**: Tasks in terminal states (`Approved`, `Rejected`) cannot be modified by non-Administrators.

## 2. Adversarial "Dirty Dozen" Test Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read/Write**: Read `/projects/proj-1` with `auth == null`.
2. **Unverified Email Write**: Create `/datasets/ds-1` with `auth.token.email_verified == false`.
3. **Self-Assigned Admin Role**: Create `/users/attacker` with `{ uid: "attacker", role: "Administrator", ... }`.
4. **Role Escalation Update**: Update `/users/user-1` changing `role` from `"Annotator"` to `"Administrator"` as `user-1`.
5. **Cross-User PII Read**: Read `/users/victim-uid` as `attacker-uid` (non-admin).
6. **Shadow Field Injection**: Create `/projects/p-1` including an undeclared field `isVerified: true`.
7. **ID Poisoning (1.5KB ID)**: Create `/projects/<1500-char-id>` with oversized document ID.
8. **Oversized String DoW**: Create `/processing_jobs/j-1` with `inputSummary` exceeding 5000 chars.
9. **Identity Spoofing**: Create `/annotations/a-1` with `authorId: "someone-else"`.
10. **Immutable Field Tampering**: Update `/tasks/t-1` attempting to alter `createdAt` or `projectId`.
11. **Terminal Task Bypass**: Non-admin attempts to update `/tasks/t-approved` whose existing status is `"Approved"`.
12. **Blanket User List Scraping**: Non-admin queries `/users` without `where("uid", "==", request.auth.uid)`.
