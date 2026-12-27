import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

import { callOf, farmWindow, idOf, nodesOf, recordsOf } from './stubs/farm.js'
import { CELLS, sceneOf, workMotion } from '../agentes-claude/animales.js'

const read = (app, records) => app.applyReading({ records, unreadable: 0 })
const drawn = app => nodesOf(app.farmContent())
const cellsOf = nodes => nodes.filter(node => /^farm-sesion-demo/.test(idOf(node)))
const transitionsOf = node => node.calls.filter(call => call[0] === 'transition').map(call => call[1][0])

test('the box, the label and the bubble of a worker glide; its picture does not', () => {
  const { app } = farmWindow()
  read(app, recordsOf(10))

  const nodes = drawn(app)

  for (const kind of [/^farm-sesion-demo/, /^farm-label-/, /^farm-bubble-/]) {
    const boxes = nodes.filter(node => kind.test(idOf(node)))
    assert.ok(boxes.length > 0, `${kind}`)
    assert.ok(boxes.every(node => transitionsOf(node).join() === 'left,top'), `${kind}`)
  }
  assert.ok(nodes.filter(node => /^farm-image-/.test(idOf(node))).every(node => transitionsOf(node).length === 0))
})

test('a box that changes of life shows up at its new place instead of sliding there', () => {
  const { app } = farmWindow()
  read(app, recordsOf(1))
  const [first] = cellsOf(drawn(app)).map(idOf)
  const [again] = cellsOf(drawn(app)).map(idOf)

  read(app, recordsOf(1, Date.now(), { pendingTool: false, lastTs: Date.now() - 600000 }))
  const [asleep] = cellsOf(drawn(app)).map(idOf)

  assert.equal(again, first)
  assert.notEqual(asleep, first)
})

test('a render that Herdr cuts leaves the animation running', () => {
  const { app } = farmWindow()
  read(app, recordsOf(10))
  app.farmContent()
  app.placeOf = () => { throw new Error('interrupted') }

  assert.throws(() => app.farmContent())

  assert.equal(app.hasMotion, true)
})

test('with no farm on screen nothing is animated', () => {
  const { app } = farmWindow()
  read(app, recordsOf(3))
  app.farmContent()
  app.paneSize = { width: 1470, height: 100 }

  app.farmContent()

  assert.equal(app.hasMotion, false)
})

// A cut runs no `finally`, so the guard has to be free before the costly part starts.
test('a reading that is cut while being applied does not stop the next ones', async () => {
  const { app, cx, spawned } = farmWindow()
  app.read = async () => ({ records: recordsOf(1), unreadable: 0 })
  let wasReading = null
  app.applyReading = () => { wasReading = app.isReading }

  app.refresh(cx)
  await spawned.at(-1)

  assert.equal(wasReading, false)
})

test('a closed window forgets its farm', () => {
  const { app, cx, views } = farmWindow()
  read(app, recordsOf(1))
  const [farmView] = views
  assert.ok(nodesOf(farmView.render()).length > 1)

  app.close(cx)

  assert.equal(nodesOf(farmView.render()).length, 1)
})

test('each animal with a token count has the product of its level beside it', () => {
  const { app } = farmWindow()
  const [low, middle, high, unknown] = recordsOf(4)
  read(app, [{ ...low, tokens: 10000 }, { ...middle, tokens: 80000 }, { ...high, tokens: 160000 }, { ...unknown, tokens: undefined }])

  const ids = drawn(app).map(idOf)

  assert.deepEqual(ids.filter(id => id.startsWith('farm-product-')).map(id => id.split('-').slice(2).join('-')).sort(),
    ['sesion-demo/a0-1', 'sesion-demo/a1-2', 'sesion-demo/a2-3'])
  assert.deepEqual(ids.filter(id => id.startsWith('farm-high-')), ['farm-high-sesion-demo/a2'])
})

const picturesOf = nodes => nodes.filter(node => node.tag === 'image').map(node => node.args[0].split('/').at(-1))

