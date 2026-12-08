const Document = require("../models/Document");
const Share = require("../models/Share");

const findOwnedDocument = (documentId, userId) => Document.findOne({
  _id: documentId,
  owner: userId,
  deletedAt: null,
});

const findOwnedActiveShare = ({ shareId, documentId, ownerId }) => Share.findOne({
  _id: shareId,
  document: documentId,
  owner: ownerId,
  status: "active",
});

const authorizeDocumentAccess = async ({ documentId, userId, intent }) => {
  const document = await Document.findOne({ _id: documentId, deletedAt: null });
  if (!document) return { allowed: false, reason: "not_found", document: null };

  if (document.owner.equals(userId)) {
    return { allowed: true, document, isOwner: true, share: null };
  }

  const permission = intent === "download" ? "download" : { $in: ["view", "download"] };
  const share = await Share.findOne({
    document: document._id,
    sharedWith: userId,
    status: "active",
    permission,
  });

  return share
    ? { allowed: true, document, isOwner: false, share }
    : { allowed: false, reason: "not_shared", document };
};

module.exports = { authorizeDocumentAccess, findOwnedDocument, findOwnedActiveShare };
