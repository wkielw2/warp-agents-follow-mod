// The garden of the farmers: which actions reach it, how the window paints it and where it stands.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { parseMainTail } from '../agentes-claude/model.js'
import { CELLS, GARDEN, LIST_WIDTH, bedOf, doorOf, barnDoor, farmLayout, orchardOf, sceneOf, slotsOf, standOf, stationsOf, troughSpot, wayToBarn, wayToBed }
  from '../agentes-claude/animales.js'
import { callOf, farmWindow, idOf, nodesOf, recordsOf } from './stubs/farm.js'

const NOW = Date.parse('2026-01-15T12:00:00.000Z')

const at = () => new Date(Date.now()).toISOString()
const lines = entries => entries.map(entry => JSON.stringify(entry)).join('\n')
const prompt = () => ({ type: 'user', timestamp: at(), message: { content: 'tarea de ejemplo' } })
const toolUse = (id, name = 'Bash') => ({ type: 'tool_use', id, name, input: { command: 'CANARIO' } })
const assistant = (blocks, extra = {}) =>
  ({ type: 'assistant', timestamp: at(), message: { stop_reason: 'tool_use', content: blocks }, ...extra })
const answered = id => ({ type: 'user', timestamp: at(), message: { content: [{ type: 'tool_result', tool_use_id: id }] } })
const closed = () => ({ type: 'system', subtype: 'turn_duration', timestamp: at() })
const ids = (count, prefix = 'a') => Array.from({ length: count }, (_, index) => `${prefix}${index}`)
// One answered tool call per id.
const calls = list => list.flatMap(id => [assistant([toolUse(id)]), answered(id)])
const actionIds = (...entries) => parseMainTail(lines(entries)).actionIds

test('the actions of a turn are the ids of its tool calls, in order and with nothing of what they did', () => {
  const turn = [prompt(), assistant([toolUse('uno'), toolUse('dos')]), answered('uno'), answered('dos'), ...calls(['tres'])]

  assert.deepEqual(actionIds(...turn), ['uno', 'dos', 'tres'])
})

test('only the calls of the model itself are actions', () => {
  const ignored = [
    assistant([toolUse('lateral')], { isSidechain: true }),
    assistant([toolUse('error')], { isApiErrorMessage: true }),
    { type: 'progress', timestamp: at(), message: { content: [toolUse('progreso')] } },
    { type: 'user', timestamp: at(), message: { content: [toolUse('persona')] } },
    assistant([toolUse(7), { type: 'tool_use', name: 'Bash' }, { type: 'text', text: 'hola', id: 'texto' }]),
  ]

  assert.deepEqual(actionIds(prompt(), ...ignored, ...calls(['buena'])), ['buena'])
})

test('the actions of the turns already closed are not seen', () => {
  assert.deepEqual(actionIds(prompt(), ...calls(['vieja']), closed(), prompt(), ...calls(['nueva'])), ['nueva'])
  assert.deepEqual(actionIds(prompt(), ...calls(['vieja']), closed()), [])
})

test('a long turn keeps only its last actions', () => {
  const kept = actionIds(prompt(), ...calls(ids(205)))

  assert.deepEqual([kept.length, kept[0], kept.at(-1)], [200, 'a5', 'a204'])
})

const session = (status = 'busy', extra = {}) => ({ pid: 100, sessionId: 'sesion-demo', cwd: '/demo/proyecto-demo', status, ...extra })
const main = (entries, sessionId = 'sesion-demo') => ({ ...parseMainTail(lines(entries)), sessionId, cwd: '/demo/proyecto-demo' })
const read = (app, entries, status = 'busy') =>
  app.applyReading({ records: [], unreadable: 0, mains: [main(entries)], open: [session(status)] })

const drawn = app => nodesOf(app.farmContent())
const farmerNodes = app => drawn(app).filter(node => idOf(node).startsWith('farm-farmer-'))
const textOf = node => JSON.stringify(node, (key, value) => (typeof value === 'function' ? undefined : value))
const spotOf = app => ['left', 'top'].map(name => callOf(farmerNodes(app)[0], name)[0])
// Stage painted on each of the four plots, checking that its picture is the one of that stage.
const stagesOf = app => drawn(app).filter(node => idOf(node).startsWith('farm-plot-')).map(node => {
  const [, index, stage] = idOf(node).match(/^farm-plot-(\d)-(\d)$/)
  assert.ok(textOf(node).includes(`huerto-${stage}-`), `parcela ${index}: ${textOf(node)}`)

  return Number(stage)
})
const napOf = app => app.naps.values().next().value
// Time goes by drawing the farm, as the window does while something moves.
const advance = (t, app, ms) => {
  for (let gone = 0; gone < ms; gone += 100) {
    t.mock.timers.tick(100)
    drawn(app)
  }
}
const advanceUntil = (t, app, isThere) => {
  for (let step = 0; step < 600 && !isThere(); step++) advance(t, app, 100)
  assert.ok(isThere(), JSON.stringify(napOf(app)))
}
const farm = (t, size) => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })

  return farmWindow(size)
}
// A farmer on its plot with a turn of `count` actions.
const growing = (t, count, size) => {
  const window = farm(t, size)
  read(window.app, [prompt(), ...calls(ids(count))])
  advance(t, window.app, 300)

  return window
}

