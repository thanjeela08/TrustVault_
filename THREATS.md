# THREATS.md — How I protect TrustVault

## 1. Purpose

I built TrustVault to let people store confidential documents and share them with specific users under explicit permissions. The security promises I am working toward are straightforward: the wrong person must not be able to access a file, revoked access must stop working on the next request, and the audit history must make changes detectable.

This is my threat model for the hackathon. I use it to explain what can go wrong, what I implemented to reduce each risk, and how I test those protections. I do not treat a button, route or code comment as proof by itself. I record test evidence separately from checks I still need to run against the deployed application.

## 2. Assets and trust boundaries

### What I am protecting

- Confidential document bytes stored in a private Supabase Storage bucket.
- User identities, password hashes and server-side sessions.
- Document ownership and metadata in MongoDB Atlas.
- Share records, recipients, permissions and revocation state.
- Audit events, audit-chain head and external audit checkpoints.
- Original SHA-256 checksums used to detect document-content changes.
- Secrets: MongoDB URI, Supabase service-role key and session secret.

### Where I draw the trust boundaries

- **Browser / React frontend:** I treat the browser as untrusted. A user can edit JavaScript, change IDs, call APIs directly and ignore hidden or disabled controls.
- **Express backend:** this is my authorization boundary. It must authenticate the session and authorize every protected operation on the server.
- **MongoDB Atlas:** I use it to store identity, session, document, share and audit metadata.
- **Supabase Storage:** I keep the document bucket private. Browser users must not receive general public access to stored documents.
- **GitHub and Render:** I store source code and deployment configuration here, but keep secrets in ignored local environment files or Render environment settings.

## 3. Threats I considered, controls I use, and how I test them

