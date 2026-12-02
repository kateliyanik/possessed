// Pre-submission check: the things the rules say can disqualify an entry, plus the live site.
//
//   npm run preflight                       checks the repositories, the docs and the live site
//   npm run preflight -- --run-tests        also runs `npm test`
//   LIVE_URL=https://example npm run preflight
//
// Prints PASS, WARN or FAIL for each check and exits 1 if anything failed. A WARN is
// something to read, for example a link you still have to add to the Devpost text.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIVE = (process.env.LIVE_URL || 'https://d3ffw8vtppnzj9.cloudfront.net').replace(/\/+$/, '');
const MAIN_REPO = 'kateliyanik/possessed';
const CREW_REPO = 'kateliyanik/possessed-poltergeist';
const results = [];
function note(level, name, detail = '') {
  results.push({ level, name });
  console.log(`${level}  ${name}${detail ? `  (${detail})` : ''}`);
}
const pass = (n, d) => note('PASS', n, d);
const warn = (n, d) => note('WARN', n, d);
const fail = (n, d) => note('FAIL', n, d);
const check = (ok, name, detail) => (ok ? pass(name, ok === true ? '' : ok) : fail(name, detail));
function run(cmd, args, opts = {}) {
  try {
    return execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts }).trim();
  } catch (err) {
    return null;
  }
}
const read = (rel) => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), 'utf8') : '');

// ---------- the repository on disk ----------
const status = run('git', ['status', '--porcelain']);
check(status === '', 'working tree is clean', status ? `${status.split('\n').length} changed files` : 'git failed');
run('git', ['fetch', 'origin', 'main', '--quiet']);
const ahead = run('git', ['rev-list', '--left-right', '--count', 'HEAD...origin/main']);
check(ahead === '0\t0', 'local main is level with origin/main', `ahead/behind: ${ahead?.replace('\t', '/')}`);
check(existsSync(join(ROOT, 'LICENSE')) && /MIT License/.test(read('LICENSE')), 'LICENSE file is present (MIT)', 'missing');
check(!/^\s*\/?\.kiro\b/m.test(read('.gitignore')), '.kiro is not in .gitignore', '.gitignore ignores .kiro');
const kiroFiles = run('git', ['ls-files', '.kiro']) || '';
check(kiroFiles.split('\n').filter(Boolean).length > 10 && /\.kiro\/specs\//.test(kiroFiles) && /\.kiro\/steering\//.test(kiroFiles) && /\.kiro\/hooks\//.test(kiroFiles), '.kiro (specs, steering, hooks) is tracked by git', 'files missing');
for (const app of ['spirit-board', 'possessed-talk']) {
  check(existsSync(join(ROOT, 'apps', app, 'public', 'index.html')) && existsSync(join(ROOT, 'apps', app, 'manifest.json')), `app folder apps/${app}/ has a page and a manifest`, 'missing');
}

// ---------- the trademark ----------
const tm = new RegExp(['ou', 'ija'].join(''), 'i');
const allowed = /^(\.kiro\/|PIT-STOPS\.md|power\/|test\/mcp\.test\.js|kit\/tools\/preflight\.mjs|docs\/)/;
const hits = (run('git', ['ls-files']) || '')
  .split('\n')
  .filter((f) => f && !allowed.test(f) && /\.(js|mjs|html|css|json|md|yaml|yml)$/.test(f))
  .filter((f) => tm.test(read(f)));
check(hits.length === 0, 'the trademarked board name is not in the product files', hits.join(', '));

// ---------- text still to fill in ----------
for (const f of ['docs/devpost-submission.md', 'docs/judge-instructions.md']) {
  const left = (read(f).match(/\*\*\[[^\]]+\]\*\*|\[repo URL\]|\[URL\]/g) || []).filter((m) => m !== "**[brackets]**");
  if (left.length === 0) pass(`${f}: nothing left to fill in`);
  else warn(`${f}: ${left.length} item(s) still to fill in`, left.map((l) => l.slice(0, 40)).join(' | '));
}

