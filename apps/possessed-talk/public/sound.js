// Possessed Talk sound: two short generated cues, no audio files.
//   approved  a soft two-note chime when the speaker approves a question
//   reveal    one low tone when the first vote of a poll or scale arrives
// Browsers only allow audio after a real click or key press, so the audio
// context starts on the speaker's first key or click (unlock). Sound is on by
// default after that, and the M key or the button mutes it.
export function createSound() {
  let ctx = null;
  let master = null;
  let muted = false;
  const played = [];
  function unlock() {
    if (ctx) {
      ctx.resume?.().catch(() => {});
      return;
    }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // Not awaited: the page must keep working if the browser keeps it suspended.
    ctx.resume().catch(() => {});
  }
  // One bell-like note: a sine with a quiet partial, fading out.
  function note(freq, { at = 0, length = 1.2, volume = 0.3, partial = 2.76 } = {}) {
    const t = ctx.currentTime + at;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(volume, t + 0.02);
    out.gain.exponentialRampToValueAtTime(0.0001, t + length);
    out.connect(master);
    for (const [f, v] of [[freq, 1], [freq * partial, 0.2]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = v;
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + length + 0.05);
    }
  }
  function cue(name, make) {
    if (muted) return;
    played.push(name);
    if (played.length > 20) played.shift();
    if (ctx) make();
  }
  return {
    unlock,
    get muted() {
      return muted;
    },
    setMuted(on) {
      muted = Boolean(on);
      return muted;
    },
    // Names of the cues played (not muted), newest last. For tests.
    get played() {
      return played.slice();
    },
    approved() {
      cue('approved', () => {
        note(523.25, { length: 1.1 });
        note(783.99, { at: 0.14, length: 1.4 });
      });
    },
    reveal() {
      cue('reveal', () => note(196, { length: 1.8, volume: 0.35, partial: 1.5 }));
    },
  };
}