test('the plot of a farmer is painted by the actions of its session, and the other three stay bare', t => {
  const { app } = growing(t, 4)
  const seen = [stagesOf(app)]

  for (const count of [5, 15, 30]) {
    read(app, [prompt(), ...calls(ids(count))])
    drawn(app)
    seen.push(stagesOf(app))
  }

  assert.deepEqual(seen, [1, 2, 3, 4].map(stage => [stage, 0, 0, 0]))
})

test('each farmer grows its own plot', t => {
  const { app } = farm(t)
  app.applyReading({
    records: [], unreadable: 0,
    mains: [main([prompt(), ...calls(ids(30))], 'a'), main([prompt(), ...calls(ids(5, 'b'))], 'b')],
    open: [session('busy', { sessionId: 'a' }), session('busy', { sessionId: 'b', pid: 101 })],
  })
  advance(t, app, 300)

  assert.deepEqual(stagesOf(app), [4, 2, 0, 0])
})

for (const [count, doing, sheet] of [[1, 'sows', /farmer-huerto\.png/], [15, 'hoes', /farmer\.png/]]) {
  test(`a farmer whose session supervises its agents still ${doing}, frame after frame`, t => {
    const { app } = farm(t)
    app.applyReading({ records: recordsOf(1, NOW), unreadable: 0, mains: [main([prompt(), ...calls(ids(count))])], open: [session()] })
    advance(t, app, 300)

    const pictures = new Set(Array.from({ length: 6 }, () => {
      t.mock.timers.tick(140)
      const [farmer] = farmerNodes(app)

      return textOf(farmer)
    }))

    assert.match(callOf(farmerNodes(app)[0], 'tooltip')[0], /supervisando/)
    assert.ok([...pictures].every(picture => sheet.test(picture)), [...pictures][0])
    assert.ok(pictures.size > 1, `${pictures.size}`)
  })
}

test('a paused farm does not grow its crop until it is resumed', t => {
  const { app, cx } = growing(t, 5)
  app.togglePause(cx)
  const before = spotOf(app)

  read(app, [prompt(), ...calls(ids(30))])
  advance(t, app, 5000)
  const paused = [stagesOf(app), spotOf(app)]
  app.togglePause(cx)
  drawn(app)

  assert.deepEqual(paused, [[2, 0, 0, 0], before])
  assert.deepEqual(stagesOf(app), [4, 0, 0, 0])
})

test('a failed reading holds the harvest where it was, and the next good one goes on', t => {
  const { app } = growing(t, 15)
  read(app, [prompt(), ...calls(ids(15)), closed()], 'idle')
  advance(t, app, 1000)
  app.hasFailed = true
  const before = napOf(app).harvested

  advance(t, app, 10000)

  assert.ok(before > 0 && before < 2400, `${before}`)
  assert.equal(napOf(app).harvested, before)
  assert.deepEqual(stagesOf(app), [3, 0, 0, 0])
  read(app, [prompt(), ...calls(ids(15)), closed()], 'idle')
  advanceUntil(t, app, () => stagesOf(app)[0] === 0)
})

test('it harvests with the sheet of the garden, the plot empties and it carries the crop', t => {
  const { app } = growing(t, 15)
  read(app, [prompt(), ...calls(ids(15)), closed()], 'idle')
  advance(t, app, 500)
  const harvesting = textOf(farmerNodes(app)[0])

  advanceUntil(t, app, () => napOf(app).isCarrying)

  assert.match(harvesting, /farmer-huerto\.png/)
  assert.match(textOf(farmerNodes(app)[0]), /farmer-huerto\.png/)
  assert.deepEqual(stagesOf(app), [0, 0, 0, 0])
})

