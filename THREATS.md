# TrustVault — Threat Model

## 1. Project Overview

TrustVault is a secure document-sharing application designed to allow users to upload, view, share, and manage documents while enforcing access permissions and maintaining an auditable record of security-related activities.

The application uses a MERN-based architecture with:
- **Frontend:** React
- **Backend:** Node.js and Express.js
- **Database:** MongoDB Atlas with Mongoose
- **File Storage:** Supabase Storage
- **Authentication:** JWT-based authentication
- **Security Monitoring:** Audit logging and hash-chain-based integrity verification

This threat model identifies potential security risks affecting document confidentiality, access control, permission enforcement, ownership, and audit integrity.

## 2. Security Objectives

The primary security objectives of TrustVault are:

1. Ensure that users can access only documents they own or have been authorized to access.
2. Ensure that revoked permissions immediately prevent further document access.
3. Enforce document permission levels on the backend.
4. Restrict sensitive document operations to owners or authorized administrators.
5. Maintain a complete and tamper-evident audit trail of required security-related actions.

## 3. Assets to Protect

| Asset | Description | Security Concern |
|---|---|---|
| User accounts | Registered user identities and authentication information | Account compromise |
| JWT tokens | Credentials used to authenticate API requests | Unauthorized access |
| Documents | Files uploaded by users | Confidentiality and integrity |
| Document metadata | Document IDs, ownership and related information | Unauthorized modification |
| Sharing records | Recipient identities and permission levels | Unauthorized access |
| Storage objects | Files stored in Supabase Storage | Direct or unauthorized access |
| Audit records | Records of security-related activities | Modification, deletion or missing entries |
| Audit hashes | Hash values linking audit events | Tampering and integrity violations |
| MongoDB database | Persistent application data | Unauthorized database access |

## 4. Threat Actors

Potential threat actors include:

- **Unauthenticated attacker:** A person who attempts to access documents without logging in.
- **Authenticated malicious user:** A legitimate user attempting to access another user's documents.
- **Unauthorized recipient:** A user attempting to perform operations beyond their granted permission.
- **Compromised account:** An attacker using another user's stolen authentication credentials.
- **Insider or privileged user:** A person with legitimate system access attempting to misuse privileges.

## 5. Trust Boundaries

TrustVault contains several important trust boundaries:

1. **Browser to backend:** All client requests must be treated as untrusted.
2. **Backend to database:** Database operations must enforce ownership and authorization rules.
3. **Backend to file storage:** File access must be controlled by the backend's authorization decisions.
4. **User to shared document:** Access must depend on the current sharing permission and its status.
5. **Application to audit system:** Security-related operations must generate reliable audit events.

The frontend is not a trusted security boundary. Security decisions must be enforced by the backend.

## 6. Identified Threats and Mitigations

### T01 — Unauthorized Document Access

**Related guarantee:** G1

**Threat:** An authenticated user attempts to access another user's document by guessing or changing a document ID or directly calling an API endpoint.

**Attack scenario:**
1. User A uploads a document.
2. User B obtains or guesses User A's document ID.
3. User B sends a direct document-view or download request.
4. If the backend does not verify authorization, User B may access the document.

**Potential impact:**
- Exposure of confidential documents.
- Violation of user privacy.
- Unauthorized data disclosure.

**Required security controls:**
- Authenticate protected document requests.
- Verify document ownership or valid sharing permission on the backend.
- Enforce authorization on every document-access endpoint.
- Do not rely on frontend button visibility.
- Return an appropriate denial response for unauthorized access.

**Verification:**
- Attempt document access using another user's account.
- Change document IDs in API requests.
- Attempt direct view and download requests.

### T02 — Access After Permission Revocation

**Related guarantee:** G2

**Threat:** A recipient continues accessing a document after the owner revokes their permission.

**Attack scenario:**
1. User A shares a document with User B.
2. User B accesses the document successfully.
3. User A revokes User B's permission.
4. User B attempts to access the document using a previously working ID, link or token.

**Potential impact:**
- Continued unauthorized access.
- Exposure of documents after revocation.
- Failure of the document owner's access-control decision.

**Required security controls:**
- Check the current sharing status during every protected access request.
- Reject revoked sharing records.
- Prevent previously issued links or tokens from bypassing current authorization.
- Avoid relying exclusively on stale permission information.

**Verification:**
- Confirm access before revocation.
- Revoke access as the owner.
- Attempt access again using the same recipient account.
- Test previously issued links and tokens where supported.

### T03 — Permission Escalation

**Related guarantee:** G3

**Threat:** A user with limited permission attempts to perform an operation beyond their authorization.

**Attack scenario:**
1. User A shares a document with User B using `view` permission.
2. User B attempts to download the document.
3. User B attempts to modify sharing permissions.
4. If the backend fails to enforce permission levels, User B may gain unauthorized capabilities.

**Potential impact:**
- Unauthorized document downloads.
- Unauthorized sharing changes.
- Violation of document-owner permissions.

**Required security controls:**
- Enforce permission levels on the backend.
- Distinguish view and download operations.
- Allow only authorized owners to modify sharing settings.
- Validate permissions for every protected API operation.

**Verification:**
- Confirm that a view-only recipient can view the document.
- Attempt to download the document using the same account.
- Attempt to change sharing permissions.
- Verify that unauthorized operations are refused.

### T04 — Unauthorized Sharing, Revocation or Deletion

**Related guarantee:** G4

**Threat:** A user attempts to perform owner-only operations on another user's document.

**Attack scenario:**
1. User A owns a document.
2. User B obtains the document ID.
3. User B attempts to share, revoke access to, or delete User A's document.
4. If ownership checks are missing, the operations may succeed.

