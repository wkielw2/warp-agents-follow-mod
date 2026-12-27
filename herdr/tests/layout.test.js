import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'

import { callOf, farmWindow, idOf, nodesOf, recordsOf } from './stubs/farm.js'
import {
  CELLS, FLAT_STATIONS, FOOTING, LIST_WIDTH, SHEET, animalFor, applePlaces, hasLane, isCovered, labelSpots, orchardOf, productSpots, sceneOf, slotsOf, stationsOf, workMotion,
} from '../agentes-claude/animales.js'

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const WIDTHS = [375, 400, 420, 500, 700, 900, 1000, 1011, 1062, 1280, 1512, 2450]
const HEIGHTS = [400, 640, 841, 1050, 1400]
// Beside the list the farm takes all the height there is: much more than its share of the window.
const MEASURED = [sceneOf(1090, 841, 706), sceneOf(1132, 1050, 915), sceneOf(2070, 1400, 1250)]
const SCENES = [...WIDTHS.flatMap(width => HEIGHTS.map(height => sceneOf(width, height))), ...MEASURED]
// The farm window of a maximized screen, with the room measured for its farm.
const maximized = () => {
  const made = farmWindow({ width: 2450, height: 1400 })
  made.app.farmRoom = { width: 2450 - 412, height: 1250 }

  return made
}
const labelOf = scene => `${scene.width}x${scene.height}`
const read = (app, records) => app.applyReading({ records, unreadable: 0 })
const drawn = app => nodesOf(app.farmContent())
const boxOf = node => {
  const [x, y, width, height] = ['left', 'top', 'w', 'h'].map(name => callOf(node, name)?.[0])

  return { x, y, width, height }
}
const typed = (types, extra = {}) => recordsOf(types.length, Date.now(), extra).map((record, index) => ({ ...record, type: types[index] }))
const times = Array.from({ length: 1500 }, (_, step) => step * 100)
const feetOf = (spot, size) => ({ x: spot.x + CELLS[size].width / 2, y: spot.y + CELLS[size].headroom + CELLS[size].image })

test('no station stands in the pond', () => {
  for (const scene of SCENES) {
    const wet = stationsOf(scene).filter(station => overlap(station, scene.pond)).map(station => station.item)

    assert.deepEqual(wet, [], labelOf(scene))
  }
})

test('an object has one copy at most, which covers nothing', () => {
  for (const scene of [sceneOf(1062, 841), sceneOf(1512, 1050), ...MEASURED]) {
    for (const animalId of ['pig', 'horse', 'peacock', 'bee']) {
      const copies = new Map()
      for (let lane = 0; lane < 30; lane += 1) {
        for (const time of times.filter((_, index) => index % 10 === 0)) {
          const { prop } = workMotion({ scene, size: 'small', animalId, time, number: 1, lane })
          if (prop) copies.set(`${prop.x}/${prop.y}`, prop)
        }
      }
      const things = [scene.barn, scene.silo, scene.tree, scene.pond, scene.sign,
        ...stationsOf(scene).filter(station => !FLAT_STATIONS.has(station.item))]

      assert.ok(copies.size <= 1, `${labelOf(scene)} ${animalId} ${copies.size}`)
      assert.ok([...copies.values()].every(copy => !things.some(thing => overlap(copy, thing))), `${labelOf(scene)} ${animalId}`)
    }
  }
})

test('a farm of sixty agents draws a bounded number of animals and piles, and counts the rest', () => {
  const { app } = maximized()
  read(app, recordsOf(60, Date.now(), { type: 'general-purpose' }))

  const nodes = drawn(app)

  const animals = nodes.filter(node => /^farm-sesion-demo/.test(idOf(node))).length
  assert.ok(animals <= 24, `${animals}`)
  assert.ok(nodes.filter(node => /^farm-product-/.test(idOf(node))).length <= 16)
  assert.ok(nodes.some(node => idOf(node) === 'farm-overflow'))
})

