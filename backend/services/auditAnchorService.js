const getSupabase = () => require("../config/supabase");

const checkpointKey = (sequence) => `__trustvault_audit/${String(sequence).padStart(16, "0")}.json`;

const writeAuditCheckpoint = async (event) => {
  const supabase = getSupabase();
  const key = checkpointKey(event.sequence);
  const checkpoint = {
    sequence: event.sequence,
    eventHash: event.eventHash,
    previousHash: event.previousHash,
  };

  const { error } = await supabase.storage
    .from(process.env.SUPABASE_BUCKET)
    .upload(key, Buffer.from(JSON.stringify(checkpoint)), {
      contentType: "application/json",
      upsert: false,
    });

  if (!error) return;

  // Retrying an already completed append is safe only when the stored object
  // contains the exact same checkpoint. Existing checkpoints are never replaced.
  const { data, error: readError } = await supabase.storage
    .from(process.env.SUPABASE_BUCKET)
    .download(key);
  if (readError || !data) throw new Error(`Unable to write audit checkpoint: ${error.message}`);

  let existing;
  try {
    existing = JSON.parse(await data.text());
  } catch {
    throw new Error("Existing audit checkpoint is unreadable");
  }
  if (existing.sequence !== checkpoint.sequence || existing.eventHash !== checkpoint.eventHash || existing.previousHash !== checkpoint.previousHash) {
    throw new Error(`Audit checkpoint ${event.sequence} already exists with different contents`);
  }
};

const verifyAuditCheckpoint = async (event) => {
  const { data, error } = await getSupabase().storage
    .from(process.env.SUPABASE_BUCKET)
    .download(checkpointKey(event.sequence));
  if (error || !data) return false;

  try {
    const checkpoint = JSON.parse(await data.text());
    return checkpoint.sequence === event.sequence
      && checkpoint.eventHash === event.eventHash
      && checkpoint.previousHash === event.previousHash;
  } catch {
    return false;
  }
};

const getLatestAuditCheckpointSequence = async () => {
  const { data, error } = await getSupabase().storage
    .from(process.env.SUPABASE_BUCKET)
    .list("__trustvault_audit", { limit: 1, sortBy: { column: "name", order: "desc" } });
  if (error) throw new Error(`Unable to read audit checkpoint index: ${error.message}`);
  const name = data?.[0]?.name;
  const match = typeof name === "string" && name.match(/^(\d{16})\.json$/);
  return match ? Number(match[1]) : 0;
};

module.exports = { writeAuditCheckpoint, verifyAuditCheckpoint, getLatestAuditCheckpointSequence };
