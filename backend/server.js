
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const authRoutes = require("./routes/authRoutes");
const requireAuth = require("./middleware/authMiddleware");
const documentRoutes = require("./routes/documentRoutes");
const auditRoutes = require("./routes/auditRoutes");
const { assertPrivateBucket } = require("./services/storageService");

const connectDB = require("./config/db");

const app = express();

const sessionStore = MongoStore.create({
  mongoUrl: process.env.MONGODB_URI,
  collectionName: "sessions",
  ttl: 60 * 60 * 8,
});

// A concurrent logout or expiry can remove a session after a request loaded it
// but before express-session refreshes its TTL on the response. That race is
// expected; don't turn it into an application error or noisy stack trace.
const touchSession = sessionStore.touch.bind(sessionStore);
sessionStore.touch = (sessionId, sessionData, callback = () => {}) => {
  touchSession(sessionId, sessionData, (error) => {
    if (error?.message === "Unable to find the session to touch") return callback(null);
    callback(error);
  });
};

// Production deployment is behind a trusted HTTPS proxy.
// Configure this according to your actual hosting environment.
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

// Security headers
app.use(helmet());

// Frontend communication
app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
  })
);

// Request body parsing
app.use(express.json({ limit: "1mb" }));

// Server-side session configuration
app.use(
  session({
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
  })
);
app.use("/api/auth", authRoutes);
app.use("/api/documents", documentRoutes);
app.use("/api/audit", auditRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "TrustVault API is running",
  });
});


//temporary
app.get("/api/protected-test", requireAuth, (req, res) => {
  res.status(200).json({
    success: true,
    message: "You have accessed a protected route",
    user: req.user.email,
  });
});



// Start server only after database connection
const startServer = async () => {
  await assertPrivateBucket();
  await connectDB();

  const PORT = process.env.PORT || 5000;

  app.listen(PORT, () => {
    console.log(`TrustVault server running on port ${PORT}`);
  });
};

startServer();
