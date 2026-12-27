import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { habitatOf } from '../agentes-claude/animales.js';

const CELL = 148;
const FRAME = 144;
const MARGIN = 2;
// Clear rows under the lowest paw, as the job pictures already leave.
const BASELINE = 4;

// Each row of an 8 bit RGBA PNG, as [r, g, b, a] pixels.
const pixelsOf = path => {
  const data = readFileSync(path);
  let width, height;
  const chunks = [];
  for (let at = 8; at < data.length; at += 12 + data.readUInt32BE(at)) {
    const kind = data.toString('latin1', at + 4, at + 8);
    const body = data.subarray(at + 8, at + 8 + data.readUInt32BE(at));
    if (kind === 'IHDR') [width, height] = [body.readUInt32BE(0), body.readUInt32BE(4)];
    if (kind === 'IDAT') chunks.push(body);
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 4;
  const rows = [];
  let previous = Buffer.alloc(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i += 1) {
      const a = i >= 4 ? line[i - 4] : 0;
      const b = previous[i];
      const c = i >= 4 ? previous[i - 4] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c)
        ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      line[i] += [0, a, b, (a + b) >> 1, paeth][filter];
    }
    previous = line;
    rows.push(Array.from({ length: width }, (_, x) => line.subarray(x * 4, x * 4 + 4)));
  }
  return rows;
};

const alphaOf = path => pixelsOf(path).map(row => row.map(pixel => pixel[3]));

const gapOf = (rows, column, row) => {
  const [left, top] = [column * CELL + MARGIN, row * CELL + MARGIN];
  for (let y = FRAME - 1; y >= 0; y -= 1) {
    if (rows[top + y].slice(left, left + FRAME).some(alpha => alpha > 128)) return FRAME - 1 - y;
  }
  return FRAME;
};

const LAND = ['pig', 'dog', 'horse', 'monkey', 'peacock', 'squirrel', 'rabbit', 'chick', 'chickb', 'farmer', 'farmerb', 'farmerc'];

test('land animals keep a paw on the ground in every walking and working frame', () => {
  for (const animal of LAND) {
    assert.equal(habitatOf(animal), 'tierra', animal);
    const rows = alphaOf(new URL(`../agentes-claude/animales3d/${animal}.png`, import.meta.url));
    const gaps = [0, 1, 2, 3].flatMap(row => Array.from({ length: 12 }, (_, column) => gapOf(rows, column, row)));
    assert.ok(Math.max(...gaps) <= BASELINE, `${animal} floats ${Math.max(...gaps)} px`);
  }
});

test('only the rabbit hops along: the other land animals walk', () => {
  const source = readFileSync(new URL('../agentes-claude/animales.js', import.meta.url), 'utf8');
  const hoppers = [...source.matchAll(/\['(\w+)', \{[^\n]*hop: true/g)].map(found => found[1]);
  assert.deepEqual(hoppers, ['rabbit']);
});

// The hoe and its clods may reach below the boots on screen, which would hide a farmer that floats:
// its own lowest point is read from the blue of its trousers.
const lowestTrouser = (data, column, row) => {
  const [left, top] = [column * CELL + MARGIN, row * CELL + MARGIN];
  for (let y = FRAME - 1; y >= 0; y -= 1) {
    const isBlue = ([r, , b, a]) => a > 128 && b - r > 40;
    if (data[top + y].slice(left, left + FRAME).some(isBlue)) return FRAME - 1 - y;
  }
  return FRAME;
};

test('a farmer does not leave the ground to hoe', () => {
  for (const animal of ['farmer', 'farmerb', 'farmerc']) {
    const rows = pixelsOf(new URL(`../agentes-claude/animales3d/${animal}.png`, import.meta.url));
    for (const row of [0, 1]) {
      const standing = Math.max(...Array.from({ length: 12 }, (_, column) => lowestTrouser(rows, column, row)));
      const hoeing = Array.from({ length: 12 }, (_, column) => lowestTrouser(rows, column, row + 2));
      assert.ok(Math.max(...hoeing) <= standing + BASELINE,
        `${animal} rises ${Math.max(...hoeing) - standing} px over its walk`);
    }
  }
});
