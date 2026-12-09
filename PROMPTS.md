# PROMPTS.md — My AI-assisted development log for TrustVault

I built TrustVault for a seven-day hiring challenge. I used AI tools as a development assistant when I needed help understanding an issue, reviewing an implementation, planning a feature, or preparing tests and deployment configuration. I made the final decisions about what belongs in my project, checked the suggestions against my code, and ran the commands and tests recorded here.

This document is my development log, not a claim that every line below is a verbatim transcript. Where I have shortened or cleaned up my original request for readability, I describe it as a summary. I do not invent prompts, test results, or features that I have not verified.

## 1. My working approach

I normally gave the AI one problem at a time, shared the relevant code or terminal output, and asked for a focused change. I then applied the change, ran the application or tests, and came back with the result. When a suggestion did not match my intended workflow or caused an issue, I explained what I actually wanted and asked for a correction.

I did not treat generated code as automatically correct. This mattered most for access control, audit history, database migrations, and deployment.

## 2. Prompts and decisions from my development

### A. Changing the My Shares workflow

**What I asked for (cleaned-up summary):** In My Shares, replace the upload action with a Share Document button. When I click it, open a form where I can select a document I already uploaded, enter the recipient's email, and choose the permission.

**What I decided:** My Shares is for managing documents I have shared. Uploading a new file belongs in document management; sharing should select an existing document. I checked the popup in the browser and reported that the document selector, recipient field, and permission options were working.

**What I learned:** I need to explain the intended user workflow before changing the UI. A button label alone is not enough; the action behind it must match the purpose of the page.

### B. Deciding what belongs in the Audit Log

**What I asked for (summary):** Help me decide what a person who shared a document should see in the Audit Log and whether I need a separate administrator dashboard.

**Where the AI's first direction did not match my requirement:** The initial advice focused too much on building a separate admin dashboard. I pointed out that I, as the person sharing a document, need to know who received it, who viewed it, who downloaded it, and when I revoked access.

**What I added to the Audit Log:** I expanded the activity shown in my dashboard to include the account and document actions I wanted to track:

- **LOGIN** — when I logged in to my account.
- **UPLOAD** — when I uploaded a document.
- **SHARED** — which document I shared, who received it, and the permission I granted.
- **MY VIEWS** — the documents I viewed and the recorded date and time.
- **MY DOWNLOADS** — the documents I downloaded and the recorded date and time.
- **ACCESS REVOKED** — whose access I revoked and when.

I want these entries to be based on actual recorded activity. The actor, document, recipient where applicable, permission where applicable, and timestamp must come from the backend records rather than being guessed by the frontend.

**What I learned:** The problem statement, not the number of dashboard screens, should drive my UI decisions. I wanted the Audit Log to help me understand my own document activity as well as sharing and access activity involving documents I own.

### C. Distinguishing document integrity from audit integrity

**What I asked for (summary):** Explain whether the AuditLog and AuditHead design tells me if the actual document file was modified.

**My understanding after reviewing the design:** These are separate protections. I use a SHA-256 checksum to compare a stored document with the checksum recorded for it. I use the hash-linked audit records, `AuditHead`, and external checkpoints to detect changes to the audit history. One does not replace the other.

**What I learned:** I should not describe a valid audit chain as proof that the file itself is unchanged. Each security claim needs its own implementation and test.

### D. Reviewing the hard-gate requirements and audit consistency

**What I asked for (summary):** Compare my implementation with G1–G5 and identify what still needs testing or correction before I submit.

**What the review exposed:** Unit tests with mocked database calls were useful, but they did not prove that authenticated API requests, production database permissions, or a live replica set behaved correctly. The review also identified possible inconsistencies when an audit event was committed but a later checkpoint or storage operation failed.

**What I did next:** I used Codex to improve consistency between document/share mutations and their audit events. The changes I reported included MongoDB transactions, an audit checkpoint outbox, retryable checkpointing, soft deletion with retryable storage cleanup, and authorization rechecks when recording view/download events. I also updated the MongoDB permissions guidance for `auditoutboxes`.

**Test result I reported:** After those changes, I reported that Codex ran 14 backend tests successfully. Those tests used mocked MongoDB sessions. They did not prove behavior against a live MongoDB replica set or production Supabase, so I still need that verification.

**What I learned:** If an operation succeeds but its audit record does not, or an audit record says an operation succeeded when it did not, the history becomes misleading. I need the state change and audit event to commit consistently, and I need external checkpointing to be retryable.

### E. Fixing my Render deployment

**What I asked for (summary):** Help me deploy the existing React/Vite frontend and Express backend as one Render web service, using my `render.yaml` and keeping the GitHub repository private.

