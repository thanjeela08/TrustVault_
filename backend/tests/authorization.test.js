const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Document = require("../models/Document");
const Share = require("../models/Share");
const {
  authorizeDocumentAccess,
  findOwnedDocument,
  findOwnedActiveShare,
} = require("../services/documentAuthorizationService");

const objectId = () => new mongoose.Types.ObjectId();

test("document view and download authorization enforces owner, active share, and permission", async () => {
  const ownerId = objectId();
  const strangerId = objectId();
  const documentId = objectId();
  const document = { _id: documentId, owner: ownerId, deletedAt: null };
  const originalFindDocument = Document.findOne;
  const originalFindShare = Share.findOne;
  let shareQuery;

  Document.findOne = async () => document;
  Share.findOne = async (query) => {
    shareQuery = query;
    return query.permission === "download" ? null : { permission: "view", status: "active" };
  };
  try {
    const ownerAccess = await authorizeDocumentAccess({ documentId, userId: ownerId, intent: "download" });
    assert.equal(ownerAccess.allowed, true);
    assert.equal(ownerAccess.isOwner, true);

    const viewAccess = await authorizeDocumentAccess({ documentId, userId: strangerId, intent: "view" });
    assert.equal(viewAccess.allowed, true);
    assert.deepEqual(shareQuery.permission, { $in: ["view", "download"] });
    assert.equal(shareQuery.status, "active");

    const downloadAccess = await authorizeDocumentAccess({ documentId, userId: strangerId, intent: "download" });
    assert.equal(downloadAccess.allowed, false);
    assert.equal(shareQuery.permission, "download");
    assert.equal(shareQuery.status, "active");
  } finally {
    Document.findOne = originalFindDocument;
    Share.findOne = originalFindShare;
  }
});

test("owner mutation lookups include the authenticated owner and active share", async () => {
  const ownerId = objectId();
  const documentId = objectId();
  const shareId = objectId();
  const originalFindDocument = Document.findOne;
  const originalFindShare = Share.findOne;
  let documentQuery;
  let shareQuery;

  Document.findOne = async (query) => { documentQuery = query; return null; };
  Share.findOne = async (query) => { shareQuery = query; return null; };
  try {
    await findOwnedDocument(documentId, ownerId);
    assert.equal(String(documentQuery._id), String(documentId));
    assert.equal(String(documentQuery.owner), String(ownerId));
    assert.equal(documentQuery.deletedAt, null);

    await findOwnedActiveShare({ shareId, documentId, ownerId });
    assert.equal(String(shareQuery._id), String(shareId));
    assert.equal(String(shareQuery.document), String(documentId));
    assert.equal(String(shareQuery.owner), String(ownerId));
    assert.equal(shareQuery.status, "active");
  } finally {
    Document.findOne = originalFindDocument;
    Share.findOne = originalFindShare;
  }
});

test("a missing document cannot be viewed or downloaded", async () => {
  const originalFindDocument = Document.findOne;
  const originalFindShare = Share.findOne;
  Document.findOne = async () => null;
  Share.findOne = async () => { throw new Error("Share lookup should not run for a missing document"); };
  try {
    const result = await authorizeDocumentAccess({ documentId: objectId(), userId: objectId(), intent: "view" });
    assert.equal(result.allowed, false);
    assert.equal(result.reason, "not_found");
  } finally {
    Document.findOne = originalFindDocument;
    Share.findOne = originalFindShare;
  }
});
