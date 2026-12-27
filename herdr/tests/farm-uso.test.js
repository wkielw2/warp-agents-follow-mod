import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createReader } from '../agentes-claude/reader.js'
import {
  USAGE_FILE_LIMIT, astroShare, fallenApples, isUsageHigh, parseUsage, troughLevel, usageLine, usageOf, usageTooltip,
} from '../agentes-claude/model.js'
import {
  CELLS, FRONT_FENCE, JOB_IDS, applePlaces, astroSpot, gateOf, habitatOf, orchardOf, sceneOf, slotsOf, stationsOf,
  troughSpot, workMotion,
} from '../agentes-claude/animales.js'
import { farmWindow } from './stubs/farm.js'

// Local times, so the expected clock does not depend on the time zone of the machine.
const at = (day, hour, minute = 0) => new Date(2026, 0, day, hour, minute).getTime()
const seconds = ms => Math.floor(ms / 1000)
// Thursday.
const NOW = at(15, 12)
const window_ = (used, resetMs) => ({ used_percentage: used, resets_at: seconds(resetMs) })
const file = (fiveHour, sevenDay, updated = NOW) =>
  JSON.stringify({ ...(fiveHour && { five_hour: fiveHour }), ...(sevenDay && { seven_day: sevenDay }), updated_at: seconds(updated) })
const snapshot = (profile, ...args) => ({ profile, data: parseUsage(file(...args)) })

test('a usage file keeps both windows in milliseconds', () => {
  const data = parseUsage(file(window_(23.5, at(15, 14)), window_(41, at(19, 9))))

  assert.deepEqual(data, {
    five_hour: { used: 23.5, resetsAt: at(15, 14) },
    seven_day: { used: 41, resetsAt: at(19, 9) },
    updatedAt: NOW,
  })
})

test('a window out of range or of the wrong type is dropped on its own', () => {
  const good = window_(5, at(19, 9))
  const bad = [
    { used_percentage: 101, resets_at: seconds(NOW) },
    { used_percentage: -1, resets_at: seconds(NOW) },
    { used_percentage: '50', resets_at: seconds(NOW) },
    { used_percentage: null, resets_at: seconds(NOW) },
    { used_percentage: 50, resets_at: null },
    // Milliseconds where seconds are expected.
    { used_percentage: 50, resets_at: NOW },
  ]

  for (const five of bad) {
    const data = parseUsage(file(five, good))

    assert.equal(data.five_hour, undefined, JSON.stringify(five))
    assert.equal(data.seven_day.used, 5)
  }
})

test('broken JSON, no window at all or an oversized file is no data', () => {
  const huge = `${file(window_(1, NOW))}${' '.repeat(USAGE_FILE_LIMIT)}`

  for (const text of ['{"five_hour":', 'null', '[1]', '{"updated_at":1}', '', huge]) assert.equal(parseUsage(text), null)
})

test('each window takes the profile with the highest usage', () => {
  const usage = usageOf([
    snapshot('.claude', window_(70, at(15, 14)), window_(10, at(19, 9))),
    snapshot('.claude-meso', window_(20, at(15, 16)), window_(60, at(20, 9)), at(15, 11)),
  ], NOW)

  assert.equal(usage.five_hour.used, 70)
  assert.equal(usage.five_hour.resetsAt, at(15, 14))
  assert.equal(usage.seven_day.used, 60)
  assert.equal(usage.seven_day.updatedAt, at(15, 11))
  assert.deepEqual(usage.seven_day.profiles.map(one => [one.profile, one.used]), [['.claude', 10], ['.claude-meso', 60]])
})

test('a window whose reset has passed counts as nothing spent', () => {
  const usage = usageOf([
    snapshot('.claude', window_(90, at(15, 11)), undefined),
    snapshot('.claude-meso', window_(5, at(15, 13)), undefined),
  ], NOW)
  const expired = usageOf([snapshot('.claude', window_(90, at(15, 11)), undefined)], NOW)

  assert.equal(usage.five_hour.used, 5)
  assert.equal(expired.five_hour.used, 0)
  assert.equal(expired.five_hour.resetsAt, null)
  assert.equal(expired.seven_day, null)
})

test('with no window in any profile there is no usage', () => {
  assert.equal(usageOf([], NOW), null)
  assert.equal(usageOf([{ profile: '.claude', data: null }], NOW), null)
})

test('one apple of ten falls for each tenth spent', () => {
  assert.deepEqual([0, 9.9, 10, 41, 99.9, 100].map(fallenApples), [0, 0, 1, 4, 9, 10])
})

test('the trough goes from four to zero as the five hours are spent', () => {
  assert.deepEqual([0, 24, 25, 50, 75, 80, 99, 100].map(troughLevel), [4, 4, 3, 2, 1, 1, 1, 0])
})