for (const [status, place] of [['idle', 'in bed'], ['busy', 'back on its plot']]) {
  test(`a window resized while the crop is carried leaves a ${status} farmer ${place}, with nothing grown again`, t => {
    const { app } = growing(t, 15)
    read(app, [prompt(), ...calls(ids(15)), closed()], 'idle')
    advanceUntil(t, app, () => napOf(app).isCarrying)
    advance(t, app, 500)
    read(app, [prompt(), ...calls(ids(15)), closed()], status)

    app.paneSize = { width: 1920, height: 1000 }
    drawn(app)

    const { walked, isCarrying, harvested } = napOf(app)
    assert.deepEqual([walked > 0, isCarrying, harvested], [status === 'idle', false, 0])
    assert.ok(spotOf(app).every(Number.isFinite), `${spotOf(app)}`)
    // Back at work with no action yet: seeds at most.
    advance(t, app, 300)
    assert.ok(stagesOf(app)[0] <= 1, `${stagesOf(app)}`)
  })
}

test('a session closed while its farmer harvests takes it out walking and leaves the plot bare', t => {
  const { app } = growing(t, 15)
  read(app, [prompt(), ...calls(ids(15)), closed()], 'idle')
  advance(t, app, 800)
  const harvesting = napOf(app).harvested

  app.applyReading({ records: [], unreadable: 0, mains: [], open: [] })
  advance(t, app, 200)
  const leaving = [app.phaseOf(app.presentFarmers()[0]).phase, textOf(farmerNodes(app)[0])]
  advance(t, app, 5000)
  app.applyReading({ records: [], unreadable: 0, mains: [], open: [] })

  assert.ok(harvesting > 0)
  assert.equal(leaving[0], 'saliendo')
  assert.doesNotMatch(leaving[1], /farmer-end\.png/)
  assert.equal(farmerNodes(app).length, 0)
  assert.deepEqual(stagesOf(app), [0, 0, 0, 0])
  assert.equal(app.naps.size, 0)
})

test('without a registry of sessions the crop grows the same, and the farmer leaves instead of sleeping', t => {
  const { app } = farm(t)
  const reading = entries => app.applyReading({ records: [], unreadable: 0, mains: [main(entries)] })
  reading([prompt(), ...calls(ids(15))])
  advance(t, app, 300)
  const grown = stagesOf(app)
  const done = [prompt(), ...calls(ids(15)), closed()]

  reading(done)
  advance(t, app, 9000)
  reading(done)
  advance(t, app, 6000)
  reading(done)

  assert.deepEqual(grown, [3, 0, 0, 0])
  assert.equal(farmerNodes(app).length, 0)
  assert.deepEqual(stagesOf(app), [0, 0, 0, 0])
})

// A turn that stops twice to ask: the calls before each question stay in sight until it closes.
const ASK = 'AskUserQuestion'
const firstRound = () => [prompt(), ...calls(ids(15)), assistant([toolUse('pregunta-1', ASK)])]
const secondRound = () => [...firstRound(), answered('pregunta-1'), ...calls(['b0']), assistant([toolUse('pregunta-2', ASK)])]
const thirdRound = () => [...secondRound(), answered('pregunta-2'), ...calls(['c0'])]
const harvestedAndAsleep = (t, app, entries) => {
  read(app, entries, 'waiting')
  advanceUntil(t, app, () => stagesOf(app)[0] === 0)
}
const backAtWork = (t, app, entries) => {
  read(app, entries)
  advanceUntil(t, app, () => napOf(app).walked === 0 && !napOf(app).isCarrying && napOf(app).worked > 0)
}

test('what was harvested before a question does not grow again after a second harvest of the same turn', t => {
  const { app } = growing(t, 15)
  harvestedAndAsleep(t, app, firstRound())
  backAtWork(t, app, secondRound().slice(0, -1))
  harvestedAndAsleep(t, app, secondRound())

  backAtWork(t, app, thirdRound())

  // New since the last harvest: the second question and `c0`.
  assert.deepEqual(stagesOf(app), [1, 0, 0, 0])
})

