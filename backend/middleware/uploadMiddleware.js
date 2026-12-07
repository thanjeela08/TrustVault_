
const multer = require("multer");

// Store uploaded files temporarily in server memory
const storage = multer.memoryStorage();

// Preliminary file validation
const fileFilter = (req, file, cb) => {
  const allowedTypes = [
    "application/pdf",
    "image/jpeg",
    "image/png",
  ];

  if (!allowedTypes.includes(file.mimetype)) {
    return cb(
      new Error("Only PDF, JPEG, and PNG files are allowed")
    );
  }

  cb(null, true);
};

// Configure upload restrictions
const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
    files: 1,
  },
  fileFilter,
});

module.exports = upload;
