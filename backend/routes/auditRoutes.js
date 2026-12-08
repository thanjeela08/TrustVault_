const express = require("express");
const router = express.Router();

const requireAuth = require("../middleware/authMiddleware");

const {
  verifyAuditLogs,
  getAuditEvents,
  getDocumentActivity,
} = require("../controllers/auditController");

router.get("/events", requireAuth, getAuditEvents);
router.get("/documents/:documentId/activity", requireAuth, getDocumentActivity);
router.get("/verify", requireAuth, verifyAuditLogs);

module.exports = router;
