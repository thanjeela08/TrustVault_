
const User = require("../models/User");

const requireAuth = async (req, res, next) => {
  try {
    // Check whether a session exists
    if (!req.session || !req.session.userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required",
      });
    }

    // Verify that the user still exists
    const user = await User.findById(req.session.userId)
      .select("name email role");

    if (!user) {
      req.session.destroy(() => {});

      return res.status(401).json({
        success: false,
        message: "User account not found",
      });
    }

    // Attach authenticated user to the request
    req.user = user;

    next();
  } catch (error) {
    console.error("Authentication middleware error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Authentication check failed",
    });
  }
};

module.exports = requireAuth;
