

const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema({
  sequence: {
    type: Number,
    required: true,
    unique: true,
  },
  actor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
    index: true,
  },
  action: {
    type: String,
    enum: ["LOGIN", "UPLOAD", "SHARE", "REVOKE", "VIEW", "DOWNLOAD", "DELETE", "DENIED_ACCESS"],
    required: true,
  },
  document: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Document",
    default: null,
    index: true,
  },
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null,
  },
  permission: {
    type: String,
    enum: ["view", "download", null],
    default: null,
  },
  attemptedAction: {
    type: String,
    enum: ["VIEW", "DOWNLOAD", "SHARE", "REVOKE", "DELETE", "VERIFY", "ACTIVITY"],
    default: null,
  },
  timestamp: {
    type: Date,
    required: true,
    default: Date.now,
  },
  previousHash: {
    type: String,
    required: true,
  },
  eventHash: {
    type: String,
    required: true,
    unique: true,
  },
}, { timestamps: false });

auditLogSchema.index({ timestamp: 1 });

module.exports = mongoose.model("AuditLog", auditLogSchema);
