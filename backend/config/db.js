
const mongoose = require("mongoose");

let connectionPromise;
let hasConnectedBefore = false;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectionPromise) return connectionPromise;

  // If another caller already started the default connection, wait for it
  // instead of creating a second connection attempt.
  if (mongoose.connection.readyState === 2) {
    await mongoose.connection.asPromise();
    return mongoose.connection;
  }

  // Once established, Mongoose's MongoDB driver manages transient reconnects.
  // Do not call mongoose.connect again and create a competing client.
  if (hasConnectedBefore) {
    const error = new Error("MongoDB is reconnecting after a temporary disconnect");
    error.code = "MONGODB_UNAVAILABLE";
    throw error;
  }

  connectionPromise = mongoose.connect(process.env.MONGODB_URI)
    .then(() => {
      hasConnectedBefore = true;
      console.log("TrustVault MongoDB connected successfully");
      return mongoose.connection;
    })
    .catch((error) => {
      console.error("MongoDB connection failed:", error.message);
      throw error;
    })
    .finally(() => {
      connectionPromise = null;
    });

  return connectionPromise;
};

module.exports = connectDB;
