const express = require("express");
const router = express.Router();

const requireAuth = require("../middleware/authMiddleware");
const requireAdmin = require("../middleware/adminMiddleware");

const {
  verifyAuditLogs,
} = require("../controllers/auditController");

router.get("/verify", requireAuth, requireAdmin, verifyAuditLogs);

module.exports = router;