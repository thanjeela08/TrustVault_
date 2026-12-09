
const Document = require("../models/Document");
const { uploadDocument, downloadDocument } = require("../services/storageService");
const { appendAuditEvent, withAuditTransaction, enqueueStorageCleanup } = require("../services/auditService");
const mongoose = require("mongoose");
const User = require("../models/User");
const Share = require("../models/Share");
const { compareSha256 } = require("../services/documentIntegrityService");
const {
  authorizeDocumentAccess,
  findOwnedDocument,
  findOwnedActiveShare,
} = require("../services/documentAuthorizationService");

const recordDeniedAccess = async (req, documentId, attemptedAction) => appendAuditEvent({
  actor: req.user._id,
  action: "DENIED_ACCESS",
  document: documentId,
  attemptedAction,
});

const retrieveVerifiedFile = async (document) => {
  const fileBuffer = await downloadDocument(document.storageKey);
  const verification = compareSha256(fileBuffer, document.sha256);
  if (verification.status === "unverified") {
    // Preserve access to historical files while keeping their integrity status explicit.
    return fileBuffer;
  }
  if (!verification.valid) {
    const error = new Error("Security warning: document checksum mismatch detected");
    error.status = 409;
    error.code = "INTEGRITY_MISMATCH";
    throw error;
  }
  return fileBuffer;
};

const uploadFile = async (req, res) => {
  let storageKey;

  try {
    // Check whether a file was provided.
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a file to upload",
      });
    }

    // Upload the file to private Supabase storage.
    const uploadedFile = await uploadDocument(req.file);
    storageKey = uploadedFile.storageKey;

    // Save file metadata and ownership in MongoDB.
    const document = await withAuditTransaction(async (session) => {
      const [created] = await Document.create([{
        owner: req.user._id,
        originalName: req.file.originalname,
        storageKey: uploadedFile.storageKey,
        mimeType: uploadedFile.mimeType,
        size: uploadedFile.size,
        sha256: uploadedFile.sha256,
      }], { session });
      await appendAuditEvent({
        actor: req.user._id,
        action: "UPLOAD",
        document: created._id,
        session,
      });
      return created;
    });

    return res.status(201).json({
      success: true,
      message: "Document uploaded successfully",
      document: {
        id: document._id,
        name: document.originalName,
        mimeType: document.mimeType,
        size: document.size,
        uploadedAt: document.createdAt,
        integrityStatus: "checksum_stored",
      },
    });
  } catch (error) {
    // The Mongo transaction leaves no document or audit row on failure.
    if (storageKey) {
      try {
        const supabase = require("../config/supabase");

        const { error: cleanupError } = await supabase.storage
          .from(process.env.SUPABASE_BUCKET)
          .remove([storageKey]);

        if (cleanupError) {
          console.error("Storage cleanup failed:", cleanupError.message);
        }
      } catch (cleanupError) {
        console.error("Storage cleanup failed:", cleanupError.message);
      }
    }

    console.error("Document upload error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Document upload failed",
    });
  }
};


const getOwnedDocuments = async (req, res) => {
  try {
    // Fetch only documents belonging to the logged-in user.
    const documents = await Document.find({
      owner: req.user._id,
      deletedAt: null,
    })
      .select("originalName mimeType size createdAt sha256")
      .sort({ createdAt: -1 });

    const formattedDocuments = documents.map((document) => ({
      _id: document._id,
      originalName: document.originalName,
      mimeType: document.mimeType,
      size: document.size,
      createdAt: document.createdAt,
      integrityStatus: document.sha256 ? "checksum_stored" : "unverified",
    }));

    return res.status(200).json({
      success: true,
      count: documents.length,
      documents: formattedDocuments,
    });
  } catch (error) {
    console.error("Fetch documents error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve documents",
    });
  }
};

const deleteDocument = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid document ID" });
    }
    const deletedDocument = await withAuditTransaction(async (session) => {
      const document = await findOwnedDocument(req.params.id, req.user._id, session);
      if (!document) return null;

      const deletedAt = new Date();
      const result = await Document.updateOne(
        { _id: document._id, owner: req.user._id, deletedAt: null },
        { $set: { deletedAt } },
        { session }
      );
      if (result.modifiedCount !== 1) return null;

      await Share.updateMany(
        { document: document._id, owner: req.user._id, status: "active" },
        { $set: { status: "revoked", revokedAt: deletedAt } },
        { session }
      );
      await appendAuditEvent({ actor: req.user._id, action: "DELETE", document: document._id, session });
      await enqueueStorageCleanup({ document: document._id, storageKey: document.storageKey, session });
      return document;
    });

    if (!deletedDocument) {
      await recordDeniedAccess(req, req.params.id, "DELETE");
      return res.status(404).json({ success: false, message: "Document not found" });
    }

    return res.status(200).json({ success: true, message: "Document deleted successfully" });
  } catch (error) {
    console.error("Delete document error:", error.message);
    return res.status(500).json({ success: false, message: "Unable to delete document" });
  }
};