| ID / Challenge requirement | Threat | Required control | Verification test | What I have verified so far |
|---|---|---|---|---|
| T1 — G1 | An unauthenticated visitor retrieves a private document. | Require a valid server-side session and authorize every view/download request. | Sign out and call the view and download endpoints directly using a known document ID. Expect denial and no document bytes. | Authentication middleware and protected document routes exist. A deployed signed-out direct-API test still needs to be recorded. |
| T2 — G1 | A user changes a document ID to access another user's file (IDOR). | Resolve the document on the server and verify ownership or an active share for the authenticated user. Never trust a client-supplied owner ID. | Create owner A, recipient B and unrelated user C. Share A's document with B only. Try the same ID as C and as a signed-out visitor. Both must be denied. | Backend test `document view and download authorization enforces owner, active share, and permission` passed in the latest reported seven-test run. Repeat the scenario against the deployed URL. |
| T3 — G2 | A recipient continues to access a document after I revoke access. | Every view/download request must query current ownership/share state. Do not rely on a reusable public URL or long-lived signed download URL that bypasses the backend. | As B, view/download A's document. Revoke as A. Immediately retry both requests as B with the same ID. Both must fail. | Controllers use active-share authorization. A complete post-revocation production test has not yet been reported. |
| T4 — G3 | A view-only recipient downloads a file by calling the API directly. | View and download must be distinct authorization intents. The download endpoint must require download permission server-side. | Share with B as `view`; preview should work but direct download must fail. Repeat with `download`; download should work while the share is active. | Latest reported backend test suite includes view/download permission enforcement. Deployed direct-API permission tests remain to be recorded. |
| T5 — G4 | A non-owner shares, revokes or deletes another user's document by supplying its ID. | Check the authenticated owner against the stored document owner on every mutation. Admin exceptions, if any, must be explicit and server-enforced. | As B/C, call share, revoke and delete endpoints using A's document ID. Expect denial and no database/storage state change. | I ran the backend test `owner mutation lookups include the authenticated owner and active share`, and it passed. I still need to verify every mutation route against the deployed application. |
| T6 — G5 | An application route edits or deletes historical audit records. | Audit history is read-only through application routes. Use append-only event creation and restricted database privileges; no ordinary application route may update/delete historical audit events. | Inspect routes and MongoDB role grants. Attempt audit update/delete through the app using ordinary accounts. Both must be unavailable or denied. | I have audit services and verification code in place. I still need to configure and verify the restricted MongoDB audit-role permissions in production. |
| T7 — G5 | An audit event is modified, deleted, reordered or detached from the chain. | Link events using hashes; maintain a protected chain head; anchor history externally; fail verification for a changed payload, missing event, incorrect previous hash or inconsistent head/checkpoint. | In an isolated test database, verify a valid chain, then modify an event, delete one, break a link, remove a checkpoint and simulate rollback. Each tampered state must fail verification. | The seven-test backend run I completed passed the checks for modified, deleted and inconsistent events, as well as missing checkpoints and rollback behind the external anchor. I still need to run the anchoring script against production and verify its output. |
| T8 — G5 | A required event is missing or duplicated. | Record exactly one successful event for each required action: UPLOAD, SHARE, VIEW, DOWNLOAD, REVOKE and LOGIN. Each event needs the actor, action, document where applicable and timestamp. SHARE/REVOKE must include the affected recipient; SHARE must include permission. | Execute each action once and assert exactly one matching event with correct actor, document, recipient, permission and timestamp. Test failure paths and retries for duplicates or misleading success records. | I revised the audit code, but the seven tests I ran do not establish exactly-once coverage for all six required events. I still need event-level integration tests for each action. |
| T9 | Owner cannot determine who received, viewed, downloaded or lost access to a shared document. | Store recipient identity in SHARE and REVOKE metadata. Expose an owner-authorized, read-only audit view for documents I own. | Share with B, view/download as B, revoke B; owner must see recipient/actor identities and timestamps. User C must not retrieve A's audit history. | I designed my owner-facing Audit Log to show SHARED, VIEW, DOWNLOAD and REVOKE. I still need to confirm that the page and endpoint are deployed and test them before claiming this requirement is complete. |
| T10 | Stored document content changes while its metadata remains unchanged. | Calculate SHA-256 at upload, store the original checksum, recompute from the actual stored bytes before serving and reject a mismatch. Legacy files without a checksum must be labelled unverified, not verified. | Upload a known file and compare checksum. In an isolated test, alter stored bytes and confirm view/download is refused and I receive an integrity warning. Test a legacy no-checksum document. | I added `documentIntegrityService.js` and checksum tests. The seven-test run passed the verified/mismatched/legacy checksum comparison. I still need an end-to-end tamper test against the actual Supabase-stored file. |
| T11 | Session theft, fixation or cross-origin requests compromise an account. | Use server-side sessions in MongoDB; regenerate session on login; use HttpOnly, Secure-in-production and appropriate SameSite cookie settings; trust the deployment proxy correctly; restrict origins and protect state-changing operations. | Check session ID changes after login, cookie flags in production, logout invalidation and rejection after logout. Test requests from an untrusted origin. | In `app.js`, I configure MongoStore, `HttpOnly`, `SameSite=Lax`, `Secure` in production and proxy trust. I still need to verify the live cookie flags and logout behavior on the deployed host. |
| T12 | Malicious or oversized uploads exhaust resources or store an unexpected file. | Enforce size/type limits server-side; validate detected file type, not only extension; use generated storage keys; clean up partial uploads/metadata on failures. | Bypass the UI and send disallowed/oversized files directly to the API. Confirm rejection and no orphaned object or metadata. | I need to review my upload middleware and server-side validation, then run direct API tests for file size, type and cleanup behavior against the deployment. |
| T13 | Secrets leak through Git or frontend bundles. | Ignore `.env` and secret files; commit only placeholder templates; keep Supabase service-role key and session secret on the backend; never use a `VITE_` prefix for secrets. | Check `git check-ignore -v backend/.env`; inspect staged filenames, repository history and built frontend bundle for secrets. | I verified that `backend/.env` is ignored and `.env.example` can be committed. I continue to check staged files and deployment settings before publishing changes. |
| T14 | Document is accessed using a public object URL or storage path that bypasses revocation. | Keep the bucket private; do not expose public URLs or reusable signed download links; route reads through authenticated server-side authorization. | Attempt direct unauthenticated browser access to the storage object. Confirm it is denied. After revocation, retry the backend route and any previously known URL/path. | I confirmed that the `Encriva-Document` bucket has `public = false` and that the Storage migration completed successfully. I still need to test actual production access behavior. |

## 4. My owner-facing Audit Log

For the sharing-focused Audit Log, I chose to show these four activity types:

- **SHARED** — document name, recipient name/email, permission granted and timestamp.
- **VIEW** — document name, viewer name/email and timestamp.
- **DOWNLOAD** — document name, downloader name/email and timestamp.
- **REVOKE** — document name, affected recipient, revoking owner and timestamp.

LOGIN and UPLOAD must still be recorded in the backend audit chain because the challenge explicitly requires them. They may be excluded from this sharing-focused owner interface. I restrict each owner to the history of their own documents; one owner must not see another owner's document history.

## 5. Tests I must complete for the challenge

These are the release tests I need to run against the deployed application. I will mark a box only after I run the test and record its actual result.

### G1 — No unauthorized access

- [ ] Signed-out direct view request is denied and returns no file bytes.
- [ ] Signed-out direct download request is denied and returns no file bytes.
- [ ] Unrelated user cannot view another owner's document by changing its ID.
- [ ] Unrelated user cannot download another owner's document by changing its ID.
- [ ] Recipient can access only documents with an active share.

### G2 — Immediate revocation

- [ ] Recipient can access a document before revocation at the granted permission level.
- [ ] Owner revokes the recipient's access.
- [ ] The recipient's next view request is rejected.
- [ ] The recipient's next download request is rejected.
- [ ] A previously known document ID or object path cannot bypass revocation.

