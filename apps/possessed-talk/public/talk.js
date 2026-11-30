// Possessed Talk screen: shows the deck, follows the speaker's keys and tells
// phones what to show. Logic lives in logic.js; the room comes from the
// PossessionKit SDK. See .kiro/specs/possessed-talk/design.md.
import { createScreen } from '/kit/client/screen-sdk.js';
import { TILT_ARROWS } from '/kit/shared/tilt-choice.js';
import { createSound } from './sound.js';
import { GHOST_KINDS, SCALE_LABELS, createGhostLimiter, createGhostStats, createQuestionQueue, isDeckName, pollResults, scaleResults, validateDeck } from './logic.js';
const $ = (id) => document.getElementById(id);
const APP = 'possessed-talk';
const DEFAULT_DECK = 'demo';
const GHOST_LIFE_MS = 4000;
const limiter = createGhostLimiter();
const ghostStats = createGhostStats();
const queue = createQuestionQueue();
const sound = createSound();
let revealedAt = -1; // the slide whose first vote has already played its tone
const MAX_CANDLES = 30;
const ACTIVE_MS = 800; // a phone counts as active this long after its last input
const REJOIN_MS = 2500; // a rejoined candle flickers this long
const TAKING_PART_MS = 5000; // a phone is taking part this long after its last input
const QUEUE_KEY = 'possessed.talk.questions';
let boxOpen = false; // the speaker opened the question box (Q)
let shown = null; // the approved question on screen, or null
const KIND_LABEL = { slide: 'Slide', poll: 'Poll', scale: 'Confidence', ask: 'Questions' };
// ---------- state ----------
let deckName = DEFAULT_DECK;
let deck = null; // a validated deck, or null while loading or after an error
let index = 0;
function storeKey() {
  return `possessed.talk.slide.${deckName}`;
}
function loadIndex(count) {
  try {
    const n = Number(sessionStorage.getItem(storeKey()));
    return Number.isInteger(n) && n >= 0 && n < count ? n : 0;
  } catch {
    return 0;
  }
}
function saveIndex() {
  try {
    sessionStorage.setItem(storeKey(), String(index));
  } catch {
    // private mode: the talk still works, only reload memory is lost
  }
}
// ---------- phone controls (kit steering rule: always broadcast the current ui) ----------
function currentUi() {
  const s = deck?.slides[index];
  if (!s) return { mode: 'wait', prompt: 'Watch the screen.', round: 0 };
  // The slide number is the round, so votes from other slides are ignored.
  const round = index + 1;
  // The speaker opened the question box on a slide that is not a question slide.
  if (boxOpen && s.kind !== 'ask') return { mode: 'ask', prompt: 'Ask the speaker a question.', round };
  switch (s.kind) {
    case 'poll':
      return { mode: 'choice', prompt: s.question, options: s.options, round };
    case 'scale':
      return { mode: 'choice', prompt: s.question, options: SCALE_LABELS, round };
    case 'ask':
      return { mode: 'ask', prompt: s.prompt, round };
    default:
      return { mode: 'tap', prompt: 'Send a ghost', options: GHOST_KINDS, round };
  }
}
function sendUi() {
  screen.broadcast({ ui: currentUi() }, { force: true });
}
const screen = createScreen({
  onRoom({ room, joinUrl }) {
    $('room').textContent = room;
    $('joinUrl').textContent = joinUrl;
    $('qr').src = screen.qrUrl(APP);
    // After a screen reload the server still holds the old state: send ours.
    sendUi();
  },
  onInput(msg) {
    if (msg.kind === 'tap') addGhost(msg);
    else if (msg.kind === 'ask') addQuestion(msg);
  },
  onPlayers: renderCandles,
});
// ---------- rendering (all text through textContent) ----------
function render() {
  const s = deck?.slides[index];
  if (!s) return;
  $('slideKind').textContent = KIND_LABEL[s.kind];
  $('slideOptions').replaceChildren();
  $('slideOptions').hidden = true;
  $('participation').hidden = true;
  rows = [];
  if (s.kind === 'slide') {
    $('slideTitle').textContent = s.title;
    $('slideText').textContent = s.text;
  } else if (s.kind === 'poll') {
    $('slideTitle').textContent = s.question;
    $('slideText').textContent = '';
    buildRows(s.options, TILT_ARROWS[s.options.length]);
    $('participation').hidden = false;
  } else if (s.kind === 'scale') {
    $('slideTitle').textContent = s.question;
    $('slideText').textContent = '';
    buildRows(SCALE_LABELS, null);
    $('participation').hidden = false;
  } else {
    $('slideTitle').textContent = s.prompt;
    $('slideText').textContent = 'Type your question on your phone. The speaker picks which ones to show.';
  }
  // Restart the arrival animation.
  const el = $('slide');
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  updateResults();
  renderMood();
  renderQuestions();
  $('slideCounter').textContent = `${index + 1} / ${deck.slides.length}`;
  $('prev').disabled = index === 0;
  $('next').disabled = index === deck.slides.length - 1;
}
// ---------- candles (Req 7.1, 7.4) ----------
// One candle per connected phone. A candle is a phone, never a person: the
// element holds no id or name. The map from phone to candle stays in memory.
const candles = new Map(); // player id -> element
let moreEl = null;
function renderCandles(players) {
  const online = players.filter((p) => p.online);
  const shown = online.slice(0, MAX_CANDLES);
  const keep = new Set(shown.map((p) => p.id));
  for (const [id, el] of candles) {
    if (!keep.has(id)) {
      el.remove();
      candles.delete(id);
    }
  }
  for (const p of shown) {
    if (candles.has(p.id)) continue;
    const el = document.createElement('div');
    el.className = 'candle idle';
    const flame = document.createElement('div');
    flame.className = 'flame';
    const wax = document.createElement('div');
    wax.className = 'wax';
    el.append(flame, wax);
    candles.set(p.id, el);
    $('candles').append(el);
  }
  const extra = online.length - shown.length;
  if (extra > 0) {
    moreEl ??= Object.assign(document.createElement('span'), { className: 'candles-more' });
    moreEl.textContent = `+${extra} more`;
    $('candles').append(moreEl);
  } else {
    moreEl?.remove();
  }
  const n = online.length;
  $('count').textContent = `${n} ${n === 1 ? 'phone' : 'phones'} connected`;
  $('candles').setAttribute('aria-label', n === 0 ? 'No candles lit' : `${n} ${n === 1 ? 'candle' : 'candles'} lit, one for each connected phone`);
}
function updateCandles() {
  const now = performance.now();
  const byId = new Map(screen.players().map((p) => [p.id, p]));
  for (const [id, el] of candles) {
    const p = byId.get(id);
    if (!p) continue;
    const active = now - p.lastInputAt < ACTIVE_MS;
    const rejoin = p.joins > 1 && now - p.lastJoinAt < REJOIN_MS;
    el.classList.toggle('active', active && !rejoin);
    el.classList.toggle('rejoin', rejoin);
    el.classList.toggle('idle', !active && !rejoin);
  }
  // How much of the room is taking part: real state, not decoration.
  const online = [...byId.values()].filter((p) => p.online);
  const taking = online.filter((p) => now - p.lastInputAt < TAKING_PART_MS).length;
  $('presence').style.width = online.length ? `${Math.round((taking / online.length) * 100)}%` : '0%';
  $('presenceText').textContent =
    online.length === 0 ? 'Nobody is taking part yet' : `${taking} of ${online.length} ${online.length === 1 ? 'phone' : 'phones'} taking part`;
}
setInterval(updateCandles, 150);
// ---------- ghosts (Req 4) ----------
const SVG = 'http://www.w3.org/2000/svg';
const GHOST_COLORS = ['#d9b26b', '#9be7d8', '#b69cff']; // cheer, laugh, scared
function svgEl(name, attrs, parent) {
  const n = document.createElementNS(SVG, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  parent?.append(n);
  return n;
}
// An original ghost drawn in code: a sheet with a wavy hem and a face that
// shows the kind (cheer: open smile, laugh: closed eyes and wide grin,
// scared: round eyes and an open mouth).
function ghostSvg(kind) {
  const color = GHOST_COLORS[kind] ?? GHOST_COLORS[0];
  const svg = svgEl('svg', { viewBox: '0 0 60 70' });
  svgEl('path', { d: 'M6 66 V28 C6 12 18 4 30 4 C42 4 54 12 54 28 V66 L46 58 L38 66 L30 58 L22 66 L14 58 Z', fill: color, 'fill-opacity': 0.9 }, svg);
  const face = { fill: '#07040a' };
  const line = { fill: 'none', stroke: '#07040a', 'stroke-width': 3, 'stroke-linecap': 'round' };
  if (kind === 1) {
    svgEl('path', { d: 'M16 28 Q21 22 26 28', ...line }, svg);
    svgEl('path', { d: 'M34 28 Q39 22 44 28', ...line }, svg);
    svgEl('path', { d: 'M20 38 Q30 52 40 38 Z', ...face }, svg);
  } else if (kind === 2) {
    svgEl('circle', { cx: 22, cy: 28, r: 5, ...face }, svg);
    svgEl('circle', { cx: 38, cy: 28, r: 5, ...face }, svg);
    svgEl('ellipse', { cx: 30, cy: 44, rx: 5, ry: 7, ...face }, svg);
  } else {
    svgEl('circle', { cx: 22, cy: 28, r: 3.5, ...face }, svg);
    svgEl('circle', { cx: 38, cy: 28, r: 3.5, ...face }, svg);
    svgEl('path', { d: 'M20 40 Q30 50 40 40', ...line }, svg);
  }
  return svg;
}
function addGhost(msg) {
  const s = deck?.slides[index];
  if (!s || s.kind !== 'slide') return;
  const now = performance.now();
  if (!limiter.accept(msg.id, now)) return;
  const kind = Number.isInteger(msg.k) && msg.k >= 0 && msg.k < GHOST_KINDS.length ? msg.k : 0;
  ghostStats.add(msg.id, kind);
  const el = document.createElement('div');
  el.className = 'ghost';
  el.dataset.kind = String(kind);
  el.style.setProperty('--glow', GHOST_COLORS[kind]);
  el.style.setProperty('--drift', `${Math.round((Math.random() - 0.5) * 140)}px`);
  el.style.left = `${5 + Math.random() * 85}%`;
  el.append(ghostSvg(kind));
  $('ghostLayer').append(el);
  for (const old of limiter.push(el)) old.remove();
  setTimeout(() => {
    limiter.expire(el);
    el.remove();
  }, GHOST_LIFE_MS);
  renderMood();
}
function renderMood() {
  const s = deck?.slides[index];
  const on = s?.kind === 'slide';
  $('mood').hidden = !on;
  if (!on) return;
  const { total, phones, kinds } = ghostStats.stats();
  $('moodText').textContent =
    total === 0
      ? 'Send a ghost from your phone'
      : `${total} ${total === 1 ? 'ghost' : 'ghosts'} from ${phones} ${phones === 1 ? 'phone' : 'phones'} · ${kinds.map((n, i) => `${GHOST_KINDS[i]} ${n}`).join(' · ')}`;
  const bar = $('moodBar');
  if (bar.children.length !== kinds.length) {
    bar.replaceChildren(...kinds.map((_, i) => Object.assign(document.createElement('span'), { className: `k${i}` })));
  }
  kinds.forEach((n, i) => {
    bar.children[i].style.width = total > 0 ? `${(n / total) * 100}%` : '0%';
  });
}
function clearGhosts() {
  limiter.clear();
  ghostStats.reset();
  $('ghostLayer').replaceChildren();
}
// ---------- questions (Req 5) ----------
// Phone ids go into the queue only to enforce its limits. The panel is drawn
// from queue.list(), which has no phone id, so nothing here can show one.
const questionBoxActive = () => boxOpen || deck?.slides[index]?.kind === 'ask';
function addQuestion(msg) {
  if (!questionBoxActive()) return;
  queue.submit(msg.id, msg.text, performance.now());
  renderQuestions();
}
function saveQueue() {
  try {
    sessionStorage.setItem(QUEUE_KEY, JSON.stringify(queue.snapshot()));
  } catch {
    // private mode: questions are then lost on reload, as before
  }
}
function loadQueue() {
  try {
    queue.restore(JSON.parse(sessionStorage.getItem(QUEUE_KEY) || 'null'));
  } catch {
    // a bad saved value is ignored
  }
}
function renderQuestions() {
  saveQueue();
  const active = questionBoxActive();
  $('qPanel').hidden = !active;
  $('qToggle').setAttribute('aria-pressed', String(active));
  if (!active) return;
  const list = queue.list();
  $('qSummary').textContent = list.length === 0 ? 'No questions waiting' : `${list.length} ${list.length === 1 ? 'question' : 'questions'} waiting`;
  $('qClear').disabled = list.length === 0;
  $('qList').replaceChildren(
    ...list.map((q) => {
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.className = 'q-text';
      text.textContent = q.text; // text from a phone is never parsed as HTML
      li.append(text);
      if (q.count > 1) {
        const c = document.createElement('span');
        c.className = 'q-count';
        c.textContent = `Asked by ${q.count} phones`;
        li.append(c);
      }
      const actions = document.createElement('div');
      actions.className = 'q-actions';
      const yes = document.createElement('button');
      yes.type = 'button';
      yes.textContent = 'Approve';
      yes.addEventListener('click', () => approve(q.id));
      const no = document.createElement('button');
      no.type = 'button';
      no.textContent = 'Reject';
      no.addEventListener('click', () => reject(q.id));
      actions.append(yes, no);
      li.append(actions);
      return li;
    }),
  );
}
function approve(id) {
  const q = queue.approve(id);
  if (!q) return;
  shown = q.text;
  sound.approved();
  $('approvedText').textContent = shown;
  $('approved').hidden = false;
  renderQuestions();
}
function reject(id) {
  if (queue.reject(id)) renderQuestions();
}
function dismiss() {
  shown = null;
  $('approved').hidden = true;
  $('approvedText').textContent = '';
}
function toggleBox() {
  // On a question slide the box is always open.
  if (deck?.slides[index]?.kind === 'ask') return;
  boxOpen = !boxOpen;
  renderQuestions();
  sendUi();
}
$('qToggle').addEventListener('click', toggleBox);
$('qClear').addEventListener('click', () => {
  queue.clear();
  renderQuestions();
});
$('dismiss').addEventListener('click', dismiss);
// ---------- live results (Req 2.5, 2.6, 3.2, 7.2) ----------
let rows = []; // { li, fill, num } per option of the current poll or scale
let lastResults = null;
// One row per answer: arrow (when the phone can tilt to it), label, bar, count.
function buildRows(labels, arrows) {
  rows = labels.map((label, i) => {
    const li = document.createElement('li');
    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = arrows?.[i] ?? '';
    const text = document.createElement('span');
    text.className = 'label';
    text.textContent = label;
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = '0';
    const bar = document.createElement('div');
    bar.className = 'bar';
    bar.setAttribute('aria-hidden', 'true');
    const fill = document.createElement('div');
    fill.className = 'fill';
    bar.append(fill);
    li.append(arrow, text, num, bar);
    return { li, fill, num };
  });
  $('slideOptions').replaceChildren(...rows.map((r) => r.li));
  $('slideOptions').hidden = false;
}
function updateResults() {
  const s = deck?.slides[index];
  if (!s || rows.length === 0) {
    lastResults = null;
    return;
  }
  const tally = screen.tally(index + 1, rows.length);
  const online = screen.online().length;
  const r = pollResults(tally, online);
  const biggest = Math.max(1, ...r.counts);
  rows.forEach((row, i) => {
    row.fill.style.width = `${Math.round((r.counts[i] / biggest) * 100)}%`;
    row.num.textContent = String(r.counts[i]);
    row.li.classList.toggle('leader', r.leader === i);
  });
  let line = `${r.answered} of ${r.online} ${r.online === 1 ? 'phone has' : 'phones have'} answered`;
  if (s.kind === 'scale') {
    const m = scaleResults(r.counts).mean;
    $('slideText').textContent = m === null ? 'No answers yet' : `Room average: ${m.toFixed(1)} of 5`;
  } else if (r.total > 0 && r.leader === null) {
    line += ' · tied';
  }
  $('participation').textContent = line;
  if (r.total > 0 && revealedAt !== index) {
    revealedAt = index;
    sound.reveal();
  }
  lastResults = { ...r, mean: s.kind === 'scale' ? scaleResults(r.counts).mean : null };
}
setInterval(updateResults, 150);
function go(to) {
  if (!deck) return;
  const next = Math.min(deck.slides.length - 1, Math.max(0, to));
  if (next === index) return;
  index = next;
  revealedAt = -1;
  saveIndex();
  clearGhosts();
  render();
  sendUi();
}
function showError(message) {
  deck = null;
  $('deckError').textContent = message;
  $('deckError').hidden = false;
  $('slide').hidden = true;
  $('prev').disabled = true;
  $('next').disabled = true;
  $('slideCounter').textContent = '– / –';
  sendUi();
}
// ---------- loading the deck (Req 1.1 to 1.4) ----------
async function loadDeck() {
  const requested = new URLSearchParams(location.search).get('deck');
  if (requested !== null && !isDeckName(requested)) {
    showError('That deck name is not allowed. Use only lowercase letters, digits and hyphens, for example ?deck=my-talk.');
    return;
  }
  deckName = requested ?? DEFAULT_DECK;
  let raw;
  try {
    // The name passed isDeckName, so this can only read a file in decks/.
    const res = await fetch(`decks/${deckName}.json`, { cache: 'no-store' });
    if (!res.ok) throw new Error('missing');
    raw = await res.json();
  } catch {
    showError(`The deck "${deckName}" could not be loaded. Check that decks/${deckName}.json exists and is valid JSON.`);
    return;
  }
  const result = validateDeck(raw);
  if (!result.ok) {
    showError(`The deck "${deckName}" is not valid: ${result.error}`);
    return;
  }
  deck = result.deck;
  if (deck.title) document.title = `POSSESSED · ${deck.title}`;
  index = loadIndex(deck.slides.length);
  render();
  sendUi();
}
// ---------- the speaker's controls (Req 1.6) ----------
$('prev').addEventListener('click', () => go(index - 1));
$('next').addEventListener('click', () => go(index + 1));
function toggleSound() {
  const muted = sound.setMuted(!sound.muted);
  $('sound').setAttribute('aria-pressed', String(!muted));
  $('sound').replaceChildren(document.createTextNode(`Sound: ${muted ? 'off' : 'on'} `), Object.assign(document.createElement('kbd'), { textContent: 'M' }));
}
$('sound').addEventListener('click', toggleSound);
$('sound').setAttribute('aria-pressed', 'true');
// The first key or click lets the browser start audio.
document.addEventListener('pointerdown', () => sound.unlock());
document.addEventListener('keydown', (e) => {
  sound.unlock();
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  if (typing) return;
  // A focused button handles Space and Enter itself; do not also change slides.
  if (e.target?.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
  const keys = { ArrowRight: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, PageUp: -1 };
  if (e.key in keys) {
    e.preventDefault();
    go(index + keys[e.key]);
  } else if (e.key === 'Home') {
    e.preventDefault();
    go(0);
  } else if (e.key === 'End') {
    e.preventDefault();
    go(Infinity);
  } else if (e.key === 'q' || e.key === 'Q') {
    toggleBox();
  } else if (e.key === 'a' || e.key === 'A') {
    const first = queue.list()[0];
    if (first) approve(first.id);
  } else if (e.key === 'r' || e.key === 'R') {
    const first = queue.list()[0];
    if (first) reject(first.id);
  } else if (e.key === 'm' || e.key === 'M') {
    toggleSound();
  } else if (e.key === 'd' || e.key === 'D' || e.key === 'Escape') {
    dismiss();
  }
});
// A hook for the browser test.
loadQueue();
window.__talk = { index: () => index, ui: currentUi, deckName: () => deckName, results: () => lastResults, questions: () => ({ waiting: queue.list(), shown, box: questionBoxActive() }), sound: () => ({ muted: sound.muted, played: sound.played }), candles: () => ({ presence: $('presenceText').textContent, lit: candles.size, active: [...candles.values()].filter((e) => e.classList.contains('active')).length }), ghosts: () => ({ ...ghostStats.stats(), live: limiter.live.length }) };
loadDeck();