// Herdr cuts a render at about 50 ms: the margin covers the elements it has to build natively.
const COLD_BUDGET_MS = 30
for (const extra of [{ type: 'general-purpose' }, { tokens: 80000 }, { type: 'Explore', tokens: 80000 }]) {
  test(`the first reading and render of a maximized farm of sixty (${JSON.stringify(extra)}) leave a margin`, () => {
    const stub = new URL('./stubs/farm.js', import.meta.url).href
    const runs = Array.from({ length: 5 }, () => JSON.parse(execFileSync(process.execPath, [
      '--jitless', '--no-warnings', '--input-type=module', '-e',
      `const { farmWindow, recordsOf } = await import(${JSON.stringify(stub)})
       const { app } = farmWindow({ width: 2450, height: 1400 })
       app.farmRoom = { width: 2450 - 412, height: 1250 }
       const records = recordsOf(60, Date.now(), ${JSON.stringify(extra)})
       const timed = task => { const start = performance.now(); task(); return performance.now() - start }
       process.stdout.write(JSON.stringify([
         timed(() => app.applyReading({ records, unreadable: 0 })),
         timed(() => app.farmContent()),
       ]))`,
    ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })))
    const [applying, cold] = [0, 1].map(index => Math.min(...runs.map(one => one[index])))

    assert.ok(applying < COLD_BUDGET_MS, `apply ${applying}`)
    assert.ok(cold < COLD_BUDGET_MS, `cold ${cold}`)
  })
}

const WIDE = [sceneOf(1062, 841), sceneOf(1512, 1050), sceneOf(2450, 1400), ...MEASURED]
const owlAt = (scene, lane, time) => workMotion({ scene, size: 'big', animalId: 'owl', time, number: 1, lane })

test('the owl works beside its papers, without standing on them', () => {
  for (const scene of WIDE) {
    const papers = stationsOf(scene).find(station => station.item === 'papeles')
    const nearest = Math.min(...times.map(time => owlAt(scene, 0, time)).filter(spot => spot.isWorking)
      .map(spot => Math.abs(feetOf(spot, 'big').x - papers.x) + Math.abs(spot.ground - papers.y - papers.height * 0.7)))

    assert.ok(nearest < CELLS.big.width, `${labelOf(scene)} ${nearest}`)
  }
})

test('the owl starts from a post, and two owls are never stacked on each other', () => {
  for (const scene of [...WIDE, sceneOf(1062, 640, 430)]) {
    const pictureOf = spot => ({ x: spot.x + (CELLS.big.width - CELLS.big.image) / 2, y: spot.y + CELLS.big.headroom,
      width: CELLS.big.image, height: CELLS.big.image })

    assert.ok(owlAt(scene, 0, 0).post, labelOf(scene))
    for (const [one, other] of [[0, 1], [0, 2], [1, 2]]) {
      assert.ok(times.every(time => !overlap(pictureOf(owlAt(scene, one, time)), pictureOf(owlAt(scene, other, time)))),
        `${labelOf(scene)} ${one}-${other}`)
    }
  }
})

test('the post of each working owl is drawn', () => {
  const { app } = farmWindow()
  app.farmRoom = { width: 1058, height: 706 }
  read(app, typed(['revisor']))

  const nodes = drawn(app)

  assert.equal(nodes.filter(node => node.tag === 'image' && /poste/.test(node.args[0]) && callOf(node, 'left')[0] > 20
    && callOf(node, 'left')[0] < sceneOf(...app.farmSize()).width - 40).length, 1)
})

const WALKERS = ['pig', 'monkey', 'peacock', 'squirrel', 'horse', 'rabbit', 'chick']

// Where each walker does its job: it may go into that one.
const OWN = { pig: ['paja'], horse: ['paja'], peacock: ['caballete'], monkey: ['caseta'] }

test('walkers go round the standing things that are not their own', () => {
  for (const scene of WIDE) {
    const standing = stationsOf(scene).filter(station => ['papeles', 'paja', 'caballete', 'caseta'].includes(station.item))
    for (const animalId of WALKERS) {
      // From a bit under its top down to its foot, whoever passes by is seen going through it.
      const solid = [scene.silo, ...standing.filter(station => !OWN[animalId]?.includes(station.item))]
        .map(({ x, y, width, height }) => ({ x, y: y + height * 0.25, width, height: height * 0.45 }))
      for (const lane of [0, 1]) {
        const through = times.map(time => workMotion({ scene, size: 'big', animalId, time, number: 1, lane }))
          .filter(spot => !spot.isWorking && solid.some(thing => {
            const { x } = feetOf(spot, 'big')

            return x > thing.x && x < thing.x + thing.width && spot.ground > thing.y && spot.ground < thing.y + thing.height
          }))

        assert.equal(through.length, 0, `${labelOf(scene)} ${animalId} ${lane}`)
      }
    }
  }
})

