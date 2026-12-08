
const supabase = require("../config/supabase");
const { randomUUID } = require("crypto");
const { calculateSha256 } = require("./documentIntegrityService");

const uploadDocument = async (file) => {
  // Verify the actual file contents
  const { fileTypeFromBuffer } = await import("file-type");

  const detectedType = await fileTypeFromBuffer(file.buffer);

  const allowedTypes = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
  };

  if (!detectedType || !allowedTypes[detectedType.mime]) {
    throw new Error("Invalid or unsupported file content");
  }

  // Generate a unique storage key
  const extension = allowedTypes[detectedType.mime];
  const storageKey = `${randomUUID()}.${extension}`;

  // Upload to private Supabase Storage
  const { error } = await supabase.storage
    .from(process.env.SUPABASE_BUCKET)
    .upload(storageKey, file.buffer, {
      contentType: detectedType.mime,
      upsert: false,
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  return {
    storageKey,
    mimeType: detectedType.mime,
    size: file.size,
    sha256: calculateSha256(file.buffer),
  };
};

const downloadDocument = async (storageKey) => {
  const { data, error } = await supabase.storage
    .from(process.env.SUPABASE_BUCKET)
    .download(storageKey);

  if (error) {
    const isNetworkError = error.message === "fetch failed" || Boolean(error.cause);
    const downloadError = new Error(`Storage download failed: ${error.message}`, { cause: error });
    downloadError.status = isNetworkError ? 503 : Number(error.statusCode) || 502;
    downloadError.code = isNetworkError ? "STORAGE_UNAVAILABLE" : "STORAGE_DOWNLOAD_FAILED";
    throw downloadError;
  }

  if (!data) {
    throw new Error("File not found in storage");
  }

  const buffer = Buffer.from(await data.arrayBuffer());

  return buffer;
};

const deleteDocument = async (storageKey) => {
  const { error } = await supabase.storage
    .from(process.env.SUPABASE_BUCKET)
    .remove([storageKey]);
  if (error) throw new Error(`Storage delete failed: ${error.message}`);
};

const assertPrivateBucket = async () => {
  const { data, error } = await supabase.storage.getBucket(process.env.SUPABASE_BUCKET);
  if (error) throw new Error(`Unable to verify Supabase bucket privacy: ${error.message}`);
  if (!data || data.public !== false) {
    throw new Error("Configured Supabase bucket must be private");
  }
};

module.exports = { uploadDocument, downloadDocument, deleteDocument, assertPrivateBucket };