test('the sun is as far across as the five hours have gone', () => {
  assert.equal(astroShare({ resetsAt: NOW + 2.5 * 3600000 }, NOW), 0.5)
  assert.equal(astroShare({ resetsAt: NOW + 10 * 3600000 }, NOW), 0)
  assert.equal(astroShare({ resetsAt: null }, NOW), 0)
  assert.equal(astroShare(null, NOW), null)
})

test('the line of the list has both percentages and when each resets', () => {
  const usage = usageOf([snapshot('.claude', window_(42, at(15, 14, 30)), window_(63.25, at(19, 9)))], NOW)

  assert.equal(usageLine(usage, NOW), 'Uso: 5 h 42 % (hasta 14:30) · semana 63,25 % (hasta lun 09:00)')
  assert.equal(isUsageHigh(usage), false)
})

test('from eighty per cent on the line warns, in words', () => {
  const usage = usageOf([snapshot('.claude', window_(80, at(15, 14)), undefined)], NOW)

  assert.equal(isUsageHigh(usage), true)
  assert.equal(usageLine(usage, NOW), '⚠ Uso alto: 5 h 80 % (hasta 14:00) · semana sin datos')
})

test('the line says when there is no data or the window is new', () => {
  const expired = usageOf([snapshot('.claude', window_(90, at(15, 11)), undefined)], NOW)

  assert.equal(usageLine(null, NOW), 'Uso: sin datos')
  assert.equal(usageLine(expired, NOW), 'Uso: 5 h 0 % (ventana nueva) · semana sin datos')
})

test('the short line keeps the figures and the warning, and leaves the times to the tooltip', () => {
  const usage = usageOf([snapshot('.claude', window_(85, at(15, 14)), window_(100, at(19, 9)))], NOW)

  assert.equal(usageLine(usage, NOW, { isShort: true }), '⚠ Uso alto: 5 h 85 % · semana 100 %')
  assert.equal(usageLine(null, NOW, { isShort: true }), 'Uso: sin datos')
})

test('a pane narrower than the list gets the short line, one as wide gets the times', () => {
  const lineAt = width => {
    const { app } = farmWindow({ width, height: 841 })
    app.applyUsage([snapshot('.claude', window_(42, Date.now() + 3600000), undefined)])

    return app.usageRow(width).kids.join('')
  }

  assert.ok(!lineAt(320).includes('hasta'), lineAt(320))
  assert.ok(lineAt(380).includes('hasta'), lineAt(380))
})

test('the tooltip of a window has the exact figure, the reset, the last data and each profile', () => {
  const usage = usageOf([
    snapshot('.claude', undefined, window_(12.34, at(19, 9)), at(14, 18, 5)),
    snapshot('.claude-meso', undefined, window_(63, at(19, 10)), at(15, 11, 40)),
  ], NOW)

  assert.equal(usageTooltip('seven_day', usage.seven_day, NOW), [
    'Semana: 63 % gastado', 'Se reinicia: lun 10:00', 'Último dato: 11:40',
    '.claude: 12,34 % · se reinicia lun 09:00 · dato de mié 18:05',
    '.claude-meso: 63 % · se reinicia lun 10:00 · dato de 11:40',
  ].join('\n'))
})

const usageReader = files => {
  const calls = []
  const state = { isDenied: false, isOutsideGrant: false }
  const reader = createReader({
    exec: async (command, args) => {
      calls.push([command, ...args])

      return state.isDenied ? { code: 1, stdout: '' } : { code: 0, stdout: files.get(args.at(-1)).slice(0, Number(args[1])) }
    },
    exists: path => {
      if (state.isOutsideGrant) throw new TypeError('outside every granted read root')

      return Promise.resolve(files.has(path))
    },
    readdir: async () => [],
    home: '/home/demo',
  })

  return { reader, calls, state }
}
const ROOTS = ['/home/demo/.claude/projects', '/home/demo/.claude-meso/projects']
const PATH = '/home/demo/.claude-meso/agentes-uso.json'

test('the usage of each profile is read beside its projects, with a size limit', async () => {
  const files = new Map([[PATH, file(window_(7, at(15, 14)), undefined)]])
  const { reader, calls } = usageReader(files)

  const found = await reader.readUsage(ROOTS)

  assert.deepEqual(found.map(one => [one.profile, one.data.five_hour.used]), [['.claude-meso', 7]])
  assert.deepEqual(calls, [['/usr/bin/head', '-c', String(USAGE_FILE_LIMIT + 1), PATH]])
})

test('a failed read keeps the last data; a file that is gone or broken is no data', async () => {
  const files = new Map([[PATH, file(window_(7, at(15, 14)), undefined)]])
  const { reader, state } = usageReader(files)
  await reader.readUsage(ROOTS)
  state.isDenied = true

  const kept = await reader.readUsage(ROOTS)
  state.isDenied = false
  files.set(PATH, 'no es json')
  const broken = await reader.readUsage(ROOTS)
  files.delete(PATH)
  const gone = await reader.readUsage(ROOTS)

  assert.equal(kept[0].data.five_hour.used, 7)
  assert.deepEqual(broken, [])
  assert.deepEqual(gone, [])
})

