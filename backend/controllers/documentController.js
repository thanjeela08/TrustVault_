
const Document = require("../models/Document");
const { uploadDocument,downloadDocument } = require("../services/storageService");
const { appendAuditEvent } = require("../services/auditService");
const mongoose = require("mongoose");
const User = require("../models/User");
const Share = require("../models/Share");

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
    const document = await Document.create({
      owner: req.user._id,
      originalName: req.file.originalname,
      storageKey: uploadedFile.storageKey,
      mimeType: uploadedFile.mimeType,
      size: uploadedFile.size,
    });

    // Record the successful upload in the audit chain.
    await appendAuditEvent({
      actor: req.user._id,
      action: "UPLOAD",
      document: document._id,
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
      },
    });
  } catch (error) {
    // Remove the stored file if a later database or audit operation fails.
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
    })
      .select("originalName mimeType size createdAt")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: documents.length,
      documents,
    });
  } catch (error) {
    console.error("Fetch documents error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to retrieve documents",
    });
  }
};

const shareDocument = async (req, res) => {
  let createdShare;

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
    const document = await Document.findOne({
      _id: id,
      owner: req.user._id,
    });

    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found",
      });
    }

    // Find the recipient
    const recipient = await User.findOne({
      email: email.trim().toLowerCase(),
    }).select("name email");

    if (!recipient) {
      return res.status(404).json({
        success: false,
        message: "Recipient account not found",
      });
    }

    // Prevent sharing with yourself
    if (recipient._id.equals(req.user._id)) {
      return res.status(400).json({
        success: false,
        message: "You cannot share a document with yourself",
      });
    }

    // Prevent duplicate active shares
    const existingShare = await Share.findOne({
      document: document._id,
      sharedWith: recipient._id,
      status: "active",
    });

    if (existingShare) {
      return res.status(409).json({
        success: false,
        message: "Document is already shared with this user",
      });
    }

    // Create the share permission
    createdShare = await Share.create({
      document: document._id,
      owner: req.user._id,
      sharedWith: recipient._id,
      permission,
      status: "active",
    });

    // Record the sharing event
    await appendAuditEvent({
      actor: req.user._id,
      action: "SHARE",
      document: document._id,
    });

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
    // Remove the share if audit logging fails
    if (createdShare) {
      try {
        await Share.findByIdAndDelete(createdShare._id);
      } catch (cleanupError) {
        console.error("Share cleanup failed:", cleanupError.message);
      }
    }

    console.error("Share document error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to share document",
    });
  }
};


const getSharedDocuments = async (req, res) => {
  try {
    const shares = await Share.find({
      sharedWith: req.user._id,
      status: "active",
    })
      .populate("document", "originalName mimeType size createdAt")
      .populate("owner", "name email")
      .sort({ createdAt: -1 });

    const documents = shares
      .filter((share) => share.document)
      .map((share) => ({
        shareId: share._id,
        documentId: share.document._id,
        name: share.document.originalName,
        mimeType: share.document.mimeType,
        size: share.document.size,
        uploadedAt: share.document.createdAt,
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

    // Find the document
    const document = await Document.findById(id);

    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found",
      });
    }

    // Check whether the requester owns the document
    const isOwner = document.owner.equals(req.user._id);

    // Check whether the requester has an active share
    if (!isOwner) {
      const activeShare = await Share.findOne({
        document: document._id,
        sharedWith: req.user._id,
        status: "active",
        permission: { $in: ["view", "download"] },
      });

      if (!activeShare) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission to view this document",
        });
      }
    }

    // Retrieve the file from private Supabase storage
    const fileBuffer = await downloadDocument(document.storageKey);

    // Record successful viewing in the audit log
    await appendAuditEvent({
      actor: req.user._id,
      action: "VIEW",
      document: document._id,
    });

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
    console.error("View document error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to view document",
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

    // Find the document
    const document = await Document.findById(id);

    if (!document) {
      return res.status(404).json({
        success: false,
        message: "Document not found",
      });
    }

    // Check document ownership
    const isOwner = document.owner.equals(req.user._id);

    // Recipients must have explicit download permission
    if (!isOwner) {
      const activeShare = await Share.findOne({
        document: document._id,
        sharedWith: req.user._id,
        status: "active",
        permission: "download",
      });

      if (!activeShare) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission to download this document",
        });
      }
    }

    // Retrieve file from private Supabase storage
    const fileBuffer = await downloadDocument(document.storageKey);

    // Record successful download
    await appendAuditEvent({
      actor: req.user._id,
      action: "DOWNLOAD",
      document: document._id,
    });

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
    console.error("Download document error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Failed to download document",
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

    // Find an active share belonging to a document owned by this user
    const share = await Share.findOne({
      _id: shareId,
      document: id,
      owner: req.user._id,
      status: "active",
    });

    if (!share) {
      return res.status(404).json({
        success: false,
        message: "Active share not found",
      });
    }

    // Revoke access
    share.status = "revoked";
    share.revokedAt = new Date();

    await share.save();

    // Record revocation in audit log
    await appendAuditEvent({
      actor: req.user._id,
      action: "REVOKE",
      document: share.document,
    });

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


const getMyShares = async (req, res) => {
  try {
    const shares = await Share.find({
      owner: req.user._id,
    })
      .populate("document", "originalName mimeType size")
      .populate("sharedWith", "name email")
      .sort({ createdAt: -1 });

    const formattedShares = shares.map((share) => ({
      shareId: share._id,
      documentId: share.document?._id || null,
      documentName: share.document?.originalName || "Document unavailable",
      mimeType: share.document?.mimeType || null,
      size: share.document?.size || 0,
      recipient: share.sharedWith
        ? {
            name: share.sharedWith.name,
            email: share.sharedWith.email,
          }
        : null,
      permission: share.permission,
      status: share.status,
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
  shareDocument,
  getSharedDocuments,
  getMyShares,
  viewDocument,
  downloadFile,
  revokeShare
};