test('the product of an animal is the picture of its job, and the painter paints its canvas', () => {
  const { app } = farmWindow()
  const records = recordsOf(7, Date.now(), { tokens: 80000 })
  read(app, [records[1], records[6]])

  const pictures = picturesOf(drawn(app))

  assert.ok(pictures.includes('miel-2-dia.png'))
  assert.ok(pictures.includes('lienzo-2-dia.png'))
  assert.ok(pictures.includes('silo-0-dia.png'))
})

test('a product stays put while its animal walks, and says whose it is', () => {
  const { app } = farmWindow()
  read(app, recordsOf(2, Date.now(), { tokens: 80000 }).slice(1))
  const pileAt = time => {
    app.farmTime = () => time
    const nodes = drawn(app)
    const pile = nodes.find(node => idOf(node).startsWith('farm-product-'))
    const cell = cellsOf(nodes)[0]

    return { pile: [callOf(pile, 'left')[0], callOf(pile, 'top')[0]], cell: callOf(cell, 'left')[0], text: callOf(pile, 'tooltip')[0] }
  }
  const now = Date.now()

  const seen = Array.from({ length: 10 }, (_, step) => pileAt(now + step * 1000))
  const [first] = seen

  assert.ok(new Set(seen.map(one => one.cell)).size > 1)
  assert.ok(seen.every(one => one.pile.join() === first.pile.join()))
  assert.match(first.text, /abeja.*80\.000/)
  assert.ok(nodesOf(cellsOf(drawn(app))[0]).every(node => !idOf(node).startsWith('farm-product-')))
})

const boxAt = node => ['left', 'top', 'w', 'h'].map(name => callOf(node, name)?.[0])
const productsOf = nodes => nodes.filter(node => idOf(node).startsWith('farm-product-'))

test('a painter keeps its painting in the same place, working, idle or done', () => {
  const { app } = farmWindow()
  const painter = extra => recordsOf(7, Date.now(), { tokens: 80000, ...extra }).slice(6)
  const seenWith = extra => {
    read(app, painter(extra))

    return productsOf(drawn(app)).map(boxAt)
  }

  const working = seenWith({})
  const idle = seenWith({ pendingTool: false, lastTs: Date.now() - 600000 })
  const done = seenWith({ finished: true })

  assert.equal(working.length, 1)
  assert.deepEqual(idle, working)
  assert.deepEqual(done, working)
})

test('the painting of a second painter stands on an easel of its own', () => {
  const { app } = farmWindow()
  const [painter] = recordsOf(7, Date.now(), { tokens: 80000 }).slice(6)
  read(app, [painter, { ...painter, id: 'otro' }])

  const nodes = drawn(app)

  const piles = productsOf(nodes).filter(node => node.tag === 'div')
  assert.equal(piles.length, 1)
  assert.deepEqual(picturesOf(nodesOf(piles[0])), ['caballete-dia.png', 'lienzo-2-dia.png'])
})

test('an owl frozen in mid flight comes down to the ground', () => {
  const { app } = farmWindow()
  read(app, recordsOf(3).slice(2))
  const scene = sceneOf(...app.farmSize())
  const flightAt = time => workMotion({ scene, size: 'big', animalId: 'owl', time, number: 1, lane: 0 })
  const lift = spot => spot.ground - spot.y - CELLS.big.headroom - CELLS.big.image
  const now = Date.now()
  const time = Array.from({ length: 2000 }, (_, step) => now + step * 100).find(at => lift(flightAt(at)) > 20)
  app.farmTime = () => time
  app.farmContent()

  app.isPaused = true
  const [cell] = cellsOf(drawn(app))

  assert.ok(Math.abs(callOf(cell, 'top')[0] + CELLS.big.headroom + CELLS.big.image - flightAt(time).ground) < 0.5)
})

test('the silo tells the context of the agents on the farm, and that it is not spend', () => {
  const { app } = farmWindow()
  read(app, recordsOf(3))

  const silo = drawn(app).find(node => idOf(node) === 'farm-silo')

  assert.match(callOf(silo, 'tooltip')[0], /90\.000/)
  assert.match(callOf(silo, 'tooltip')[0], /contexto/i)
  assert.match(callOf(silo, 'tooltip')[0], /no es gasto/i)
})