**Problem I encountered:** The first Render build failed with:

```text
sh: 1: vite: not found
```

**What I changed:** The frontend build needed Vite, which was installed as a development dependency. I changed the Render build command to install frontend development dependencies:

```bash
npm ci --prefix backend && npm ci --include=dev --prefix frontend && npm run build --prefix frontend
```

**What happened next:** The next Render build succeeded. I deployed TrustVault at `https://trustvault-peui.onrender.com` and opened `/api/health`; I reported that the health endpoint returned a successful response.

**What I learned:** A local build passing does not prove the hosting build environment installs the same dependencies. I used the actual Render logs to find the missing command dependency instead of changing unrelated backend code.

### F. Correcting my Supabase migration

**What I asked for (summary):** Help me review the Storage migration before applying it to my production Supabase project.

**What I checked:** I queried `storage.buckets` and confirmed that my `Encriva-Document` bucket had `public = false`.

**Correction made:** The first migration version compared `bucket_id` using a UUID cast. I changed it to compare against the actual text bucket ID, `Encriva-Document`. I also corrected the trigger return behavior so an ordinary update returns `NEW`, an ordinary delete returns `OLD`, and audit-checkpoint paths raise an exception.

**What happened next:** I ran the corrected SQL in Supabase and received `Success. No rows returned`, which was the expected result for the DDL statements. That confirms the query executed; I still need to verify the deployed policy and trigger behavior with targeted tests.

**What I learned:** I should inspect the real schema and understand a trigger's behavior before running a production migration. A successful SQL execution is not the same as a complete security test.


### G Authentication and Session Management

**Task**

Implement user registration, login, logout and secure session management so that each user can access only their own account and documents.

**AI assistance**

- Helped implement registration and login APIs using Node.js and Express.
- Helped integrate bcrypt for securely hashing passwords before storing them in MongoDB.
- Helped configure Express sessions with MongoDB session storage using `connect-mongo`.
- Helped implement authentication middleware to protect routes that require a logged-in user.
- Helped connect the React login and registration forms to backend APIs using Axios.
- Helped configure `withCredentials: true` so session cookies are included in frontend API requests.
- Helped configure HTTP-only session cookies and secure cookie settings for production.

**My implementation and testing**

- I implemented registration, login and logout functionality.
- I verified that passwords are stored as hashes rather than plain text.
- I tested registration and login using separate user accounts.
- I checked that a logged-in session remains active after refreshing the browser.
- I tested logout and verified that protected requests are rejected after the session ends.
- I tested account isolation by logging in with two different accounts and checking that each account accesses its own data.

**What I learned**

I understood why authentication and authorization are different. Authentication identifies who is logged in, while authorization determines what that user is allowed to access. I also learned why session data should be stored on the server instead of relying only on frontend state.

## 3. Test and deployment evidence I have recorded

I keep the results separate from things that still need verification.

### Results I personally reported

- An earlier backend test run reported **7 passed, 0 failed**.
- After my audit consistency changes, I reported **14 backend tests passed**. Those tests used mocked MongoDB sessions.
- `git diff --check` passed after the audit consistency changes.
- The frontend Vite production build succeeded locally.
- Render initially failed because Vite was not found; after I changed the build command to install frontend development dependencies, Render reported `Build successful`.
- The deployed application is available at `https://trustvault-peui.onrender.com`.
- I opened `/api/health` and reported a successful health response.
- I confirmed that the Supabase `Encriva-Document` bucket is private (`public = false`).
- I ran the corrected Supabase Storage migration and received `Success. No rows returned`.

These are the results I reported during development. They are not a claim that every G1–G5 test has passed against the deployed application.



## 4. What I learned about using AI on this project

1. I should challenge an AI suggestion when it does not match the problem statement or the workflow I want. I did this when I clarified that the Audit Log is useful to me as the person sharing documents, not only to an administrator.
2. I should inspect SQL before executing it against production. The bucket ID type and trigger return behavior both mattered.
3. I should keep the repository private until the challenge deadline and keep all secrets out of Git.
4. I must understand the code I submit. AI assistance does not transfer responsibility for the implementation or its security claims.

## 5. How I will maintain this file

When I use AI for another substantial change, I will add a new entry with:

- The date and the problem I was solving.
- The prompt I actually used, or a clearly labelled summary if I did not preserve the exact wording.
- The files or code I inspected.
- The suggestion I accepted, changed, or rejected.
- Any mistake or regression I found and how I corrected it.
- The command or manual test I ran and its actual output.
- Anything that remains unverified.

I will not invent AI mistakes, prompts, test results, or security guarantees to make this document look more complete. This is my record of how I used AI while building TrustVault and how I checked its suggestions.
