const crypto = require("crypto");

const AuditLog = require("../models/AuditLog");
const AuditHead = require("../models/AuditHead");
const auditAnchorService = require("./auditAnchorService");

const verifyAuditChain = async () => {
  try {
    // Retrieve all audit events in sequence order
    const events = await AuditLog.find()
      .sort({ sequence: 1 })
      .lean();

    // Retrieve the current audit chain head
    const head = await AuditHead.findById("global").lean();

    if (!head) {
      return {
        valid: false,
        message: "Audit chain head not found",
      };
    }

    let expectedPreviousHash = "GENESIS";
    let expectedSequence = 1;

    // Verify every event
    for (const event of events) {
      // Check sequence continuity
      if (event.sequence !== expectedSequence) {
        return {
          valid: false,
          message: `Sequence mismatch at event ${expectedSequence}`,
        };
      }

      // Check previous hash
      if (event.previousHash !== expectedPreviousHash) {
        return {
          valid: false,
          message: `Previous hash mismatch at event ${event.sequence}`,
        };
      }

      // Reconstruct the original event payload
      const payload = {
        sequence: event.sequence,
        actor: String(event.actor),
        action: event.action,
        document: event.document ? String(event.document) : null,
        timestamp: new Date(event.timestamp).toISOString(),
        previousHash: event.previousHash,
        ...(event.recipient ? { recipient: String(event.recipient) } : {}),
        ...(event.permission ? { permission: event.permission } : {}),
        ...(event.attemptedAction ? { attemptedAction: event.attemptedAction } : {}),
      };

      // Recalculate event hash
      const calculatedHash = crypto
        .createHash("sha256")
        .update(JSON.stringify(payload))
        .digest("hex");

      // Compare calculated and stored hashes
      if (calculatedHash !== event.eventHash) {
        return {
          valid: false,
          message: `Event hash mismatch at event ${event.sequence}`,
        };
      }

      expectedPreviousHash = event.eventHash;
      expectedSequence++;
    }

    // Verify stored chain head
    if (
      head.sequence !== events.length ||
      head.currentHash !== expectedPreviousHash
    ) {
      return {
        valid: false,
        message: "Audit chain head does not match the event history",
      };
    }

    if ((head.anchoredSequence || 0) !== head.sequence) {
      return { valid: false, message: "Audit history has not been fully anchored in private Supabase storage" };
    }
    for (const event of events) {
      if (!await auditAnchorService.verifyAuditCheckpoint(event)) {
        return { valid: false, message: `External audit checkpoint mismatch at event ${event.sequence}` };
      }
    }
    const latestCheckpointSequence = await auditAnchorService.getLatestAuditCheckpointSequence();
    if (latestCheckpointSequence !== head.sequence) {
      return { valid: false, message: "MongoDB audit history does not match the latest external checkpoint" };
    }

    return {
      valid: true,
      message: "Audit chain verified successfully",
      totalEvents: events.length,
    };
  } catch (error) {
    console.error("Audit verification error:", error.message);

    throw error;
  }
};

module.exports = { verifyAuditChain };
