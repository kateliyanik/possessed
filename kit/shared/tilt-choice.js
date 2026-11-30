// Tilt direction -> option index. Pure module, shared by the phone page and tests.
//
// Screen coordinates: x grows to the right, y grows downward (the same as the
// tilt dot), so tilting the top of the phone away from you is "up" (y < 0).
//
//   n = 2: left = 0, right = 1          (up and down choose nothing)
//   n = 3: up = 0, right = 1, left = 2  (down chooses nothing)
//   n = 4: up = 0, right = 1, down = 2, left = 3
//
// Returns -1 when nothing is chosen: a small tilt, a direction the layout does
// not use, an unsupported n, or a value that is not a finite number.
// When |x| equals |y| the vertical direction wins, so the result is always the same.
// The arrow shown beside each answer, in option order, for 2 to 4 options.
export const TILT_ARROWS = Object.freeze({
  2: Object.freeze(['←', '→']),
  3: Object.freeze(['↑', '→', '←']),
  4: Object.freeze(['↑', '→', '↓', '←']),
});
export const TILT_CHOICE_THRESHOLD = 0.45;
const LAYOUTS = {
  2: { left: 0, right: 1 },
  3: { up: 0, right: 1, left: 2 },
  4: { up: 0, right: 1, down: 2, left: 3 },
};
export function tiltChoice(x, y, n, threshold = TILT_CHOICE_THRESHOLD) {
  // n is checked as a number first: using an object as a key would call its
  // toString, which can throw (found by the property test).
  if (!Number.isInteger(n)) return -1;
  const layout = LAYOUTS[n];
  if (!layout) return -1;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(threshold)) return -1;
  if (Math.hypot(x, y) < threshold) return -1;
  const dir = Math.abs(y) >= Math.abs(x) ? (y < 0 ? 'up' : 'down') : x > 0 ? 'right' : 'left';
  return layout[dir] ?? -1;
}
export const TILT_HOLD_MS = 800;
// Turns a stream of highlighted options into votes.
//
// update(index, now) is called with each tilt reading's highlighted option
// (-1 for none) and the time in ms. It returns the option to vote for once that
// same option has stayed highlighted for holdMs, and -1 otherwise. After it
// fires, the same option does not fire again until the highlight has changed
// (to another option or to none) and been held again.
// reset() forgets the current highlight, for example when a new question starts.
export function createHold({ holdMs = TILT_HOLD_MS } = {}) {
  let current = -1;
  let since = 0;
  let fired = false;
  return {
    update(index, now) {
      if (!Number.isInteger(index) || index < 0) {
        current = -1;
        fired = false;
        return -1;
      }
      if (index !== current) {
        current = index;
        since = now;
        fired = false;
        return -1;
      }
      if (!fired && now - since >= holdMs) {
        fired = true;
        return index;
      }
      return -1;
    },
    // How far the current hold has got, 0 to 1, for a progress display.
    progress(now) {
      if (current < 0) return 0;
      return fired ? 1 : Math.min(1, Math.max(0, (now - since) / holdMs));
    },
    get current() {
      return current;
    },
    reset() {
      current = -1;
      fired = false;
    },
  };
}
