import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import test from 'node:test'

// Herdr aborts a render that takes about 50 ms («interrupted»). Without its JIT, node is the
// closest stand-in for the engine of the mods.
const RENDER_BUDGET_MS = 40
// A busy machine only ever adds time: the fastest of a few runs is what the code costs.
const RUNS = 5
const fastestOf = measure => Math.min(...Array.from({ length: RUNS }, measure))
const MODULE = new URL('../agentes-claude/animales.js', import.meta.url).href

const firstLayoutMs = (width, height) => fastestOf(() => Number(execFileSync(process.execPath, [
  '--jitless', '--no-warnings', '--input-type=module', '-e',
  `const { farmLayout } = await import(${JSON.stringify(MODULE)})
   const start = performance.now()
   farmLayout(10, { tierra: 7, agua: 3 }, ${width}, ${height}, ${height} - 200)
   process.stdout.write(String(performance.now() - start))`,
], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })))

for (const [width, height] of [[1062, 841], [1512, 1050], [2152, 1400], [3032, 2160]]) {
  test(`the first layout of a ${width}x${height} farm fits in the budget of one render`, () => {
    const ms = firstLayoutMs(width, height)

    assert.ok(ms < RENDER_BUDGET_MS, `${Math.round(ms)} ms`)
  })
}

test('the routes of several dogs fit in the budget of one render with the layout', () => {
  const ms = fastestOf(() => Number(execFileSync(process.execPath, [
    '--jitless', '--no-warnings', '--input-type=module', '-e',
    `const { farmLayout, workMotion, holesOf } = await import(${JSON.stringify(MODULE)})
     const start = performance.now()
     const { scene, size } = farmLayout(10, { tierra: 7, agua: 3 }, 3032, 2160, 1960)
     for (let number = 1; number <= 5; number += 1) {
       workMotion({ scene, size, animalId: 'dog', time: 1e12, number, lane: 0 })
       holesOf({ scene, size, number, time: 1e12 })
     }
     process.stdout.write(String(performance.now() - start))`,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })))

  assert.ok(ms < RENDER_BUDGET_MS, `${Math.round(ms)} ms`)
})

test('the ways of four farmers fit in the budget of one render with the layout and the dogs', () => {
  const ms = fastestOf(() => Number(execFileSync(process.execPath, [
    '--jitless', '--no-warnings', '--input-type=module', '-e',
    `const { barnDoor, farmLayout, wayToBarn, wayToBed, workMotion } = await import(${JSON.stringify(MODULE)})
     const start = performance.now()
     const { scene, size } = farmLayout(10, { tierra: 7, agua: 3 }, 1470, 841, 700)
     for (let look = 0; look < 4; look += 1) {
       wayToBarn({ scene, size, look })
       wayToBed({ scene, size, look, from: barnDoor(scene) })
     }
     workMotion({ scene, size, animalId: 'dog', time: 1e12, number: 1, lane: 0 })
     process.stdout.write(String(performance.now() - start))`,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })))

  assert.ok(ms < RENDER_BUDGET_MS, `${Math.round(ms)} ms`)
})
