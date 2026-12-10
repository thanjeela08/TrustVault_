require("dotenv").config();

const { once } = require("node:events");
const mongoose = require("mongoose");
const app = require("./app");
const { startOutboxWorker, stopOutboxWorker } = require("./services/auditOutboxService");
let httpServer;
let shutdownPromise;

const closeHttpServer = (server, timeoutMs = 10_000) => new Promise((resolve) => {
  let finished = false;
  let timeout;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (timeout) clearTimeout(timeout);
    resolve();
  };

  timeout = setTimeout(() => {
    server.closeAllConnections?.();
    finish();
  }, timeoutMs);
  timeout.unref?.();
  server.close(finish);
});

const startServer = async () => {
  await app.ensureDependenciesReady();
  const port = process.env.PORT || 5000;
  httpServer = app.listen(port);
  try {
    await once(httpServer, "listening");
  } catch (error) {
    await mongoose.disconnect();
    throw error;
  }
  startOutboxWorker();
  console.log(`TrustVault server running on port ${port}`);
  return httpServer;
};

const shutdownServer = (signal) => {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    console.log(`TrustVault server received ${signal}; shutting down`);
    if (httpServer) {
      await closeHttpServer(httpServer);
    }

    const workerDrained = await stopOutboxWorker();
    if (!workerDrained) {
      console.warn("Outbox worker did not finish before shutdown; pending work remains persisted");
    }
    await mongoose.disconnect();
  })();
  return shutdownPromise;
};

if (require.main === module) {
  startServer().catch(async (error) => {
    console.error("TrustVault server startup failed:", error.cause || error);
    await mongoose.disconnect().catch(() => {});
    process.exitCode = 1;
  });
  process.once("SIGTERM", () => shutdownServer("SIGTERM").catch((error) => {
    console.error("TrustVault shutdown failed:", error.message);
    process.exitCode = 1;
  }));
  process.once("SIGINT", () => shutdownServer("SIGINT").catch((error) => {
    console.error("TrustVault shutdown failed:", error.message);
    process.exitCode = 1;
  }));
}

module.exports = app;
