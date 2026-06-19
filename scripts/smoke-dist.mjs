/**
 * Distribution smoke test for @takk/agenticstash.
 *
 * Exercises the BUILT artifacts in dist/ exactly as a consumer would: the ESM and CJS core, every
 * secondary entry, and the compiled CLI run as a single Node process (never through a tsx wrapper,
 * so the exit codes are the CLI's own). Any failure throws and exits non-zero, so it gates
 * publishing. Run after `pnpm build`.
 */

import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

function assert(condition, label) {
  if (!condition) {
    throw new Error(`smoke assertion failed: ${label}`);
  }
}

const checks = [];
function check(label, fn) {
  checks.push({ label, fn });
}

check('ESM core records a run and replays it deterministically', async () => {
  const { createStash, loadStash } = await import('../dist/index.js');
  let calls = 0;
  const model = (p) => {
    calls += 1;
    return Promise.resolve(`reply:${p}`);
  };
  const rec = createStash({ id: 'smoke' });
  const recorded = await rec.intercept('llm', 'plan', () => model('hi'), { input: 'hi' });
  const replay = loadStash(rec.save());
  const replayed = await replay.intercept('llm', 'plan', () => model('hi'), { input: 'hi' });
  assert(recorded === replayed, 'replay matches recording');
  assert(calls === 1, 'replay did not call the model');
});

check('replay detects divergence on changed input', async () => {
  const { createStash, loadStash } = await import('../dist/index.js');
  const rec = createStash({ id: 'smoke' });
  await rec.intercept('llm', 'plan', () => Promise.resolve('x'), { input: 'a' });
  const replay = loadStash(rec.save());
  let threw = false;
  try {
    await replay.intercept('llm', 'plan', () => Promise.resolve('y'), { input: 'b' });
  } catch (error) {
    threw = error && error.code === 'ERR_DIVERGENCE';
  }
  assert(threw, 'divergence raised');
});

check('fork overrides a decision', async () => {
  const { createRecorder } = await import('../dist/record/index.js');
  const { fork } = await import('../dist/fork/index.js');
  const { createReplayer } = await import('../dist/replay/index.js');
  const r = createRecorder({ id: 'base' });
  r.value('llm', 'plan', 'A');
  r.value('llm', 'plan', 'B');
  const forked = fork(r.recording(), { at: 1, override: { value: 'B-PRIME' } });
  const replayer = createReplayer(forked);
  assert(replayer.replay('llm', 'plan') === 'A', 'prefix preserved');
  assert(replayer.replay('llm', 'plan') === 'B-PRIME', 'decision overridden');
});

check('CJS core loads', () => {
  const cjs = require('../dist/index.cjs');
  assert(typeof cjs.createStash === 'function', 'cjs createStash');
  assert(typeof cjs.fork === 'function', 'cjs fork');
  assert(typeof cjs.diffRecordings === 'function', 'cjs diffRecordings');
  assert(typeof cjs.sealRecording === 'function', 'cjs sealRecording');
});

check('seal is tamper-evident', async () => {
  const { createStash, sealRecording, verifyRecording } = await import('../dist/index.js');
  const rec = createStash({ id: 'seal-smoke' });
  rec.value('llm', 'plan', 'A');
  const recording = rec.recording();
  const seal = await sealRecording(recording);
  assert(/^[0-9a-f]{64}$/.test(seal.root), 'sha-256 hex root');
  assert((await verifyRecording(recording, seal)).valid === true, 'unmodified verifies');
  const tampered = { ...recording, blobs: { ...recording.blobs } };
  const firstRef = recording.events[0].ref;
  tampered.blobs[firstRef] = 'TAMPERED';
  assert((await verifyRecording(tampered, seal)).valid === false, 'tamper detected');
});

