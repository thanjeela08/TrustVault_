const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const AuditHead = require("../models/AuditHead");
const AuditLog = require("../models/AuditLog");
const AuditOutbox = require("../models/AuditOutbox");
const Document = require("../models/Document");
const Share = require("../models/Share");
const User = require("../models/User");
const auditAnchorService = require("../services/auditAnchorService");
const { appendAuditEvent, withAuditTransaction } = require("../services/auditService");
const { drainOutbox, isMongoConnectivityError } = require("../services/auditOutboxService");

process.env.SUPABASE_URL ||= "https://unit-test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY ||= "unit-test-service-role-key";
const storageService = require("../services/storageService");
const documentController = require("../controllers/documentController");

const restore = (object, key, value, t) => {
  const original = object[key];
  object[key] = value;
  t.after(() => { object[key] = original; });
};

const installAuditMemory = (t, { failAfterCallback = false, retryFirst = false } = {}) => {
  const state = { head: null, events: [], outbox: [], sessions: [] };
  restore(mongoose, "startSession", async () => {
    const session = {
      async withTransaction(callback) {
        const snapshot = () => structuredClone({ head: state.head, events: state.events, outbox: state.outbox });
        const rollback = (before) => {
          state.head = before.head;
          state.events = before.events;
          state.outbox = before.outbox;
        };
        state.sessions.push(session);
        let before = snapshot();
        await callback(session);
        if (retryFirst) {
          retryFirst = false;
          rollback(before);
          before = snapshot();
          await callback(session);
        }
        if (failAfterCallback) {
          rollback(before);
          throw new Error("simulated transaction commit failure");
        }
      },
      async endSession() {},
    };
    return session;
  }, t);

  restore(AuditHead, "updateOne", async (query, update) => {
    if (update.$setOnInsert && !state.head) {
      state.head = { _id: "global", ...update.$setOnInsert };
      return { upsertedCount: 1, modifiedCount: 0 };
    }
    if (update.$set) {
      if (query.sequence !== undefined && (state.head.sequence !== query.sequence || state.head.currentHash !== query.currentHash)) {
        return { modifiedCount: 0 };
      }
      Object.assign(state.head, update.$set);
      return { modifiedCount: 1 };
    }
    return { modifiedCount: 0 };
  }, t);
  restore(AuditHead, "findById", () => ({ session: async () => state.head }), t);
  restore(AuditLog, "create", async (rows, options) => {
    assert.ok(state.sessions.includes(options.session));
    state.events.push(...rows);
    return rows;
  }, t);
  restore(AuditOutbox, "create", async (rows, options) => {
    assert.ok(state.sessions.includes(options.session));
    state.outbox.push(...rows);
    return rows;
  }, t);
  restore(global, "setImmediate", () => 0, t);
  return state;
};

const makeResponse = () => ({
  statusCode: null,
  body: null,
  status(code) { this.statusCode = code; return this; },
  json(body) { this.body = body; return this; },
});

const stubOwnedDocument = (t, document) => {
  restore(Document, "findOne", (query) => ({
    session: async (session) => {
      assert.ok(session);
      assert.equal(String(query._id), String(document._id));
      assert.equal(String(query.owner), String(document.owner));
      return document;
    },
  }), t);
};