test('a window resized during the harvest does not let what was harvested grow again', t => {
  const { app } = growing(t, 15)
  read(app, firstRound(), 'waiting')
  advance(t, app, 800)
  assert.ok(napOf(app).harvested > 0)
  app.paneSize = { width: 1920, height: 1000 }
  drawn(app)

  backAtWork(t, app, [...firstRound(), answered('pregunta-1'), ...calls(['b0'])])

  assert.deepEqual(stagesOf(app), [1, 0, 0, 0])
})

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = ({ x, y, width, height }, point) => point.x > x + 1 && point.x < x + width - 1 && point.y > y + 1 && point.y < y + height - 1
// The margin of `animales.js` between the pane and the farm.
const PAGE_MARGIN = 16
const sceneFor = (width, height) => {
  const { app } = farmWindow({ width, height })

  return sceneOf(...app.farmSize())
}
// The scenes the window draws: the first one and, beside the list, the ones once its room is measured
// (the title takes some of the height).
const scenesFor = (width, height) => {
  const { app } = farmWindow({ width, height })
  const scenes = [sceneOf(...app.farmSize())]
  if (app.isAside()) {
    for (const title of [60, 120]) {
      app.farmRoom = { width: width - LIST_WIDTH - 2 * PAGE_MARGIN, height: height - title }
      scenes.push(sceneOf(...app.farmSize()))
    }
  }

  return scenes
}
const thingsOf = scene => ({
  barn: scene.barn, silo: scene.silo, pond: scene.pond, sign: scene.sign, house: scene.house,
  board: { ...scene.house, y: scene.house.y - GARDEN.above, height: GARDEN.above },
  trough: troughSpot(scene), orchard: orchardOf(scene),
  ...Object.fromEntries(stationsOf(scene).map(station => [station.item, station])),
})
const covered = scene => Object.entries(thingsOf(scene))
  .filter(([, thing]) => scene.plots.some(plot => overlaps(plot, thing))).map(([name]) => name)
const stepsOf = way => Array.from({ length: 101 }, (_, step) => way.at(step / 100))
const throughHouse = scene => [0, 1, 2, 3].flatMap(look => ['big', 'small'].flatMap(size => {
  const toBarn = wayToBarn({ scene, size, look })
  const toBed = wayToBed({ scene, size, look, from: barnDoor(scene) })
  const [door, bed] = [doorOf(scene), bedOf(scene, look)]
  // From the door in, the way is inside the house.
  const outside = toBed.length - Math.hypot(bed.x - door.x, bed.y - door.y) - 2
  const before = stepsOf(toBed).filter((_, step) => toBed.length * step / 100 < outside)

  return [...stepsOf(toBarn), ...before].some(point => inside(scene.house, point)) ? [`${size}/${look}`] : []
}))

const COMMON = [[1000, 800], [1100, 700], [1280, 720], [1366, 768], [1440, 900], [1470, 841], [1920, 1080], [3440, 1440]]

const everyScene = () => COMMON.flatMap(([width, height]) =>
  scenesFor(width, height).map(scene => [`${width}x${height} (${scene.width}x${scene.height})`, scene]))

test('in windows of usual sizes the four plots stand free and inside the scene, each farmer on its own', () => {
  for (const [where, scene] of everyScene()) {
    const { plots } = scene

    assert.deepEqual(covered(scene), [], where)
    assert.ok(plots.every(plot => plot.x >= 0 && plot.y >= 0 && plot.x + plot.width <= scene.width && plot.y + plot.height <= scene.height), where)
    assert.ok(plots.every((plot, index) => plots.slice(index + 1).every(other => !overlaps(plot, other))), where)
    assert.ok(plots.every((plot, look) => {
      const { x, y } = standOf(scene, look)

      return x > plot.x && x < plot.x + plot.width && y >= plot.y && y <= plot.y + plot.height
    }), where)
  }
})

test('in windows of usual sizes neither the way to the barn nor on to bed crosses the house', () => {
  for (const [where, scene] of everyScene()) {
    assert.deepEqual(throughHouse(scene), [], where)
    for (const look of [0, 1, 2, 3]) {
      const { x, y } = wayToBarn({ scene, size: 'small', look }).at(1)
      assert.deepEqual({ x: Math.round(x), y: Math.round(y) }, barnDoor(scene))
    }
  }
})

test('in a small window the garden does not cover the trough, the board or the house', () => {
  const found = [[640, 480], [460, 400]].map(([width, height]) => [`${width}x${height}`, covered(sceneFor(width, height))])

  assert.deepEqual(found, [['640x480', []], ['460x400', []]])
})

test('in a low window the way to the barn does not cross the house', () => {
  assert.deepEqual(throughHouse(sceneFor(460, 400)), [])
})

const overlapping = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// Sizes where the two by two garden used to stand on the hay, the flowers or the trough.
test('where two by two does not fit, the garden takes another shape before covering anything', () => {
  for (const [width, height] of [[480, 530], [520, 330], [880, 620], [960, 410], [960, 700], [840, 860]]) {
    const scene = sceneOf(width, 841, height)
    const things = [scene.barn, scene.silo, scene.pond, scene.sign, scene.house, troughSpot(scene), ...stationsOf(scene)]

    assert.ok(!scene.plots.some(plot => things.some(thing => overlapping(plot, thing))), `${width}x${height}`)
  }
})