check('redaction keeps secrets out of the recording', async () => {
  const { createStash, DROP } = await import('../dist/index.js');
  const masked = createStash({ id: 'redact', redact: () => '[REDACTED]' });
  masked.value('llm', 'plan', 'my-secret-token');
  assert(!masked.save().includes('my-secret-token'), 'secret masked out');
  const dropped = createStash({ id: 'drop', redact: () => DROP });
  dropped.value('tool', 'lookup', { ssn: '111-22-3333' });
  assert(!JSON.stringify(dropped.recording()).includes('111-22-3333'), 'payload dropped');
  assert(dropped.recording().events.length === 1, 'metadata-only event kept');
});

check('divergence report collects without throwing', async () => {
  const { createStash, loadStash } = await import('../dist/index.js');
  const rec = createStash({ id: 'div-smoke' });
  await rec.intercept('llm', 'step', () => Promise.resolve('A'), { input: 'in' });
  const replay = loadStash(rec.save(), { onDivergence: 'collect' });
  const served = await replay.intercept('llm', 'step', () => Promise.resolve('X'), {
    input: 'CHANGED',
  });
  assert(served === 'A', 'recorded value served despite divergence');
  assert(replay.report().matched === false, 'divergence reported');
});

check('mcp bridge records and replays a tool call', async () => {
  const { createStash, loadStash } = await import('../dist/index.js');
  const { interceptMcpClient } = await import('../dist/mcp/index.js');
  const client = { callTool: (call) => Promise.resolve({ tool: call.name }) };
  const rec = createStash({ id: 'mcp' });
  const out = await interceptMcpClient(rec, client).callTool({ name: 'search', arguments: {} });
  assert(out.tool === 'search', 'recorded tool result');
  const replay = loadStash(rec.save());
  const out2 = await interceptMcpClient(replay, client).callTool({ name: 'search', arguments: {} });
  assert(out2.tool === 'search', 'replayed tool result');
});

check('every secondary entry loads', async () => {
  const entries = [
    'record',
    'replay',
    'storage',
    'fork',
    'diff',
    'interceptors',
    'mcp',
    'seal',
    'edge',
  ];
  for (const entry of entries) {
    const module = await import(`../dist/${entry}/index.js`);
    assert(Object.keys(module).length > 0, `${entry} has exports`);
  }
});

check('compiled CLI runs as a single node process with correct exit codes', () => {
  const cliPath = fileURLToPath(new URL('../dist/cli/index.js', import.meta.url));
  const version = spawnSync('node', [cliPath, 'version'], { encoding: 'utf8' });
  assert(version.status === 0, 'cli version exit 0');
  assert(version.stdout.trim() === '1.0.0', 'cli version prints 1.0.0');

  const help = spawnSync('node', [cliPath, 'help'], { encoding: 'utf8' });
  assert(help.status === 0, 'cli help exit 0');
  assert(help.stdout.includes('agenticstash'), 'cli help mentions agenticstash');

  const unknown = spawnSync('node', [cliPath, 'frobnicate'], { encoding: 'utf8' });
  assert(unknown.status === 64, 'cli unknown command exit 64');

  const recPath = join(tmpdir(), `agenticstash-smoke-${process.pid}.json`);
  writeFileSync(
    recPath,
    JSON.stringify({
      version: 1,
      id: 'cli-smoke',
      events: [{ seq: 0, channel: 'llm', key: 'plan', ordinal: 0, outcome: 'return', ref: 'h' }],
      blobs: { h: 'A' },
      meta: {},
    }),
    'utf8',
  );
  const inspect = spawnSync('node', [cliPath, 'inspect', recPath], { encoding: 'utf8' });
  assert(inspect.status === 0, 'cli inspect exit 0');
  assert(inspect.stdout.includes('cli-smoke'), 'cli inspect prints the recording id');
});

let failures = 0;
for (const { label, fn } of checks) {
  try {
    await fn();
    process.stdout.write(`ok   ${label}\n`);
  } catch (error) {
    failures += 1;
    process.stdout.write(`FAIL ${label}: ${error instanceof Error ? error.message : String(error)}\n`);
  }
}

if (failures > 0) {
  process.stdout.write(`\n${failures} smoke check(s) failed.\n`);
  process.exit(1);
}
process.stdout.write(`\nall ${checks.length} smoke checks passed.\n`);