test('a searching dog leaves holes on the ground', () => {
  const { app } = farmWindow()
  read(app, recordsOf(10))

  const holes = drawn(app).filter(node => node.tag === 'image' && /agujero/.test(node.args[0]))

  assert.ok(holes.length > 0 && holes.length <= 12, `${holes.length}`)
  assert.ok(holes.every(hole => /agujero(-izq)?-dia/.test(hole.args[0])))
})

// Herdr cuts a render at about 50 ms: node without its JIT is the closest stand-in.
const RENDER_BUDGET_MS = 40

test('reading and drawing a farm of twenty agents fit in the budget of a render', () => {
  const stub = new URL('./stubs/farm.js', import.meta.url).href
  // The fastest of a few runs: a busy machine only ever adds time.
  const runs = Array.from({ length: 5 }, () => JSON.parse(execFileSync(process.execPath, [
    '--jitless', '--no-warnings', '--input-type=module', '-e',
    `const { farmWindow, recordsOf } = await import(${JSON.stringify(stub)})
     const { app } = farmWindow({ width: 1512, height: 1050 })
     const records = recordsOf(20)
     app.applyUsage([{ profile: '.claude', data: { five_hour: { used: 60, resetsAt: Date.now() + 9e6 },
       seven_day: { used: 90, resetsAt: Date.now() + 9e7 }, updatedAt: Date.now() } }])
     const timed = task => { const start = performance.now(); task(); return performance.now() - start }
     const times = [
       timed(() => app.applyReading({ records, unreadable: 0 })),
       timed(() => app.farmContent()),
       timed(() => app.farmContent()),
     ]
     process.stdout.write(JSON.stringify(times))`,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })))
  const [applying, cold, warm] = [0, 1, 2].map(index => Math.min(...runs.map(times => times[index])))

  assert.ok(applying < RENDER_BUDGET_MS, `apply ${applying}`)
  assert.ok(cold < RENDER_BUDGET_MS, `cold ${cold}`)
  assert.ok(warm < RENDER_BUDGET_MS / 2, `warm ${warm}`)
})

const usageData = (fiveHour, sevenDay, now = Date.now()) => [{
  profile: '.claude',
  data: {
    ...(fiveHour !== undefined && { five_hour: { used: fiveHour, resetsAt: now + 9000000 } }),
    ...(sevenDay !== undefined && { seven_day: { used: sevenDay, resetsAt: now + 86400000 } }),
    updatedAt: now,
  },
}]
const applesOf = nodes => nodes.filter(node => idOf(node).startsWith('farm-apple-'))
const byId = (nodes, id) => nodes.find(node => idOf(node) === id)
// The height of the foot of each apple: a fallen one is in the lower part of the tree.
const fallenOf = nodes => {
  const apples = applesOf(nodes)

  return apples.filter(apple => callOf(apple, 'top')[0] > callOf(byId(nodes, 'farm-usage-tree'), 'h')[0] * 0.6).length
}
const troughOf = nodes => picturesOf(nodes).filter(name => name.startsWith('abrevadero-'))
const astroLeft = nodes => callOf(byId(nodes, 'farm-usage-astro'), 'left')[0]
const textsOf = node => (typeof node === 'string' ? [node] : (node?.kids ?? []).flatMap(textsOf))

test('with no usage data the ten apples hang, there is no trough and the sun stays put', () => {
  const { app } = farmWindow()
  read(app, recordsOf(1))

  const nodes = drawn(app)

  assert.equal(applesOf(nodes).length, 10)
  assert.equal(fallenOf(nodes), 0)
  assert.deepEqual(troughOf(nodes), [])
  assert.equal(astroLeft(nodes), sceneOf(...app.farmSize()).astro.x)
  assert.ok(textsOf(app.render()).includes('Uso: sin datos'))
})

