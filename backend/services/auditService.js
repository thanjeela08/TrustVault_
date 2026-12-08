
const mongoose = require("mongoose");
const crypto = require("crypto");

const AuditLog = require("../models/AuditLog");
const AuditHead = require("../models/AuditHead");
const { writeAuditCheckpoint } = require("./auditAnchorService");

const synchronizeAuditCheckpoints = async () => {
  const head = await AuditHead.findById("global").lean();
  if (!head) return;
  const anchoredSequence = head.anchoredSequence || 0;
  if (anchoredSequence >= head.sequence) return;

  const pending = await AuditLog.find({
    sequence: { $gt: anchoredSequence, $lte: head.sequence },
  }).sort({ sequence: 1 }).lean();

  for (const event of pending) {
    await writeAuditCheckpoint(event);
    await AuditHead.updateOne(
      { _id: "global" },
      { $max: { anchoredSequence: event.sequence } }
    );
  }
  if (pending.length !== head.sequence - anchoredSequence) {
    throw new Error("Audit checkpoints cannot be synchronized because the event sequence has a gap");
  }
};

const appendAuditEvent = async ({ actor, action, document = null, recipient = null, permission = null, attemptedAction = null }) => {
  // Ensure the audit chain has an initial head.
  await AuditHead.updateOne(
    { _id: "global" },
    {
      $setOnInsert: {
        sequence: 0,
        currentHash: "GENESIS",
        anchoredSequence: 0,
      },
    },
    { upsert: true }
  );

  const session = await mongoose.startSession();
  const timestamp = new Date();

  let savedEvent;

  try {
    await session.withTransaction(async () => {
      const head = await AuditHead.findById("global").session(session);

      if (!head) {
        throw new Error("Audit chain head not found");
      }

      const sequence = head.sequence + 1;
      const previousHash = head.currentHash;

      // Build a consistent payload for hashing.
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

      const eventHash = crypto
        .createHash("sha256")
        .update(JSON.stringify(payload))
        .digest("hex");

      // Update the shared head inside the transaction.
      const updateResult = await AuditHead.updateOne(
        {
          _id: "global",
          sequence: head.sequence,
          currentHash: head.currentHash,
        },
        {
          $set: {
            sequence,
            currentHash: eventHash,
          },
        },
        { session }
      );

      if (updateResult.modifiedCount !== 1) {
        throw new Error("Could not safely update audit chain head");
      }

      const [event] = await AuditLog.create(
        [{
          ...payload,
          timestamp,
          eventHash,
        }],
        { session }
      );

      savedEvent = event;
    });

    await synchronizeAuditCheckpoints();
    return savedEvent;
  } finally {
    await session.endSession();
  }
};

module.exports = { appendAuditEvent, synchronizeAuditCheckpoints };
