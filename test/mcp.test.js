// Tests for the PossessionKit MCP server (power/mcp): the tools, the JSON-RPC
// handler, and the real server process over stdio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { handle, handleLine } from '../power/mcp/server.js';
import { SCENARIOS, TOOLS, measureFairness, mulberry32, simulateCrowd, validateAppManifest } from '../power/mcp/tools.js';
const TM = ['Ou', 'ija'].join(''); // the trademark, built from parts
const readJson = (rel) => JSON.parse(readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), 'utf8'));
const good = () => ({
  name: 'tug-of-war',
  title: 'Tug of War',
  summary: 'Shake to pull.',
  inputs: [{ kind: 'shake', touchAlternative: 'tap-fast' }, { kind: 'choice' }],
  phoneModes: ['shake', 'choice', 'wait'],
  aggregation: { perPhone: 'latest', order: 'independent' },
  broadcastsUiOnRoom: true,
  dependencies: [],
});
// ---------- validate_app_manifest ----------
test('manifest: a good manifest is valid, and both real apps pass', () => {
  assert.deepEqual(validateAppManifest(good()), { valid: true, errors: [], warnings: [] });
  for (const app of ['spirit-board', 'possessed-talk']) {
    const r = validateAppManifest(readJson(`apps/${app}/manifest.json`));
    assert.equal(r.valid, true, `${app}: ${JSON.stringify(r.errors)}`);
  }
});
test('manifest: each broken rule is reported at its field', () => {
  const cases = [
    ['name', (m) => { m.name = 'Bad Name'; }],
    ['inputs[0].kind', (m) => { m.inputs[0].kind = 'voice'; }],
    ['inputs[0].touchAlternative', (m) => { delete m.inputs[0].touchAlternative; }],
    ['inputs', (m) => { m.inputs = []; }],
    ['phoneModes', (m) => { m.phoneModes = ['choice', 'wait']; }],
    ['phoneModes', (m) => { m.phoneModes.push('hack'); }],
    ['aggregation.perPhone', (m) => { m.aggregation.perPhone = 'sum'; }],
    ['aggregation.order', (m) => { m.aggregation.order = 'arrival'; }],
    ['broadcastsUiOnRoom', (m) => { m.broadcastsUiOnRoom = false; }],
    ['rendersPhoneText', (m) => { m.inputs.push({ kind: 'ask' }); m.phoneModes.push('ask'); }],
    ['dependencies', (m) => { m.dependencies = ['express']; }],
    ['inputs[2].kind', (m) => { m.inputs.push({ kind: 'choice' }); }],
  ];
  for (const [path, mutate] of cases) {
    const m = good();
    mutate(m);
    const r = validateAppManifest(m);
    assert.equal(r.valid, false, path);
    assert.ok(r.errors.some((e) => e.path === path), `${path} not in ${JSON.stringify(r.errors)}`);
  }
});
test('manifest: the trademarked board name is rejected anywhere in the manifest', () => {
  for (const place of ['title', 'summary', 'extra']) {
    const m = good();
    m[place] = `An ${TM.toUpperCase()} game`;
    assert.equal(validateAppManifest(m).valid, false, place);
  }
  const m = good();
  m.notes = { deep: [`say ${TM}`] };
  assert.equal(validateAppManifest(m).valid, false);
});
test('manifest: missing title and summary are warnings, not errors', () => {
  const m = good();
  delete m.title;
  delete m.summary;
  const r = validateAppManifest(m);
  assert.equal(r.valid, true);
  assert.deepEqual(r.warnings.map((w) => w.path).sort(), ['summary', 'title']);
});
test('PBT: manifest validation never throws, and valid means no errors and no trademark', () => {
  fc.assert(
    fc.property(fc.oneof(fc.anything(), fc.jsonValue(), fc.constant(good())), (raw) => {
      const r = validateAppManifest(raw);
      assert.equal(r.valid, r.errors.length === 0);
      if (r.valid) assert.ok(!new RegExp(TM, 'i').test(JSON.stringify(raw)));
      for (const e of r.errors) assert.ok(typeof e.path === 'string' && typeof e.message === 'string');
    }),
    { numRuns: 400 },
  );
});
test('PBT: random changes to a good manifest never turn a trademark or an unknown input kind valid', () => {
  fc.assert(
    fc.property(fc.string(), fc.string({ minLength: 1 }), (extra, kind) => {
      const m = good();
      m.summary = `${extra}${TM.slice(0, 2)}${TM.slice(2).toUpperCase()}${extra}`;
      assert.equal(validateAppManifest(m).valid, false);
      const k = good();
      k.inputs.push({ kind: `x${kind}` });
      assert.equal(validateAppManifest(k).valid, false);
    }),
  );
});
// ---------- measure_fairness ----------
test('fairness: every check passes on the real kit', () => {
  const r = measureFairness({ phones: 12, seed: 7 });
  assert.equal(r.checks.length, 7);
  for (const c of r.checks) assert.equal(c.ok, true, `${c.name}: ${c.detail}`);
  assert.equal(r.passed, true);
});
test('PBT: fairness holds for any seed and crowd size', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 1_000_000 }), fc.integer({ min: 2, max: 40 }), (seed, phones) => {
      assert.equal(measureFairness({ phones, seed }).passed, true);
    }),
    { numRuns: 40 },
  );
});
// ---------- simulate_crowd ----------
test('simulation: agree pushes right, split cancels, noise is incoherent', () => {
  const agree = simulateCrowd({ scenario: 'agree', phones: 30, seed: 3 });
  assert.ok(Math.abs(agree.tilt.x - 0.8) < 0.05 && agree.coherence > 0.95, JSON.stringify(agree));
  const split = simulateCrowd({ scenario: 'split', phones: 30, seed: 3 });
  assert.ok(Math.abs(split.tilt.x) < 0.05 && split.coherence < 0.1, JSON.stringify(split));
  const noise = simulateCrowd({ scenario: 'noise', phones: 60, seed: 3 });
  assert.ok(noise.coherence < 0.3, JSON.stringify(noise));
});
test('simulation: one phone sending 50 times as many messages does not change the result', () => {
  const calm = simulateCrowd({ scenario: 'agree', phones: 10, seconds: 3, seed: 9 });
  const spam = simulateCrowd({ scenario: 'spam', phones: 10, seconds: 3, seed: 9 });
  assert.ok(spam.messagesSent > calm.messagesSent * 4);
  assert.deepEqual(spam.tilt, calm.tilt);
  assert.equal(spam.maxInfluenceShare, calm.maxInfluenceShare);
});
test('simulation: the same seed gives the same answer, and bad input is bounded or refused', () => {
  const a = simulateCrowd({ scenario: 'noise', phones: 15, seed: 42 });
  assert.deepEqual(a, simulateCrowd({ scenario: 'noise', phones: 15, seed: 42 }));
  assert.throws(() => simulateCrowd({ scenario: 'chaos' }), /Unknown scenario/);
  const big = simulateCrowd({ phones: 1e9, seconds: 1e9, hz: 1e9 });
  assert.ok(big.phones <= 500 && big.seconds <= 60);
  assert.equal(simulateCrowd({ phones: -5 }).phones, 1);
});
test('PBT: simulation results are always in range', () => {
  fc.assert(
    fc.property(fc.constantFrom(...SCENARIOS), fc.integer({ min: 1, max: 40 }), fc.integer({ min: 0, max: 1000 }), (scenario, phones, seed) => {
      const r = simulateCrowd({ scenario, phones, seconds: 2, seed });
      assert.ok(Math.abs(r.tilt.x) <= 1 && Math.abs(r.tilt.y) <= 1);
      assert.ok(r.coherence >= 0 && r.coherence <= 1);
      assert.ok(r.maxInfluenceShare >= 0 && r.maxInfluenceShare <= 1);
      assert.ok(r.messagesAccepted <= r.messagesSent);
      assert.ok(r.tilt.phonesCounted <= phones);
    }),
    { numRuns: 60 },
  );
});
test('the seeded generator is deterministic and stays in [0, 1)', () => {
  const a = mulberry32(5);
  const b = mulberry32(5);
  for (let i = 0; i < 100; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
});
// ---------- JSON-RPC handler ----------
test('handler: initialize, list, call, and errors', () => {
  const init = handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
  assert.equal(init.result.protocolVersion, '2024-11-05');
  assert.deepEqual(init.result.capabilities, { tools: {} });
  assert.equal(handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999' } }).result.protocolVersion, '2025-06-18');
  const list = handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['validate_app_manifest', 'simulate_crowd', 'measure_fairness']);
  for (const t of list.result.tools) assert.equal(t.inputSchema.type, 'object');
  const call = handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'validate_app_manifest', arguments: { manifest: good() } } });
  assert.equal(JSON.parse(call.result.content[0].text).valid, true);
  const bad = handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'simulate_crowd', arguments: { scenario: 'chaos' } } });
  assert.equal(bad.result.isError, true);
  assert.equal(handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'nope' } }).error.code, -32602);
  assert.equal(handle({ jsonrpc: '2.0', id: 6, method: 'nope' }).error.code, -32601);
  assert.equal(handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
  assert.deepEqual(handle({ jsonrpc: '2.0', id: 7, method: 'ping' }).result, {});
  assert.equal(handle({ id: 8, method: 'ping' }).error.code, -32600);
  assert.equal(handleLine('{not json').error.code, -32700);
});
test('PBT: the handler never throws, whatever it is sent', () => {
  fc.assert(
    fc.property(fc.oneof(fc.anything(), fc.jsonValue(), fc.record({ jsonrpc: fc.constant('2.0'), id: fc.anything(), method: fc.anything(), params: fc.anything() })), (msg) => {
      const r = handle(msg);
      assert.ok(r === null || (typeof r === 'object' && r.jsonrpc === '2.0'));
    }),
    { numRuns: 500 },
  );
  fc.assert(fc.property(fc.string(), (line) => { handleLine(line); }), { numRuns: 300 });
});
// ---------- the real server over stdio ----------
test('server process: speaks JSON-RPC over stdio, one message per line, nothing else on stdout', async () => {
  const server = spawn(process.execPath, [fileURLToPath(new URL('../power/mcp/server.js', import.meta.url))], { stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = [];
  let buffer = '';
  server.stdout.on('data', (d) => {
    buffer += d;
    let i;
    while ((i = buffer.indexOf('\n')) >= 0) {
      lines.push(buffer.slice(0, i));
      buffer = buffer.slice(i + 1);
    }
  });
  const send = (o) => server.stdin.write(`${typeof o === 'string' ? o : JSON.stringify(o)}\n`);
  const waitFor = async (n) => {
    const end = Date.now() + 5000;
    while (lines.length < n && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
    assert.ok(lines.length >= n, `expected ${n} replies, got ${lines.length}`);
  };
  send({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'measure_fairness', arguments: { phones: 5 } } });
  send('this is not json');
  await waitFor(3);
  const replies = lines.map((l) => JSON.parse(l)); // every stdout line must be valid JSON
  assert.equal(replies[0].id, 1);
  assert.equal(replies[1].id, 2);
  assert.equal(JSON.parse(replies[1].result.content[0].text).passed, true);
  assert.equal(replies[2].error.code, -32700);
  assert.equal(replies.length, 3, 'the notification must get no reply');
  server.stdin.end();
  await new Promise((r) => server.on('close', r));
});
test('the power manifest and mcp config are valid JSON that point at real files', () => {
  const plugin = readJson('power/plugin.json');
  assert.equal(plugin.name, 'possessionkit');
  assert.ok(/^\d+\.\d+\.\d+$/.test(plugin.version));
  assert.ok(Array.isArray(plugin.keywords) && plugin.keywords.length > 3);
  const mcp = readJson('power/mcp.json');
  assert.equal(mcp.mcpServers.possessionkit.type, 'stdio');
  assert.equal(mcp.mcpServers.possessionkit.args[0], 'power/mcp/server.js');
  assert.ok(readFileSync(fileURLToPath(new URL('../power/skills/build-crowd-app/SKILL.md', import.meta.url)), 'utf8').startsWith('---\nname: build-crowd-app'));
  assert.equal(TOOLS.length, 3);
});