test('the usage is shown by the apples, the trough, the sun and the line of the list', () => {
  const { app } = farmWindow()
  read(app, recordsOf(1))
  app.applyUsage(usageData(60, 35))

  const nodes = drawn(app)

  assert.equal(fallenOf(nodes), 3)
  assert.deepEqual(troughOf(nodes), ['abrevadero-2-dia.png'])
  assert.notEqual(astroLeft(nodes), sceneOf(...app.farmSize()).astro.x)
  assert.match(callOf(byId(nodes, 'farm-usage-tree'), 'tooltip')[0], /Semana: 35 % gastado/)
  assert.match(callOf(byId(nodes, 'farm-usage-trough'), 'tooltip')[0], /Uso de 5 horas: 60 % gastado/)
  assert.match(callOf(byId(nodes, 'farm-usage-astro'), 'tooltip')[0], /Se reinicia/)
  assert.ok(textsOf(app.render()).some(text => /^Uso: 5 h 60 % .* semana 35 %/.test(text)))
})

test('an apple that falls keeps its element and glides; after a reset they are new ones', () => {
  const { app } = farmWindow()
  read(app, recordsOf(1))
  app.applyUsage(usageData(60, 35))
  const before = applesOf(drawn(app)).map(idOf)

  app.applyUsage(usageData(60, 45))
  const after = applesOf(drawn(app))
  app.applyUsage(usageData(60, 5))
  const reset = applesOf(drawn(app)).map(idOf)

  assert.equal(before.length, 10)
  assert.deepEqual(after.map(idOf), before)
  assert.ok(after.every(apple => transitionsOf(apple).join() === 'left,top'))
  assert.ok(reset.every((id, index) => id !== before[index]))
})

test('the usage moves nothing by itself', () => {
  const { app } = farmWindow()
  read(app, [])
  app.applyUsage(usageData(90, 90))

  app.farmContent()

  assert.equal(app.hasMotion, false)
})

test('the usage is read every ten seconds at most, and a failure does not mark the farm as failed', async () => {
  const { app, cx, spawned } = farmWindow()
  let reads = 0
  app.reader.findRoots = async () => ['/home/demo/.claude/projects']
  app.reader.readUsage = async () => {
    reads += 1
    if (reads > 1) throw new Error('sin permiso')

    return usageData(10, 10)
  }

  app.refreshUsage(cx)
  app.refreshUsage(cx)
  await spawned.at(-1)
  app.usageReadAt = 0
  app.refreshUsage(cx)
  await spawned.at(-1)

  assert.equal(reads, 2)
  assert.equal(app.hasFailed, false)
  assert.equal(app.usageSnapshots[0].data.five_hour.used, 10)
})

const keyOf = record => `${record.sessionId}/${record.id}`
const phaseCount = (app, phase) => app.presentAgents().filter(agent => app.phaseOf(agent).phase === phase).length
const DOG = 8
const holesDrawn = nodes => nodes.filter(node => node.tag === 'image' && /agujero/.test(node.args[0]))

test('when fourteen agents finish at once all of them celebrate and the list keeps ten', () => {
  const { app } = farmWindow()
  read(app, recordsOf(14))

  read(app, recordsOf(14, Date.now(), { finished: true, metaMtimeMs: Date.now() }))

  assert.equal(phaseCount(app, 'celebrando'), 14)
  assert.equal(app.view.ended.length, 10)
  assert.equal(app.view.endedCount, 10)
})

test('an agent launched while paused shows up on resume, coming in through the door only once', () => {
  const { app, cx } = farmWindow()
  read(app, recordsOf(1))
  app.togglePause(cx)

  read(app, recordsOf(2))
  const whilePaused = app.presentAgents().length
  app.togglePause(cx)
  const [, newcomer] = recordsOf(2)
  const atResume = app.life.get(keyOf(newcomer))

  assert.equal(whilePaused, 1)
  assert.equal(phaseCount(app, 'entrando'), 1)
  assert.ok(app.numbers.has(keyOf(newcomer)))
  assert.ok(app.placeOf(app.presentAgents()[1]) !== undefined)

  read(app, recordsOf(2))

  assert.deepEqual(app.life.get(keyOf(newcomer)), atResume)
})