test('many workers of one kind are never piled on top of each other', () => {
  for (const type of ['general-purpose', 'tester', 'revisor']) {
    const { app } = farmWindow({ width: 1062, height: 841 })
    app.farmRoom = { width: 650, height: 706 }
    read(app, recordsOf(24, Date.now(), { type }))
    const now = Date.now()
    for (let step = 0; step < 60; step += 1) {
      app.farmTime = () => now + step * 1500
      const cells = drawn(app).filter(node => idOf(node).startsWith('farm-sesion')).map(boxOf)
      const same = cells.filter((one, index) => cells.slice(index + 1)
        .some(other => Math.hypot(one.x - other.x, one.y - other.y) < 8))

      // Two on the move may cross each other for a moment; a pile of them may not stay.
      assert.ok(same.length <= 2, `${type} ${step}: ${same.length}`)
    }
  }
})

test('an animal behind a standing thing counts as covered', () => {
  const board = { x: 100, y: 100, width: 80, height: 80, ground: 160 }

  assert.equal(isCovered({ x: 110, y: 90, width: 60, height: 60 }, 130, [board]), true)
  assert.equal(isCovered({ x: 110, y: 130, width: 60, height: 60 }, 175, [board]), false)
  assert.equal(isCovered({ x: 300, y: 90, width: 60, height: 60 }, 130, [board]), false)
})

test('labels keep clear of what is already there', () => {
  const fixed = { x: 0, y: 100, width: 56, height: 22 }

  const [label] = labelSpots([{ x: 10, y: 105, width: 30, height: 16 }], 300, [fixed])

  assert.ok(!overlap(label, fixed))
})

test('no label covers the sign of the agents that do not fit', () => {
  const { app } = maximized()
  read(app, recordsOf(60, Date.now(), { type: 'general-purpose' }))

  const nodes = drawn(app)

  const sign = sceneOf(...app.farmSize()).sign
  const labels = nodes.filter(node => idOf(node).startsWith('farm-label-')).map(boxOf)
  assert.ok(labels.length > 0 && labels.every(label => !overlap({ ...label, width: label.width ?? 40, height: label.height ?? 16 }, sign)))
})

test('no bubble covers a station, the silo or the barn', () => {
  const { app } = farmWindow()
  app.farmRoom = { width: 1058, height: 706 }
  read(app, typed(['ejecutor', 'ejecutor', 'revisor', 'tester', 'documentador', 'disenador'], { action: 'Editando colmena.js' }))
  const scene = sceneOf(...app.farmSize())
  const things = [scene.barn, scene.silo, ...stationsOf(scene).filter(station => !FLAT_STATIONS.has(station.item))]
  const now = Date.now()
  let seen = 0

  for (let step = 0; step < 300; step += 1) {
    app.farmTime = () => now + step * 500
    for (const bubble of drawn(app).filter(node => idOf(node).startsWith('farm-bubble-')).map(boxOf)) {
      seen += 1
      assert.ok(!things.some(thing => overlap(bubble, thing)), `step ${step}`)
    }
  }
  assert.ok(seen > 0)
})

test('the pieces of the hills overlap, so no line of sky shows between them', () => {
  const { app } = maximized()
  read(app, [])

  const hills = drawn(app).filter(node => node.tag === 'image' && /lomas/.test(node.args[0])).map(boxOf)

  assert.ok(hills.length > 1)
  assert.ok(hills.slice(1).every((piece, index) => hills[index].x + hills[index].width > piece.x))
})

// The crests of the picture of the hills start this far down it.
const CREST = 0.083
test('the sun is above the hills, in low windows too', () => {
  for (const scene of [...SCENES, sceneOf(700, 330), sceneOf(1512, 400)]) {
    const hills = Math.min(112, scene.horizon * 0.75)
    const crest = scene.horizon - hills + 2 + hills * CREST

    assert.ok(scene.astro.y + scene.astro.height <= crest && scene.astro.height > 0, `${labelOf(scene)} ${scene.astro.height}`)
  }
})