test("audit event and checkpoint outbox row commit once in the caller transaction", async (t) => {
  const state = installAuditMemory(t, { retryFirst: true });
  const actor = new mongoose.Types.ObjectId();
  const document = new mongoose.Types.ObjectId();

  const event = await appendAuditEvent({ actor, action: "SHARE", document, permission: "view" });

  assert.equal(state.events.length, 1);
  assert.equal(state.outbox.length, 1);
  assert.equal(state.outbox[0].key, `audit:${event.sequence}`);
  assert.equal(event.sequence, 1);
  assert.equal(state.head.sequence, 1);
  const payload = {
    sequence: event.sequence,
    actor: String(actor),
    action: "SHARE",
    document: String(document),
    timestamp: event.timestamp.toISOString(),
    previousHash: "GENESIS",
    permission: "view",
  };
  assert.equal(event.eventHash, crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex"));
});

test("a failed MongoDB transaction leaves no audit event or outbox row", async (t) => {
  const state = installAuditMemory(t, { failAfterCallback: true });
  const actor = new mongoose.Types.ObjectId();
  await assert.rejects(() => withAuditTransaction(async (session) => {
    await appendAuditEvent({ actor, action: "DELETE", session });
  }), /simulated transaction commit failure/);

  assert.equal(state.events.length, 0);
  assert.equal(state.outbox.length, 0);
  assert.equal(state.head, null);
});

test("failed Supabase checkpointing retains committed audit data and schedules retry", async (t) => {
  const event = { sequence: 1, eventHash: "hash-1", previousHash: "GENESIS" };
  const row = { _id: "outbox-1", key: "audit:1", attempts: 0, nextAttemptAt: new Date(0) };
  const state = { head: { sequence: 1, anchoredSequence: 0 }, events: [event], outbox: [row], retry: null };

  restore(AuditHead, "findById", () => ({ lean: async () => state.head }), t);
  restore(AuditLog, "findOne", () => ({ lean: async () => state.events[0] }), t);
  restore(AuditOutbox, "findOne", () => ({ lean: async () => state.outbox[0] || null }), t);
  restore(AuditOutbox, "updateOne", async (_query, update) => {
    state.retry = update.$set;
    return { modifiedCount: 1 };
  }, t);
  restore(AuditOutbox, "deleteOne", async () => { state.outbox = []; return { deletedCount: 1 }; }, t);
  restore(AuditHead, "updateOne", async (_query, update) => {
    state.head.anchoredSequence = Math.max(state.head.anchoredSequence, update.$max.anchoredSequence);
    return { modifiedCount: 1 };
  }, t);
  restore(AuditOutbox, "find", () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }), t);
  let checkpointAttempts = 0;
  restore(auditAnchorService, "writeAuditCheckpoint", async () => {
    checkpointAttempts += 1;
    if (checkpointAttempts === 1) throw new Error("Supabase unavailable");
  }, t);

  await drainOutbox();

  assert.equal(state.head.sequence, 1);
  assert.equal(state.head.anchoredSequence, 0);
  assert.equal(state.events.length, 1);
  assert.equal(state.outbox.length, 1);
  assert.equal(state.retry.attempts, 1);
  assert.ok(state.retry.nextAttemptAt > new Date());
  assert.match(state.retry.lastError, /Supabase unavailable/);

  row.nextAttemptAt = new Date(0);
  await drainOutbox();
  assert.equal(checkpointAttempts, 2);
  assert.equal(state.head.anchoredSequence, 1);
  assert.equal(state.outbox.length, 0);
});

test("a MongoDB failure after checkpoint upload keeps the task and retries idempotently", async (t) => {
  const event = { sequence: 1, eventHash: "hash-1", previousHash: "GENESIS" };
  const row = { _id: "outbox-1", key: "audit:1", attempts: 0, nextAttemptAt: new Date(0) };
  const state = {
    head: { _id: "global", sequence: 1, currentHash: "hash-1", anchoredSequence: 0 },
    events: [event],
    outbox: [row],
  };
  restore(AuditHead, "findById", () => ({ lean: async () => state.head }), t);
  restore(AuditLog, "findOne", () => ({ lean: async () => state.events[0] }), t);
  restore(AuditOutbox, "findOne", () => ({ lean: async () => state.outbox[0] || null }), t);
  restore(AuditOutbox, "updateOne", async (_query, update) => {
    Object.assign(row, update.$set);
    return { modifiedCount: 1 };
  }, t);
  restore(AuditOutbox, "deleteOne", async () => {
    state.outbox = [];
    return { deletedCount: 1 };
  }, t);
  restore(AuditOutbox, "find", () => ({
    sort: () => ({ limit: () => ({ lean: async () => [] }) }),
  }), t);

  let headUpdateAttempts = 0;
  restore(AuditHead, "updateOne", async (_query, update) => {
    headUpdateAttempts += 1;
    if (headUpdateAttempts === 1) {
      const error = new Error("simulated MongoDB network failure");
      error.name = "MongoNetworkError";
      throw error;
    }
    state.head.anchoredSequence = Math.max(state.head.anchoredSequence, update.$max.anchoredSequence);
    return { modifiedCount: 1 };
  }, t);

  const writtenCheckpoints = [];
  restore(auditAnchorService, "writeAuditCheckpoint", async (writtenEvent) => {
    writtenCheckpoints.push(writtenEvent.eventHash);
  }, t);

  await assert.rejects(() => drainOutbox(), isMongoConnectivityError);
  assert.deepEqual(state.events.map((savedEvent) => savedEvent.eventHash), ["hash-1"]);
  assert.equal(state.head.anchoredSequence, 0);
  assert.equal(state.outbox.length, 1);
  assert.equal(row.attempts, 1);

  row.nextAttemptAt = new Date(0);
  await drainOutbox();

  assert.deepEqual(writtenCheckpoints, ["hash-1", "hash-1"]);
  assert.equal(state.head.anchoredSequence, 1);
  assert.equal(state.outbox.length, 0);
});

