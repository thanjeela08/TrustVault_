const AuditHead = require("../models/AuditHead");
const AuditLog = require("../models/AuditLog");
const AuditOutbox = require("../models/AuditOutbox");
const auditAnchorService = require("./auditAnchorService");

let drainPromise;
let retryTimer;

const retryLater = async (item, error) => {
  const attempts = (item.attempts || 0) + 1;
  const delayMs = Math.min(5 * 60_000, 1_000 * (2 ** Math.min(attempts, 8)));
  await AuditOutbox.updateOne(
    { _id: item._id },
    {
      $set: {
        attempts,
        nextAttemptAt: new Date(Date.now() + delayMs),
        lastError: String(error.message || error).slice(0, 1000),
      },
    }
  );
};

const processAuditCheckpoints = async (limit = 100) => {
  for (let count = 0; count < limit; count += 1) {
    const head = await AuditHead.findById("global").lean();
    if (!head || (head.anchoredSequence || 0) >= head.sequence) return;

    const sequence = (head.anchoredSequence || 0) + 1;
    let outboxItem = await AuditOutbox.findOne({ key: `audit:${sequence}` }).lean();
    if (!outboxItem) {
      try {
        [outboxItem] = await AuditOutbox.create([{
          key: `audit:${sequence}`,
          kind: "AUDIT_CHECKPOINT",
          sequence,
        }]);
      } catch (error) {
        if (error.code !== 11000) throw error;
        outboxItem = await AuditOutbox.findOne({ key: `audit:${sequence}` }).lean();
        if (!outboxItem) throw error;
      }
    }
    if (outboxItem && outboxItem.nextAttemptAt > new Date()) return;

    const event = await AuditLog.findOne({ sequence }).lean();
    if (!event) throw new Error(`Audit checkpoint sequence ${sequence} is missing`);

    try {
      await auditAnchorService.writeAuditCheckpoint(event);
      await AuditHead.updateOne(
        { _id: "global" },
        { $max: { anchoredSequence: sequence } }
      );
      await AuditOutbox.deleteOne({ key: `audit:${sequence}` });
    } catch (error) {
      if (outboxItem) await retryLater(outboxItem, error);
      throw error;
    }
  }
};

const processStorageCleanup = async (limit = 100) => {
  const items = await AuditOutbox.find({
    kind: "DOCUMENT_STORAGE_DELETE",
    nextAttemptAt: { $lte: new Date() },
  }).sort({ createdAt: 1 }).limit(limit).lean();

  for (const item of items) {
    try {
      await require("./storageService").deleteDocument(item.storageKey);
      await AuditOutbox.deleteOne({ _id: item._id });
    } catch (error) {
      await retryLater(item, error);
    }
  }
};

const drainOutbox = async () => {
  if (drainPromise) return drainPromise;
  drainPromise = (async () => {
    try {
      await processAuditCheckpoints();
    } catch (error) {
      console.error("Audit checkpoint will be retried:", error.message);
    }
    await processStorageCleanup();
  })().finally(() => {
    drainPromise = null;
  });
  return drainPromise;
};

const synchronizeAuditCheckpoints = async () => {
  await processAuditCheckpoints(Number.MAX_SAFE_INTEGER);
  const head = await AuditHead.findById("global").lean();
  if (head && (head.anchoredSequence || 0) !== head.sequence) {
    throw new Error("Audit checkpoints remain pending");
  }
};

const startOutboxWorker = (intervalMs = 30_000) => {
  if (retryTimer) return retryTimer;
  drainOutbox().catch((error) => console.error("Outbox worker failed:", error.message));
  retryTimer = setInterval(() => {
    drainOutbox().catch((error) => console.error("Outbox worker failed:", error.message));
  }, intervalMs);
  retryTimer.unref?.();
  return retryTimer;
};

module.exports = { drainOutbox, synchronizeAuditCheckpoints, startOutboxWorker };
