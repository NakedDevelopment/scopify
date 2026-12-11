// In-process mailbox for @example.com notifications.
// Nothing here opens a socket, and nothing is delivered.

const messages = [];
const MAX = 200;

function record(entry) {
  const to = String(entry.to || '').trim().toLowerCase();
  if (!to || !to.split(',').every(part => part.trim().endsWith('@example.com'))) return;
  messages.push({
    at: entry.at || new Date().toISOString(),
    type: String(entry.type || ''),
    to,
    subject: String(entry.subject || ''),
  });
  if (messages.length > MAX) messages.splice(0, messages.length - MAX);
}

function list() {
  return messages.map(row => ({ ...row }));
}

function reset() {
  messages.length = 0;
}

module.exports = { record, list, reset };
