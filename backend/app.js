const express = require("express");
const path = require("path");
const cors = require("cors");
const helmet = require("helmet");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const authRoutes = require("./routes/authRoutes");
const documentRoutes = require("./routes/documentRoutes");
const auditRoutes = require("./routes/auditRoutes");
const { assertPrivateBucket } = require("./services/storageService");
const connectDB = require("./config/db");

const app = express();
let dependenciesReady;

const ensureDependenciesReady = () => {
  if (!dependenciesReady) {
    dependenciesReady = Promise.all([connectDB(), assertPrivateBucket()]).catch((error) => {
      dependenciesReady = null;
      throw error;
    });
  }
  return dependenciesReady;
};

const sessionStore = MongoStore.create({
  mongoUrl: process.env.MONGODB_URI,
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

app.get("/api/health", (req, res) => {
  res.status(200).json({ success: true, message: "TrustVault API is running" });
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
