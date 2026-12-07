const { verifyAuditChain } = require("../services/auditVerificationService");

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

module.exports = { verifyAuditLogs };