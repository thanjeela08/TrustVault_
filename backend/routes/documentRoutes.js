
const express = require("express");

const router = express.Router();

const requireAuth = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");
const { uploadFile, 
        getOwnedDocuments, 
        shareDocument, 
        getSharedDocuments,
        getMyShares,
        viewDocument,
        downloadFile,
        revokeShare } = require("../controllers/documentController");

// Upload a document (authenticated users only)
router.post(
  "/upload",
  requireAuth,
  upload.single("file"),
  uploadFile
);

// Get documents owned by the logged-in user
router.get("/", requireAuth, getOwnedDocuments);

router.post("/:id/share", requireAuth, shareDocument);
router.get("/shared", requireAuth, getSharedDocuments);

router.get("/my-shares", requireAuth, getMyShares);
router.get("/:id/view", requireAuth, viewDocument);
router.get("/:id/download", requireAuth, downloadFile);
router.delete("/:id/share/:shareId", requireAuth, revokeShare);

module.exports = router;
