# Security deployment steps

## Supabase Storage

- Keep the configured document bucket private. The API checks this during startup and refuses to start if it cannot confirm the bucket is private.
- Replace the UUID placeholder in `db/migrations/immutable-audit-checkpoints.sql` with the configured bucket's id, then apply the migration. Its restrictive policy blocks direct browser reads from the document bucket; its trigger blocks updates and deletes under `__trustvault_audit/` while allowing checkpoint inserts.
- Keep the Supabase service-role key only on the backend. Never expose it through the frontend or a `VITE_` environment variable.
- After deploying the checkpoint code, run `node scripts/anchorAuditHistory.js` from `backend/` once. This creates external checkpoints for existing audit events and verifies the chain. New events are checkpointed automatically.

## MongoDB audit collection permissions

Use a dedicated application database user and a custom role. Keep the application's normal permissions for its other collections, then grant only `find` and `insert` on `auditlogs`, `find`, `insert`, and `update` on `auditheads`, and `find`, `insert`, `update`, and `remove` on `auditoutboxes`. The outbox is operational state: the worker updates retry metadata and removes completed tasks. Do not grant `update` or `remove` on `auditlogs`, or `remove` on `auditheads`.

Example role grants (replace the database name and compose them with the application's other required collection privileges):

```javascript
db.createRole({
  role: "trustVaultAuditWriter",
  privileges: [
    { resource: { db: "trustvault", collection: "auditlogs" }, actions: ["find", "insert"] },
    { resource: { db: "trustvault", collection: "auditheads" }, actions: ["find", "insert", "update"] },
    { resource: { db: "trustvault", collection: "auditoutboxes" }, actions: ["find", "insert", "update", "remove"] }
  ],
  roles: []
})
```

Database owners can still change database permissions or disable database triggers. Keep administrative credentials separate from the application and restrict them to trusted operators.