test("sharing commits the share and exactly one SHARE event in the same transaction", async (t) => {
  const state = installAuditMemory(t);
  const ownerId = new mongoose.Types.ObjectId();
  const recipientId = new mongoose.Types.ObjectId();
  const document = { _id: new mongoose.Types.ObjectId(), owner: ownerId };
  const recipient = { _id: recipientId, email: "reader@example.test" };
  const mutation = {};
  stubOwnedDocument(t, document);
  restore(User, "findOne", () => ({ select: async () => recipient }), t);
  restore(Share, "findOne", () => ({ session: async () => null }), t);
  restore(Share, "create", async ([data], { session }) => {
    mutation.session = session;
    mutation.share = { ...data, _id: new mongoose.Types.ObjectId() };
    return [mutation.share];
  }, t);

  const response = makeResponse();
  await documentController.shareDocument({
    params: { id: String(document._id) },
    body: { email: recipient.email, permission: "view" },
    user: { _id: ownerId },
  }, response);

  assert.equal(response.statusCode, 201);
  assert.equal(mutation.share.permission, "view");
  assert.equal(mutation.session, state.sessions[0]);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].action, "SHARE");
  assert.equal(state.events[0].recipient.toString(), recipientId.toString());
  assert.equal(state.outbox.length, 1);
});

test("revocation commits the revoked state and exactly one REVOKE event together", async (t) => {
  const state = installAuditMemory(t);
  const ownerId = new mongoose.Types.ObjectId();
  const document = { _id: new mongoose.Types.ObjectId(), owner: ownerId };
  const share = {
    _id: new mongoose.Types.ObjectId(),
    document: document._id,
    owner: ownerId,
    sharedWith: new mongoose.Types.ObjectId(),
    permission: "download",
    status: "active",
    async save({ session }) { this.session = session; },
  };
  stubOwnedDocument(t, document);
  restore(Share, "findOne", () => ({ session: async () => share }), t);

  const response = makeResponse();
  await documentController.revokeShare({
    params: { id: String(document._id), shareId: String(share._id) },
    user: { _id: ownerId },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(share.status, "revoked");
  assert.equal(share.session, state.sessions[0]);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].action, "REVOKE");
  assert.equal(state.outbox.length, 1);
});

test("deletion soft-deletes, revokes shares, audits once, and queues storage cleanup atomically", async (t) => {
  const state = installAuditMemory(t);
  const ownerId = new mongoose.Types.ObjectId();
  const document = { _id: new mongoose.Types.ObjectId(), owner: ownerId, storageKey: "file-key" };
  let deleteSession;
  let revokeSession;
  stubOwnedDocument(t, document);
  restore(Document, "updateOne", async (_query, update, { session }) => {
    deleteSession = session;
    document.deletedAt = update.$set.deletedAt;
    return { modifiedCount: 1 };
  }, t);
  restore(Share, "updateMany", async (_query, _update, { session }) => {
    revokeSession = session;
    return { modifiedCount: 1 };
  }, t);

  const response = makeResponse();
  await documentController.deleteDocument({
    params: { id: String(document._id) },
    user: { _id: ownerId },
  }, response);

  assert.equal(response.statusCode, 200);
  assert.ok(document.deletedAt instanceof Date);
  assert.equal(deleteSession, state.sessions[0]);
  assert.equal(revokeSession, state.sessions[0]);
  assert.equal(state.events.length, 1);
  assert.equal(state.events[0].action, "DELETE");
  assert.equal(state.outbox.length, 2);
  assert.ok(state.outbox.some((item) => item.kind === "AUDIT_CHECKPOINT"));
  assert.deepEqual(
    state.outbox.find((item) => item.kind === "DOCUMENT_STORAGE_DELETE"),
    { key: `storage-delete:${document._id}`, kind: "DOCUMENT_STORAGE_DELETE", document: document._id, storageKey: "file-key" }
  );
});

test("failed document storage cleanup remains queued and retries", async (t) => {
  const item = {
    _id: "cleanup-1",
    kind: "DOCUMENT_STORAGE_DELETE",
    storageKey: "file-key",
    attempts: 0,
    nextAttemptAt: new Date(0),
  };
  const state = { outbox: [item], removed: false, attempts: 0 };
  restore(AuditHead, "findById", () => ({ lean: async () => null }), t);
  restore(AuditOutbox, "find", () => ({
    sort: () => ({ limit: () => ({ lean: async () => state.outbox.slice() }) }),
  }), t);
  restore(AuditOutbox, "updateOne", async (_query, update) => {
    Object.assign(item, update.$set);
    return { modifiedCount: 1 };
  }, t);
  restore(AuditOutbox, "deleteOne", async () => {
    state.outbox = [];
    return { deletedCount: 1 };
  }, t);
  restore(storageService, "deleteDocument", async () => {
    state.attempts += 1;
    if (state.attempts === 1) throw new Error("Supabase unavailable");
    state.removed = true;
  }, t);

  await drainOutbox();
  assert.equal(state.outbox.length, 1);
  assert.equal(item.attempts, 1);
  assert.equal(state.removed, false);

  item.nextAttemptAt = new Date(0);
  await drainOutbox();
  assert.equal(state.attempts, 2);
  assert.equal(state.removed, true);
  assert.equal(state.outbox.length, 0);
});
