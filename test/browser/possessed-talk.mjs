// Browser test for the Possessed Talk app: real screen and phone pages in headless Chrome.
//
//   npm run test:browser:talk
//   CHROME_PATH=/path/to/chrome npm run test:browser
//
// Drives Chrome through its DevTools protocol using Node's built-in WebSocket,
// so it needs no extra dependency. It checks the things unit tests cannot:
// the pages load without errors, tilt (emulated sensor) and the touch pad move
// the crowd, the screen switches phone controls, late joiners get the current
// controls, a dropped phone rejoins by itself, and a screen reload keeps the room.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../../kit/server/index.js';

const CHROME =
  process.env.CHROME_PATH ||
  ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);

if (!CHROME) {
  console.log('SKIP: Chrome not found. Set CHROME_PATH to run the browser test.');
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const errors = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

async function waitFor(fn, { timeout = 6000, every = 50 } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (err) {
      last = err;
    }
    await sleep(every);
  }
  return last instanceof Error ? null : last;
}

// ---------- Chrome DevTools protocol ----------

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.nextId = 0;
    this.pending = new Map();
    this.listeners = [];
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id) {
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.error) p.reject(new Error(m.error.message));
        else p.resolve(m.result);
      } else {
        for (const l of this.listeners) l(m);
      }
    };
  }
  open() {
    return new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = () => reject(new Error('could not connect to Chrome'));
    });
  }
  send(method, params = {}, sessionId) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
}

