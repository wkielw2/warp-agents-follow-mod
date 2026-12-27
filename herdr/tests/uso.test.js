import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('../statusline-uso.sh', import.meta.url));
const run = (dir, input) =>
  execFileSync('bash', [SCRIPT], { input, env: { ...process.env, CLAUDE_CONFIG_DIR: dir } }).toString();
const fresh = () => mkdtempSync(join(tmpdir(), 'uso-'));

test('saves only the two windows and the time, private to the user', () => {
  const dir = fresh();
  const out = run(dir, JSON.stringify({
    session_id: 'no-debe-guardarse',
    rate_limits: {
      five_hour: { used_percentage: 23.5, resets_at: 1798390000, extra: 'x' },
      seven_day: { used_percentage: 41, resets_at: 1798900000 },
    },
  }));
  const file = join(dir, 'agentes-uso.json');
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(out, '');
  assert.deepEqual(saved.five_hour, { used_percentage: 23.5, resets_at: 1798390000 });
  assert.deepEqual(saved.seven_day, { used_percentage: 41, resets_at: 1798900000 });
  assert.equal(typeof saved.updated_at, 'number');
  assert.deepEqual(Object.keys(saved).sort(), ['five_hour', 'seven_day', 'updated_at']);
  assert.equal(statSync(file).mode & 0o777, 0o600);
});

test('keeps the last data when the input has no rate limits or is not JSON', () => {
  const dir = fresh();
  for (const input of ['{"session_id":"a"}', 'no es json', '']) run(dir, input);
  assert.equal(existsSync(join(dir, 'agentes-uso.json')), false);
});

test('a single window is saved on its own', () => {
  const dir = fresh();
  run(dir, '{"rate_limits":{"seven_day":{"used_percentage":5,"resets_at":1}}}');
  const saved = JSON.parse(readFileSync(join(dir, 'agentes-uso.json'), 'utf8'));
  assert.equal(saved.five_hour, undefined);
  assert.equal(saved.seven_day.used_percentage, 5);
});

test('a window Claude Code stops sending keeps its last value, so a reset reads as expired', () => {
  const dir = fresh();
  run(dir, '{"rate_limits":{"five_hour":{"used_percentage":90,"resets_at":1},"seven_day":{"used_percentage":5,"resets_at":2}}}');
  run(dir, '{"rate_limits":{"seven_day":{"used_percentage":6,"resets_at":2}}}');
  const saved = JSON.parse(readFileSync(join(dir, 'agentes-uso.json'), 'utf8'));
  assert.deepEqual(saved.five_hour, { used_percentage: 90, resets_at: 1 });
  assert.equal(saved.seven_day.used_percentage, 6);
});

const seed = (dir, text) => writeFileSync(join(dir, 'agentes-uso.json'), text);
const read = dir => JSON.parse(readFileSync(join(dir, 'agentes-uso.json'), 'utf8'));
const WEEK = '{"rate_limits":{"seven_day":{"used_percentage":6,"resets_at":2}}}';

test('a broken, oversized or multi-document previous file is replaced', () => {
  for (const previous of ['{}\n{}', 'roto', '[1]', JSON.stringify({ x: 'a'.repeat(2_000_000) })]) {
    const dir = fresh();
    seed(dir, previous);
    run(dir, WEEK);
    assert.equal(read(dir).seven_day.used_percentage, 6);
  }
});

test('only numeric, complete windows are kept, from the input and from the previous file', () => {
  const dir = fresh();
  seed(dir, '{"five_hour":{"used_percentage":90,"resets_at":1,"nota":"x"},"seven_day":{"used_percentage":"5","resets_at":2}}');
  run(dir, '{"rate_limits":{"five_hour":{},"seven_day":{"used_percentage":6,"resets_at":2}}}');
  assert.deepEqual(read(dir).five_hour, { used_percentage: 90, resets_at: 1 });
  assert.equal(read(dir).seven_day.used_percentage, 6);
});

test('a destination that is not a regular file is left alone without hanging', () => {
  for (const make of [path => mkdirSync(path), path => execFileSync('mkfifo', [path])]) {
    const dir = fresh();
    make(join(dir, 'agentes-uso.json'));
    execFileSync('bash', [SCRIPT], { input: WEEK, env: { ...process.env, CLAUDE_CONFIG_DIR: dir }, timeout: 3000 });
    assert.deepEqual(readdirSync(dir), ['agentes-uso.json']);
  }
});

const limits = (used, resets) => JSON.stringify({ rate_limits: { five_hour: { used_percentage: used, resets_at: resets } } });

test('an idle session repainting older figures does not overwrite newer ones', () => {
  for (const stale of [limits(10, 200), limits(80, 100)]) {
    const dir = fresh();
    seed(dir, '{"five_hour":{"used_percentage":40,"resets_at":200},"updated_at":5}');
    run(dir, stale);
    assert.deepEqual(read(dir).five_hour, { used_percentage: 40, resets_at: 200 });
    assert.equal(read(dir).updated_at, 5);
  }
});

test('more usage or a later window does replace the saved figures', () => {
  for (const [used, resets] of [[41, 200], [2, 300]]) {
    const dir = fresh();
    seed(dir, '{"five_hour":{"used_percentage":40,"resets_at":200},"updated_at":5}');
    run(dir, limits(used, resets));
    assert.deepEqual(read(dir).five_hour, { used_percentage: used, resets_at: resets });
    assert.notEqual(read(dir).updated_at, 5);
  }
});

test('impossible figures are dropped instead of staying forever', () => {
  const soon = Math.floor(Date.now() / 1000) + 3600;
  for (const [used, resets] of [[20, soon * 1000], [250, soon], [-1, soon], [20, 0]]) {
    const dir = fresh();
    seed(dir, JSON.stringify({ five_hour: { used_percentage: used, resets_at: resets } }));
    run(dir, limits(used, resets));
    run(dir, limits(20, soon));
    assert.deepEqual(read(dir).five_hour, { used_percentage: 20, resets_at: soon });
  }
});

test('a five hour reset further than six hours away is impossible', () => {
  const far = Math.floor(Date.now() / 1000) + 3 * 86400;
  const dir = fresh();
  run(dir, JSON.stringify({ rate_limits: {
    five_hour: { used_percentage: 20, resets_at: far },
    seven_day: { used_percentage: 20, resets_at: far },
  } }));
  assert.equal(read(dir).five_hour, undefined);
  assert.equal(read(dir).seven_day.resets_at, far);
});
