
const mongoose = require("mongoose");

const auditHeadSchema = new mongoose.Schema({
  _id: {
    type: String,
    default: "global",
  },
  sequence: {
    type: Number,
    default: 0,
  },
  currentHash: {
    type: String,
    default: "GENESIS",
  },
});

module.exports = mongoose.model("AuditHead", auditHeadSchema);