test('the garden takes no resting place away, and its ones are given out last', () => {
  for (const [width, height] of [[900, 760], [980, 760], [1140, 840]]) {
    const { size, slots, scene } = farmLayout(10, { tierra: 7, agua: 3 }, width, 841, height - 200)
    const onGarden = slots.tierra.map(place => overlapping({ ...place, ...CELLS[size] }, scene.garden))

    assert.equal(size, 'big', `${width}x${height}`)
    assert.ok(onGarden.indexOf(true) === -1 || onGarden.slice(onGarden.indexOf(true)).every(Boolean), `${width}x${height}`)
  }
})

test('who takes over the look of a leaving farmer finds its own plot, not the one of who goes', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  const mains = [1, 2, 3, 4].map(number => ({
    ...parseMainTail(lines([prompt(), ...calls(ids(30, `s${number}-`))])), sessionId: `s${number}`, cwd: '/demo/proyecto-demo',
  }))
  const open = mains.map((one, index) => session('busy', { sessionId: one.sessionId, pid: 100 + index }))
  app.applyReading({ records: [], unreadable: 0, mains, open })
  advance(t, app, 500)
  assert.deepEqual(stagesOf(app), [4, 4, 4, 4])

  // The fourth closes and a fifth opens in the same reading, with nothing done yet.
  const fifth = { ...parseMainTail(lines([prompt()])), sessionId: 's5', cwd: '/demo/proyecto-demo' }
  app.applyReading({ records: [], unreadable: 0, mains: [...mains.slice(0, 3), fifth],
    open: [...open.slice(0, 3), session('busy', { sessionId: 's5', pid: 200 })] })
  advance(t, app, 200)

  assert.equal(stagesOf(app).filter(stage => stage === 4).length, 3)
})

test('the places only the small animals have also leave the garden for last', () => {
  const scene = sceneOf(900, 841, 560)
  const onGarden = slotsOf(scene, 'small').map(place => overlapping({ ...place, ...CELLS.small }, scene.garden))
  const kept = slotsOf(scene, 'big').length
  const added = onGarden.slice(kept)

  // Big places on the garden and both kinds after them are there, so the order says something.
  assert.ok(onGarden.slice(0, kept).includes(true) && added.includes(true) && added.includes(false), `${onGarden}`)
  assert.deepEqual(added, [...added].sort((a, b) => a - b))
})

for (const [shape, width, columns, rows] of [['one row', 460, 4, 1], ['one column', 640, 1, 4]]) {
  test(`a garden in ${shape} has its four plots alike, apart and inside it`, () => {
    const scene = sceneOf(width, 841, 300)
    const { garden, plots } = scene
    const distinct = name => new Set(plots.map(plot => plot[name])).size

    assert.deepEqual([distinct('x'), distinct('y'), distinct('width'), distinct('height')], [columns, rows, 1, 1])
    assert.ok(plots.every((plot, index) => plots.slice(index + 1).every(other => !overlapping(plot, other))))
    assert.ok(plots.every(plot => plot.x >= garden.x && plot.y >= garden.y
      && plot.x + plot.width <= garden.x + garden.width && plot.y + plot.height <= garden.y + garden.height))
    assert.ok(garden.x >= 0 && garden.y >= 0 && garden.x + garden.width <= scene.width && garden.y + garden.height <= scene.height)
    assert.deepEqual(covered(scene), [])
  })
}

test('the plot shared during a relay shows the crop of who stays, not the one of who goes', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  const mainOf = (number, actions) => ({
    ...parseMainTail(lines([prompt(), ...calls(ids(actions, `s${number}-`))])), sessionId: `s${number}`, cwd: '/demo/proyecto-demo',
  })
  const mains = [1, 2, 3, 4].map(number => mainOf(number, 30))
  const open = [1, 2, 3, 4, 5].map(number => session('busy', { sessionId: `s${number}`, pid: 100 + number }))
  app.applyReading({ records: [], unreadable: 0, mains, open: open.slice(0, 4) })
  advance(t, app, 500)

  app.applyReading({ records: [], unreadable: 0, mains: [...mains.slice(0, 3), mainOf(5, 5)],
    open: [...open.slice(0, 3), open[4]] })
  advance(t, app, 200)

  assert.deepEqual(stagesOf(app), [4, 4, 4, 2])
})
