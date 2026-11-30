import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { LIMITS, byteLength, isRoomCode, normalizeRoomCode, parseClientMessage } from '../kit/shared/protocol.js';

const enc = (o) => JSON.stringify(o);

test('valid phone hello is accepted and normalised', () => {
  const r = parseClientMessage(enc({ t: 'hello', role: 'phone', room: 'abcd', playerId: 'p_123', device: 'ios' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.msg, { t: 'hello', role: 'phone', room: 'ABCD', playerId: 'p_123', device: 'ios' });
});

test('unknown device becomes "other"', () => {
  const r = parseClientMessage(enc({ t: 'hello', role: 'phone', room: 'ABCD', playerId: 'x1', device: '<script>' }));
  assert.equal(r.msg.device, 'other');
});

test('room codes exclude I and O', () => {
  assert.equal(isRoomCode('ABCD'), true);
  assert.equal(isRoomCode('ABCI'), false);
  assert.equal(isRoomCode('ABCO'), false);
  assert.equal(normalizeRoomCode('  wxyz '), 'WXYZ');
});

test('screen hello ignores a partial reclaim', () => {
  const r = parseClientMessage(enc({ t: 'hello', role: 'screen', room: 'ABCD' }));
  assert.deepEqual(r.msg, { t: 'hello', role: 'screen' });
});

test('rejects bad envelopes', () => {
  for (const raw of ['', 'nope', '[]', 'null', '42', enc({ t: 'boom' }), enc({ t: 'input', kind: 'tilt', seq: -1, x: 0, y: 0 })]) {
    assert.equal(parseClientMessage(raw).ok, false, raw);
  }
  assert.equal(parseClientMessage(Buffer.from('{}')).ok, false);
});

test('choice inputs need a whole option index and round, never clamped', () => {
  const ok = parseClientMessage(enc({ t: 'input', kind: 'choice', seq: 1, o: 3, r: 7 }));
  assert.deepEqual(ok.msg, { t: 'input', kind: 'choice', seq: 1, o: 3, r: 7 });
  for (const bad of [{ o: 8, r: 0 }, { o: -1, r: 0 }, { o: 1.5, r: 0 }, { o: '1', r: 0 }, { o: 1, r: -1 }, { o: 1 }]) {
    assert.equal(parseClientMessage(enc({ t: 'input', kind: 'choice', seq: 1, ...bad })).ok, false, JSON.stringify(bad));
  }
});

test('PBT: any accepted choice is a valid option index', () => {
  fc.assert(
    fc.property(fc.anything(), fc.anything(), (o, r) => {
      const res = parseClientMessage(JSON.stringify({ t: 'input', kind: 'choice', seq: 1, o, r }) ?? '');
      if (res.ok) {
        assert.ok(Number.isInteger(res.msg.o) && res.msg.o >= 0 && res.msg.o < LIMITS.maxOptions);
        assert.ok(Number.isInteger(res.msg.r) && res.msg.r >= 0);
      }
    }),
  );
});

test('shake needs a number', () => {
  assert.equal(parseClientMessage(enc({ t: 'input', kind: 'shake', seq: 1 })).ok, false);
  assert.equal(parseClientMessage(enc({ t: 'input', kind: 'shake', seq: 1, v: 9 })).msg.v, 1);
});

test('rejects messages over the size limit', () => {
  const big = enc({ t: 'ping', c: 1, pad: 'x'.repeat(LIMITS.maxMessageBytes) });
  assert.equal(parseClientMessage(big).error, 'too_large');
});

test('byteLength matches UTF-8 encoding', () => {
  fc.assert(
    fc.property(fc.string({ unit: 'binary' }), (s) => {
      assert.equal(byteLength(s), Buffer.byteLength(s, 'utf8'));
    }),
  );
});

test('PBT: tilt values are always clamped to -1..1', () => {
  fc.assert(
    fc.property(fc.double(), fc.double(), fc.nat(), (x, y, seq) => {
      const r = parseClientMessage(enc({ t: 'input', kind: 'tilt', seq, x, y }));
      // JSON turns NaN and Infinity into null, which is not a number.
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        assert.equal(r.ok, false);
        return;
      }
      assert.equal(r.ok, true);
      assert.ok(r.msg.x >= -1 && r.msg.x <= 1);
      assert.ok(r.msg.y >= -1 && r.msg.y <= 1);
    }),
  );
});

test('PBT: the parser never throws on arbitrary input', () => {
  fc.assert(
    fc.property(fc.oneof(fc.string(), fc.json(), fc.anything().map((v) => JSON.stringify(v) ?? '')), (raw) => {
      const r = parseClientMessage(raw);
      assert.equal(typeof r.ok, 'boolean');
    }),
    { numRuns: 500 },
  );
});

test('PBT: accepted messages only contain known fields', () => {
  const allowed = new Set(['t', 'role', 'room', 'key', 'playerId', 'device', 'kind', 'seq', 'x', 'y', 'v', 'o', 'r', 'c', 'data', 'rtt', 'hz', 'text', 'k']);
  fc.assert(
    fc.property(
      fc.record({
        t: fc.constantFrom('hello', 'input', 'ping', 'stats'),
        role: fc.constantFrom('screen', 'phone'),
        room: fc.constantFrom('ABCD', 'zzzz'),
        playerId: fc.constantFrom('p1', 'bad id'),
        kind: fc.constantFrom('tilt', 'tap', 'shake', 'choice', 'ask'),
        text: fc.string(),
        k: fc.oneof(fc.integer({ min: -2, max: 5 }), fc.constant(undefined), fc.string(), fc.constant(null)),
        o: fc.integer({ min: -2, max: 10 }),
        r: fc.integer({ min: -2, max: 10 }),
        seq: fc.nat(),
        x: fc.double({ noNaN: true, noDefaultInfinity: true }),
        y: fc.double({ noNaN: true, noDefaultInfinity: true }),
        v: fc.double({ noNaN: true, noDefaultInfinity: true }),
        c: fc.integer(),
        rtt: fc.integer(),
        hz: fc.integer(),
        evil: fc.string(),
      }),
      (obj) => {
        const r = parseClientMessage(enc(obj));
        if (r.ok) for (const k of Object.keys(r.msg)) assert.ok(allowed.has(k), k);
      },
    ),
  );
});
test('choice input: valid option and round are accepted with only known fields', () => {
  const r = parseClientMessage(enc({ t: 'input', kind: 'choice', seq: 1, o: 2, r: 7, evil: 'x' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.msg, { t: 'input', kind: 'choice', seq: 1, o: 2, r: 7 });
});
test('PBT: choice is accepted only for an in-range integer option and round, and never altered', () => {
  fc.assert(
    fc.property(fc.anything(), fc.anything(), fc.nat(), (o, r, seq) => {
      const res = parseClientMessage(enc({ t: 'input', kind: 'choice', seq, o, r }));
      const valid =
        Number.isInteger(o) && o >= 0 && o < LIMITS.maxOptions && Number.isInteger(r) && r >= 0 && r <= LIMITS.maxRound;
      assert.equal(res.ok, valid);
      if (res.ok) {
        assert.equal(res.msg.o, o);
        assert.equal(res.msg.r, r);
      }
    }),
  );
});

// ---------- ask (a typed question, Possessed Talk) ----------
test('ask input: text is accepted, cleaned and carries only known fields', () => {
  const r = parseClientMessage(enc({ t: 'input', kind: 'ask', seq: 1, text: '  Why\u202E is   the sky\u0000 blue?  ', evil: 'x' }));
  assert.equal(r.ok, true);
  assert.deepEqual(r.msg, { t: 'input', kind: 'ask', seq: 1, text: 'Why is the sky blue?' });
});
test('ask input: missing, non-string or blank text is rejected', () => {
  for (const text of [undefined, null, 5, {}, [], '', '   ', '\u0000\u202E']) {
    const r = parseClientMessage(enc({ t: 'input', kind: 'ask', seq: 1, text }));
    assert.equal(r.ok, false, JSON.stringify(text));
  }
});
test('ask input: long text is cut to the question limit without splitting emoji', () => {
  const r = parseClientMessage(enc({ t: 'input', kind: 'ask', seq: 1, text: '👻'.repeat(500) }));
  assert.equal(r.ok, true);
  assert.ok(Array.from(r.msg.text).length <= LIMITS.maxQuestion);
  assert.ok(!r.msg.text.includes('\ufffd'));
});
test('PBT: ask text is always clean and bounded, and the parser never throws', () => {
  const unsafe = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/;
  fc.assert(
    fc.property(fc.oneof(fc.string({ maxLength: 400 }), fc.fullUnicodeString({ maxLength: 400 })), fc.nat(), (text, seq) => {
      const r = parseClientMessage(enc({ t: 'input', kind: 'ask', seq, text }));
      if (!r.ok) return;
      assert.equal(r.msg.kind, 'ask');
      assert.ok(r.msg.text.length > 0);
      assert.ok(Array.from(r.msg.text).length <= LIMITS.maxQuestion);
      assert.ok(!unsafe.test(r.msg.text));
      assert.equal(r.msg.text, r.msg.text.trim());
      assert.ok(!/\s{2,}/.test(r.msg.text));
    }),
  );
});
// ---------- tap with a ghost kind (Possessed Talk) ----------
test('tap input: no kind stays a plain tap; a valid kind is kept', () => {
  assert.deepEqual(parseClientMessage(enc({ t: 'input', kind: 'tap', seq: 1 })).msg, { t: 'input', kind: 'tap', seq: 1 });
  for (let k = 0; k < LIMITS.maxGhostKinds; k++) {
    assert.deepEqual(parseClientMessage(enc({ t: 'input', kind: 'tap', seq: 2, k })).msg, { t: 'input', kind: 'tap', seq: 2, k });
  }
});
test('tap input: an out-of-range or non-integer kind is rejected, not clamped', () => {
  for (const k of [-1, LIMITS.maxGhostKinds, 99, 1.5, '1', null, true, [], {}, 1e308]) {
    assert.equal(parseClientMessage(enc({ t: 'input', kind: 'tap', seq: 1, k })).ok, false, JSON.stringify(k));
  }
});
test('PBT: a tap is accepted with a kind only when the kind is a valid integer, and carries no other field', () => {
  fc.assert(
    fc.property(fc.anything(), fc.nat(), (k, seq) => {
      const r = parseClientMessage(enc({ t: 'input', kind: 'tap', seq, k, evil: 'x' }));
      const valid = Number.isInteger(k) && k >= 0 && k < LIMITS.maxGhostKinds;
      const absent = k === undefined;
      assert.equal(r.ok, valid || absent);
      if (r.ok) assert.deepEqual(Object.keys(r.msg).sort(), valid ? ['k', 'kind', 'seq', 't'] : ['kind', 'seq', 't']);
    }),
    { numRuns: 500 },
  );
});
