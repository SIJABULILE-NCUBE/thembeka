// src/activity.js
// The "Behind the scenes" log. Every time Thembeka does something (a check,
// an AI step, a wallet action), the server adds one plain-language line here.
// The demo page reads it so people can see what the app is doing.
// I only keep the last 80 lines in memory, and I never log full ID numbers.

const maxEntries = 80;
let entries = [];
let nextId = 1;

// If the server restarts, the demo page sees a new start time and starts its list again.
export const startedAt = new Date().toISOString();

// actor: who did the step, for example "Code rules" or "EmbeddingGemma"
// kind:  rules | ai | wallet | partner | person | rates (picks the icon colour)
// tone:  info | pass | review | stop (picks the result colour)
export function logActivity({ actor, kind = 'rules', title, detail = '', tone = 'info', onDevice = true }) {
  entries.push({
    id: nextId,
    time: new Date().toISOString(),
    actor,
    kind,
    title,
    detail,
    tone,
    onDevice
  });
  nextId = nextId + 1;

  if (entries.length > maxEntries) {
    entries = entries.slice(-maxEntries);
  }
}

export function getActivity(sinceId = 0) {
  return entries.filter((entry) => entry.id > sinceId);
}

export function clearActivity() {
  entries = [];
}

// Shows only the last 3 characters, for example "******913".
export function maskNumber(text) {
  const value = String(text || '');
  if (value.length <= 3) {
    return '***';
  }
  return '*'.repeat(value.length - 3) + value.slice(-3);
}