test('pausing before the first reading still shows who was already there', () => {
  const { app, cx } = farmWindow()
  app.togglePause(cx)

  read(app, recordsOf(2))

  assert.equal(phaseCount(app, 'dentro'), 2)
})

test('the holes of a dog that leaves the reading stop being dug and fade', () => {
  const { app } = farmWindow()
  const records = recordsOf(9)
  read(app, records)
  app.farmContent()

  read(app, records.slice(0, DOG))

  assert.ok(Number.isFinite(app.digs.get(keyOf(records[DOG])).until))
})

test('a dog left with no place in the farm stops digging', () => {
  const { app } = farmWindow()
  const records = recordsOf(9)
  read(app, records)
  app.farmContent()
  app.updatePlaces = () => app.places.tierra.delete(keyOf(records[DOG]))

  read(app, records)

  assert.ok(Number.isFinite(app.digs.get(keyOf(records[DOG])).until))
})

for (const [name, freeze] of [
  ['paused', (app, cx) => app.togglePause(cx)],
  ['with a failed reading', app => { app.hasFailed = true }],
]) {
  test(`a farm ${name} with holes on the ground is not animated`, () => {
    const { app, cx } = farmWindow()
    read(app, recordsOf(9))
    app.farmContent()

    freeze(app, cx)
    const nodes = drawn(app)

    assert.ok(holesDrawn(nodes).length > 0)
    assert.equal(app.hasMotion, false)
  })
}

const redrawsIn = (app, ticks) => {
  let tick
  let count = 0
  app.animate({ timer: { every: (_ms, task) => { tick = task } } })
  for (let index = 0; index < ticks; index += 1) tick({ notify: () => { count += 1 } })

  return count
}
const ASLEEP = () => ({ pendingTool: false, lastTs: Date.now() - 600000 })

test('with somebody working every tick redraws the farm', () => {
  const { app } = farmWindow()
  read(app, recordsOf(2))
  app.farmContent()

  assert.equal(redrawsIn(app, 9), 9)
})

test('with only sleepers the farm is redrawn one tick in three', () => {
  const { app } = farmWindow()
  read(app, recordsOf(2, Date.now(), ASLEEP()))
  app.farmContent()

  assert.equal(redrawsIn(app, 9), 3)
})

test('with only holes fading the farm is redrawn one tick in three', () => {
  const { app } = farmWindow()
  read(app, [])
  app.digs.set('sesion-demo/ido', { number: 1, from: -Infinity, until: Date.now() })
  app.farmContent()

  assert.equal(redrawsIn(app, 9), 3)
})

const heldReadings = () => {
  const { app, cx, spawned } = farmWindow()
  const answers = []
  const applied = []
  app.read = () => new Promise(resolve => answers.push(resolve))
  app.applyReading = reading => applied.push(reading)
  app.refresh(cx)
  app.readingSince = 0
  app.refresh(cx)

  return { app, spawned, answers, applied }
}

for (const [name, late] of [['with data', { records: [], unreadable: 0 }], ['failed', null]]) {
  test(`a lost reading that comes back ${name} changes nothing and keeps the newer one guarded`, async () => {
    const { app, spawned, answers, applied } = heldReadings()

    answers[0](late)
    await spawned[0]

    assert.deepEqual(applied, [])
    assert.equal(app.hasFailed, false)
    assert.equal(app.isReading, true)
  })
}

test('the newest reading is applied and frees the guard', async () => {
  const { app, spawned, answers, applied } = heldReadings()
  const fresh = { records: recordsOf(1), unreadable: 0 }

  answers[1](fresh)
  await spawned[1]
  answers[0]({ records: [], unreadable: 0 })
  await spawned[0]

  assert.deepEqual(applied, [fresh])
  assert.equal(app.isReading, false)
})

test('what is remembered of an animal is forgotten when it leaves the farm', () => {
  const { app } = farmWindow()
  const records = recordsOf(3)
  read(app, records)
  app.farmContent()

  read(app, records.slice(0, 1))

  for (const memory of [app.spots, app.drawn, app.glides]) {
    assert.deepEqual([...memory.keys()], [keyOf(records[0])])
  }
})