const shareDocument = async (req, res) => {
  try {
    const { id } = req.params;
    const { email, permission } = req.body;

    // Validate document ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid document ID",
      });
    }

    // Validate request fields
    if (!email || !["view", "download"].includes(permission)) {
      return res.status(400).json({
        success: false,
        message: "Valid email and permission are required",
      });
    }

    // Find a document owned by the logged-in user
    const recipient = await User.findOne({ email: email.trim().toLowerCase() }).select("name email");
    if (!recipient) {
      return res.status(404).json({ success: false, message: "Recipient account not found" });
    }
    if (recipient._id.equals(req.user._id)) {
      return res.status(400).json({ success: false, message: "You cannot share a document with yourself" });
    }

    const createdShare = await withAuditTransaction(async (session) => {
      const document = await findOwnedDocument(id, req.user._id, session);
      if (!document) return null;

      const existingShare = await Share.findOne({
        document: document._id,
        sharedWith: recipient._id,
        status: "active",
      }).session(session);
      if (existingShare) {
        const error = new Error("Document is already shared with this user");
        error.status = 409;
        throw error;
      }

      const [share] = await Share.create([{
        document: document._id,
        owner: req.user._id,
        sharedWith: recipient._id,
        permission,
        status: "active",
      }], { session });
      await appendAuditEvent({
        actor: req.user._id,
        action: "SHARE",
        document: document._id,
        recipient: recipient._id,
        permission,
        session,
      });
      return share;
    });

    if (!createdShare) {
      await recordDeniedAccess(req, id, "SHARE");
      return res.status(404).json({
        success: false,
        message: "Document not found",
      });
    }

    return res.status(201).json({
      success: true,
      message: "Document shared successfully",
      share: {
        id: createdShare._id,
        recipient: recipient.email,
        permission: createdShare.permission,
        status: createdShare.status,
      },
    });
  } catch (error) {
    console.error("Share document error:", error.message);

    return res.status(error.status || 500).json({
      success: false,
      message: error.status === 409 ? error.message : "Failed to share document",
    });
  }
};


const getSharedDocuments = async (req, res) => {
  try {
    const shares = await Share.find({
      sharedWith: req.user._id,
      status: "active",
    })
      .populate("document", "originalName mimeType size createdAt sha256 deletedAt")
      .populate("owner", "name email")
      .sort({ createdAt: -1 });

    const documents = shares
      .filter((share) => share.document && !share.document.deletedAt)
      .map((share) => ({
        shareId: share._id,
        documentId: share.document._id,
        name: share.document.originalName,
        mimeType: share.document.mimeType,
        size: share.document.size,
        uploadedAt: share.document.createdAt,
        integrityStatus: share.document.sha256 ? "checksum_stored" : "unverified",
        owner: share.owner
          ? {
              name: share.owner.name,
              email: share.owner.email,
            }
          : null,
        permission: share.permission,
        sharedAt: share.createdAt,
      }));

    return res.status(200).json({
      success: true,
      count: documents.length,
      documents,
    });
  } catch (error) {
    console.error("Fetch shared documents error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve shared documents",
    });
  }
};

const viewDocument = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate document ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid document ID",
      });
    }

    const access = await authorizeDocumentAccess({ documentId: id, userId: req.user._id, intent: "view" });
    if (!access.allowed) {
      await recordDeniedAccess(req, id, "VIEW");
      return res.status(404).json({ success: false, message: "Document not found or unavailable" });
    }
    const { document } = access;

    // Retrieve the file from private Supabase storage
    const fileBuffer = await retrieveVerifiedFile(document);

    const stillAuthorized = await withAuditTransaction(async (session) => {
      const currentAccess = await authorizeDocumentAccess({
        documentId: id,
        userId: req.user._id,
        intent: "view",
        session,
      });
      if (!currentAccess.allowed) return false;
      await appendAuditEvent({ actor: req.user._id, action: "VIEW", document: document._id, session });
      return true;
    });
    if (!stillAuthorized) {
      await recordDeniedAccess(req, id, "VIEW");
      return res.status(404).json({ success: false, message: "Document not found or unavailable" });
    }

    // Return the file for inline viewing
    const safeFilename = document.originalName.replace(/[^\w.-]/g, "_");

    res.setHeader("Content-Type", document.mimeType);
    res.setHeader(
      "Content-Disposition",
      `inline; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(document.originalName)}`
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");

    return res.status(200).send(fileBuffer);
  } catch (error) {
    console.error("View document error:", error.cause || error);

    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Failed to view document",
      code: error.code,
    });
  }
};

