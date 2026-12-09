require("dotenv").config();

const app = require("./app");
const { startOutboxWorker } = require("./services/auditOutboxService");

const startServer = async () => {
  await app.ensureDependenciesReady();
  startOutboxWorker();
  const port = process.env.PORT || 5000;
  app.listen(port, () => console.log(`TrustVault server running on port ${port}`));
};

if (require.main === module) {
  startServer().catch((error) => {
    console.error("TrustVault server startup failed:", error.cause || error);
    process.exitCode = 1;
  });
}

module.exports = app;
