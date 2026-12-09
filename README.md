# TrustVault — Secure Document Sharing Platform

TrustVault is a secure document-sharing platform that allows users to store confidential documents, share them with specific users, control access permissions, and track document activity through a tamper-evident audit trail.

The platform focuses on server-side authorization, immediate access revocation, and document integrity verification.

## Key Features

### Authentication
- User registration and login.
- Secure password hashing using bcrypt.
- Server-side session management.
- Protected routes and role-based authorization.

### Document Management
- Upload and store documents privately.
- View and manage owned documents.
- Delete documents securely.
- Verify document integrity using SHA-256 checksums.

### Secure Document Sharing
- Share documents with registered users.
- Grant `view` or `download` permissions.
- Restrict access through server-side authorization.
- Revoke previously granted access.
- Prevent unauthorized access through direct API requests or document IDs.

### Audit Logging
- Record security-relevant events:
  - UPLOAD
  - SHARE
  - VIEW
  - DOWNLOAD
  - REVOKE
  - LOGIN
- Maintain an append-only, hash-linked audit trail.
- Store audit checkpoints in Supabase Storage.
- Verify audit-chain integrity and detect unauthorized modifications.
- Allow document owners to inspect their document activity.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React.js, Vite |
| Backend | Node.js, Express.js |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| File Storage | Supabase Storage |
| Authentication | Express Session, bcrypt |
| HTTP Client | Axios |
| Security | Helmet, express-rate-limit |
| Audit Integrity | Hash-linked audit logs, SHA-256 |
| Deployment | Render |

## System Architecture

```text
                  User
                   |
                   v
             React Frontend
                   |
                 Axios
                   |
                   v
           Node.js + Express
                   |
          Authentication Middleware
                   |
           Authorization Checks
                   |
          +--------+--------+
          |                 |
          v                 v
     MongoDB Atlas      Supabase Storage
          |                 |
    User Records       Private Documents
    Document Metadata
    Sharing Records
    Audit Logs
    Audit Heads
```

## Project Structure

```text
TrustVault/
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── db/
│   │   └── migrations/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── scripts/
│   ├── services/
│   ├── tests/
│   ├── app.js
│   ├── server.js
│   └── package.json
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── App.jsx
│   │   └── main.jsx
│   └── package.json
│
├── .gitignore
├── render.yaml
├── DEPLOYMENT.md
├── THREATS.md
├── PROMPTS.md
└── README.md
```

## Getting Started

### Prerequisites

- Node.js and npm
- MongoDB Atlas account
- Supabase account
- Git

### 1. Clone the repository

```bash
git clone https://github.com/thanjeela08/TrustVault_.git
cd TrustVault
```

### 2. Install dependencies

```bash
npm install --prefix backend
npm install --prefix frontend
```

### 3. Configure environment variables

Create a `.env` file inside the `backend` directory.

```env
NODE_ENV=development
PORT=5000

MONGODB_URI=your_mongodb_connection_string
SESSION_SECRET=your_session_secret

SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
SUPABASE_BUCKET=Encriva-Document

CLIENT_URL=http://localhost:5173
```

Replace the placeholder values with your own credentials.

**Important:** Never commit your `.env` file or expose your Supabase service-role key in frontend code.

### 4. Start the backend

```bash
npm run dev --prefix backend
```

The backend runs at:

```text
http://localhost:5000
```

### 5. Start the frontend

Open another terminal:

```bash
npm run dev --prefix frontend
```

The frontend runs at:

```text
http://localhost:5173
```

## Security Design

TrustVault implements several security controls:

- **Private Storage:** Documents are stored in a private Supabase bucket.
- **Server-side Authorization:** Every document access is checked against ownership and active sharing permissions.
- **Permission Enforcement:** View-only users cannot download documents.
- **Immediate Revocation:** Revoked recipients lose access through subsequent authorized document requests.
- **Document Integrity:** SHA-256 checksums help identify changes to stored documents.
- **Append-only Audit Trail:** Hash-linked audit events and external checkpoints help detect historical modifications.
- **Session Security:** HTTP-only session cookies and MongoDB-backed session storage.
- **Restricted Database Permissions:** Audit collection permissions are designed to prevent modification or removal of historical audit entries by the application database user.

## Running Tests

Run the backend test suite:

```bash
npm test --prefix backend
```

Build the frontend for production:

```bash
npm run build --prefix frontend
```

## Deployment

TrustVault is configured for deployment as a single Render Web Service.

The root-level `render.yaml` defines the build command, startup command, health check, and environment variables.

For detailed production setup, database permissions, Supabase security migration, and audit-history anchoring, refer to:

- [DEPLOYMENT.md](DEPLOYMENT.md)
- [backend/SECURITY-DEPLOYMENT.md](backend/SECURITY-DEPLOYMENT.md)

## Security Documentation

Additional project documentation:

- [THREATS.md](THREATS.md) — Threat model, security risks, mitigations, and verification tests.
- [PROMPTS.md](PROMPTS.md) — AI-assisted development prompts, corrections, and lessons learned.

## Project Objective

TrustVault aims to make confidential document sharing more secure, controlled, and accountable.

Its central objective is simple:

**The wrong person should never be able to access a document, access should stop when revoked, and the audit history should provide tamper-evident evidence of document activity.**