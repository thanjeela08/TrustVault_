
const express = require("express");

const {
  register,
  login,
  logout,
  getCurrentUser,
} = require("../controllers/authController");

const router = express.Router();

// Create a new account
router.post("/register", register);

// Login
router.post("/login", login);

// Logout
router.post("/logout", logout);

// Get logged-in user
router.get("/me", getCurrentUser);

module.exports = router;
