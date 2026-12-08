const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

const AuditLog = require("../models/AuditLog");
const AuditHead = require("../models/AuditHead");
const { verifyAuditChain } = require("../services/auditVerificationService");
const auditAnchorService = require("../services/auditAnchorService");
const { calculateSha256, compareSha256 } = require("../services/documentIntegrityService");

const hashEvent = (payload) => crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex");

const makeEvents = () => {
  const first = {
    sequence: 1,
    actor: "64a000000000000000000001",
    action: "LOGIN",
    document: null,
    timestamp: new Date("2026-01-01T00:00:00.000Z"),
    previousHash: "GENESIS",
  };
  first.eventHash = hashEvent({ ...first, timestamp: first.timestamp.toISOString() });
  const second = {
    sequence: 2,
    actor: "64a000000000000000000002",
    action: "SHARE",
    document: "64a000000000000000000003",
    timestamp: new Date("2026-01-01T00:01:00.000Z"),
    previousHash: first.eventHash,
    recipient: "64a000000000000000000004",
    permission: "view",
  };
  second.eventHash = hashEvent({
    sequence: second.sequence,
    actor: second.actor,
    action: second.action,
    document: second.document,
    timestamp: second.timestamp.toISOString(),
    previousHash: second.previousHash,
    recipient: second.recipient,
    permission: second.permission,
  });
  return [first, second];
};

const withChain = async (events, head, callback) => {
  const originalFind = AuditLog.find;
  const originalFindById = AuditHead.findById;
  const originalVerifyCheckpoint = auditAnchorService.verifyAuditCheckpoint;
  const originalGetLatest = auditAnchorService.getLatestAuditCheckpointSequence;
  AuditLog.find = () => ({ sort: () => ({ lean: async () => events }) });
  AuditHead.findById = () => ({ lean: async () => head });
  auditAnchorService.verifyAuditCheckpoint = async (event) => event.sequence <= (head.anchoredSequence || 0);
  auditAnchorService.getLatestAuditCheckpointSequence = async () => head.anchoredSequence || 0;
  try {
    return await callback();
  } finally {
    AuditLog.find = originalFind;
    AuditHead.findById = originalFindById;
    auditAnchorService.verifyAuditCheckpoint = originalVerifyCheckpoint;
    auditAnchorService.getLatestAuditCheckpointSequence = originalGetLatest;
  }
};

test("audit verification accepts historical events and new metadata events", async () => {
  const events = makeEvents();
  const result = await withChain(events, { sequence: 2, currentHash: events[1].eventHash, anchoredSequence: 2 }, verifyAuditChain);
  assert.equal(result.valid, true);
  assert.equal(result.totalEvents, 2);
});

test("audit verification detects modified, deleted, and inconsistent events", async () => {
  const baseline = makeEvents();
  const changed = structuredClone(baseline);
  changed[1].permission = "download";
  const modified = await withChain(changed, { sequence: 2, currentHash: baseline[1].eventHash, anchoredSequence: 2 }, verifyAuditChain);
  assert.equal(modified.valid, false);

  const deleted = await withChain([baseline[1]], { sequence: 2, currentHash: baseline[1].eventHash, anchoredSequence: 2 }, verifyAuditChain);
  assert.equal(deleted.valid, false);

  const inconsistent = await withChain(baseline, { sequence: 2, currentHash: "wrong-head", anchoredSequence: 2 }, verifyAuditChain);
  assert.equal(inconsistent.valid, false);
});

test("audit verification detects missing checkpoints and database rollback behind the external anchor", async () => {
  const events = makeEvents();
  const head = { sequence: 2, currentHash: events[1].eventHash, anchoredSequence: 2 };

  const missingCheckpoint = await withChain(events, head, async () => {
    auditAnchorService.verifyAuditCheckpoint = async (event) => event.sequence !== 2;
    return verifyAuditChain();
  });
  assert.equal(missingCheckpoint.valid, false);

  const rolledBackDatabase = await withChain(events, head, async () => {
    auditAnchorService.getLatestAuditCheckpointSequence = async () => 3;
    return verifyAuditChain();
  });
  assert.equal(rolledBackDatabase.valid, false);
});

test("document checksum comparison distinguishes verified, mismatched, and legacy files", () => {
  const original = Buffer.from("original file bytes");
  const checksum = calculateSha256(original);
  assert.equal(compareSha256(original, checksum).status, "verified");
  assert.equal(compareSha256(Buffer.from("changed bytes"), checksum).status, "mismatch");
  assert.equal(compareSha256(original, null).status, "unverified");
});