test('the silo tells its context and from where it is full', () => {
  const { app } = farmWindow()
  read(app, recordsOf(3))

  const silo = drawn(app).find(node => idOf(node) === 'farm-silo')

  assert.match(callOf(silo, 'tooltip')[0], /90\.000 tokens \(lleno a partir de 500\.000\)/)
})

test('every apple, hanging or fallen, can be counted', () => {
  for (const scene of SCENES) {
    for (let fallen = 0; fallen <= 10; fallen += 1) {
      const apples = applePlaces(scene.tree, fallen).filter(apple => apple.isFallen)
      const covered = apples.filter((apple, index) => apples.slice(index + 1).some(other => overlap(apple, other)))
      const room = orchardOf(scene)

      assert.equal(covered.length, 0, `${labelOf(scene)} ${fallen}`)
      assert.ok(apples.every(apple => apple.x >= room.x && apple.x + apple.width <= room.x + room.width
        && apple.y + apple.height <= room.y + room.height), `${labelOf(scene)} ${fallen}`)
    }
  }
})

const gateOpensFor = type => {
  const { app } = farmWindow()
  read(app, [])
  read(app, typed([type]))

  return drawn(app).some(node => node.tag === 'image' && /puerta-abierta/.test(node.args[0]))
}

test('the gate opens for walkers only', () => {
  assert.deepEqual(['tester', 'ejecutor', 'revisor', 'planificador'].map(gateOpensFor), [true, false, false, false])
})

test('a low narrow window leaves room for the list under the farm', () => {
  for (const height of [400, 450, 500]) assert.ok(height - sceneOf(420, height).height >= 220, `${height}`)
})

test('the small easels of the other painters are bigger than the other piles', () => {
  const agents = [{ key: 'a', animalId: 'peacock' }, { key: 'b', animalId: 'bee' }]

  const piles = productSpots({ scene: sceneOf(1512, 850), size: 'big', agents })

  assert.ok(piles.get('a').height > piles.get('b').height * 1.3)
})

test('a flying bee passes in front of the silo, in any lane and at any moment', () => {
  for (const scene of SCENES) {
    const front = scene.silo.y + scene.silo.height * FOOTING.silo
    for (const size of ['big', 'small']) {
      for (let lane = 0; lane < 4; lane += 1) {
        const behind = times.filter(time => workMotion({ scene, size, animalId: 'bee', time, number: 1, lane }).ground <= front)

        assert.equal(behind.length, 0, `${labelOf(scene)} ${size} ${lane}`)
      }
    }
  }
})

test('a paused bee stays in front of the silo', () => {
  const { app } = maximized()
  read(app, typed(['ejecutor', 'ejecutor', 'ejecutor', 'ejecutor']))
  app.isPaused = true
  for (const time of times.filter((_, index) => index % 5 === 0)) {
    app.pausedAt = time
    app.drawn.clear()

    const ids = drawn(app).map(idOf)
    const silo = ids.indexOf('farm-silo')
    const bees = ids.flatMap((id, index) => (/^farm-sesion-demo/.test(id) ? [index] : []))

    assert.ok(bees.length === 4 && bees.every(index => index > silo), `${time}`)
  }
})

const PICTURES = new URL('../agentes-claude/animales3d/', import.meta.url)
const sheets = new Map()

// The alpha of an 8 bit RGBA picture, undoing the filter of each of its lines.
const alphaOf = file => {
  if (sheets.has(file)) return sheets.get(file)
  const data = readFileSync(new URL(file, PICTURES))
  const chunks = []
  for (let at = 8; at < data.length; at += data.readUInt32BE(at) + 12) {
    if (data.toString('ascii', at + 4, at + 8) === 'IDAT') chunks.push(data.subarray(at + 8, at + 8 + data.readUInt32BE(at)))
  }
  const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)]
  const stride = width * 4
  const raw = inflateSync(Buffer.concat(chunks))
  const pixels = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]
    for (let x = 0; x < stride; x += 1) {
      const left = x >= 4 ? pixels[y * stride + x - 4] : 0
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
      const corner = x >= 4 && y > 0 ? pixels[(y - 1) * stride + x - 4] : 0
      const guess = left + up - corner
      const [toLeft, toUp, toCorner] = [left, up, corner].map(value => Math.abs(guess - value))
      const paeth = toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner
      pixels[y * stride + x] = raw[y * (stride + 1) + 1 + x] + [0, left, up, (left + up) >> 1, paeth][filter]
    }
  }
  const sheet = { isOpaque: (x, y) => x >= 0 && y >= 0 && x < width && y < height && pixels[y * stride + x * 4 + 3] > 128 }
  sheets.set(file, sheet)

  return sheet
}