// ---------- the live site ----------
async function get(path, opts = {}) {
  try {
    const res = await fetch(LIVE + path, { redirect: 'manual', signal: AbortSignal.timeout(15000), ...opts });
    return { status: res.status, text: await res.text() };
  } catch (err) {
    return { status: 0, text: String(err) };
  }
}
const home = await get('/');
check(home.status === 200 && /A room of phones becomes one controller/.test(home.text), `live: landing page loads (${LIVE})`, `status ${home.status}`);
const health = await get('/healthz');
check(health.status === 200 && /"ok":true/.test(health.text), 'live: /healthz is ok', health.text.slice(0, 80));
for (const p of ['/try/', '/apps/spirit-board/', '/apps/possessed-talk/', '/apps/possessed-talk/decks/demo.json', '/apps/possessed-talk/decks/kiroween.json']) {
  const r = await get(p);
  check(r.status === 200, `live: ${p} loads`, `status ${r.status}`);
}
for (const p of ['/power/plugin.json', '/apps/possessed-talk/manifest.json', '/test/talk.test.js']) {
  const r = await get(p);
  check(r.status === 404, `live: ${p} is not served`, `status ${r.status}`);
}
const http = await fetch(LIVE.replace(/^https:/, 'http:') + '/', { redirect: 'manual', signal: AbortSignal.timeout(15000) }).catch(() => null);
check(http && [301, 302, 307, 308].includes(http.status), 'live: http redirects to https', `status ${http?.status}`);
// a screen and a phone really connect over wss, and the join link is https
await new Promise((done) => {
  // A User-Agent is sent because the live distribution refuses requests without one.
  const ws = new WebSocket(LIVE.replace(/^http/, 'ws') + '/ws', { headers: { 'User-Agent': 'possessed-preflight' } });
  const timer = setTimeout(() => {
    fail('live: WebSocket opens a room', 'timed out');
    ws.terminate();
    done();
  }, 15000);
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', role: 'screen' })));
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t !== 'welcome') return;
    clearTimeout(timer);
    check(/^[A-Z]{4}$/.test(m.room), 'live: WebSocket opens a room', m.room);
    check(m.joinUrl?.startsWith(`${LIVE}/join?room=`), 'live: the join link uses the public https address', m.joinUrl);
    ws.close();
    done();
  });
  ws.on('error', (e) => {
    clearTimeout(timer);
    fail('live: WebSocket opens a room', e.message);
    done();
  });
});

// ---------- GitHub ----------
for (const repo of [MAIN_REPO, CREW_REPO]) {
  const out = run('gh', ['repo', 'view', repo, '--json', 'visibility,licenseInfo,description', '--jq', '.visibility+"|"+(.licenseInfo.key // "none")+"|"+(.description // "")']);
  if (out === null) warn(`github: could not read ${repo} (is gh installed and signed in?)`);
  else {
    const [vis, lic, desc] = out.split('|');
    check(vis === 'PUBLIC' && lic === 'mit', `github: ${repo} is public with a detected MIT licence`, `${vis}, licence ${lic}`);
    if (!desc) warn(`github: ${repo} has no description`);
  }
}
const login = run('gh', ['api', 'user', '--jq', '.login']);
check(login === 'kateliyanik', 'github: signed in as kateliyanik (the account for both repos)', `signed in as ${login}`);

// ---------- tests (optional) ----------
if (process.argv.includes('--run-tests')) {
  try {
    execFileSync('npm', ['test'], { cwd: ROOT, stdio: 'ignore' });
    pass('npm test passes');
  } catch {
    fail('npm test passes', 'see `npm test`');
  }
}

const failed = results.filter((r) => r.level === 'FAIL').length;
const warned = results.filter((r) => r.level === 'WARN').length;
console.log(`\n${results.length - failed - warned} passed, ${warned} to read, ${failed} failed`);
process.exit(failed ? 1 : 0);
