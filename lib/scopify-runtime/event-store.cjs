// Idempotency for webhook deliveries, keyed by the provider event id.
// MemoryEventStore is the process-local implementation. A Postgres
// implementation is a later follow-up and is not wired. Do not persist
// livemode events; callers reject those before record().

function createMemoryEventStore() {
  const records = new Map();
  return {
    kind: 'memory',
    seen(id) {
      return records.has(String(id));
    },
    record(id, summary) {
      const key = String(id);
      if (records.has(key)) return false;
      records.set(key, { id: key, at: Date.now(), summary: summary || null });
      return true;
    },
    get(id) {
      return records.get(String(id)) || null;
    },
    reset() {
      records.clear();
    },
  };
}

module.exports = { createMemoryEventStore };