async function launchChrome() {
  const profile = mkdtempSync(join(tmpdir(), 'possessed-chrome-'));
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      '--remote-allow-origins=*',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--disable-backgrounding-occluded-windows',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const portFile = join(profile, 'DevToolsActivePort');
  const ready = await waitFor(() => existsSync(portFile) && readFileSync(portFile, 'utf8').includes('\n'), { timeout: 15000 });
  if (!ready) throw new Error('Chrome did not start');
  const [port, path] = readFileSync(portFile, 'utf8').trim().split('\n');
  const cdp = new Cdp(`ws://127.0.0.1:${port}${path}`);
  await cdp.open();
  return {
    cdp,
    async close() {
      proc.kill('SIGTERM');
      await sleep(300);
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

async function openPage(cdp, url, { name, context, phone = false, touch = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId: context });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (method, params) => cdp.send(method, params, sessionId);
  cdp.listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      errors.push(`${name}: ${d.exception?.description || d.text}`);
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push(`${name}: console.error ${m.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    } else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/favicon/.test(m.params.entry.url || '')) {
      errors.push(`${name}: ${m.params.entry.text} ${m.params.entry.url || ''}`);
    }
  });
  await s('Runtime.enable');
  await s('Log.enable');
  await s('Page.enable');
  if (phone) {
    await s('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  }
  if (touch) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s('Page.navigate', { url });
  const page = {
    name,
    targetId,
    s,
    async eval(expression) {
      const r = await s('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    text: (id) => page.eval(`document.getElementById(${JSON.stringify(id)})?.textContent ?? null`),
    visible: (id) => page.eval(`(() => { const e = document.getElementById(${JSON.stringify(id)}); return !!e && !e.hidden; })()`),
    click: (selector) => page.eval(`document.querySelector(${JSON.stringify(selector)}).click()`),
  };
  await waitFor(() => page.eval('document.readyState === "complete"'));
  return page;
}

// ---------- the test ----------
const server = createServer({ port: 0, host: '127.0.0.1', log: () => {} });
const base = `http://127.0.0.1:${await server.listen()}`;
const chrome = await launchChrome();
const { cdp } = chrome;
const slideTitle = (page) => page.text('slideTitle');
try {
  const screen = await openPage(cdp, `${base}/apps/possessed-talk/`, { name: 'screen' });
  const room = await waitFor(async () => {
    const t = await screen.text('room');
    return /^[A-HJ-NP-Z]{4}$/.test(t || '') ? t : null;
  });
  check('screen opens a room', Boolean(room), room);
  check('QR code loads and names the app', Boolean(await waitFor(() => screen.eval('(() => { const i = document.getElementById("qr"); return i.complete && i.naturalWidth > 0 && i.src.includes("app=possessed-talk"); })()'))));
  check('the demo deck loads on slide 1', Boolean(await waitFor(async () => (await slideTitle(screen)) === 'Possessed Talk')), await slideTitle(screen));
  check('the counter shows the position', (await screen.text('slideCounter')) === '1 / 6');
  check('Back is disabled on the first slide', await screen.eval('document.getElementById("prev").disabled'));
  // A touch phone follows the slides.
  const ctx1 = (await cdp.send('Target.createBrowserContext')).browserContextId;
  const phone = await openPage(cdp, `${base}/join?room=${room}`, { name: 'phone', context: ctx1, phone: true });
  await waitFor(async () => (await phone.text('link'))?.startsWith('Connected'));
  await phone.click('#goTouch');
  check('a plain slide shows the three ghost buttons on the phone', Boolean(await waitFor(async () => (await phone.visible('tap')) && (await phone.eval('document.querySelectorAll("#ghostBtns button").length')) === 3)));
  check('the screen counts the phone', Boolean(await waitFor(async () => (await screen.text('count')) === '1 phone connected')));
  // Candles: one per connected phone, brighter while it is active.
  const candleInfo = () => screen.eval('window.__talk.candles()');
  check('one candle is lit for the phone', (await candleInfo()).lit === 1);
  check('the candle has no id or name in the page', (await screen.eval('[...document.querySelectorAll("#candles .candle")].every((e) => [...e.attributes].every((a) => a.name === "class") && e.textContent === "")')) === true);
  check('the presence meter says how many phones are taking part', Boolean(await waitFor(async () => /^[01] of 1 phone taking part$/.test((await candleInfo()).presence))), (await candleInfo()).presence);
  // Ghosts: three kinds, one per 400 ms per phone, counted and anonymous.
  const ghosts = () => screen.eval('window.__talk.ghosts()');
  check('the mood line invites the room before any ghost', (await screen.text('moodText')) === 'Send a ghost from your phone');
  await phone.eval('(() => { const b = document.querySelector("#ghostBtns button:nth-child(1)"); b.click(); b.click(); b.click(); })()');
  let g = await waitFor(async () => { const x = await ghosts(); return x.total >= 1 ? x : null; });
  await sleep(200);
  g = await ghosts();
  check('three fast taps from one phone make one ghost', g.total === 1 && g.phones === 1 && g.kinds.join() === '1,0,0' && g.live === 1, JSON.stringify(g));
  check('the ghost floats over the slide', (await screen.eval('document.querySelectorAll("#ghostLayer .ghost").length')) === 1);
  await sleep(450);
  await phone.click('#ghostBtns button:nth-child(3)');
  check('the candle burns while the phone is active', Boolean(await waitFor(async () => (await candleInfo()).active === 1)));
  g = await waitFor(async () => { const x = await ghosts(); return x.total === 2 ? x : null; });
  check('a second kind after the cooldown counts, and the mix shows', g?.kinds?.join() === '1,0,1' && (await screen.text('moodText')) === '2 ghosts from 1 phone · Cheer 1 · Laugh 0 · Scared 1', await screen.text('moodText'));
  check('the mood bar splits between the kinds', (await screen.eval('[...document.querySelectorAll("#moodBar span")].map((e) => Math.round(parseFloat(e.style.width))).join()')) === '50,0,50');
  check('a ghost carries only its kind: no id, no name, no text', (await screen.eval('[...document.querySelectorAll("#ghostLayer .ghost")].every((e) => [...e.attributes].every((a) => ["class", "style", "data-kind"].includes(a.name)) && e.textContent === "")')) === true);
  await sleep(4200);
  check('ghosts disappear after a few seconds but the counts stay', (await screen.eval('document.querySelectorAll("#ghostLayer .ghost").length')) === 0 && (await ghosts()).total === 2);
  // Navigation by key and by button.
  const key = (k) => screen.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`);
  await key('ArrowRight');
  check('the right arrow goes to the poll', Boolean(await waitFor(async () => (await slideTitle(screen)) === 'What do you most want to see?')));
  check('moving to another slide resets the ghost counts', (await ghosts()).total === 0);
  check('the poll lists its four options', (await screen.eval('document.querySelectorAll("#slideOptions li").length')) === 4);
  check('the phone shows the poll as buttons', Boolean(await waitFor(async () => (await phone.visible('choice')) && (await phone.eval('document.querySelectorAll("#options button").length')) === 4)));
  check('the phone shows the poll question', (await phone.text('prompt')) === 'What do you most want to see?');
  // Live results on the poll.
  const results = () => screen.eval('window.__talk.results()');
  const waitResults = (test) => waitFor(async () => { const r = await results(); return r && test(r) ? r : null; });
  check('the poll starts with no votes and shows "0 of 1"', Boolean(await waitResults((r) => r.total === 0 && r.leader === null)) && (await screen.text('participation')) === '0 of 1 phone has answered', await screen.text('participation'));
  check('the poll rows show a compass arrow for each of four options', (await screen.eval('[...document.querySelectorAll("#slideOptions .arrow")].map((e) => e.textContent).join("")')) === '↑→↓←');
  await phone.click('#options button:nth-child(2)');
  let r = await waitResults((x) => x.total === 1);
  check('one tap votes: counts, leader and "1 of 1"', r?.counts?.join() === '0,1,0,0' && r.leader === 1 && (await screen.text('participation')) === '1 of 1 phone has answered', JSON.stringify(r?.counts));
  check('the leading row is highlighted', (await screen.eval('document.querySelectorAll("#slideOptions li.leader").length')) === 1);
  // A second phone.
  const ctx2 = (await cdp.send('Target.createBrowserContext')).browserContextId;
  const phone2 = await openPage(cdp, `${base}/join?room=${room}`, { name: 'phone2', context: ctx2, phone: true });
  await waitFor(async () => (await phone2.text('link'))?.startsWith('Connected'));
  await phone2.click('#goTouch');
  await waitFor(async () => (await phone2.visible('choice')) && (await phone2.eval('document.querySelectorAll("#options button").length')) === 4);
  await phone2.click('#options button:nth-child(3)');
  r = await waitResults((x) => x.total === 2);
  check('a tie shows no leader and says so', r?.leader === null && (await screen.eval('document.querySelectorAll("#slideOptions li.leader").length')) === 0 && (await screen.text('participation')) === '2 of 2 phones have answered · tied', await screen.text('participation'));
  await phone.click('#options button:nth-child(3)');
  r = await waitResults((x) => x.counts[2] === 2);
  check('changing a vote moves it; still one vote per phone', r?.counts?.join() === '0,0,2,0' && r.total === 2 && r.leader === 2, JSON.stringify(r?.counts));
  check('two phones, two candles', Boolean(await waitFor(async () => (await candleInfo()).lit === 2)));
  const played = async (name) => (await screen.eval('window.__talk.sound()')).played.filter((n) => n === name).length;
  check('the first vote of the poll plays one reveal tone, not one per vote', (await played('reveal')) === 1);
  // A phone that votes by tilting: level first, then tilt right and hold. With four options, right is the second.
  const ctx4 = (await cdp.send('Target.createBrowserContext')).browserContextId;
  const phone4 = await openPage(cdp, `${base}/join?room=${room}`, { name: 'phone4', context: ctx4, phone: true, touch: true });
  await phone4.s('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma: 0 });
  await waitFor(async () => (await phone4.text('link'))?.startsWith('Connected'));
  await phone4.click('#go');
  await waitFor(async () => (await phone4.visible('choice')) && (await phone4.eval('document.querySelectorAll("#options button").length')) === 4);
  await sleep(400);
  await phone4.s('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma: 20 });
  r = await waitResults((x) => x.counts[1] === 1);
  check('a held tilt casts a vote on the poll', r?.counts?.join() === '0,1,2,0' && r.total === 3, JSON.stringify(r?.counts));
  check('arrows show on the tilting phone only', (await phone4.eval('document.querySelectorAll("#options .arrow").length')) === 4 && (await phone2.eval('document.querySelectorAll("#options .arrow").length')) === 0);
  // Votes belong to their slide: going away and back shows the same votes, and the next slide starts empty.
  await key('ArrowRight');
  check('the scale slide gives the phone five levels', Boolean(await waitFor(async () => (await phone.visible('choice')) && (await phone.eval('document.querySelectorAll("#options button").length')) === 5)));
  r = await waitResults((x) => x.counts.length === 5);
  check('the scale slide starts empty with "No answers yet"', r?.total === 0 && r.mean === null && (await screen.text('slideText')) === 'No answers yet');
  await phone.click('#options button:nth-child(5)');
  await phone2.click('#options button:nth-child(3)');
  r = await waitResults((x) => x.total === 2);
  check('the scale shows each level and the average', r?.counts?.join() === '0,0,1,0,1' && r.mean === 4 && (await screen.text('slideText')) === 'Room average: 4.0 of 5', `${r?.counts} mean=${r?.mean}`);
  check('the scale rows have no tilt arrows', (await screen.eval('[...document.querySelectorAll("#slideOptions .arrow")].map((e) => e.textContent).join("")')) === '');
  await key(' ');
  await key(' ');
  check('Space moves on to the question slide', Boolean(await waitFor(async () => (await screen.text('slideCounter')) === '5 / 6')));
  check('the phone gets the question box', Boolean(await waitFor(() => phone.visible('ask'))));
  // Anonymous questions with approval.
  const questions = () => screen.eval('window.__talk.questions()');
  const ask = (page, text) => page.eval(`(() => { document.getElementById('askText').value = ${JSON.stringify(text)}; document.getElementById('askForm').requestSubmit(); })()`);
  check('the question panel is open on a question slide and empty', (await screen.visible('qPanel')) && (await screen.text('qSummary')) === 'No questions waiting');
  await ask(phone, 'Is <b>this</b> safe?');
  let q = await waitFor(async () => { const x = await questions(); return x.waiting.length === 1 ? x : null; });
  check('a question reaches the panel as plain text', q?.waiting?.[0]?.text === 'Is <b>this</b> safe?' && (await screen.eval('document.querySelectorAll("#qList b").length')) === 0, JSON.stringify(q?.waiting));
  await ask(phone2, ' IS <b>THIS</b>  SAFE? ');
  q = await waitFor(async () => { const x = await questions(); return x.waiting[0]?.count === 2 ? x : null; });
  check('the same question from another phone merges with a count', q?.waiting?.length === 1 && q.waiting[0].count === 2 && /Asked by 2 phones/.test(await screen.text('qList')));
  await ask(phone, 'A second question straight away?');
  await sleep(400);
  check('a second question inside 10 seconds from the same phone is dropped', (await questions()).waiting.length === 1);
  check('the phone says why, and keeps the text', /One question every 10 seconds/.test(await phone.text('askHint')) && (await phone.eval('document.getElementById("askText").value')) === 'A second question straight away?');
  const ctx3 = (await cdp.send('Target.createBrowserContext')).browserContextId;
  const phone3 = await openPage(cdp, `${base}/join?room=${room}`, { name: 'phone3', context: ctx3, phone: true });
  await waitFor(async () => (await phone3.text('link'))?.startsWith('Connected'));
  await phone3.click('#goTouch');
  await waitFor(() => phone3.visible('ask'));
  await ask(phone3, 'Rude question?');
  q = await waitFor(async () => { const x = await questions(); return x.waiting.length === 2 ? x : null; });
  check('a third phone adds a second waiting question', q?.waiting?.map((w) => w.text).join('|') === 'Is <b>this</b> safe?|Rude question?');
  check('waiting questions carry only id, text and count', q?.waiting?.every((w) => Object.keys(w).sort().join() === 'count,id,text'));
  await key('a');
  q = await waitFor(async () => { const x = await questions(); return x.shown ? x : null; });
  check('A approves the first question and shows it large', q?.shown === 'Is <b>this</b> safe?' && (await screen.visible('approved')) && (await screen.text('approvedText')) === 'Is <b>this</b> safe?' && q.waiting.length === 1);
  await key('r');
  check('R rejects the next question; it never appears', Boolean(await waitFor(async () => (await questions()).waiting.length === 0)) && (await screen.text('approvedText')) === 'Is <b>this</b> safe?');
  check('approving a question plays the chime', (await played('approved')) === 1);
  await key('d');
  check('D dismisses the approved question', Boolean(await waitFor(async () => !(await screen.visible('approved')))));
  // Waiting questions survive a screen reload (the presenter's browser keeps them).
  await sleep(10500); // the per-phone gap between questions
  await ask(phone3, 'Will this survive a reload?');
  await waitFor(async () => (await questions()).waiting.length === 1);
  await screen.s('Page.reload');
  check('a question waiting before a reload is still there after it', Boolean(await waitFor(async () => (await questions()).waiting.map((w) => w.text).join('|') === 'Will this survive a reload?')));
  await key('r');
  check('and it can still be rejected', Boolean(await waitFor(async () => (await questions()).waiting.length === 0)));
  check('four phones, four candles', (await candleInfo()).lit === 4);
  await cdp.send('Target.closeTarget', { targetId: phone3.targetId });
  check('closing a phone puts its candle out', Boolean(await waitFor(async () => (await candleInfo()).lit === 3)) && (await screen.text('count')) === '3 phones connected');
  check('sound starts on and the button says so', !(await screen.eval('window.__talk.sound().muted')) && /Sound: on/.test(await screen.text('sound')));
  await key('m');
  check('M mutes the sound', (await screen.eval('window.__talk.sound().muted')) === true && /Sound: off/.test(await screen.text('sound')) && (await screen.eval('document.getElementById("sound").getAttribute("aria-pressed")')) === 'false');
  await screen.click('#sound');
  check('the button turns it back on', (await screen.eval('window.__talk.sound().muted')) === false && /Sound: on/.test(await screen.text('sound')));
  // The speaker can open the question box on any slide.
  await key('Home');
  await waitFor(async () => (await screen.text('slideCounter')) === '1 / 6');
  check('on a plain slide the question panel is closed', !(await screen.visible('qPanel')));
  await key('q');
  check('Q opens the question box on the phones', Boolean(await waitFor(() => phone.visible('ask'))) && (await screen.visible('qPanel')));
  await key('q');
  check('Q again closes it and phones go back to ghosts', Boolean(await waitFor(async () => (await phone.visible('tap')) && !(await screen.visible('qPanel')))));
  // Shaking a motion phone sends a scared ghost, and only one per short gap.
  await waitFor(async () => (await phone4.visible('tap')));
  check('the hint offers shaking on a motion phone', Boolean(await waitFor(async () => /shake your phone/.test((await phone4.text('tapHint')) || ''))), await phone4.text('tapHint'));
  const shakeNow = () => phone4.eval('(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new DeviceMotionEvent("devicemotion", { acceleration: { x: 25, y: 0, z: 0 } })); })()');
  await shakeNow();
  g = await waitFor(async () => { const x = await ghosts(); return x.total >= 1 ? x : null; }, { timeout: 3000 });
  await sleep(300);
  g = await ghosts();
  check('a shake sends one scared ghost', g.total === 1 && g.kinds.join() === '0,0,1', JSON.stringify(g));
  check('the touch phone, which cannot shake, is offered only buttons', /^Tap a ghost to send/.test(await phone.text('tapHint')));
  await key('End');
  check('End goes to the last slide and Next is disabled', Boolean(await waitFor(async () => (await screen.text('slideCounter')) === '6 / 6')) && (await screen.eval('document.getElementById("next").disabled')));
  await key('ArrowRight');
  check('going past the end stays on the last slide', (await screen.text('slideCounter')) === '6 / 6');
  await key('Home');
  await waitFor(async () => (await screen.text('slideCounter')) === '1 / 6');
  await screen.click('#next');
  check('the Next button works', Boolean(await waitFor(async () => (await screen.text('slideCounter')) === '2 / 6')));
  // Reload keeps the slide and the room, and phones follow.
  await screen.s('Page.reload');
  check('reloading keeps the slide', Boolean(await waitFor(async () => (await screen.text('slideCounter')) === '2 / 6')));
  check('the reloaded screen keeps the same room', (await waitFor(async () => (await screen.text('room')) === room)) === true);
  check('the phone still shows the poll after the reload', Boolean(await waitFor(async () => (await phone.text('prompt')) === 'What do you most want to see?')));
  // Slide text is plain text.
  check('slide text is never parsed as HTML', (await screen.eval('document.querySelectorAll("#slide img, #slide script").length')) === 0);
  // Bad and missing decks give a clear message and a wait screen.
  const bad = await openPage(cdp, `${base}/apps/possessed-talk/?deck=../secret`, { name: 'bad-name' });
  check('a bad deck name is refused with a message', Boolean(await waitFor(async () => /not allowed/.test((await bad.text('deckError')) || ''))));
  check('the slide area is hidden after a deck error', !(await bad.visible('slide')));
  const missing = await openPage(cdp, `${base}/apps/possessed-talk/?deck=nope`, { name: 'missing' });
  check('a missing deck gives a clear message', Boolean(await waitFor(async () => /could not be loaded/.test((await missing.text('deckError')) || ''))));
} catch (err) {
  check('test ran to the end', false, err.message);
} finally {
  // A missing deck is answered with 404, which Chrome logs as a console error.
  const real = errors.filter((e) => !/404|Failed to load resource/.test(e));
  check('no script errors on any page', real.length === 0, real.slice(0, 5).join(' | '));
  await chrome.close();
  await server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
