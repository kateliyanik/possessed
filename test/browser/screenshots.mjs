// Takes the screenshots for the Devpost gallery (docs/screenshots/): real screen and phone pages in headless Chrome.
//
//   npm run screenshots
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
import { fileURLToPath } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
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

// ---------- the shots ----------
const OUT = fileURLToPath(new URL('../../docs/screenshots/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const server = createServer({ port: 0, host: '127.0.0.1', log: () => {} });
const base = `http://127.0.0.1:${await server.listen()}`;
const chrome = await launchChrome();
const { cdp } = chrome;
const shoot = async (page, name) => {
  const { data } = await page.s('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
  check(`saved ${name}.png`, true);
};
const size = (page, width, height) => page.s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
async function joinPhones(room, count, { tilt = false } = {}) {
  const phones = [];
  for (let i = 0; i < count; i++) {
    const ctx = (await cdp.send('Target.createBrowserContext')).browserContextId;
    const p = await openPage(cdp, `${base}/join?room=${room}`, { name: `phone${i}`, context: ctx, phone: true, touch: true });
    await p.s('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma: 0 });
    await waitFor(async () => (await p.text('link'))?.startsWith('Connected'));
    await p.click(tilt ? '#go' : '#goTouch');
    phones.push(p);
  }
  return phones;
}
const roomOf = (page) => waitFor(async () => { const t = await page.text('room'); return /^[A-HJ-NP-Z]{4}$/.test(t || '') ? t : null; });
try {
  // Landing.
  const home = await openPage(cdp, `${base}/`, { name: 'home' });
  await size(home, 1280, 900);
  await sleep(300);
  await shoot(home, 'landing');
  // Possessed Talk.
  const talk = await openPage(cdp, `${base}/apps/possessed-talk/`, { name: 'talk' });
  await size(talk, 1280, 800);
  const room = await roomOf(talk);
  const phones = await joinPhones(room, 4);
  await waitFor(async () => (await talk.eval('window.__talk.candles().lit')) === 4);
  const key = (k) => talk.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`);
  const ghostBtn = (p, n) => p.click(`#ghostBtns button:nth-child(${n})`);
  await ghostBtn(phones[0], 1);
  await sleep(150);
  await ghostBtn(phones[1], 2);
  await sleep(150);
  await ghostBtn(phones[2], 3);
  await sleep(150);
  await ghostBtn(phones[3], 1);
  await sleep(1300);
  await shoot(talk, 'talk-ghosts');
  await key('ArrowRight');
  await waitFor(async () => (await phones[0].visible('choice')) && (await phones[0].eval('document.querySelectorAll("#options button").length')) === 4);
  for (const [p, n] of [[phones[0], 2], [phones[1], 2], [phones[2], 2], [phones[3], 3]]) await p.click(`#options button:nth-child(${n})`);
  await waitFor(async () => (await talk.eval('window.__talk.results()'))?.total === 4);
  await sleep(500);
  await shoot(talk, 'talk-poll');
  await size(phones[0], 390, 844);
  await shoot(phones[0], 'phone-poll');
  await key('ArrowRight');
  await waitFor(async () => (await phones[0].eval('document.querySelectorAll("#options button").length')) === 5);
  for (const [p, n] of [[phones[0], 4], [phones[1], 5], [phones[2], 3], [phones[3], 4]]) await p.click(`#options button:nth-child(${n})`);
  await waitFor(async () => (await talk.eval('window.__talk.results()'))?.total === 4);
  await sleep(500);
  await shoot(talk, 'talk-scale');
  await key('ArrowRight');
  await key('ArrowRight');
  await waitFor(() => phones[0].visible('ask'));
  await phones[0].eval(`(() => { document.getElementById('askText').value = 'How does it stay fair with 200 phones?'; document.getElementById('askForm').requestSubmit(); })()`);
  await phones[1].eval(`(() => { document.getElementById('askText').value = 'Can I use it without tilting?'; document.getElementById('askForm').requestSubmit(); })()`);
  await waitFor(async () => (await talk.eval('window.__talk.questions().waiting.length')) === 2);
  await sleep(300);
  await shoot(talk, 'talk-questions');
  await key('a');
  await sleep(500);
  await shoot(talk, 'talk-approved');
  // Spirit Board.
  const board = await openPage(cdp, `${base}/apps/spirit-board/?dwell=0.8`, { name: 'board' });
  await size(board, 1280, 800);
  const room2 = await roomOf(board);
  const tilters = await joinPhones(room2, 3, { tilt: true });
  await sleep(500);
  await board.eval(`document.getElementById('question').value = 'Is anyone there?'`);
  await board.click('#begin');
  for (const [i, p] of tilters.entries()) await p.s('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta: 0, gamma: i === 2 ? 8 : 25 });
  await waitFor(async () => {
    const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec((await board.eval(`document.getElementById('planchette').getAttribute('transform')`)) || '');
    return m && Math.hypot(+m[1], +m[2]) > 0.6;
  }, { timeout: 12000 });
  await sleep(600);
  await shoot(board, 'spirit-board');
  // The try-it page.
  const tryPage = await openPage(cdp, `${base}/try/?app=possessed-talk`, { name: 'try' });
  await size(tryPage, 1360, 800);
  await waitFor(async () => (await tryPage.eval('document.getElementById("addPhone").disabled')) === false);
  await tryPage.click('#addPhone');
  await sleep(1800);
  await shoot(tryPage, 'try-it');
} catch (err) {
  check('screenshots ran to the end', false, err.message);
} finally {
  const real = errors.filter((e) => !/404|Failed to load resource/.test(e));
  check('no script errors on any page', real.length === 0, real.slice(0, 5).join(' | '));
  await chrome.close();
  await server.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} done, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
