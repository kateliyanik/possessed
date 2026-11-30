// Possessed Talk logic: deck validation, results, ghost limiter, question queue.
// Pure module (no DOM), shared by the screen page and the tests.
// See .kiro/specs/possessed-talk/design.md for the reasoning behind each value.
//
// Anonymity: phone ids are used only inside the limiter and the queue, to
// enforce limits. Nothing these functions return contains a phone id.
import { cleanText } from '../../../kit/shared/text.js';
export const DECK_LIMITS = Object.freeze({
  slides: 60,
  deckTitle: 80,
  title: 80,
  text: 400,
  question: 140,
  option: 40,
  minOptions: 2,
  maxOptions: 8,
  nameLength: 40,
});
// Ghost kinds, in the order phones send them as `k` (0, 1, 2).
export const GHOST_KINDS = Object.freeze(['Cheer', 'Laugh', 'Scared']);
export const SLIDE_KINDS = Object.freeze(['slide', 'poll', 'scale', 'ask']);
// The five confidence levels, from "not at all sure" to "completely sure".
export const SCALE_LABELS = Object.freeze(['Not at all sure', 'Not very sure', 'Somewhat sure', 'Quite sure', 'Completely sure']);
// ---------- deck ----------
// A deck name from the URL: lowercase letters, digits and hyphens only, so it
// can only name a file in decks/ and never point at another path or origin.
export function isDeckName(name) {
  return typeof name === 'string' && name.length >= 1 && name.length <= DECK_LIMITS.nameLength && /^[a-z0-9-]+$/.test(name);
}
const fail = (error) => ({ ok: false, error });
// Reads one text field. Missing is allowed only when `required` is false.
// Text over its limit is an error, not silently cut, so a deck author sees it.
function field(obj, key, max, label, required) {
  const raw = obj[key];
  if (raw === undefined || raw === null) return required ? { error: `${label} is missing` } : { value: '' };
  if (typeof raw !== 'string') return { error: `${label} must be text` };
  const value = cleanText(raw, Number.MAX_SAFE_INTEGER);
  if (Array.from(value).length > max) return { error: `${label} is longer than ${max} characters` };
  if (required && value === '') return { error: `${label} is empty` };
  return { value };
}
// Checks a deck read from JSON. Never throws. Returns { ok: true, deck } with
// clean text, or { ok: false, error } with a message for the speaker.
export function validateDeck(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('The deck must be an object with a "slides" list.');
    if (!Array.isArray(raw.slides) || raw.slides.length === 0) return fail('The deck needs a "slides" list with at least one slide.');
    if (raw.slides.length > DECK_LIMITS.slides) return fail(`The deck has ${raw.slides.length} slides; the limit is ${DECK_LIMITS.slides}.`);
    const title = field(raw, 'title', DECK_LIMITS.deckTitle, 'The deck title', false);
    if (title.error) return fail(title.error);
    const slides = [];
    for (let i = 0; i < raw.slides.length; i++) {
      const s = raw.slides[i];
      const at = `Slide ${i + 1}`;
      if (!s || typeof s !== 'object' || Array.isArray(s)) return fail(`${at} must be an object.`);
      if (!SLIDE_KINDS.includes(s.kind)) return fail(`${at} has an unknown kind.`);
      let out;
      if (s.kind === 'slide') {
        const t = field(s, 'title', DECK_LIMITS.title, `${at} title`, true);
        const x = field(s, 'text', DECK_LIMITS.text, `${at} text`, false);
        if (t.error || x.error) return fail(t.error || x.error);
        out = { kind: 'slide', title: t.value, text: x.value };
      } else if (s.kind === 'poll') {
        const q = field(s, 'question', DECK_LIMITS.question, `${at} question`, true);
        if (q.error) return fail(q.error);
        if (!Array.isArray(s.options)) return fail(`${at} needs an "options" list.`);
        if (s.options.length < DECK_LIMITS.minOptions || s.options.length > DECK_LIMITS.maxOptions) {
          return fail(`${at} needs ${DECK_LIMITS.minOptions} to ${DECK_LIMITS.maxOptions} options.`);
        }
        const options = [];
        for (let j = 0; j < s.options.length; j++) {
          const o = field({ v: s.options[j] }, 'v', DECK_LIMITS.option, `${at} option ${j + 1}`, true);
          if (o.error) return fail(o.error);
          options.push(o.value);
        }
        out = { kind: 'poll', question: q.value, options };
      } else if (s.kind === 'scale') {
        const q = field(s, 'question', DECK_LIMITS.question, `${at} question`, true);
        if (q.error) return fail(q.error);
        out = { kind: 'scale', question: q.value };
      } else {
        const p = field(s, 'prompt', DECK_LIMITS.question, `${at} prompt`, true);
        if (p.error) return fail(p.error);
        out = { kind: 'ask', prompt: p.value };
      }
      slides.push(out);
    }
    return { ok: true, deck: { title: title.value, slides } };
  } catch {
    return fail('The deck could not be read.');
  }
}
// ---------- results ----------
const count = (n) => (Number.isInteger(n) && n > 0 ? n : 0);
// Poll results from the kit's tally(round, optionCount) and the number of
// phones online. The leader is null on a tie or when nobody voted.
// answered is never more than the phones online, nor more than the votes.
export function pollResults(tally, online) {
  const counts = Array.isArray(tally?.counts) ? tally.counts.map(count) : [];
  const total = counts.reduce((a, b) => a + b, 0);
  const phones = count(online);
  const max = Math.max(0, ...counts);
  const top = counts.filter((c) => c === max && max > 0);
  const leader = top.length === 1 ? counts.indexOf(max) : null;
  return {
    counts,
    total,
    leader,
    shares: counts.map((c) => (total > 0 ? c / total : 0)),
    online: phones,
    answered: Math.min(total, phones),
  };
}
// Scale results from the number of phones at each of the five levels.
// mean is on the 1..5 scale, or null when nobody has answered.
export function scaleResults(counts) {
  const c = Array.from({ length: SCALE_LABELS.length }, (_, i) => count(Array.isArray(counts) ? counts[i] : 0));
  const total = c.reduce((a, b) => a + b, 0);
  const sum = c.reduce((a, n, i) => a + n * (i + 1), 0);
  return { counts: c, total, mean: total > 0 ? sum / total : null };
}
// ---------- ghosts ----------
// Lets each phone send at most one ghost per cooldown, and keeps at most
// maxLive ghosts on screen. Sending faster, or reconnecting, gains nothing: the
// cooldown is kept per phone id and survives a reconnect.
export function createGhostLimiter({ cooldownMs = 400, maxLive = 40 } = {}) {
  const lastAt = new Map();
  let live = [];
  return {
    // True when this phone's ghost should be shown. `now` must not go backwards.
    accept(playerId, now) {
      const last = lastAt.get(playerId);
      if (last !== undefined && !(now - last >= cooldownMs)) return false;
      lastAt.set(playerId, now);
      return true;
    },
    // Adds a ghost to the live list. Returns the oldest ones dropped to stay
    // within maxLive, so the screen can remove them.
    push(ghost) {
      live.push(ghost);
      const dropped = live.length > maxLive ? live.slice(0, live.length - maxLive) : [];
      if (dropped.length) live = live.slice(dropped.length);
      return dropped;
    },
    // A ghost that has finished floating.
    expire(ghost) {
      live = live.filter((g) => g !== ghost);
    },
    clear() {
      live = [];
    },
    get live() {
      return live.slice();
    },
  };
}
// Counts for the ghosts shown on one slide: how many, from how many phones,
// and the mix of kinds (the room's mood). Phone ids stay inside; stats()
// returns numbers only. Call reset() when the slide changes.
export function createGhostStats() {
  let total = 0;
  let kinds = GHOST_KINDS.map(() => 0);
  let senders = new Set();
  return {
    add(playerId, kind) {
      const k = Number.isInteger(kind) && kind >= 0 && kind < GHOST_KINDS.length ? kind : 0;
      total++;
      kinds[k]++;
      senders.add(playerId);
    },
    stats() {
      return { total, phones: senders.size, kinds: kinds.slice() };
    },
    reset() {
      total = 0;
      kinds = GHOST_KINDS.map(() => 0);
      senders = new Set();
    },
  };
}
// ---------- questions ----------
// Waiting questions for the presenter. Per phone: at most maxPerPhone waiting
// and one new question per minGapMs. Identical questions (ignoring case and
// spacing) merge into one entry with a count of the phones that asked.
// list() returns { id, text, count } only: never a phone id.
const keyOf = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();
export function createQuestionQueue({ maxPerPhone = 3, minGapMs = 10_000 } = {}) {
  let nextId = 1;
  let items = []; // { id, text, key, askers: Set<playerId> }
  const lastAt = new Map();
  const waiting = (playerId) => items.reduce((n, q) => n + (q.askers.has(playerId) ? 1 : 0), 0);
  return {
    // Returns { ok: true, id, merged } or { ok: false, reason }.
    submit(playerId, text, now) {
      const clean = cleanText(text, Number.MAX_SAFE_INTEGER);
      if (clean === '') return { ok: false, reason: 'empty' };
      const key = keyOf(clean);
      const same = items.find((q) => q.key === key);
      if (same?.askers.has(playerId)) return { ok: false, reason: 'duplicate' };
      const last = lastAt.get(playerId);
      if (last !== undefined && !(now - last >= minGapMs)) return { ok: false, reason: 'too_fast' };
      if (waiting(playerId) >= maxPerPhone) return { ok: false, reason: 'too_many' };
      lastAt.set(playerId, now);
      if (same) {
        same.askers.add(playerId);
        return { ok: true, id: same.id, merged: true };
      }
      const q = { id: nextId++, text: clean, key, askers: new Set([playerId]) };
      items.push(q);
      return { ok: true, id: q.id, merged: false };
    },
    // Takes a question out of the queue to show it. Returns { id, text } or null.
    approve(id) {
      const q = items.find((x) => x.id === id);
      if (!q) return null;
      items = items.filter((x) => x !== q);
      return { id: q.id, text: q.text };
    },
    reject(id) {
      const before = items.length;
      items = items.filter((x) => x.id !== id);
      return items.length < before;
    },
    clear() {
      items = [];
    },
    list() {
      return items.map((q) => ({ id: q.id, text: q.text, count: q.askers.size }));
    },
    // For surviving a screen reload. The snapshot holds phone ids (to keep the per-phone
    // limits), so keep it in the presenter's own browser and never render it. Send times
    // are not saved: a clock from before the reload means nothing after it.
    snapshot() {
      return { nextId, items: items.map((q) => ({ id: q.id, text: q.text, askers: [...q.askers] })) };
    },
    restore(data) {
      if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return false;
      const loaded = [];
      for (const q of data.items.slice(0, 200)) {
        if (!q || !Number.isInteger(q.id) || q.id < 1 || typeof q.text !== 'string' || !Array.isArray(q.askers)) continue;
        const text = cleanText(q.text, 200);
        const askers = q.askers.filter((a) => typeof a === 'string' && a.length > 0 && a.length <= 64).slice(0, 200);
        if (text === '' || askers.length === 0) continue;
        loaded.push({ id: q.id, text, key: keyOf(text), askers: new Set(askers) });
      }
      items = loaded;
      nextId = Math.max(Number.isInteger(data.nextId) ? data.nextId : 1, 1 + Math.max(0, ...loaded.map((q) => q.id)));
      return true;
    },
  };
}
