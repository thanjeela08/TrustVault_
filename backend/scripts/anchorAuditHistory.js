require("dotenv").config({ path: require("path").resolve(__dirname, "../.env") });

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const { synchronizeAuditCheckpoints } = require("../services/auditOutboxService");
const { verifyAuditChain } = require("../services/auditVerificationService");

const main = async () => {
  try {
    await connectDB();
    await synchronizeAuditCheckpoints();
    const result = await verifyAuditChain();
    if (!result.valid) throw new Error(result.message);
    console.log(`Anchored and verified ${result.totalEvents} audit events.`);
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error("Audit history anchoring failed:", error.message);
  process.exitCode = 1;
});
