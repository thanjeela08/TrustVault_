const mongoose = require("mongoose");
const crypto = require("crypto");

const AuditLog = require("../models/AuditLog");
const AuditHead = require("../models/AuditHead");
const AuditOutbox = require("../models/AuditOutbox");

const scheduleOutboxDrain = () => {
  setImmediate(() => {
    require("./auditOutboxService").requestOutboxDrain().catch((error) => {
      console.error("Audit outbox processing failed; work remains queued:", error.message);
    });
  });
};

const withAuditTransaction = async (callback) => {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      result = await callback(session);
    });
  } finally {
    await session.endSession();
  }
  scheduleOutboxDrain();
  return result;
};

const appendAuditEventInTransaction = async ({
  actor,
  action,
  document = null,
  recipient = null,
  permission = null,
  attemptedAction = null,
  session,
}) => {
  await AuditHead.updateOne(
    { _id: "global" },
    { $setOnInsert: { sequence: 0, currentHash: "GENESIS", anchoredSequence: 0 } },
    { upsert: true, session }
  );

  const head = await AuditHead.findById("global").session(session);
  if (!head) throw new Error("Audit chain head not found");

  const timestamp = new Date();
  const sequence = head.sequence + 1;
  const previousHash = head.currentHash;
  const payload = {
    sequence,
    actor: String(actor),
    action,
    document: document ? String(document) : null,
    timestamp: timestamp.toISOString(),
    previousHash,
    ...(recipient ? { recipient: String(recipient) } : {}),
    ...(permission ? { permission } : {}),
    ...(attemptedAction ? { attemptedAction } : {}),
  };
  const eventHash = crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");

  const updateResult = await AuditHead.updateOne(
    { _id: "global", sequence: head.sequence, currentHash: head.currentHash },
    { $set: { sequence, currentHash: eventHash } },
    { session }
  );
  if (updateResult.modifiedCount !== 1) throw new Error("Could not safely update audit chain head");

  const [event] = await AuditLog.create([{ ...payload, timestamp, eventHash }], { session });
  await AuditOutbox.create([{
    key: `audit:${sequence}`,
    kind: "AUDIT_CHECKPOINT",
    sequence,
  }], { session });
  return event;
};

const appendAuditEvent = async (event) => {
  if (event.session) return appendAuditEventInTransaction(event);
  return withAuditTransaction((session) => appendAuditEventInTransaction({ ...event, session }));
};

const enqueueStorageCleanup = async ({ document, storageKey, session }) => {
  await AuditOutbox.create([{
    key: `storage-delete:${String(document)}`,
    kind: "DOCUMENT_STORAGE_DELETE",
    document,
    storageKey,
  }], { session });
};

module.exports = {
  appendAuditEvent,
  appendAuditEventInTransaction,
  enqueueStorageCleanup,
  withAuditTransaction,
};
