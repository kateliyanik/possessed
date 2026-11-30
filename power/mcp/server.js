#!/usr/bin/env node
// PossessionKit MCP server. Speaks the Model Context Protocol over stdio
// (one JSON-RPC message per line) with no dependencies, and offers the tools in
// tools.js. Logs go to stderr only: stdout is reserved for protocol messages.
import { createInterface } from 'node:readline';
import { TOOLS } from './tools.js';
export const SERVER_INFO = { name: 'possessionkit', version: '0.1.0' };
const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
// Handles one parsed message. Returns the reply, or null for notifications.
export function handle(msg) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return fail(msg && typeof msg === 'object' && 'id' in msg ? msg.id : null, -32600, 'Invalid request');
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined;
  switch (method) {
    case 'initialize': {
      const asked = params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOLS.includes(asked) ? asked : SUPPORTED_PROTOCOLS[0];
      return ok(id, { protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER_INFO });
    }
    case 'ping':
      return isNotification ? null : ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return fail(id, -32602, `Unknown tool: ${String(params?.name).slice(0, 60)}`);
      try {
        const out = tool.run(params.arguments ?? {});
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] });
      } catch (err) {
        // A tool failing is reported to the model, not as a protocol error.
        return ok(id, { content: [{ type: 'text', text: `Error: ${err.message}` }], isError: true });
      }
    }
    default:
      // Notifications (such as notifications/initialized) get no reply.
      return isNotification ? null : fail(id, -32601, `Method not found: ${method.slice(0, 60)}`);
  }
}
export function handleLine(line) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    return fail(null, -32700, 'Parse error');
  }
  return handle(msg);
}
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('power/mcp/server.js')) {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    if (line.trim() === '') return;
    const reply = handleLine(line);
    if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
  });
  rl.on('close', () => process.exit(0));
  process.stderr.write('possessionkit MCP server ready\n');
}
