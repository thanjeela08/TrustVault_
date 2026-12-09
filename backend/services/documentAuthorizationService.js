const Document = require("../models/Document");
const Share = require("../models/Share");

const findOwnedDocument = (documentId, userId, session) => {
  let query = Document.findOne({ _id: documentId, owner: userId, deletedAt: null });
  if (session) query = query.session(session);
  return query;
};

const findOwnedActiveShare = ({ shareId, documentId, ownerId, session }) => {
  let query = Share.findOne({
    _id: shareId,
    document: documentId,
    owner: ownerId,
    status: "active",
  });
  if (session) query = query.session(session);
  return query;
};

const authorizeDocumentAccess = async ({ documentId, userId, intent, session }) => {
  let documentQuery = Document.findOne({ _id: documentId, deletedAt: null });
  if (session) documentQuery = documentQuery.session(session);
  const document = await documentQuery;
  if (!document) return { allowed: false, reason: "not_found", document: null };

  if (document.owner.equals(userId)) {
    return { allowed: true, document, isOwner: true, share: null };
  }

  const permission = intent === "download" ? "download" : { $in: ["view", "download"] };
  let shareQuery = Share.findOne({
    document: document._id,
    sharedWith: userId,
    status: "active",
    permission,
  });
  if (session) shareQuery = shareQuery.session(session);
  const share = await shareQuery;

  return share
    ? { allowed: true, document, isOwner: false, share }
    : { allowed: false, reason: "not_shared", document };
};

module.exports = { authorizeDocumentAccess, findOwnedDocument, findOwnedActiveShare };
