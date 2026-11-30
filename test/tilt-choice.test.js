import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { TILT_CHOICE_THRESHOLD, createHold, tiltChoice } from '../kit/shared/tilt-choice.js';
test('compass layouts for 2, 3 and 4 options', () => {
  const up = [0, -1];
  const right = [1, 0];
  const down = [0, 1];
  const left = [-1, 0];
  assert.deepEqual([left, right, up, down].map(([x, y]) => tiltChoice(x, y, 2)), [0, 1, -1, -1]);
  assert.deepEqual([up, right, left, down].map(([x, y]) => tiltChoice(x, y, 3)), [0, 1, 2, -1]);
  assert.deepEqual([up, right, down, left].map(([x, y]) => tiltChoice(x, y, 4)), [0, 1, 2, 3]);
});
test('below the threshold, or with 1 or 5+ options, nothing is chosen', () => {
  assert.equal(tiltChoice(0.3, 0.3, 4), -1);
  assert.equal(tiltChoice(0, 0, 4), -1);
  for (const n of [0, 1, 5, 8, -1, 2.5, NaN, undefined]) assert.equal(tiltChoice(1, 0, n), -1);
});
test('regression: an option count that is an object with a throwing toString gives -1', () => {
  assert.equal(tiltChoice(1, 0, [{ toString: '' }]), -1);
  assert.equal(tiltChoice(1, 0, { toString() { throw new Error('x'); } }), -1);
  assert.equal(tiltChoice(1, 0, '4'), -1);
});
test('a tie between the axes goes to the vertical direction', () => {
  assert.equal(tiltChoice(0.7, -0.7, 4), 0);
  assert.equal(tiltChoice(-0.7, 0.7, 4), 2);
});
test('PBT: always -1 or a valid index, and never throws', () => {
  fc.assert(
    fc.property(fc.anything(), fc.anything(), fc.anything(), fc.anything(), (x, y, n, t) => {
      const r = tiltChoice(x, y, n, t);
      assert.ok(Number.isInteger(r) && r >= -1 && r <= 3);
    }),
    { numRuns: 500 },
  );
  fc.assert(
    fc.property(fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true }), fc.constantFrom(2, 3, 4), (x, y, n) => {
      const r = tiltChoice(x, y, n);
      assert.ok(r >= -1 && r < n);
      if (Math.hypot(x, y) < TILT_CHOICE_THRESHOLD) assert.equal(r, -1);
    }),
  );
});
test('PBT: turning the phone a quarter turn moves a 4-option choice one step round the compass', () => {
  fc.assert(
    fc.property(fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true }), (x, y) => {
      fc.pre(Math.abs(Math.abs(x) - Math.abs(y)) > 1e-9 && Math.hypot(x, y) >= TILT_CHOICE_THRESHOLD);
      const a = tiltChoice(x, y, 4);
      const b = tiltChoice(-y, x, 4); // rotate by 90 degrees clockwise on screen
      assert.equal(b, (a + 1) % 4);
    }),
    { numRuns: 1000 },
  );
});
test('hold: fires once after 800 ms on the same option, not again until the highlight changes', () => {
  const h = createHold();
  assert.equal(h.update(1, 0), -1);
  assert.equal(h.update(1, 799), -1);
  assert.equal(h.update(1, 800), 1);
  assert.equal(h.update(1, 1600), -1);
  assert.equal(h.update(-1, 1700), -1);
  assert.equal(h.update(1, 1800), -1);
  assert.equal(h.update(1, 2600), 1);
});
test('hold: changing option restarts the timer, and reset forgets the highlight', () => {
  const h = createHold();
  h.update(0, 0);
  assert.equal(h.update(2, 700), -1);
  assert.equal(h.update(2, 1400), -1);
  assert.equal(h.update(2, 1500), 2);
  h.reset();
  assert.equal(h.update(2, 1600), -1);
  assert.equal(h.progress(1600), 0);
  assert.equal(h.progress(2000), 0.5);
});
test('PBT: a hold fires only after holdMs of the same option, and at most once per stretch', () => {
  fc.assert(
    fc.property(
      fc.array(fc.record({ dt: fc.integer({ min: 0, max: 400 }), i: fc.integer({ min: -2, max: 3 }) }), { maxLength: 80 }),
      (steps) => {
        const h = createHold({ holdMs: 800 });
        let now = 0;
        let stretchStart = 0;
        let prev = -1;
        let firedInStretch = false;
        for (const { dt, i } of steps) {
          now += dt;
          const idx = i < 0 ? -1 : i;
          if (idx !== prev) {
            stretchStart = now;
            firedInStretch = false;
            prev = idx;
          }
          const r = h.update(idx, now);
          if (r !== -1) {
            assert.equal(r, idx);
            assert.ok(now - stretchStart >= 800, 'fired too early');
            assert.ok(!firedInStretch, 'fired twice in one stretch');
            firedInStretch = true;
          }
        }
      },
    ),
    { numRuns: 500 },
  );
});
