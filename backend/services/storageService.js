
const supabase = require("../config/supabase");
const { randomUUID } = require("crypto");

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
  };
};

const downloadDocument = async (storageKey) => {
  const { data, error } = await supabase.storage
    .from(process.env.SUPABASE_BUCKET)
    .download(storageKey);

  if (error) {
    throw new Error(`Storage download failed: ${error.message}`);
  }

  if (!data) {
    throw new Error("File not found in storage");
  }

  const buffer = Buffer.from(await data.arrayBuffer());

  return buffer;
};

module.exports = { uploadDocument, downloadDocument };