// Share of the circle of the mark that lies on the animal of the frame being drawn.
const coverOfMark = nodes => {
  const mark = boxOf(nodes.find(node => /^farm-high-/.test(idOf(node))))
  const frame = nodes.find(node => /^farm-image-/.test(idOf(node)))
  const sheet = nodesOf(frame).find(node => node.tag === 'image')
  const picture = boxOf(frame)
  const scale = picture.width / SHEET.frame
  const inSheet = (at, from, offset) => Math.floor((at - from - offset) / scale)
  const { isOpaque } = alphaOf(sheet.args[0].split('/').at(-1))
  const radius = mark.width / 2
  let inside = 0
  let opaque = 0
  for (let dx = -radius; dx <= radius; dx += 0.5) {
    for (let dy = -radius; dy <= radius; dy += 0.5) {
      if (Math.hypot(dx, dy) > radius) continue
      inside += 1
      const x = inSheet(mark.x + radius + dx, picture.x, callOf(sheet, 'left')[0])
      const y = inSheet(mark.y + radius + dy, picture.y, callOf(sheet, 'top')[0])
      if (isOpaque(x, y)) opaque += 1
    }
  }

  return opaque / inside
}

const ANIMALS = ['bee', 'chick', 'dog', 'horse', 'monkey', 'octopus', 'owl', 'peacock', 'penguin', 'pig', 'rabbit', 'squirrel', 'turtle']
const typeOf = animalId => ['ejecutor', 'Explore', 'general-purpose', 'documentador', 'planificador', 'revisor', 'disenador',
  'tester', 'depurador', 'security-test', ...'abcdefghij'.split('').map(letter => `tipo-${letter}`)]
  .find(type => animalFor(type).id === animalId)

for (const width of [1470, 700]) {
  for (const animalId of ANIMALS) {
    for (const [state, extra] of [['awake', {}], ['asleep', { lastTs: Date.now() - 600000, pendingTool: false }]]) {
      test(`the high context mark of a ${state} ${animalId} lies on it (${width})`, context => {
        context.mock.timers.enable({ apis: ['Date'], now: Date.now() })
        const { app } = farmWindow({ width, height: 841 })
        read(app, typed([typeOf(animalId)], { tokens: 180000, ...extra }))

        const covers = Array.from({ length: 80 }, () => {
          context.mock.timers.tick(700)

          return drawn(app)
        }).filter(nodes => nodes.some(node => /^farm-high-/.test(idOf(node)))).map(coverOfMark)

        assert.ok(covers.length > 40, `${covers.length}`)
        assert.ok(Math.min(...covers) >= 0.1, `${Math.min(...covers)}`)
      })
    }
  }
}

// Every copy an object gets when there are workers for all of them.
const copiesOf = (scene, size) => {
  const copies = new Map()
  for (const animalId of ['pig', 'peacock']) {
    for (let lane = 2; lane < 4; lane += 1) {
      const { prop } = workMotion({ scene, size, animalId, time: 0, number: 1, lane })
      if (prop) copies.set(`${prop.x}/${prop.y}`, prop)
    }
  }

  return [...copies.values()]
}
const AMPLE = SCENES.filter(scene => scene.width > 700)

const boxes = (animalId, count) => Array.from({ length: count }, (_, index) => ({ key: `${animalId}-${index}`, animalId }))

test('no pile is left on a copied object', () => {
  for (const scene of AMPLE) {
    for (const size of ['big', 'small']) {
      const copies = copiesOf(scene, size)

      const piles = [...productSpots({ scene, size, agents: boxes('horse', 16) }).values()]

      assert.ok(!piles.some(pile => copies.some(copy => overlap(pile, copy))), `${labelOf(scene)} ${size}`)
    }
  }
})

