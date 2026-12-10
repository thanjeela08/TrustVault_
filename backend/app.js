const express = require("express");
const path = require("path");
const cors = require("cors");
const helmet = require("helmet");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const mongoose = require("mongoose");
const authRoutes = require("./routes/authRoutes");
const documentRoutes = require("./routes/documentRoutes");
const auditRoutes = require("./routes/auditRoutes");
const { assertPrivateBucket } = require("./services/storageService");
const connectDB = require("./config/db");

const app = express();
let bucketReady;
let resolveSessionClient;
const sessionClientPromise = new Promise((resolve) => {
  resolveSessionClient = resolve;
});

const ensureDependenciesReady = async () => {
  await connectDB();
  resolveSessionClient(mongoose.connection.getClient());
  if (!bucketReady) {
    bucketReady = assertPrivateBucket().catch((error) => {
      bucketReady = null;
      throw error;
    });
  }
  await bucketReady;
};

// Share Mongoose's native client with the session store. This avoids a second
// MongoClient and connection pool for the same database.
const sessionStore = MongoStore.create({
  clientPromise: sessionClientPromise,
  collectionName: "sessions",
  ttl: 60 * 60 * 8,
});

// A concurrent logout or expiry can remove a session after a request loaded it
// but before express-session refreshes its TTL on the response.
const touchSession = sessionStore.touch.bind(sessionStore);
sessionStore.touch = (sessionId, sessionData, callback = () => {}) => {
  touchSession(sessionId, sessionData, (error) => {
    if (error?.message === "Unable to find the session to touch") return callback(null);
    callback(error);
  });
};

if (process.env.NODE_ENV === "production") app.set("trust proxy", 1);

app.use(helmet());
app.use(cors(process.env.CLIENT_URL
  ? { origin: process.env.CLIENT_URL, credentials: true }
  : { origin: false }));
app.use(express.json({ limit: "1mb" }));

// Reuse successful connections in this process and retry after transient failures.
app.use(async (req, res, next) => {
  try {
    await ensureDependenciesReady();
    next();
  } catch (error) {
    console.error("Service initialization failed:", error.cause || error);
    return res.status(503).json({ success: false, message: "Service temporarily unavailable" });
  }
});

app.use(session({
  name: "encriva.sid",
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: sessionStore,
  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 1000 * 60 * 60 * 8,
  },
}));

app.use("/api/auth", authRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/audit", auditRoutes);

app.get("/api/health", async (req, res) => {
  try {
    await mongoose.connection.db.admin().command({ ping: 1, maxTimeMS: 5000 });
    return res.status(200).json({ success: true, message: "TrustVault API is running" });
  } catch {
    console.error("Health check failed: MongoDB is unavailable");
    return res.status(503).json({ success: false, message: "Service temporarily unavailable" });
  }
});

const frontendDist = path.resolve(__dirname, "../frontend/dist");
app.use(express.static(frontendDist));
app.get(/^(?!\/api(?:\/|$)).*/, (req, res, next) => {
  res.sendFile(path.join(frontendDist, "index.html"), (error) => {
    if (error) next(error);
  });
});

app.use("/api", (req, res) => {
  res.status(404).json({ success: false, message: "API route not found" });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.code === "LIMIT_FILE_SIZE" ? 413 : Number(error.status) || 500;
  if (status >= 500) console.error("Unhandled API error:", error.cause || error);
  return res.status(status).json({
    success: false,
    message: status === 413 ? "File exceeds the upload size limit" : status >= 500 ? "Request could not be completed" : error.message,
  });
});

app.ensureDependenciesReady = ensureDependenciesReady;

module.exports = app;