### G3 — Permission enforcement

- [ ] View-only recipient can view but cannot download through direct API calls.
- [ ] Download recipient can view and download while the share remains active.
- [ ] Only I can change the share permission.

### G4 — Owner-only controls

- [ ] Non-owner cannot share another user's document.
- [ ] Non-owner cannot revoke another user's share.
- [ ] Non-owner cannot delete another user's document.
- [ ] Any administrator exception is explicitly authorized server-side and limited to challenge requirements.

### G5 — Complete, tamper-evident audit trail

- [ ] Successful upload creates exactly one UPLOAD event.
- [ ] Successful login creates exactly one LOGIN event.
- [ ] Successful share creates exactly one SHARE event with recipient and permission.
- [ ] Successful view creates exactly one VIEW event with the viewer as actor.
- [ ] Successful download creates exactly one DOWNLOAD event with downloader as actor.
- [ ] Successful revoke creates exactly one REVOKE event with the affected recipient.
- [ ] Owner can retrieve only the audit history for their own documents.
- [ ] Historical entries remain verifiable after new events are appended.
- [ ] Modified, deleted, reordered or inconsistent entries fail verification.
- [ ] Missing external checkpoints or rollback behind an external anchor fail verification.
- [ ] No app route lets a user edit or delete historical events.

### Document integrity

- [ ] New upload stores a SHA-256 checksum for original content.
- [ ] Unchanged stored bytes pass verification.
- [ ] Changed stored bytes fail verification and are not served.
- [ ] Legacy document without a checksum is displayed as unverified.

## 6. Evidence I have recorded so far

The following are the results I observed or recorded during development. They do not replace the deployed tests that are still unchecked above.

### Backend automated tests

On 9 December 2026, I ran:

```powershell
npm test --prefix backend
```

The test runner reported **7 tests passed, 0 failed**:

1. Document view and download authorization enforces owner, active share, and permission.
2. Owner mutation lookups include the authenticated owner and active share.
3. A missing document cannot be viewed or downloaded.
4. Audit verification accepts historical events and new metadata events.
5. Audit verification detects modified, deleted, and inconsistent events.
6. Audit verification detects missing checkpoints and database rollback behind the external anchor.
7. Document checksum comparison distinguishes verified, mismatched, and legacy files.

These results demonstrate the listed automated tests only. They do not prove every G1–G5 path or exactly-once event recording in production.

### Build and deployment

- The frontend production build completed successfully with Vite on 9 December 2026.
- My first Render build failed because `vite` was not found when frontend development dependencies were omitted.
- I corrected the build command to install frontend development dependencies with `npm ci --include=dev --prefix frontend`.
- The next Render build completed successfully.
- I deployed the application at `https://trustvault-peui.onrender.com` and checked `/api/health`, which returned a successful result.

### Supabase storage migration

- I checked the production bucket `Encriva-Document` and confirmed that it is private (`public = false`).
- The migration was corrected to compare `bucket_id` as text rather than casting it to UUID.
- The corrected migration executed successfully and Supabase returned “Success. No rows returned”.
- Production audit-history anchoring via `backend/scripts/anchorAuditHistory.js` had not yet been confirmed as completed at the time this document was prepared.

## 7. Limitations I understand

- I use SHA-256 to detect changed document bytes by comparing them with a trusted original checksum. I must also protect the checksum and the audit trail that records relevant operations.
- I use the hash chain and external checkpoint verification to detect unauthorized changes. I understand that this does not make a compromised database administrator or backend harmless by itself.
- I cannot erase a copy after a recipient has legitimately downloaded it and saved it outside TrustVault. Revocation prevents future access through TrustVault; it cannot recall an existing local copy.
- I treat a VIEW event as evidence that the authenticated view endpoint successfully served the document. It does not prove that a person read or understood the file.
- I treat a DOWNLOAD event as evidence that the authenticated download operation succeeded. It does not prove that the recipient opened or read the downloaded copy.
- I understand that a successful health check proves only that the service responded. It does not prove G1–G5.
- I will keep my GitHub repository private until the hackathon deadline, as the challenge requires.

## 8. My release checklist

- [ ] I must configure and verify restricted production MongoDB permissions for `auditlogs` and `auditheads`.
- [ ] I must run `anchorAuditHistory.js` once against the intended production database and verify its output.
- [ ] I must confirm Render production environment variables are correct and secret.
- [ ] I must confirm the Supabase bucket is private and the migration is active.
- [ ] I must run the full G1–G5 direct API test matrix against the public deployment.
- [ ] I must run document checksum tests against actual private Supabase storage.
- [ ] I must confirm no secrets appear in Git history or frontend build output.
- [ ] I will record the date, environment, test data, request/result and evidence for each completed checklist item.
- [ ] I will update this document only with tests I actually execute and results I observe.
