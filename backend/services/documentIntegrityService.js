const crypto = require("crypto");

const calculateSha256 = (buffer) =>
  crypto.createHash("sha256").update(buffer).digest("hex");

const compareSha256 = (buffer, originalChecksum) => {
  if (!originalChecksum) return { status: "unverified", valid: false };
  const actualChecksum = calculateSha256(buffer);
  return {
    status: actualChecksum === originalChecksum ? "verified" : "mismatch",
    valid: actualChecksum === originalChecksum,
  };
};

module.exports = { calculateSha256, compareSha256 };