test('no pile is left where a horse of any lane uses its fork', () => {
  for (const scene of WIDE) {
    const piles = [...productSpots({ scene, size: 'big', agents: boxes('horse', 16) }).values()]

    for (const lane of [0, 1, 2, 3].filter(one => hasLane({ scene, size: 'big', animalId: 'horse', lane: one }))) {
      const horses = times.map(time => ({ time, motion: workMotion({ scene, size: 'big', animalId: 'horse', time, number: 1, lane }) }))
      const { motion } = horses.find(one => one.motion.isWorking)
      const { image, headroom } = CELLS.big
      const horse = { x: motion.x + (CELLS.big.width - image) / 2, y: motion.y + headroom, width: image, height: image }

      assert.ok(!piles.some(pile => overlap(pile, horse)), `${labelOf(scene)} lane ${lane}`)
    }
  }
})

test('a pile keeps clear of whoever is resting, when there is room elsewhere', () => {
  const scene = sceneOf(1512, 1050)
  const agents = boxes('horse', 8)
  const resting = [...productSpots({ scene, size: 'big', agents }).values()]

  const piles = [...productSpots({ scene, size: 'big', agents, resting }).values()]

  assert.equal(piles.length, 8)
  assert.ok(!piles.some(pile => resting.some(room => overlap(pile, room))))
})

test('the scrolls of the owls lie on the side of the desk where they work', () => {
  for (const scene of AMPLE) {
    for (const size of ['big', 'small']) {
      const desk = stationsOf(scene).find(station => station.item === 'papeles')

      const piles = [...productSpots({ scene, size, agents: boxes('owl', 3) }).values()]

      const across = piles.filter(pile => pile.x + pile.width / 2 >= desk.x + desk.width / 2)
      assert.equal(across.length, 0, `${labelOf(scene)} ${size}`)
    }
  }
})

// Sixteen painters and sleepers in the farm window of a laptop, beside its list: the two arrangements
// in which a sleeper used to end up under the second easel.
for (const [width, idleCount, firstIdle] of [[1470, 8, 5], [1062, 12, 0]]) {
  test(`no sleeper rests under the second easel that is drawn (${width})`, context => {
    context.mock.timers.enable({ apis: ['Date'], now: Date.now() })
    const idle = { lastTs: Date.now() - 600000, pendingTool: false }
    const isIdle = index => index >= firstIdle && index < firstIdle + idleCount
    const isPainter = index => (idleCount < 12 ? index >= 1 && index <= 4 : !isIdle(index))
    const records = recordsOf(16).map((record, index) => ({
      ...record, type: isPainter(index) || !isIdle(index) ? 'disenador' : `tipo-${index}`, ...(isIdle(index) ? idle : {}),
    }))
    const { app } = farmWindow({ width, height: 841 })
    read(app, records)

    const nodes = drawn(app)

    const own = stationsOf(sceneOf(width - LIST_WIDTH, 841)).find(station => station.item === 'caballete')
    const second = nodes.filter(node => node.tag === 'image' && /\/caballete/.test(node.args[0])).map(boxOf)
      .filter(easel => easel.width > 40 && (easel.x !== own.x || easel.y !== own.y))
    const idleIds = records.filter(record => !record.pendingTool).map(record => `farm-sesion-demo/${record.id}`)
    const sleepers = nodes.filter(node => idleIds.includes(idOf(node))).map(boxOf)
    assert.equal(second.length, 1)
    assert.ok(sleepers.length >= 6, `${sleepers.length}`)
    assert.ok(!sleepers.some(sleeper => second.some(easel => overlap(sleeper, easel))))
  })
}

test('no place of rest is under the second easel', () => {
  for (const scene of AMPLE) {
    const easels = ['big', 'small'].flatMap(size => copiesOf(scene, size).filter(copy => copy.item === 'caballete'))
    for (const size of ['big', 'small']) {
      const covering = slotsOf(scene, size).filter(slot => easels.some(easel => overlap({ ...CELLS[size], ...slot }, easel)))

      assert.equal(covering.length, 0, `${labelOf(scene)} ${size}`)
    }
  }
})
