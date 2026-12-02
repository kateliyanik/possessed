// Browser test for the landing page and the try-it page: real screen and phone pages in headless Chrome.
//
//   npm run test:browser:landing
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
// BASE_URL=https://... runs the same checks against a deployed server.
const server = process.env.BASE_URL ? null : createServer({ port: 0, host: '127.0.0.1', log: () => {} });
const base = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/+$/, '') : `http://127.0.0.1:${await server.listen()}`;
const chrome = await launchChrome();
const { cdp } = chrome;
const inFrame = (page, frameId, expr) =>
  page.eval(`(() => { const d = document.getElementById(${JSON.stringify(frameId)}).contentDocument; return d ? (${expr}) : null; })()`);
try {
  // The landing page.
  const home = await openPage(cdp, `${base}/`, { name: 'home' });
  check('the landing page has a headline', (await home.eval('document.querySelector("h1")?.textContent')) === 'A room of phones becomes one controller.');
  const links = await home.eval('[...document.querySelectorAll("a")].map((a) => a.getAttribute("href"))');
  check('it links to both apps, the try-it page and the repository', ['/try/?app=spirit-board', '/try/?app=possessed-talk', '/apps/spirit-board/', '/apps/possessed-talk/', 'https://github.com/kateliyanik/possessed'].every((l) => links.includes(l)), links.join(' '));
  // The try-it page with Possessed Talk.
  const page = await openPage(cdp, `${base}/try/?app=possessed-talk`, { name: 'try' });
  check('the screen frame loads the chosen app and gets a room', Boolean(await waitFor(async () => /^Room [A-HJ-NP-Z]{4}/.test((await page.text('status')) || ''))), await page.text('status'));
  check('the chosen app is marked in the navigation', (await page.eval('document.getElementById("linkTalk").getAttribute("aria-current")')) === 'page');
  check('one virtual phone is added automatically and joins', Boolean(await waitFor(async () => (await inFrame(page, 'screen', 'd.querySelectorAll("#candles .candle").length')) === 1)));
  check('the virtual phone shows its controls without extra taps', Boolean(await waitFor(async () => {
    const f = await page.eval('document.querySelector("#phones iframe").contentDocument.querySelectorAll("#ghostBtns button").length');
    return f === 3;
  })));
  await page.click('#addPhone');
  check('a second virtual phone is a separate phone in the room (two candles)', Boolean(await waitFor(async () => (await inFrame(page, 'screen', 'd.querySelectorAll("#candles .candle").length')) === 2)));
  // A phone's action reaches the screen.
  await page.eval('document.querySelector("#phones .phone:nth-child(1) iframe").contentDocument.querySelector("#ghostBtns button").click()');
  check('a tap in a virtual phone reaches the screen', Boolean(await waitFor(async () => (await inFrame(page, 'screen', 'd.defaultView.__talk.ghosts().total')) === 1)));
  await page.click('#addPhone');
  await page.click('#addPhone');
  check('the page stops at four phones', Boolean(await waitFor(async () => (await page.eval('document.getElementById("addPhone").disabled')) === true)) && (await page.eval('document.querySelectorAll("#phones iframe").length')) === 4);
  // A made-up app name falls back to the Spirit Board.
  // Against a deployed server the firewall refuses a query containing <script> before the page
  // loads (which is fine), so there a plain unknown name is used instead.
  const oddName = process.env.BASE_URL ? 'nope' : '%3Cscript%3E';
  const other = await openPage(cdp, `${base}/try/?app=${oddName}`, { name: 'other' });
  check('an unknown app name falls back to the Spirit Board', Boolean(await waitFor(async () => (await other.eval('document.getElementById("screen").getAttribute("src")')) === '/apps/spirit-board/')));
  // Sending ?as with odd characters is ignored (the phone page uses the normal id).
  const odd = await openPage(cdp, `${base}/join?room=ABCD&as=${encodeURIComponent('<x>')}`, { name: 'odd', phone: true });
  check('a bad ?as value does not break the phone page', Boolean(await waitFor(async () => (await odd.text('stoppedTitle')) === 'Room not found')));
} catch (err) {
  check('test ran to the end', false, err.message);
} finally {
  const real = errors.filter((e) => !/404|Failed to load resource|Room not found/.test(e));
  check('no script errors on any page', real.length === 0, real.slice(0, 5).join(' | '));
  await chrome.close();
  await server?.close();
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
