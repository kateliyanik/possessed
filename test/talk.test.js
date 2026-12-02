// Property-based tests for the Possessed Talk logic (apps/possessed-talk/public/logic.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { createAggregator } from '../kit/shared/aggregate.js';
import {
  DECK_LIMITS,
  GHOST_KINDS,
  SCALE_LABELS,
  SLIDE_KINDS,
  createGhostLimiter,
  createGhostStats,
  createQuestionQueue,
  isDeckName,
  pollResults,
  scaleResults,
  validateDeck,
} from '../apps/possessed-talk/public/logic.js';
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/;
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSound } from '../apps/possessed-talk/public/sound.js';
// ---------- deck ----------
const goodDeck = () => ({
  title: 'My talk',
  slides: [
    { kind: 'slide', title: 'Hello', text: 'Welcome' },
    { kind: 'poll', question: 'Pick one', options: ['A', 'B', 'C'] },
    { kind: 'scale', question: 'How sure?' },
    { kind: 'ask', prompt: 'Ask us anything' },
  ],
});
test('deck: a good deck is accepted and cleaned', () => {
  const d = goodDeck();
  d.slides[0].title = ' Hel\u202Elo\u0000 ';
  const r = validateDeck(d);
  assert.equal(r.ok, true);
  assert.equal(r.deck.slides[0].title, 'Hel lo');
  assert.deepEqual(r.deck.slides.map((s) => s.kind), ['slide', 'poll', 'scale', 'ask']);
});
test('deck: unknown kinds, bad shapes, too many slides and long text are rejected with a message', () => {
  const bad = [
    null,
    [],
    'x',
    {},
    { slides: [] },
    { slides: [{ kind: 'video', title: 'x' }] },
    { slides: [{ kind: 'poll', question: 'q', options: ['only one'] }] },
    { slides: [{ kind: 'poll', question: 'q', options: Array(9).fill('x') }] },
    { slides: [{ kind: 'poll', question: 'q', options: ['a', 5] }] },
    { slides: [{ kind: 'slide', title: 'x'.repeat(DECK_LIMITS.title + 1) }] },
    { slides: [{ kind: 'slide', title: 'ok', text: 'x'.repeat(DECK_LIMITS.text + 1) }] },
    { slides: [{ kind: 'slide', title: '   ' }] },
    { slides: Array(DECK_LIMITS.slides + 1).fill({ kind: 'slide', title: 'x' }) },
  ];
  for (const raw of bad) {
    const r = validateDeck(raw);
    assert.equal(r.ok, false, JSON.stringify(raw)?.slice(0, 60));
    assert.equal(typeof r.error, 'string');
    assert.ok(r.error.length > 0);
  }
  assert.equal(validateDeck({ slides: Array(DECK_LIMITS.slides).fill({ kind: 'slide', title: 'x' }) }).ok, true);
});
test('every deck shipped in decks/ is valid and has a valid name', () => {
  const dir = fileURLToPath(new URL('../apps/possessed-talk/public/decks/', import.meta.url));
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  assert.ok(files.includes('demo.json') && files.includes('kiroween.json'));
  for (const f of files) {
    assert.ok(isDeckName(f.replace(/\.json$/, '')), f);
    const r = validateDeck(JSON.parse(readFileSync(dir + f, 'utf8')));
    assert.equal(r.ok, true, `${f}: ${r.error}`);
  }
});
test('deck names: only lowercase letters, digits and hyphens', () => {
  for (const ok of ['demo', 'my-talk-2', '2026']) assert.equal(isDeckName(ok), true, ok);
  for (const bad of ['', '../x', 'a/b', 'a.json', 'A', 'a b', 'http://x', 'x'.repeat(41), null, 5, undefined]) assert.equal(isDeckName(bad), false, String(bad));
});
test('PBT: deck validation never throws, rejects every unknown kind, and accepted text is clean and bounded', () => {
  fc.assert(
    fc.property(
      fc.oneof(
        fc.anything(),
        fc.record({
          title: fc.oneof(fc.string(), fc.anything()),
          slides: fc.array(
            fc.record(
              {
                kind: fc.oneof(fc.constantFrom(...SLIDE_KINDS), fc.string()),
                title: fc.oneof(fc.fullUnicodeString({ maxLength: 120 }), fc.anything()),
                text: fc.oneof(fc.string({ maxLength: 500 }), fc.anything()),
                question: fc.oneof(fc.string({ maxLength: 200 }), fc.anything()),
                prompt: fc.oneof(fc.string({ maxLength: 200 }), fc.anything()),
                options: fc.oneof(fc.array(fc.oneof(fc.string({ maxLength: 60 }), fc.anything()), { maxLength: 12 }), fc.anything()),
              },
              { requiredKeys: [] },
            ),
            { maxLength: 70 },
          ),
        }),
      ),
      (raw) => {
        const r = validateDeck(raw);
        if (!r.ok) return assert.equal(typeof r.error, 'string');
        assert.ok(r.deck.slides.length >= 1 && r.deck.slides.length <= DECK_LIMITS.slides);
        const texts = [];
        for (const s of r.deck.slides) {
          assert.ok(SLIDE_KINDS.includes(s.kind));
          for (const v of Object.values(s)) {
            if (typeof v === 'string') texts.push(v);
            if (Array.isArray(v)) texts.push(...v);
          }
          if (s.kind === 'poll') assert.ok(s.options.length >= 2 && s.options.length <= 8);
        }
        for (const t of texts) {
          assert.ok(!UNSAFE.test(t));
          assert.ok(Array.from(t).length <= DECK_LIMITS.text);
        }
      },
    ),
    { numRuns: 500 },
  );
});
// ---------- results ----------
test('poll results: counts, leader and answered of online', () => {
  const r = pollResults({ counts: [3, 1, 0] }, 6);
  assert.deepEqual({ total: r.total, leader: r.leader, answered: r.answered, online: r.online }, { total: 4, leader: 0, answered: 4, online: 6 });
  assert.equal(pollResults({ counts: [2, 2, 0] }, 4).leader, null);
  assert.equal(pollResults({ counts: [0, 0] }, 4).leader, null);
  assert.equal(pollResults(null, 3).total, 0);
});
test('PBT: real votes through the aggregator never give more answers than voters, and the room tally matches', () => {
  fc.assert(
    fc.property(
      fc.array(fc.record({ p: fc.integer({ min: 0, max: 9 }), o: fc.integer({ min: 0, max: 4 }), r: fc.integer({ min: 0, max: 2 }) }), { maxLength: 80 }),
      fc.integer({ min: 0, max: 2 }),
      (votes, round) => {
        const agg = createAggregator();
        const seen = new Set();
        let seq = 0;
        const latest = new Map();
        for (const v of votes) {
          agg.accept(`p${v.p}`, { kind: 'choice', seq: ++seq, e: 1, o: v.o, r: v.r }, 0);
          seen.add(v.p);
          latest.set(v.p, v);
        }
        const res = pollResults(agg.tally(round, 5), seen.size);
        const expected = [...latest.values()].filter((v) => v.r === round).length;
        assert.equal(res.total, expected);
        assert.ok(res.total <= seen.size);
        assert.ok(res.answered <= seen.size && res.answered <= res.total);
        assert.equal(res.counts.reduce((a, b) => a + b, 0), res.total);
        if (res.total > 0) assert.ok(Math.abs(res.shares.reduce((a, b) => a + b, 0) - 1) < 1e-9);
      },
    ),
  );
});
test('PBT: poll results are bounded for any input, even malformed', () => {
  fc.assert(
    fc.property(fc.anything(), fc.anything(), (tally, online) => {
      const r = pollResults(tally, online);
      assert.ok(r.total >= 0 && r.answered >= 0 && r.answered <= r.total);
      assert.ok(r.leader === null || (r.leader >= 0 && r.leader < r.counts.length));
      for (const s of r.shares) assert.ok(s >= 0 && s <= 1);
    }),
  );
});
test('scale results: five levels and the mean', () => {
  assert.equal(SCALE_LABELS.length, 5);
  const r = scaleResults([0, 0, 2, 0, 2]);
  assert.equal(r.total, 4);
  assert.equal(r.mean, 4);
  assert.equal(scaleResults([0, 0, 0, 0, 0]).mean, null);
});
test('PBT: the scale mean is always between 1 and 5 when anyone answered', () => {
  fc.assert(
    fc.property(fc.oneof(fc.array(fc.nat(50), { maxLength: 8 }), fc.anything()), (counts) => {
      const r = scaleResults(counts);
      assert.equal(r.counts.length, 5);
      if (r.total === 0) assert.equal(r.mean, null);
      else assert.ok(r.mean >= 1 && r.mean <= 5);
    }),
  );
});
// ---------- ghosts ----------
test('ghost limiter: one per cooldown per phone, and a reconnect does not reset it', () => {
  const g = createGhostLimiter({ cooldownMs: 400 });
  assert.equal(g.accept('a', 1000), true);
  assert.equal(g.accept('a', 1399), false);
  assert.equal(g.accept('b', 1100), true);
  assert.equal(g.accept('a', 1400), true);
});
test('PBT: a ghost limiter never accepts two ghosts from one phone inside the cooldown', () => {
  fc.assert(
    fc.property(
      fc.array(fc.record({ p: fc.integer({ min: 0, max: 4 }), dt: fc.integer({ min: 0, max: 300 }) }), { maxLength: 200 }),
      (events) => {
        const g = createGhostLimiter({ cooldownMs: 400 });
        let now = 0;
        const accepted = new Map();
        for (const { p, dt } of events) {
          now += dt;
          if (g.accept(`p${p}`, now)) {
            const prev = accepted.get(p);
            assert.ok(prev === undefined || now - prev >= 400, 'two ghosts inside the cooldown');
            accepted.set(p, now);
          }
        }
      },
    ),
  );
});
test('PBT: at most maxLive ghosts stay, and the oldest are the ones dropped', () => {
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 60 }), fc.integer({ min: 1, max: 40 }), (n, cap) => {
      const g = createGhostLimiter({ maxLive: cap });
      const all = [];
      for (let i = 0; i < n; i++) {
        const ghost = { i };
        all.push(ghost);
        const dropped = g.push(ghost);
        assert.ok(g.live.length <= cap);
        // Exactly the ghost that fell off the front is reported dropped.
        assert.deepEqual(dropped.map((d) => d.i), i + 1 > cap ? [i - cap] : []);
      }
      assert.deepEqual(g.live.map((x) => x.i), all.slice(-cap).map((x) => x.i));
    }),
  );
});
// ---------- questions ----------
test('question queue: limits, merge and no phone id', () => {
  const q = createQuestionQueue();
  assert.deepEqual(q.submit('pA', 'Why?', 0), { ok: true, id: 1, merged: false });
  assert.equal(q.submit('pA', 'Another one?', 5000).reason, 'too_fast');
  assert.equal(q.submit('pA', 'why?  ', 11_000).reason, 'duplicate');
  assert.equal(q.submit('pB', ' WHY? ', 11_000).merged, true);
  assert.deepEqual(q.list(), [{ id: 1, text: 'Why?', count: 2 }]);
  assert.equal(q.submit('pA', 'Q2', 11_000).ok, true);
  assert.equal(q.submit('pA', 'Q3', 22_000).ok, true);
  assert.equal(q.submit('pA', 'Q4', 33_000).reason, 'too_many');
  assert.equal(q.submit('pA', '   ', 44_000).reason, 'empty');
});
test('question queue: approving or rejecting frees the phone to ask again', () => {
  const q = createQuestionQueue({ maxPerPhone: 1 });
  const { id } = q.submit('pA', 'First?', 0);
  assert.equal(q.submit('pA', 'Second?', 20_000).reason, 'too_many');
  assert.deepEqual(q.approve(id), { id, text: 'First?' });
  assert.equal(q.approve(id), null);
  assert.equal(q.submit('pA', 'Second?', 20_000).ok, true);
  assert.equal(q.reject(2), true);
  assert.equal(q.reject(2), false);
  assert.deepEqual(q.list(), []);
});
test('PBT: the queue keeps at most 3 per phone, never exposes a phone id, and merges identical text', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.record({
          p: fc.integer({ min: 0, max: 5 }),
          // No '#' in question text, so a phone id ("PHONE#n") can only show up if it leaked.
          text: fc.constantFrom('why?', 'Why?', ' WHY? ', 'how long?', 'when?', 'who?', 'what next?', '🙂 ok?'),
          dt: fc.integer({ min: 0, max: 15_000 }),
          act: fc.constantFrom('submit', 'submit', 'submit', 'approve', 'reject'),
        }),
        { maxLength: 120 },
      ),
      (events) => {
        const q = createQuestionQueue();
        let now = 0;
        for (const { p, text, dt, act } of events) {
          now += dt;
          const list = q.list();
          if (act === 'approve' && list.length) {
            const id = list[0].id;
            q.approve(id);
          } else if (act === 'reject' && list.length) {
            q.reject(list[list.length - 1].id);
          } else {
            q.submit(`PHONE#${p}`, text, now);
          }
          const view = q.list();
          const json = JSON.stringify(view);
          assert.ok(!json.includes('PHONE#'), 'a phone id leaked');
          for (const item of view) {
            assert.deepEqual(Object.keys(item).sort(), ['count', 'id', 'text']);
            assert.ok(item.count >= 1 && item.count <= 6);
          }
          // Identical text (ignoring case and spacing) appears once.
          const keys = view.map((i) => i.text.toLowerCase().replace(/\s+/g, ' ').trim());
          assert.equal(new Set(keys).size, keys.length);
          // A phone is counted in at most 3 waiting entries: total counts bound it.
          const asks = view.reduce((n, i) => n + i.count, 0);
          assert.ok(asks <= 6 * 3, 'too many waiting questions for six phones');
        }
      },
    ),
    { numRuns: 300 },
  );
});
test('PBT: a single phone never has more than 3 questions waiting or two inside the gap', () => {
  fc.assert(
    fc.property(
      fc.array(fc.record({ text: fc.string({ minLength: 1, maxLength: 12 }), dt: fc.integer({ min: 0, max: 14_000 }) }), { maxLength: 100 }),
      (events) => {
        const q = createQuestionQueue();
        let now = 0;
        let lastOk = -Infinity;
        for (const { text, dt } of events) {
          now += dt;
          const r = q.submit('solo', text, now);
          if (r.ok) {
            assert.ok(now - lastOk >= 10_000, 'two questions inside the gap');
            lastOk = now;
          }
          assert.ok(q.list().length <= 3, 'more than 3 waiting');
        }
      },
    ),
  );
});
// ---------- ghost stats ----------
test('ghost stats: totals, distinct phones and the mix of kinds; reset clears them', () => {
  const g = createGhostStats();
  g.add('a', 0);
  g.add('a', 2);
  g.add('b', 2);
  g.add('c', undefined);
  assert.deepEqual(g.stats(), { total: 4, phones: 3, kinds: [2, 0, 2] });
  g.reset();
  assert.deepEqual(g.stats(), { total: 0, phones: 0, kinds: [0, 0, 0] });
});
test('PBT: ghost stats add up, never exceed the number of senders, and expose no phone id', () => {
  fc.assert(
    fc.property(fc.array(fc.record({ p: fc.integer({ min: 0, max: 7 }), k: fc.oneof(fc.integer({ min: -3, max: 6 }), fc.constant(undefined)) }), { maxLength: 100 }), (events) => {
      const g = createGhostStats();
      for (const { p, k } of events) g.add(`PHONE#${p}`, k);
      const s = g.stats();
      assert.equal(s.total, events.length);
      assert.equal(s.kinds.length, GHOST_KINDS.length);
      assert.equal(s.kinds.reduce((a, b) => a + b, 0), s.total);
      assert.equal(s.phones, new Set(events.map((e) => e.p)).size);
      assert.ok(!JSON.stringify(s).includes('PHONE#'));
    }),
  );
});
// ---------- sound ----------
test('sound: cues are recorded when on, skipped when muted, and nothing throws without audio support', () => {
  const sound = createSound();
  sound.unlock(); // no AudioContext in Node: must be a no-op
  sound.approved();
  sound.reveal();
  assert.deepEqual(sound.played, ['approved', 'reveal']);
  assert.equal(sound.setMuted(true), true);
  sound.approved();
  assert.deepEqual(sound.played, ['approved', 'reveal']);
  assert.equal(sound.setMuted(false), false);
  sound.approved();
  assert.equal(sound.played.length, 3);
});
test('question queue: a snapshot restores the waiting questions, their counts and the per-phone limits', () => {
  const a = createQuestionQueue();
  a.submit('pA', 'Why?', 0);
  a.submit('pB', ' WHY? ', 0);
  a.submit('pA', 'And how?', 20_000);
  const saved = JSON.parse(JSON.stringify(a.snapshot()));
  const b = createQuestionQueue();
  assert.equal(b.restore(saved), true);
  assert.deepEqual(b.list(), a.list());
  assert.equal(b.submit('pA', 'why?', 40_000).reason, 'duplicate');
  assert.equal(b.submit('pC', 'New one', 40_000).id, 3, 'ids keep counting from where they were');
  assert.equal(b.restore(null), false);
  assert.equal(b.restore({ items: 'x' }), false);
});
test('PBT: restoring any saved value never throws and never exposes a phone id', () => {
  fc.assert(
    fc.property(fc.anything(), (raw) => {
      const q = createQuestionQueue();
      q.restore(raw);
      for (const item of q.list()) assert.deepEqual(Object.keys(item).sort(), ['count', 'id', 'text']);
      assert.ok(q.list().length <= 200);
    }),
    { numRuns: 400 },
  );
  fc.assert(
    fc.property(fc.array(fc.record({ p: fc.integer({ min: 0, max: 4 }), t: fc.constantFrom('a?', 'b?', 'c?', 'D?') }), { maxLength: 40 }), (events) => {
      const a = createQuestionQueue({ minGapMs: 0 });
      events.forEach((e, i) => a.submit(`PHONE#${e.p}`, e.t, i));
      const b = createQuestionQueue({ minGapMs: 0 });
      b.restore(JSON.parse(JSON.stringify(a.snapshot())));
      assert.deepEqual(b.list(), a.list());
    }),
  );
});