const overlapping = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
// Sizes of the farm window, wide and narrow.
const SCENES = [[360, 800], [640, 700], [868, 600], [1062, 841], [1512, 1050], [2152, 1400], [3032, 2160], [430, 420]]
  .map(([width, height]) => sceneOf(width, height))
  // Beside the list the farm takes all the height there is.
  .concat([[700, 600, 400], [1090, 841, 641], [1760, 1050, 850], [2650, 1440, 1240]]
    .map(size => sceneOf(...size)))
const labelOf = scene => `${scene.width}x${scene.height}`

test('the trough stands in the scene and covers no object', () => {
  for (const scene of SCENES) {
    const trough = troughSpot(scene)
    const things = [scene.barn, scene.silo, orchardOf(scene), scene.pond, scene.sign, gateOf(scene), ...stationsOf(scene)]

    assert.ok(trough.width >= 48 && trough.height >= 28, labelOf(scene))
    assert.ok(things.every(thing => !overlapping(thing, trough)), labelOf(scene))
    assert.ok(trough.x >= 0 && trough.y >= 0 && trough.y + trough.height <= scene.height - FRONT_FENCE, labelOf(scene))
  }
})

test('nobody rests on the trough, and no working route crosses its ground', () => {
  for (const scene of SCENES) {
    const trough = troughSpot(scene)
    const water = { y: trough.y + trough.height * 0.6, height: trough.height * 0.35, x: trough.x, width: trough.width }
    for (const size of ['big', 'small']) {
      const cell = CELLS[size]
      for (const slot of slotsOf(scene, size)) {
        assert.ok(!overlapping({ ...slot, width: cell.width, height: cell.height }, trough), labelOf(scene))
      }
      for (const animalId of JOB_IDS.filter(id => id !== 'dog' && habitatOf(id) !== 'agua')) {
        for (const lane of [0, 1]) {
          for (let time = 0; time < 60000; time += 250) {
            const spot = workMotion({ scene, size, animalId, time, number: 1, lane })
            const x = spot.x + cell.width / 2
            const isOn = x > water.x && x < water.x + water.width && spot.ground > water.y && spot.ground < water.y + water.height
            assert.ok(!isOn, `${labelOf(scene)} ${size} ${animalId}`)
          }
        }
      }
    }
  }
})

test('the apples hang from the tree and the fallen ones lie under it, the first index first', () => {
  const tree = { x: 100, y: 50, width: 160, height: 200 }

  const none = applePlaces(tree, 0)
  const some = applePlaces(tree, 3)

  assert.equal(none.length, 10)
  assert.equal(none[0].width, 24)
  assert.ok(none.every(apple => apple.y + apple.height < tree.y + tree.height * 0.7))
  assert.deepEqual(some.map(apple => apple.isFallen), [true, true, true, false, false, false, false, false, false, false])
  assert.ok(some.slice(0, 3).every(apple => apple.y + apple.height > tree.y + tree.height * 0.9))
  assert.deepEqual(some.slice(3), none.slice(3))
})

test('the sun crosses the sky between the silo and the tree', () => {
  for (const scene of SCENES.filter(one => one.width >= 560)) {
    const first = astroSpot(scene, 0)
    const last = astroSpot(scene, 1)

    assert.ok(first.x >= scene.silo.x + scene.silo.width && last.x + last.width <= scene.tree.x, labelOf(scene))
    assert.ok(first.x < astroSpot(scene, 0.5).x && astroSpot(scene, 0.5).x < last.x)
    assert.deepEqual(astroSpot(scene, null), scene.astro)
  }
})

// Herdr only lets `fs/promises` look inside the home folder.
test('a profile outside what Herdr lets look at is still read', async () => {
  const { reader, state } = usageReader(new Map([[PATH, file(window_(7, at(15, 14)), undefined)]]))
  state.isOutsideGrant = true

  const found = await reader.readUsage([ROOTS[1]])

  assert.equal(found[0].data.five_hour.used, 7)
})

test('a digging dog does not stand over the front of the trough', () => {
  for (const scene of SCENES) {
    const trough = troughSpot(scene)
    const bottom = trough.y + trough.height
    for (let number = 1; number <= 3; number += 1) {
      for (let time = 0; time < 200000; time += 500) {
        const spot = workMotion({ scene, size: 'big', animalId: 'dog', time, number, lane: 0 })
        const x = spot.x + CELLS.big.width / 2
        const isOver = x > trough.x && x < trough.x + trough.width && spot.ground > bottom - 4 && spot.ground < bottom + trough.height * 0.5

        assert.ok(!isOver, `${labelOf(scene)} dog ${number}`)
      }
    }
  }
})
