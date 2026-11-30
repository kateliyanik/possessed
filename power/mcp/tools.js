// Tools for the PossessionKit MCP server. Pure functions: no network, no files.
// They run the real kit code (protocol constants and the aggregator), so a
// passing result describes the actual kit, not a copy of its rules.
import { createAggregator } from '../../kit/shared/aggregate.js';
import { INPUT_KINDS } from '../../kit/shared/protocol.js';
import { UI_MODES } from '../../kit/shared/ui.js';
export const ALLOWED_DEPENDENCIES = Object.freeze(['ws', 'qrcode']);
const MOTION_INPUTS = Object.freeze(['tilt', 'shake']);
// Which phone control each input kind needs, so an app cannot declare an
// input that no phone screen can send.
const MODE_FOR_INPUT = Object.freeze({ tilt: 'tilt', shake: 'shake', tap: 'tap', choice: 'choice', ask: 'ask' });
const NAME_RE = /^[a-z][a-z0-9-]{1,29}$/;
// Product rule: never use the board game's trademark. Built from parts so the
// word itself does not appear in the source.
const BANNED_WORD = new RegExp(['ou', 'ija'].join(''), 'i');
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function allStrings(value, out = [], depth = 0) {
  if (depth > 6) return out;
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) allStrings(v, out, depth + 1);
  else if (isObject(value)) for (const [k, v] of Object.entries(value)) {
    out.push(k);
    allStrings(v, out, depth + 1);
  }
  return out;
}
// ---------- validate_app_manifest ----------
// Checks an app manifest against the kit's architecture and product rules.
// Returns { valid, errors: [{ path, message }], warnings: [{ path, message }] }.
export function validateAppManifest(manifest) {
  const errors = [];
  const warnings = [];
  const err = (path, message) => errors.push({ path, message });
  const warn = (path, message) => warnings.push({ path, message });
  if (!isObject(manifest)) {
    err('$', 'The manifest must be a JSON object.');
    return { valid: false, errors, warnings };
  }
  if (typeof manifest.name !== 'string' || !NAME_RE.test(manifest.name)) {
    err('name', 'name must be kebab-case: 2 to 30 characters, lowercase letters, digits and hyphens, starting with a letter.');
  }
  if (allStrings(manifest).some((s) => BANNED_WORD.test(s))) {
    err('$', 'The manifest uses a trademarked board name. Say "spirit board" instead.');
  }
  if (typeof manifest.title !== 'string' || manifest.title.trim() === '') warn('title', 'Add a human title.');
  if (typeof manifest.summary !== 'string' || manifest.summary.trim() === '') warn('summary', 'Add a one-sentence summary.');
  // Inputs.
  const inputs = Array.isArray(manifest.inputs) ? manifest.inputs : null;
  const kinds = [];
  if (!inputs || inputs.length === 0) {
    err('inputs', 'inputs must list at least one input the phones send.');
  } else {
    inputs.forEach((input, i) => {
      const at = `inputs[${i}]`;
      if (!isObject(input) || typeof input.kind !== 'string') return err(at, 'Each input needs a "kind".');
      if (!INPUT_KINDS.includes(input.kind)) return err(`${at}.kind`, `Unknown input kind "${input.kind}". Allowed: ${INPUT_KINDS.join(', ')}. A new kind must be added to parseClientMessage first, with tests.`);
      if (kinds.includes(input.kind)) err(`${at}.kind`, `Input kind "${input.kind}" is listed twice.`);
      kinds.push(input.kind);
      // Product rule: every motion control has a touch alternative.
      if (MOTION_INPUTS.includes(input.kind) && (typeof input.touchAlternative !== 'string' || input.touchAlternative.trim() === '')) {
        err(`${at}.touchAlternative`, `"${input.kind}" is a motion control and needs a touchAlternative (for example "touch-pad" or "tap-fast").`);
      }
    });
  }
  // Phone modes.
  const modes = Array.isArray(manifest.phoneModes) ? manifest.phoneModes : null;
  if (!modes || modes.length === 0) {
    err('phoneModes', 'phoneModes must list the ui modes the screen asks phones to show.');
  } else {
    for (const m of modes) if (!UI_MODES.includes(m)) err('phoneModes', `Unknown phone mode "${m}". Allowed: ${UI_MODES.join(', ')}.`);
    for (const k of kinds) {
      if (MODE_FOR_INPUT[k] && !modes.includes(MODE_FOR_INPUT[k])) {
        err('phoneModes', `Input "${k}" is declared but no phone mode "${MODE_FOR_INPUT[k]}" is listed to send it.`);
      }
    }
  }
  // One phone, one vote.
  const agg = manifest.aggregation;
  if (!isObject(agg) || agg.perPhone !== 'latest') {
    err('aggregation.perPhone', 'Set aggregation.perPhone to "latest": only a phone\'s latest input counts, so no phone gains influence by sending more.');
  }
  if (isObject(agg) && agg.order !== undefined && agg.order !== 'independent') {
    err('aggregation.order', 'Results must not depend on the order phones arrive in. Set aggregation.order to "independent" or leave it out.');
  }
  // Architecture rules.
  if (manifest.broadcastsUiOnRoom !== true) {
    err('broadcastsUiOnRoom', 'The screen must broadcast its current ui in onRoom, or phones show stale controls after a screen reload.');
  }
  const showsPhoneText = manifest.showsPhoneText === true || kinds.includes('ask');
  if (showsPhoneText && manifest.rendersPhoneText !== 'textContent') {
    err('rendersPhoneText', 'Text that came from a phone must be rendered with textContent, never innerHTML. Set rendersPhoneText to "textContent".');
  }
  // Dependencies.
  const deps = manifest.dependencies === undefined ? [] : manifest.dependencies;
  if (!Array.isArray(deps) || deps.some((d) => typeof d !== 'string')) {
    err('dependencies', 'dependencies must be a list of package names.');
  } else {
    for (const d of deps) if (!ALLOWED_DEPENDENCIES.includes(d)) err('dependencies', `"${d}" is not an allowed runtime dependency (${ALLOWED_DEPENDENCIES.join(', ')}). Ask before adding one.`);
  }
  return { valid: errors.length === 0, errors, warnings };
}
// ---------- simulation helpers ----------
// A small seeded generator, so the same seed always gives the same crowd.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clampInt = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.trunc(n))) : fallback;
};
export const SCENARIOS = Object.freeze(['agree', 'split', 'noise', 'spam']);
// ---------- simulate_crowd ----------
// Runs a crowd of virtual phones through the real aggregator on a virtual
// clock and reports what the screen would see at the end.
//   agree  everyone tilts right (x about 0.8)
//   split  half tilt right, half left: the push cancels
//   noise  every phone tilts a random way
//   spam   like agree, but phone 0 sends 50 times as many messages
export function simulateCrowd({ phones = 20, seconds = 5, hz = 20, scenario = 'agree', seed = 1 } = {}) {
  const n = clampInt(phones, 1, 500, 20);
  const secs = clampInt(seconds, 1, 60, 5);
  const rate = clampInt(hz, 1, 30, 20);
  if (!SCENARIOS.includes(scenario)) throw new Error(`Unknown scenario "${scenario}". Allowed: ${SCENARIOS.join(', ')}.`);
  const rand = mulberry32(clampInt(seed, 0, 2 ** 31, 1));
  const agg = createAggregator();
  const seqs = new Array(n).fill(0);
  let sent = 0;
  let accepted = 0;
  const steps = secs * rate;
  let now = 0;
  const send = (i, x, y) => {
    sent++;
    if (agg.accept(`p${i}`, { kind: 'tilt', seq: ++seqs[i], e: 1, x, y }, now)) accepted++;
  };
  for (let step = 0; step < steps; step++) {
    now = Math.round((step * 1000) / rate);
    for (let i = 0; i < n; i++) {
      let x;
      let y;
      if (scenario === 'noise') {
        x = rand() * 2 - 1;
        y = rand() * 2 - 1;
      } else if (scenario === 'split') {
        x = (i % 2 === 0 ? 0.8 : -0.8) + (rand() - 0.5) * 0.1;
        y = (rand() - 0.5) * 0.1;
      } else {
        x = 0.8 + (rand() - 0.5) * 0.1;
        y = (rand() - 0.5) * 0.1;
      }
      send(i, x, y);
      if (scenario === 'spam' && i === 0) for (let k = 0; k < 49; k++) send(i, x, y);
    }
  }
  const tilt = agg.tilt(now);
  const influence = agg.influence(now);
  const maxShare = influence.reduce((m, p) => Math.max(m, p.share), 0);
  return {
    scenario,
    phones: n,
    seconds: secs,
    messagesSent: sent,
    messagesAccepted: accepted,
    tilt: { x: round(tilt.x), y: round(tilt.y), phonesCounted: tilt.n },
    coherence: round(agg.coherence(now)),
    maxInfluenceShare: round(maxShare),
    fairShare: round(1 / n),
  };
}
const round = (v) => Math.round(v * 1e4) / 1e4;
// ---------- measure_fairness ----------
// Runs the kit's fairness rules against the real aggregator and says which hold.
export function measureFairness({ phones = 10, seed = 1 } = {}) {
  const n = clampInt(phones, 2, 100, 10);
  const rand = mulberry32(clampInt(seed, 0, 2 ** 31, 1));
  const checks = [];
  const check = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });
  // 1. Sending more messages gives no more influence.
  {
    const quiet = createAggregator();
    const loud = createAggregator();
    for (const agg of [quiet, loud]) agg.accept('a', { kind: 'tilt', seq: 1, e: 1, x: 0.5, y: 0 }, 0);
    quiet.accept('b', { kind: 'tilt', seq: 1, e: 1, x: -0.5, y: 0.25 }, 0);
    for (let s = 1; s <= 5000; s++) loud.accept('b', { kind: 'tilt', seq: s, e: 1, x: -0.5, y: 0.25 }, 0);
    const q = quiet.influence(100);
    const l = loud.influence(100);
    const same = q.every((p, i) => p.id === l[i].id && p.share === l[i].share) && JSON.stringify(quiet.tilt(100)) === JSON.stringify(loud.tilt(100));
    check('a phone sending 5000 messages counts the same as one sending 1', same, `shares ${l.map((p) => round(p.share)).join(' / ')}`);
  }
  // 2. A replayed or older sequence number is ignored.
  {
    const agg = createAggregator();
    const first = agg.accept('a', { kind: 'tilt', seq: 10, e: 1, x: 1, y: 0 }, 0);
    const replay = agg.accept('a', { kind: 'tilt', seq: 10, e: 1, x: -1, y: 0 }, 1);
    const older = agg.accept('a', { kind: 'tilt', seq: 9, e: 1, x: -1, y: 0 }, 2);
    check('a replayed or older input is ignored', first && !replay && !older && agg.tilt(3).x === 1, `accepted=${first},${replay},${older}`);
  }
  // 3. A new connection counts even when its numbers restart lower; an old connection no longer does.
  {
    const agg = createAggregator();
    agg.accept('a', { kind: 'tilt', seq: 1000, e: 1, x: 0.2, y: 0 }, 0);
    const newer = agg.accept('a', { kind: 'tilt', seq: 5, e: 2, x: 0.6, y: 0 }, 10);
    const stale = agg.accept('a', { kind: 'tilt', seq: 2000, e: 1, x: -1, y: 0 }, 20);
    check('a reconnected tab counts, and the connection it replaced does not', newer && !stale && agg.tilt(30).x === 0.6, `newer=${newer} old=${stale}`);
  }
  // 4. Results do not depend on the order phones arrive in.
  {
    const values = Array.from({ length: n }, () => ({ x: rand() * 2 - 1, y: rand() * 2 - 1 }));
    const run = (order) => {
      const agg = createAggregator();
      for (const i of order) agg.accept(`p${i}`, { kind: 'tilt', seq: 1, e: 1, ...values[i] }, 0);
      return JSON.stringify([agg.tilt(10), agg.coherence(10), agg.influence(10)]);
    };
    const base = Array.from({ length: n }, (_, i) => i);
    const expected = run(base);
    let allSame = true;
    for (let t = 0; t < 25; t++) {
      const order = base.slice();
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      if (run(order) !== expected) allSame = false;
    }
    check(`the result is identical for 25 random arrival orders of ${n} phones`, allSame, allSame ? 'exact match' : 'results differ');
  }
  // 5. One phone, one vote, however often it votes.
  {
    const agg = createAggregator();
    for (let s = 1; s <= 100; s++) agg.accept('a', { kind: 'choice', seq: s, e: 1, o: s % 3, r: 1 }, 0);
    agg.accept('b', { kind: 'choice', seq: 1, e: 1, o: 2, r: 1 }, 0);
    const t = agg.tally(1, 3);
    check('a phone that votes 100 times still has one vote', t.total === 2, `counts ${t.counts.join(',')}`);
  }
  // 6. Old input stops counting.
  {
    const agg = createAggregator({ staleMs: 1500 });
    agg.accept('a', { kind: 'tilt', seq: 1, e: 1, x: 1, y: 0 }, 0);
    check('an input older than the stale window stops counting', agg.tilt(1499).n === 1 && agg.tilt(1501).n === 0, `n at 1.4 s=${agg.tilt(1499).n}, at 1.6 s=${agg.tilt(1501).n}`);
  }
  // 7. A phone that leaves stops counting at once.
  {
    const agg = createAggregator();
    agg.accept('a', { kind: 'tilt', seq: 1, e: 1, x: 1, y: 0 }, 0);
    agg.accept('b', { kind: 'tilt', seq: 1, e: 1, x: 0, y: 1 }, 0);
    agg.remove('a');
    const t = agg.tilt(10);
    check('a phone that leaves stops counting at once', t.n === 1 && t.x === 0 && t.y === 1, `n=${t.n}`);
  }
  return { passed: checks.every((c) => c.ok), phones: n, checks };
}
// ---------- tool list ----------
export const TOOLS = [
  {
    name: 'validate_app_manifest',
    description:
      'Check a PossessionKit app manifest against the kit rules: valid input kinds and phone modes, a touch alternative for every motion input, one phone one vote, ui broadcast on room, textContent for phone text, allowed dependencies, and no trademarked name. Returns errors and warnings with the field path. Run it before scaffolding a new app.',
    inputSchema: {
      type: 'object',
      properties: { manifest: { type: 'object', description: 'The app manifest. See references/manifest-format.md in the power.' } },
      required: ['manifest'],
      additionalProperties: false,
    },
    run: (args) => validateAppManifest(args?.manifest),
  },
  {
    name: 'simulate_crowd',
    description:
      'Run virtual phones through the real kit aggregator on a virtual clock, with no network, and report the tilt the screen would see. Scenarios: agree (everyone tilts right), split (half left, half right), noise (random), spam (one phone sends 50 times as many messages). Deterministic for a given seed.',
    inputSchema: {
      type: 'object',
      properties: {
        phones: { type: 'integer', minimum: 1, maximum: 500, default: 20 },
        seconds: { type: 'integer', minimum: 1, maximum: 60, default: 5 },
        hz: { type: 'integer', minimum: 1, maximum: 30, default: 20, description: 'Messages per second per phone' },
        scenario: { type: 'string', enum: [...SCENARIOS], default: 'agree' },
        seed: { type: 'integer', minimum: 0, default: 1 },
      },
      additionalProperties: false,
    },
    run: (args) => simulateCrowd(args || {}),
  },
  {
    name: 'measure_fairness',
    description:
      'Check the kit fairness rules against the real aggregator: flooding gains nothing, replays are ignored, a reconnected tab counts, results are independent of arrival order, one phone has one vote, stale input expires, and a leaving phone stops counting. Returns each check with pass or fail.',
    inputSchema: {
      type: 'object',
      properties: {
        phones: { type: 'integer', minimum: 2, maximum: 100, default: 10 },
        seed: { type: 'integer', minimum: 0, default: 1 },
      },
      additionalProperties: false,
    },
    run: (args) => measureFairness(args || {}),
  },
];