**Potential impact:**
- Unauthorized sharing.
- Removal of legitimate recipients.
- Document deletion.
- Loss of document availability.

**Required security controls:**
- Verify document ownership before sensitive operations.
- Permit administrator operations only through explicitly authorized roles.
- Enforce ownership checks on the backend.
- Reject requests involving documents owned by other users.

**Verification:**
- Attempt sharing another user's document.
- Attempt revoking another user's recipient.
- Attempt deleting another user's document.
- Verify that the original document and sharing records remain unaffected.

### T05 — Audit Log Modification or Deletion

**Related guarantee:** G5

**Threat:** An attacker attempts to modify or delete audit records to hide unauthorized activity.

**Attack scenario:**
1. A security-related operation occurs.
2. An attacker attempts to alter or remove its audit record.
3. If audit records are not protected, the activity may become difficult to detect or investigate.

**Potential impact:**
- Loss of accountability.
- Concealment of unauthorized operations.
- Reduced reliability of security investigations.

**Required security controls:**
- Restrict audit-record modification and deletion through application APIs.
- Record relevant security-related operations.
- Use hash-based integrity verification.
- Detect changes to previously recorded events.
- Protect audit data from unauthorized application-level access.

**Verification:**
- Inspect generated audit records.
- Attempt unauthorized modification or deletion through application APIs.
- Verify audit-chain integrity.
- Test whether integrity verification detects altered records.

### T06 — Missing or Duplicate Audit Events

**Related guarantee:** G5

**Threat:** Audit events may be missing or duplicated because of transaction failures, concurrent operations, retries or external service interruptions.

**Attack scenario:**
1. A user performs a security-related operation.
2. A database transaction or audit operation fails.
3. A retry occurs.
4. The system may record no event or create multiple events for the same operation.

**Potential impact:**
- Incomplete audit history.
- Incorrect activity records.
- Reduced reliability of security verification.

**Required security controls:**
- Use reliable audit-event persistence.
- Handle transaction failures safely.
- Implement appropriate retry handling.
- Prevent duplicate event creation.
- Verify audit-event sequence and integrity.

**Verification:**
- Check audit records after successful operations.
- Test retry and failure scenarios.
- Check for missing or duplicate events.
- Verify the resulting audit chain.

### T07 — Authentication Token Misuse

**Related guarantees:** G1, G2, G3 and G4

**Threat:** An attacker obtains or misuses an authentication token to make requests as another user.

**Potential impact:**
- Unauthorized account access.
- Access to confidential documents.
- Unauthorized sharing or deletion operations.

**Required security controls:**
- Validate authentication tokens on protected endpoints.
- Reject missing, invalid or expired tokens.
- Protect token handling and avoid exposing credentials.
- Apply authorization checks even after successful authentication.

**Verification:**
- Test protected endpoints without a token.
- Test invalid or expired tokens.
- Verify that authentication does not automatically grant access to every document.

### T08 — Direct File Storage Access

**Related guarantees:** G1, G2 and G3

**Threat:** An attacker attempts to bypass backend authorization by accessing a stored file directly through its storage URL.

**Potential impact:**
- Unauthorized file disclosure.
- Access continuing after revocation.
- Bypass of view-only restrictions.

**Required security controls:**
- Ensure storage access follows the application's authorization model.
- Configure private storage access where required.
- Avoid exposing unrestricted public file URLs.
- Ensure previously issued access links cannot bypass required revocation checks.

**Verification:**
- Attempt direct access to stored file URLs.
- Test access after revocation.
- Check whether a view-only recipient can bypass download restrictions through storage access.

## 7. Risk Summary

| Threat | Related Guarantee | Potential Impact |
|---|---|---|
| T01 — Unauthorized document access | G1 | High |
| T02 — Access after revocation | G2 | High |
| T03 — Permission escalation | G3 | High |
| T04 — Unauthorized owner operations | G4 | High |
| T05 — Audit modification or deletion | G5 | High |
| T06 — Missing or duplicate audit events | G5 | High |
| T07 — Authentication token misuse | G1–G4 | High |
| T08 — Direct storage access | G1–G3 | High |

Risk ratings are preliminary qualitative assessments, not results of a completed security assessment.

## 8. Security Testing Strategy

TrustVault's security testing is organized around the five mandatory guarantees.

| Guarantee | Main testing focus |
|---|---|
| G1 | Unauthorized view and download attempts |
| G2 | Access immediately after revocation |
| G3 | View-only versus download permission enforcement |
| G4 | Unauthorized share, revoke and delete attempts |
| G5 | Audit completeness, uniqueness and tamper detection |

Testing should use separate owner and recipient accounts wherever applicable. Direct API requests should be included so that frontend restrictions cannot conceal backend authorization weaknesses.

## 9. Known Limitations and Residual Risks

The following areas require continued verification:

- Previously issued direct links and storage URLs must be tested after revocation.
- Every protected API endpoint must be checked for server-side authorization.
- View-only permission must be tested against both document viewing and downloading.
- Ownership restrictions must be tested for sharing, revocation and deletion.
- Audit completeness must be tested under failures, retries and concurrent operations.
- Hash-chain integrity verification must be tested against actual record modifications.
- Database and storage service availability can affect document operations and background audit processing.

A threat model describes risks and intended protections. It does not prove that the application is secure. Each control must be validated through implementation review and test evidence.

## 10. Conclusion

This threat model identifies the major risks associated with secure document sharing in TrustVault.

It establishes the security expectations for document confidentiality, immediate access revocation, permission enforcement, ownership protection and audit integrity.

The identified threats are mapped to the five mandatory security guarantees and provide a foundation for implementation review, API testing and evidence collection.

This document should be updated whenever new threats, security controls or test findings are identified.