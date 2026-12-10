const mongoose = require("mongoose");
const AuditHead = require("../models/AuditHead");
const AuditLog = require("../models/AuditLog");
const AuditOutbox = require("../models/AuditOutbox");
const auditAnchorService = require("./auditAnchorService");
const connectDB = require("../config/db");

let drainPromise;
let workerRunPromise;
let workerTimer;
let workerRunning = false;
let workerIntervalMs = 30_000;
let retryAttempt = 0;
let lastMongoWarningAt = 0;

const retryLater = async (item, error) => {
  const attempts = (item.attempts || 0) + 1;
  const delayMs = Math.min(5 * 60_000, 1_000 * (2 ** Math.min(attempts, 9)));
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

const isMongoConnectivityError = (error) => {
  const connectivityCodes = new Set([
    "MONGODB_UNAVAILABLE",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ETIMEDOUT",
    "ECONNRESET",
    "ECONNREFUSED",
    "EHOSTUNREACH",
    "ENETUNREACH",
  ]);
  const connectivityNames = new Set([
    "MongoNetworkError",
    "MongoServerSelectionError",
    "MongoTopologyClosedError",
    "MongoNotConnectedError",
  ]);

  for (let current = error; current; current = current.cause) {
    if (connectivityCodes.has(current.code) || connectivityNames.has(current.name)) return true;
    if (/server selection timed out|buffering timed out|connection (?:closed|timed out)/i.test(current.message || "")) return true;
  }
  return false;
};

const makeMongoUnavailableError = () => {
  const error = new Error("MongoDB connection is unavailable");
  error.code = "MONGODB_UNAVAILABLE";
  return error;
};

const nextConnectivityDelay = () => {
  retryAttempt += 1;
  const cappedDelay = Math.min(5 * 60_000, 1_000 * (2 ** retryAttempt));
  return Math.round(cappedDelay * (0.8 + Math.random() * 0.4));
};

const reportMongoUnavailable = (error) => {
  const now = Date.now();
  if (now - lastMongoWarningAt < 60_000) return;
  lastMongoWarningAt = now;
  console.warn("MongoDB is unavailable; outbox records remain persisted and retries are backing off:", error.message);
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
      if (isMongoConnectivityError(error)) throw error;
      console.error("Audit checkpoint will be retried:", error.message);
    }
    await processStorageCleanup();
  })().finally(() => {
    drainPromise = null;
  });
  return drainPromise;
};

const scheduleWorker = (delayMs) => {
  if (!workerRunning) return;
  if (workerTimer) clearTimeout(workerTimer);
  workerTimer = setTimeout(runWorker, delayMs);
  workerTimer.unref?.();
};

const runWorker = () => {
  workerTimer = null;
  if (!workerRunning) return Promise.resolve();
  if (workerRunPromise) return workerRunPromise;

  workerRunPromise = (async () => {
    try {
      if (mongoose.connection.readyState !== 1) await connectDB();
      await drainOutbox();
      retryAttempt = 0;
      scheduleWorker(workerIntervalMs);
    } catch (error) {
      if (isMongoConnectivityError(error) || mongoose.connection.readyState !== 1) {
        reportMongoUnavailable(error);
        scheduleWorker(nextConnectivityDelay());
        return;
      }

      console.error("Outbox worker failed:", error.message);
      scheduleWorker(workerIntervalMs);
    }
  })().finally(() => {
    workerRunPromise = null;
  });
  return workerRunPromise;
};

const requestOutboxDrain = () => {
  if (workerRunning) {
    scheduleWorker(0);
    return Promise.resolve();
  }
  return drainOutbox();
};

const synchronizeAuditCheckpoints = async () => {
  await processAuditCheckpoints(Number.MAX_SAFE_INTEGER);
  const head = await AuditHead.findById("global").lean();
  if (head && (head.anchoredSequence || 0) !== head.sequence) {
    throw new Error("Audit checkpoints remain pending");
  }
};

const onMongoConnected = () => {
  retryAttempt = 0;
  if (workerRunning) scheduleWorker(0);
};

const onMongoDisconnected = () => {
  if (!workerRunning) return;
  reportMongoUnavailable(makeMongoUnavailableError());
  scheduleWorker(nextConnectivityDelay());
};

const startOutboxWorker = (intervalMs = 30_000) => {
  if (workerRunning) return workerTimer;
  workerRunning = true;
  workerIntervalMs = intervalMs;
  retryAttempt = 0;
  mongoose.connection.on("connected", onMongoConnected);
  mongoose.connection.on("reconnected", onMongoConnected);
  mongoose.connection.on("disconnected", onMongoDisconnected);
  scheduleWorker(0);
  return workerTimer;
};

const stopOutboxWorker = async (timeoutMs = 10_000) => {
  workerRunning = false;
  if (workerTimer) clearTimeout(workerTimer);
  workerTimer = null;
  mongoose.connection.off("connected", onMongoConnected);
  mongoose.connection.off("reconnected", onMongoConnected);
  mongoose.connection.off("disconnected", onMongoDisconnected);

  const activeWork = workerRunPromise || drainPromise;
  if (!activeWork) return true;

  let timeout;
  const drained = await Promise.race([
    activeWork.then(() => true, () => true),
    new Promise((resolve) => {
      timeout = setTimeout(() => resolve(false), timeoutMs);
      timeout.unref?.();
    }),
  ]);
  if (timeout) clearTimeout(timeout);
  return drained;
};

module.exports = {
  drainOutbox,
  requestOutboxDrain,
  synchronizeAuditCheckpoints,
  startOutboxWorker,
  stopOutboxWorker,
  isMongoConnectivityError,
};