const downloadFile = async (req, res) => {
  try {
    const { id } = req.params;

    // Validate document ID
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid document ID",
      });
    }

    const access = await authorizeDocumentAccess({ documentId: id, userId: req.user._id, intent: "download" });
    if (!access.allowed) {
      await recordDeniedAccess(req, id, "DOWNLOAD");
      return res.status(404).json({ success: false, message: "Document not found or unavailable" });
    }
    const { document } = access;

    // Retrieve file from private Supabase storage
    const fileBuffer = await retrieveVerifiedFile(document);

    const stillAuthorized = await withAuditTransaction(async (session) => {
      const currentAccess = await authorizeDocumentAccess({
        documentId: id,
        userId: req.user._id,
        intent: "download",
        session,
      });
      if (!currentAccess.allowed) return false;
      await appendAuditEvent({ actor: req.user._id, action: "DOWNLOAD", document: document._id, session });
      return true;
    });
    if (!stillAuthorized) {
      await recordDeniedAccess(req, id, "DOWNLOAD");
      return res.status(404).json({ success: false, message: "Document not found or unavailable" });
    }

    const safeFilename = document.originalName.replace(/[^\w.-]/g, "_");

    res.setHeader("Content-Type", document.mimeType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeFilename}"; filename*=UTF-8''${encodeURIComponent(document.originalName)}`
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");

    return res.status(200).send(fileBuffer);

  } catch (error) {
    console.error("Download document error:", error.cause || error);

    return res.status(error.status || 500).json({
      success: false,
      message: error.status ? error.message : "Failed to download document",
      code: error.code,
    });
  }
};

const revokeShare = async (req, res) => {
  try {
    const { id, shareId } = req.params;

    // Validate IDs
    if (
      !mongoose.Types.ObjectId.isValid(id) ||
      !mongoose.Types.ObjectId.isValid(shareId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid document or share ID",
      });
    }

    const share = await withAuditTransaction(async (session) => {
      const document = await findOwnedDocument(id, req.user._id, session);
      if (!document) return null;
      const activeShare = await findOwnedActiveShare({ shareId, documentId: id, ownerId: req.user._id, session });
      if (!activeShare) return null;

      activeShare.status = "revoked";
      activeShare.revokedAt = new Date();
      await activeShare.save({ session });
      await appendAuditEvent({
        actor: req.user._id,
        action: "REVOKE",
        document: activeShare.document,
        recipient: activeShare.sharedWith,
        permission: activeShare.permission,
        session,
      });
      return activeShare;
    });

    if (!share) {
      await recordDeniedAccess(req, id, "REVOKE");
      return res.status(404).json({
        success: false,
        message: "Active share not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Document access revoked successfully",
      share: {
        id: share._id,
        status: share.status,
        revokedAt: share.revokedAt,
      },
    });
  } catch (error) {
    console.error("Revoke share error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to revoke document access",
    });
  }
};

const verifyDocumentIntegrity = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: "Invalid document ID" });
    }
    const document = await findOwnedDocument(req.params.id, req.user._id);
    if (!document) {
      await recordDeniedAccess(req, req.params.id, "VERIFY");
      return res.status(404).json({ success: false, message: "Document not found" });
    }
    if (!document.sha256) {
      return res.status(200).json({ success: true, status: "unverified", message: "No original checksum is stored for this document." });
    }
    const verification = compareSha256(await downloadDocument(document.storageKey), document.sha256);
    if (verification.status === "unverified") {
      return res.status(200).json({ success: true, status: "unverified", message: "No original checksum is stored for this document." });
    }
    const valid = verification.valid;
    return res.status(valid ? 200 : 409).json({
      success: valid,
      status: valid ? "verified" : "mismatch",
      message: valid ? "Document integrity verified." : "Security warning: the stored file does not match its original checksum.",
    });
  } catch (error) {
    console.error("Integrity verification error:", error.message);
    return res.status(error.status || 500).json({ success: false, status: error.code || "error", message: error.status ? error.message : "Unable to verify document integrity" });
  }
};


const getMyShares = async (req, res) => {
  try {
    const shares = await Share.find({
      owner: req.user._id,
    })
      .populate("document", "originalName mimeType size deletedAt")
      .populate("sharedWith", "name email")
      .sort({ createdAt: -1 });

    const formattedShares = shares.map((share) => ({
      shareId: share._id,
      documentId: share.document && !share.document.deletedAt ? share.document._id : null,
      documentName: share.document?.deletedAt ? "Deleted document" : share.document?.originalName || "Document unavailable",
      mimeType: share.document?.mimeType || null,
      size: share.document?.size || 0,
      recipient: share.sharedWith
        ? {
            name: share.sharedWith.name,
            email: share.sharedWith.email,
          }
        : null,
      permission: share.permission,
      status: share.document?.deletedAt ? "deleted" : share.status,
      sharedAt: share.createdAt,
    }));

    return res.status(200).json({
      success: true,
      count: formattedShares.length,
      shares: formattedShares,
    });
  } catch (error) {
    console.error("Fetch outgoing shares error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve your shared documents",
    });
  }
};


module.exports = {
  uploadFile,
  getOwnedDocuments,
  deleteDocument,
  shareDocument,
  getSharedDocuments,
  getMyShares,
  viewDocument,
  downloadFile,
  revokeShare,
  verifyDocumentIntegrity,
};
