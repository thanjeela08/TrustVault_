const mongoose = require("mongoose");

const auditOutboxSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  kind: { type: String, enum: ["AUDIT_CHECKPOINT", "DOCUMENT_STORAGE_DELETE"], required: true },
  sequence: { type: Number, default: null, index: true },
  document: { type: mongoose.Schema.Types.ObjectId, ref: "Document", default: null },
  storageKey: { type: String, default: null },
  attempts: { type: Number, default: 0 },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  lastError: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });

auditOutboxSchema.index({ kind: 1, sequence: 1 });

module.exports = mongoose.model("AuditOutbox", auditOutboxSchema);
