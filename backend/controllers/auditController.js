const { verifyAuditChain } = require("../services/auditVerificationService");
const AuditLog = require("../models/AuditLog");
const Document = require("../models/Document");
const Share = require("../models/Share");
const mongoose = require("mongoose");
const { appendAuditEvent } = require("../services/auditService");

const formatEvent = (event, documentNames = new Map()) => {
  const documentId = event.document?._id || event.document;
  return ({
  id: event._id,
  actor: event.actor ? { id: event.actor._id, name: event.actor.name, email: event.actor.email } : null,
  action: event.action,
  document: documentId ? { id: String(documentId), name: event.document?.originalName || documentNames.get(String(documentId)) || "Deleted document" } : null,
  recipient: event.recipient ? { name: event.recipient.name, email: event.recipient.email } : null,
  permission: event.permission || null,
  attemptedAction: event.attemptedAction || null,
  timestamp: event.timestamp,
  });
};

const getDocumentNames = async (events) => {
  const ids = [...new Set(events.map((event) => String(event.document?._id || event.document || "")).filter(Boolean))];
  if (!ids.length) return new Map();
  const documents = await Document.find({ _id: { $in: ids } }).select("_id originalName").lean();
  return new Map(documents.map((document) => [String(document._id), document.originalName]));
};

const getAuditEvents = async (req, res) => {
  try {
    const ownedIds = await Document.find({ owner: req.user._id }).distinct("_id");
    const deletedOwnedIds = await AuditLog.distinct("document", {
      actor: req.user._id,
      action: "DELETE",
    });
    const visibleDocumentIds = [...new Set([...ownedIds, ...deletedOwnedIds].map(String))];
    const query = {
      $or: [
        { document: { $in: visibleDocumentIds } },
        { actor: req.user._id },
      ],
    };
    if (req.query.action && ["LOGIN", "UPLOAD", "SHARE", "REVOKE", "VIEW", "DOWNLOAD", "DELETE", "DENIED_ACCESS"].includes(req.query.action.toUpperCase())) {
      query.action = req.query.action.toUpperCase();
    }
    if (req.query.document) {
      const term = String(req.query.document).slice(0, 120).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const matchingDocs = await Document.find({ originalName: { $regex: term, $options: "i" } }).distinct("_id");
      if (mongoose.Types.ObjectId.isValid(req.query.document)) matchingDocs.push(req.query.document);
      query.document = { $in: matchingDocs };
    }
    if (req.query.from || req.query.to) {
      query.timestamp = {};
      if (req.query.from && !Number.isNaN(Date.parse(req.query.from))) query.timestamp.$gte = new Date(req.query.from);
      if (req.query.to && !Number.isNaN(Date.parse(req.query.to))) {
        const to = new Date(req.query.to);
        if (/^\d{4}-\d{2}-\d{2}$/.test(req.query.to)) to.setUTCHours(23, 59, 59, 999);
        query.timestamp.$lte = to;
      }
    }
    const events = await AuditLog.find(query)
      .populate("actor", "name email")
      .populate("recipient", "name email")
      .sort({ timestamp: -1, sequence: -1 })
      .limit(500)
      .lean();

    // Older REVOKE hashes intentionally remain untouched. Resolve their recipient
    // from the matching revoked share for display when the timestamps identify one.
    const legacyRevokes = events.filter((event) => event.action === "REVOKE" && !event.recipient && event.document);
    if (legacyRevokes.length) {
      const documentIds = [...new Set(legacyRevokes.map((event) => String(event.document._id || event.document)))];
      const ownerIds = [...new Set(legacyRevokes.map((event) => String(event.actor?._id || event.actor)))];
      const revokedShares = await Share.find({
        document: { $in: documentIds },
        owner: { $in: ownerIds },
        status: "revoked",
        revokedAt: { $ne: null },
      }).populate("sharedWith", "name email").lean();
      const matchedShareIds = new Set();
      for (const event of legacyRevokes) {
        const eventDocumentId = String(event.document._id || event.document);
        const eventActorId = String(event.actor?._id || event.actor);
        const eventTime = new Date(event.timestamp).getTime();
        const candidates = revokedShares
          .filter((share) => !matchedShareIds.has(String(share._id)) && String(share.document) === eventDocumentId && String(share.owner) === eventActorId && share.sharedWith)
          .map((share) => ({ share, distance: eventTime - new Date(share.revokedAt).getTime() }))
          .filter(({ distance }) => distance >= 0 && distance <= 30000)
          .sort((a, b) => a.distance - b.distance);
        if (candidates.length && (candidates.length === 1 || candidates[1].distance - candidates[0].distance > 5)) {
          const match = candidates[0].share;
          matchedShareIds.add(String(match._id));
          event.recipient = { name: match.sharedWith.name, email: match.sharedWith.email };
        }
      }
    }
    const documentNames = await getDocumentNames(events);
    return res.json({ success: true, events: events.map((event) => formatEvent(event, documentNames)) });
  } catch (error) {
    console.error("Audit history error:", error.message);
    return res.status(500).json({ success: false, message: "Unable to retrieve audit history" });
  }
};

const getDocumentActivity = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.documentId)) return res.status(400).json({ success: false, message: "Invalid document ID" });
    const document = await Document.findOne({ _id: req.params.documentId, owner: req.user._id }).select("_id originalName");
    if (!document) {
      await appendAuditEvent({
        actor: req.user._id,
        action: "DENIED_ACCESS",
        document: req.params.documentId,
        attemptedAction: "ACTIVITY",
      });
      return res.status(404).json({ success: false, message: "Document not found" });
    }
    const events = await AuditLog.find({ document: document._id })
      .populate("actor", "name email")
      .populate("document", "originalName")
      .populate("recipient", "name email")
      .sort({ sequence: 1 })
      .lean();
    return res.json({ success: true, events: events.map(formatEvent) });
  } catch (error) {
    console.error("Document activity error:", error.message);
    return res.status(500).json({ success: false, message: "Unable to retrieve document activity" });
  }
};

const verifyAuditLogs = async (req, res) => {
  try {
    const result = await verifyAuditChain();

    if (!result.valid) {
      return res.status(409).json({
        success: false,
        message: "Audit chain integrity verification failed",
        details: result.message,
      });
    }

    return res.status(200).json({
      success: true,
      message: result.message,
      totalEvents: result.totalEvents,
    });
  } catch (error) {
    console.error("Audit controller error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Audit verification could not be completed",
    });
  }
};

module.exports = { verifyAuditLogs, getAuditEvents, getDocumentActivity };
