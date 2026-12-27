import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

import {
  agentKey,
  troupeOf,
  habitatOf,
  labelSpots,
  bubbleSpots,
  updateLife,
  phaseAt,
  travelSpot,
  gateOf,
  pondZonesOf,
  workMotion,
  JOB_IDS,
  STATION_ITEMS,
  stationsOf,
  MOVE_MS,
  assignPlaces,
  sleepMotion,
  animalFor,
  assignNumbers,
  farmLayout,
  isListAside,
  LIST_WIDTH,
  frameFor,
  spriteFor,
  SHEET,
  MOTIONS,
  isDarkColor,
  CELLS,
  SCENE_ITEMS,
  sceneOf,
  slotsOf,
  sceneryFor,
  isCelebrating,
  spriteFrame,
  FRAME_MS,
  normalizeType,
  pickVisible,
  poseFor,
  GLIDE_MS,
  isContinuous,
  stationFootprints,
  holesOf,
  capHoles,
  MAX_HOLES,
  productSpots,
  productOfAnimal,
  productLevel,
  isContextHigh,
  siloLevel,
  contextTotal,
  formatExact,
  HOLE_MS,
} from '../agentes-claude/animales.js'

const NOW = Date.parse('2026-01-15T12:00:00.000Z')
const ROLE_ANIMALS = {
  planificador: 'octopus',
  ejecutor: 'bee',
  revisor: 'owl',
  tester: 'pig',
  documentador: 'monkey',
  depurador: 'squirrel',
  disenador: 'peacock',
  'security-test': 'turtle',
  Explore: 'dog',
  'general-purpose': 'horse',
}
const RESERVE_IDS = ['rabbit', 'chick', 'penguin']

const imageUrl = file => new URL(`../agentes-claude/animales3d/${file}`, import.meta.url)
const done = endedAt => ({ status: 'done', endedAt })

test('each role has its own animal', () => {
  const types = Object.keys(ROLE_ANIMALS)

  const ids = Object.fromEntries(types.map(type => [type, animalFor(type)?.id]))

  assert.deepEqual(ids, ROLE_ANIMALS)
})

// The size a PNG declares in its header.
const pngSize = url => {
  const bytes = readFileSync(url)

  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}
const sheetSize = sheet => [SHEET.columns[sheet] * SHEET.cell, SHEET.rows[sheet] * SHEET.cell]

test('every animal has its sheet, with room for every frame of every motion', () => {
  const types = [...Object.keys(ROLE_ANIMALS), 'analista', 'explorador', 'redactor']
  const files = [...types.map(type => spriteFor(animalFor(type).id, 'walk', 0, 'left').file), 'chickb.png']

  for (const file of files) {
    assert.deepEqual(pngSize(imageUrl(file)), sheetSize('main'), file)
    const end = file.replace('.png', '-end.png')
    assert.deepEqual(pngSize(imageUrl(end)), sheetSize('end'), end)
  }
})

test('the plugin prefix and the case of a type are ignored', () => {
  assert.equal(animalFor('calidad-codigo:revisor')?.id, 'owl')
  assert.equal(animalFor('REVISOR')?.id, 'owl')
})

test('accents are removed before comparing a type', () => {
  assert.equal(normalizeType('calidad:Diseñador'), 'disenador')
  assert.equal(animalFor('diseñador')?.id, 'peacock')
})

test('unknown types spread over the three reserve animals', () => {
  const ids = ['analista', 'explorador', 'redactor'].map(type => animalFor(type)?.id)

  assert.deepEqual(ids, RESERVE_IDS)
})

test('an unknown type always gets the same animal', () => {
  assert.equal(animalFor('analista')?.id, animalFor('otro:Analista')?.id)
  assert.equal(animalFor('analista')?.name, 'conejo')
})

test('empty, generic, non latin and prototype-named types get a reserve animal', () => {
  for (const type of ['', 'agente', 'サンプル', 'constructor']) {
    assert.ok(RESERVE_IDS.includes(animalFor(type)?.id), type)
  }
})

test('a done agent celebrates briefly after it ends', () => {
  assert.equal(isCelebrating(done(NOW), NOW), true)
  assert.equal(isCelebrating(done(NOW - 1499), NOW), true)
  assert.equal(isCelebrating(done(NOW - 1500), NOW), false)
})

test('an agent without an end time does not celebrate', () => {
  assert.equal(isCelebrating(done(null), NOW), false)
})

test('the pose follows the status of the agent', () => {
  const poses = [
    { status: 'running', endedAt: null },
    { status: 'idle', endedAt: null },
    { status: 'stopped', endedAt: NOW },
    done(NOW),
    done(NOW - 20000),
  ].map(agent => poseFor(agent, NOW, false))

  assert.deepEqual(poses, ['work', 'sleep', 'stopped', 'celebrate', 'still'])
})

test('a paused farm keeps workers and celebrations still', () => {
  assert.equal(poseFor({ status: 'running', endedAt: null }, NOW, true), 'still')
  assert.equal(poseFor(done(NOW), NOW, true), 'still')
  assert.equal(poseFor({ status: 'idle', endedAt: null }, NOW, true), 'sleep')
})

test('only working and celebrating animals move from the first frame', () => {
  const cells = ['walk', 'work', 'celebrate', 'stopped', 'still'].map(pose => {
    const { column, row } = spriteFor('pig', pose, 5, 'left')

    return [column, row]
  })

  assert.deepEqual(cells, [[5, 0], [5, 2], [5, 0], [0, 0], [0, 0]])
})

test('a sleeping animal shows its own cell, whatever the frame', () => {
  assert.deepEqual(spriteFor('pig', 'sleep', 7, 'right'), { file: 'pig-end.png', sheet: 'end', column: 6, row: 0 })
})

test('a sleeping animal breathes slowly within its limits', () => {
  const breaths = [0, 1000, 2000, 3000, 4000].map(time => sleepMotion(time, 0)?.breath)

  assert.deepEqual(breaths.map(breath => Math.round(breath * 100) / 100), [0, 0.5, 1, 0.5, 0])
})

test('the letters of a sleeper rise and fade, one after the other', () => {
  const [early] = sleepMotion(240, 0)?.letters ?? []
  const [late, second] = sleepMotion(1920, 0)?.letters ?? []

  assert.ok(late.rise > early.rise)
  assert.ok(late.opacity < sleepMotion(960, 0).letters[0].opacity)
  assert.notEqual(second.rise, late.rise)
})

test('neighbour sleepers do not breathe together', () => {
  assert.notEqual(sleepMotion(0, 1)?.breath, sleepMotion(0, 2)?.breath)
})

test('an agent keeps its place and a place beyond the capacity is given again', () => {
  const places = assignPlaces(new Map([['a', 3], ['b', 9]]), ['a', 'b'], 4)

  assert.deepEqual(places, new Map([['a', 3], ['b', 1]]))
})

const framesAt = (pose, ticks, number = 0) => ticks.map(tick => spriteFrame(pose, tick * FRAME_MS, number))

test('the frames of each motion close on themselves', () => {
  const { frames } = MOTIONS.walk

  assert.deepEqual(framesAt('walk', [0, frames - 1, frames, frames + 1]), [0, frames - 1, 0, 1])
  assert.deepEqual([750, 900].map(time => spriteFrame('celebrate', time, 0)), [5, 0])
})

test('neighbour numbers are at different frames', () => {
  assert.notEqual(spriteFrame('walk', 0, 1), spriteFrame('walk', 0, 2))
})

test('the frame alternates each second and between neighbour numbers', () => {
  assert.deepEqual([frameFor(2000, 2), frameFor(3000, 2), frameFor(2000, 3)], [0, 1, 1])
})

test('the key of an agent joins its session and its id', () => {
  assert.equal(agentKey({ sessionId: 's1', id: 'a1' }), 's1/a1')
})

test('numbers start at one in the order of the agents', () => {
  const numbers = assignNumbers(new Map(), ['a', 'b', 'c'])

  assert.deepEqual(numbers, new Map([['a', 1], ['b', 2], ['c', 3]]))
})

test('an agent keeps its number when another leaves', () => {
  const previous = new Map([['a', 1], ['b', 2], ['c', 3]])

  const numbers = assignNumbers(previous, ['a', 'c'])

  assert.deepEqual(numbers, new Map([['a', 1], ['c', 3]]))
  assert.equal(previous.size, 3)
})

test('a new agent takes the lowest free number', () => {
  const numbers = assignNumbers(new Map([['a', 1], ['c', 3]]), ['a', 'c', 'd'])

  assert.equal(numbers?.get('d'), 2)
})

test('no agents leave no numbers and a repeated key takes one', () => {
  assert.deepEqual(assignNumbers(new Map([['a', 1]]), []), new Map())
  assert.deepEqual(assignNumbers(new Map(), ['a', 'a', 'b']), new Map([['a', 1], ['b', 2]]))
})

const MIXED = [
  { id: 'd1', status: 'done' },
  { id: 's1', status: 'stopped' },
  { id: 'r1', status: 'running' },
  { id: 'i1', status: 'idle' },
  { id: 'r2', status: 'running' },
]

test('the visible agents are chosen by status and keep their order', () => {
  const ids = pickVisible(MIXED, 4)?.map(agent => agent.id)

  assert.deepEqual(ids, ['s1', 'r1', 'i1', 'r2'])
})

test('no free slot shows no agent', () => {
  assert.deepEqual(pickVisible(MIXED, 0), [])
})

test('a theme background tells day from night', () => {
  assert.deepEqual(['#1a1b1e', '#000000', '#ffffff', '#f6f5f1', '#1a1b1eff'].map(isDarkColor), [true, true, false, false, true])
})

test('an unreadable background counts as day', () => {
  assert.equal(isDarkColor('transparent'), false)
  assert.equal(isDarkColor(undefined), false)
})

test('the scenery of day and night has its drawings in the folder', () => {
  const files = [false, true].flatMap(isDark => SCENE_ITEMS.map(item => sceneryFor(isDark)?.file(item)))

  assert.equal(files[0], 'granero-dia.png')
  assert.equal(files.at(-1), 'astro-noche.png')
  assert.deepEqual(files.filter(file => !existsSync(new URL(`../agentes-claude/granja3d/${file}`, import.meta.url))), [])
})

const NOBODY = { tierra: 0, agua: 0 }
const WINDOWS = [[1280, 793], [375, 700], [320, 600]]

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const boxOf = (slot, size) => ({ x: slot.x, y: slot.y, width: CELLS[size].width, height: CELLS[size].height })

test('an unknown width or a very short window hides the farm', () => {
  assert.equal(sceneOf(0, 800), null)
  assert.equal(sceneOf(1280, 319), null)
})

test('the scene takes most of the window and leaves room for the list', () => {
  assert.equal(sceneOf(1280, 800)?.height, 464)
  assert.equal(sceneOf(1280, 0)?.height, 360)
})

test('barn, tree and pond stay inside the scene without covering each other', () => {
  for (const [width, height] of WINDOWS) {
    const scene = sceneOf(width, height)
    const props = [scene?.barn, scene?.tree, scene?.pond]

    for (const prop of props) assert.ok(prop && prop.x >= 0 && prop.x + prop.width <= scene.width, `${width}`)
    for (const prop of props) assert.ok(prop.y >= 0 && prop.y + prop.height <= scene.height, `${width}`)
    assert.ok(!overlap(props[0], props[1]) && !overlap(props[0], props[2]) && !overlap(props[1], props[2]), `${width}`)
  }
})

for (const size of ['big', 'small']) {
  test(`${size} places are on the ground, inside the scene and apart from each other`, () => {
    for (const [width, height] of WINDOWS) {
      const scene = sceneOf(width, height)
      const slots = slotsOf(scene, size) ?? []
      const boxes = slots.map(slot => boxOf(slot, size))

      assert.ok(slots.length >= 2, `${width}: ${slots.length}`)
      for (const [index, box] of boxes.entries()) {
        assert.ok(box.x >= 0 && box.x + box.width <= scene.width, `${width} x`)
        assert.ok(box.y + box.height <= scene.height, `${width} bottom`)
        assert.ok(box.y + CELLS[size].headroom + CELLS[size].image >= scene.horizon, `${width} feet`)
        assert.ok([scene.barn, scene.tree, scene.pond, ...(width > 600 ? stationsOf(scene) : [])].every(prop => !overlap(box, prop)), `${width} prop`)
        assert.ok(boxes.slice(index + 1).every(other => !overlap(box, other)), `${width} overlap`)
      }
    }
  })
}

test('the places of a window are always the same', () => {
  const first = slotsOf(sceneOf(1280, 793), 'big')

  assert.ok(first?.length > 0)
  assert.deepEqual(slotsOf(sceneOf(1280, 793), 'big'), first)
})

test('the first places are spread over the ground', () => {
  const [a, b] = slotsOf(sceneOf(1280, 793), 'big') ?? []

  // The house takes the left corner, so there is less width to spread over.
  assert.ok(Math.abs(a.x - b.x) > 250)
})

test('turning small keeps the feet of every big place', () => {
  const feet = size => (slotsOf(sceneOf(1280, 793), size) ?? [])
    .map(slot => `${slot.x + CELLS[size].width / 2},${slot.y + CELLS[size].headroom + CELLS[size].image}`)

  const big = feet('big')

  assert.ok(big.length > 0)
  assert.deepEqual(feet('small').slice(0, big.length), big)
})

test('animals nearer the front are bigger', () => {
  const slots = [...(slotsOf(sceneOf(1280, 793), 'big') ?? [])].sort((a, b) => a.y - b.y)

  assert.ok(slots.at(-1).scale > slots[0].scale)
  assert.ok(slots.every(slot => slot.scale >= 0.8 && slot.scale <= 1))
})

test('an empty farm is still drawn', () => {
  const layout = farmLayout(0, NOBODY, 1280, 793)

  assert.deepEqual([layout?.size, layout?.shown, layout?.overflow], ['big', 0, 0])
  assert.ok(layout?.scene.height > 0)
})

test('few animals are big and a high place makes them small', () => {
  // The garden of the farmers takes ground where a fifth big one rested.
  assert.equal(farmLayout(4, { tierra: 4, agua: 1 }, 1280, 793)?.size, 'big')
  assert.equal(farmLayout(5, { tierra: 60, agua: 1 }, 1280, 793)?.size, 'small')
})

test('the agents that do not fit are counted on the sign', () => {
  const layout = farmLayout(100, { tierra: 100, agua: 100 }, 320, 600)

  assert.equal(layout?.shown, layout?.slots.tierra.length + layout?.slots.agua.length)
  assert.equal(layout?.overflow, 100 - layout?.shown)
  assert.ok(layout?.overflow > 0)
})

test('a hidden farm has no layout', () => {
  assert.equal(farmLayout(3, NOBODY, 0, 793), null)
})

const ALL_TYPES = [...Object.keys(ROLE_ANIMALS), 'analista', 'explorador', 'redactor']
const running = (id, type) => ({ id, type, status: 'running' })
test('the list goes aside only when the farm keeps enough width', () => {
  const narrowest = LIST_WIDTH + 2 * 16 + 600

  assert.deepEqual([0, 420, narrowest - 1, narrowest, 1920].map(isListAside), [false, false, false, true, true])
})

test('a farm with a measured room takes all of it', () => {
  const scene = sceneOf(900, 800, 690.4)

  assert.deepEqual([scene?.width, scene?.height], [868, 690])
})

test('without a measured room the farm takes its share of the window', () => {
  assert.equal(sceneOf(900, 800, 0)?.height, sceneOf(900, 800)?.height)
})

test('a measured farm too low for the window is not drawn', () => {
  assert.equal(sceneOf(900, 319, 200), null)
})

test('the places of a measured farm stay inside it', () => {
  const layout = farmLayout(40, { tierra: 30, agua: 10 }, 648, 800, 690)
  const spots = [...layout.slots.tierra, ...layout.slots.agua]

  assert.equal(layout.scene.height, 690)
  assert.ok(spots.every(({ x, y }) => x >= 0 && x <= 616 && y >= 0 && y <= 690))
})

const SCENE = () => sceneOf(1280, 793)
const times = Array.from({ length: 600 }, (_, step) => step * MOVE_MS * 2)

test('each running agent of a type is its own animal in its own lane', () => {
  const agents = [running('a', 'ejecutor'), running('b', 'ejecutor'), running('c', 'ejecutor')]

  const troupe = troupeOf(agents)

  assert.deepEqual(troupe?.map(member => [member.agent.id, member.animal.id, member.lane]),
    [['a', 'bee', 0], ['b', 'bee', 1], ['c', 'bee', 2]])
})

test('agents that are not working take no lane', () => {
  const agents = [{ id: 'a', type: 'ejecutor', status: 'idle' }, running('b', 'ejecutor')]

  assert.deepEqual(troupeOf(agents)?.map(member => member.lane), [0, 0])
})

test('every animal has a job', () => {
  assert.deepEqual(ALL_TYPES.map(type => animalFor(type)?.id).filter(id => !JOB_IDS.includes(id)), [])
})

test('a working animal never leaves the scene', () => {
  for (const [width, height] of WINDOWS) {
    const scene = sceneOf(width, height)
    for (const id of JOB_IDS) {
      for (const time of times) {
        const spot = workMotion({ scene, size: 'small', animalId: id, time, number: 3, lane: 4 })
        const inside = spot && spot.x >= 0 && spot.x + CELLS.small.width <= scene.width
          && spot.y >= 0 && spot.y + CELLS.small.height <= scene.height
        assert.ok(inside, `${width} ${id} ${time}`)
      }
    }
  }
})

test('a working animal moves in small steps and gets somewhere', () => {
  const scene = SCENE()
  for (const id of JOB_IDS) {
    const spots = Array.from({ length: 900 }, (_, step) =>
      workMotion({ scene, size: 'big', animalId: id, time: step * MOVE_MS, number: 1, lane: 0 }))
    const steps = spots.slice(1).map((spot, index) => Math.hypot(spot.x - spots[index].x, spot.y - spots[index].y))
    const xs = spots.map(spot => spot.x)

    assert.ok(Math.max(...steps) < 30, `${id} ${Math.max(...steps)}`)
    assert.ok(Math.max(...xs) - Math.min(...xs) > 40, id)
  }
})

test('a working animal looks where it goes and carries its load one way', () => {
  const scene = SCENE()
  const spots = Array.from({ length: 900 }, (_, step) =>
    workMotion({ scene, size: 'big', animalId: 'bee', time: step * MOVE_MS, number: 1, lane: 0 }))
  const pairs = spots.slice(1).map((spot, index) => [spots[index], spot])

  assert.ok(pairs.every(([a, b]) => b.x - a.x < 1 || b.facing === 'right'))
  assert.ok(pairs.every(([a, b]) => a.x - b.x < 1 || b.facing === 'left'))
  assert.ok(spots.some(spot => spot.load) && spots.some(spot => !spot.load))
})

test('two animals of one job are apart at the same moment', () => {
  const scene = SCENE()
  const at = (number, lane) => workMotion({ scene, size: 'big', animalId: 'bee', time: 5000, number, lane })

  assert.notDeepEqual([at(1, 0)?.x, at(1, 0)?.y], [at(2, 1)?.x, at(2, 1)?.y])
})

test('the stations of the jobs are inside the scene and drawn for day and night', () => {
  for (const [width, height] of WINDOWS) {
    const scene = sceneOf(width, height)
    const stations = stationsOf(scene) ?? []

    assert.equal(stations.length, STATION_ITEMS?.length)
    for (const station of stations) {
      assert.ok(station.x >= 0 && station.x + station.width <= scene.width, `${width} ${station.item}`)
      assert.ok(station.y >= 0 && station.y + station.height <= scene.height, `${width} ${station.item}`)
    }
  }
  const files = [false, true].flatMap(isDark => (STATION_ITEMS ?? []).map(item => sceneryFor(isDark).file(item)))
  assert.deepEqual(files.filter(file => !existsSync(new URL(`../agentes-claude/granja3d/${file}`, import.meta.url))), [])
})

test('an animal walking to the right uses the mirrored row', () => {
  assert.deepEqual(spriteFor('bee', 'walk', 7, 'right'), { file: 'bee.png', sheet: 'main', column: 7, row: 1 })
  assert.deepEqual(spriteFor('bee', 'walk', 7, 'left'), { file: 'bee.png', sheet: 'main', column: 7, row: 0 })
})

test('what an animal carries back has its picture', () => {
  const scene = SCENE()
  const loads = new Set(['bee', 'octopus', 'monkey', 'horse'].flatMap(animalId =>
    Array.from({ length: 200 }, (_, step) =>
      workMotion({ scene, size: 'big', animalId, time: step * 250, number: 1, lane: 0 }).load)))
  loads.delete(null)

  assert.equal(loads.size, 3)
  assert.deepEqual([...loads].filter(file => !existsSync(imageUrl(file))), [])
})

test('a worker walks on its route and does its job at each end', () => {
  const scene = SCENE()
  const motions = Array.from({ length: 400 }, (_, step) =>
    workMotion({ scene, size: 'big', animalId: 'monkey', time: step * FRAME_MS, number: 1, lane: 0 }))
  const starts = motions.filter((motion, index) => motion.isWorking && motion.isWorking !== motions[index - 1]?.isWorking)

  assert.ok(motions.some(motion => motion.isWorking))
  assert.ok(motions.some(motion => !motion.isWorking))
  assert.ok(starts.slice(1).every(motion => motion.frame === 0))
  assert.ok(motions.every(motion => motion.frame >= 0 && motion.frame < MOTIONS.work.frames))
})

test('the ground line of a hopper does not jump with it', () => {
  const scene = SCENE()
  const hop = time => workMotion({ scene, size: 'big', animalId: 'rabbit', time, number: 1, lane: 0 })
  const lifts = Array.from({ length: 100 }, (_, step) => hop(step * 100))
    .map(motion => motion.ground - (motion.y + CELLS.big.headroom + CELLS.big.image))

  assert.ok(lifts.every(lift => lift >= -1))
  assert.ok(lifts.some(lift => lift > 4))
})

const insideBy = (ellipse, x, y) => ((x - ellipse.cx) / ellipse.rx) ** 2 + ((y - ellipse.cy) / ellipse.ry) ** 2
const feetOf = (spot, size) => [spot.x + CELLS[size].width / 2, spot.y + CELLS[size].headroom + CELLS[size].image]

test('each animal has its habitat', () => {
  const habitats = ['planificador', 'security-test', 'ejecutor', 'revisor', 'tester'].map(type => habitatOf(animalFor(type).id))

  assert.deepEqual(habitats, ['agua', 'agua', 'aire', 'aire', 'tierra'])
})

test('resting places respect the water', () => {
  for (const [width, height] of WINDOWS) {
    const scene = sceneOf(width, height)
    const { water, shore } = pondZonesOf(scene.pond) ?? {}
    for (const size of ['big', 'small']) {
      const wet = slotsOf(scene, size, 'agua')

      assert.ok(wet.length > 0 || size === 'big', `${width} ${size}`)
      assert.ok(wet.every(slot => insideBy(water, ...feetOf(slot, size)) <= 1), `${width} ${size} water`)
      assert.ok(slotsOf(scene, size).every(slot => insideBy(shore, ...feetOf(slot, size)) > 1), `${width} ${size} land`)
    }
  }
})

test('water animals work in the water and land animals never step on it', () => {
  for (const [width, height] of WINDOWS) {
    const scene = sceneOf(width, height)
    const { water, shore } = pondZonesOf(scene.pond) ?? {}
    for (const id of JOB_IDS.filter(id => habitatOf(id) !== 'aire')) {
      const isWet = habitatOf(id) === 'agua'
      for (const time of times) {
        const spot = workMotion({ scene, size: 'small', animalId: id, time, number: 2, lane: 3 })
        const inside = insideBy(isWet ? water : shore, ...feetOf(spot, 'small'))

        assert.ok(isWet ? inside <= 1.05 : inside > 1, `${width} ${id} ${time} ${inside}`)
      }
    }
  }
})

const agentIn = status => ({ sessionId: 's', id: 'a', status })
const lifeAfter = steps => steps.reduce((life, [status, now], index) =>
  updateLife(life, [agentIn(status)], now, index === 0), new Map())
const phasesAt = (life, times) => times.map(time => phaseAt(life.get('s/a'), time)?.phase)

test('agents already working when the window opens do not enter', () => {
  assert.deepEqual(phasesAt(lifeAfter([['running', 1000]]), [1000]), ['dentro'])
})

test('a new agent takes a while to get in', () => {
  const life = updateLife(updateLife(new Map(), [], 0, true), [agentIn('running')], 1000, false)

  assert.deepEqual(phasesAt(life, [1000, 3499, 3500]), ['entrando', 'entrando', 'dentro'])
})

test('a finished agent celebrates, walks out and is gone', () => {
  const life = lifeAfter([['running', 0], ['done', 1000]])

  assert.deepEqual(phasesAt(life, [1000, 2500, 4999, 5000]), ['celebrando', 'saliendo', 'saliendo', 'fuera'])
})

test('a stopped agent leaves without celebrating', () => {
  const life = lifeAfter([['running', 0], ['stopped', 1000]])

  assert.deepEqual(phasesAt(life, [1000, 3500]), ['saliendo', 'fuera'])
})

test('agents that had already ended are not in the farm, and a resumed one enters again', () => {
  const gone = lifeAfter([['done', 0]])
  const back = lifeAfter([['done', 0], ['running', 1000]])

  assert.deepEqual(phasesAt(gone, [0]), ['fuera'])
  assert.deepEqual(phasesAt(back, [1000]), ['entrando'])
})

const travelAt = (habitat, phase, share) => {
  const scene = SCENE()
  const target = { x: 600, y: 200, scale: 1, facing: 'left' }

  return { scene, target, spot: travelSpot({ scene, size: 'big', habitat, phase, share, origin: target }) }
}

test('a walker comes in through the gate and ends at its spot', () => {
  const { scene, target, spot: start } = travelAt('tierra', 'entrando', 0)
  const { spot: end } = travelAt('tierra', 'entrando', 1)

  assert.ok(Math.abs(start.x + CELLS.big.width / 2 - gateOf(scene).x - gateOf(scene).width / 2) < 2)
  assert.deepEqual([end.x, end.y], [target.x, target.y])
})

test('a flyer comes from the sky and leaves to it', () => {
  assert.equal(travelAt('aire', 'entrando', 0).spot.y, 0)
  assert.equal(travelAt('aire', 'saliendo', 1).spot.y, 0)
})

test('a swimmer comes up from the water where it lives and dives to leave', () => {
  const { target, spot: start } = travelAt('agua', 'entrando', 0)
  const { spot: end } = travelAt('agua', 'saliendo', 1)

  assert.deepEqual([start.x, start.y, start.sink], [target.x, target.y, 1])
  assert.deepEqual([end.x, end.y, end.sink], [target.x, target.y, 1])
})

test('the gate is clear of the pond', () => {
  for (const [width, height] of WINDOWS) {
    const scene = sceneOf(width, height)
    const gate = gateOf(scene)

    assert.ok(gate.x >= 0 && gate.x + gate.width <= scene.pond.x, `${width}`)
  }
})

test('labels that would cover each other are stacked inside the scene', () => {
  const scene = SCENE()
  const wanted = Array.from({ length: 6 }, (_, index) => ({ x: 300 + index * 5, y: index < 3 ? 100 : scene.height - 20, width: 100, height: 17 }))

  const labels = labelSpots(wanted, scene.height) ?? []

  assert.equal(labels.length, wanted.length)
  assert.ok(labels.every((label, index) => labels.slice(index + 1).every(other => !overlap(label, other))))
  assert.ok(labels.every(label => label.y >= 0 && label.y + label.height <= scene.height))
})

test('a label with room stays where it was asked', () => {
  const wanted = [{ x: 10, y: 50, width: 40, height: 17 }, { x: 200, y: 50, width: 40, height: 17 }]

  assert.deepEqual(labelSpots(wanted, 400), wanted)
})

test('a bubble is shown only where it covers nothing', () => {
  const blocked = [{ x: 0, y: 100, width: 100, height: 20 }]
  const wanted = [
    { x: 10, y: 105, width: 80, height: 18 },
    { x: 200, y: 50, width: 80, height: 18 },
    { x: 220, y: 55, width: 80, height: 18 },
    null,
  ]

  assert.deepEqual(bubbleSpots(wanted, blocked), [null, wanted[1], null, null])
})

test('the legs of a hopper also move forward on the way back', () => {
  const scene = SCENE()
  for (const animalId of ['pig', 'rabbit', 'squirrel']) {
    const spots = Array.from({ length: 900 }, (_, step) =>
      workMotion({ scene, size: 'big', animalId, time: step * 50, number: 1, lane: 0 }))
    const steps = spots.slice(1).map((spot, index) => [spots[index], spot])
      .filter(([a, b]) => !a.isWorking && !b.isWorking && a.facing === b.facing && a.frame !== b.frame)
    const backwards = facing => steps.filter(([a, b]) => b.facing === facing
      && (b.frame - a.frame + MOTIONS.walk.frames) % MOTIONS.walk.frames > MOTIONS.walk.frames / 2)

    for (const facing of ['left', 'right']) {
      assert.ok(steps.some(([, b]) => b.facing === facing), `${animalId} ${facing}`)
      assert.equal(backwards(facing).length, 0, `${animalId} ${facing}`)
    }
  }
})

test('a load is not drawn while the job is being done', () => {
  const scene = SCENE()
  for (const animalId of ['bee', 'horse', 'octopus']) {
    const spots = Array.from({ length: 900 }, (_, step) =>
      workMotion({ scene, size: 'big', animalId, time: step * 100, number: 1, lane: 0 }))

    assert.ok(spots.some(spot => spot.load), animalId)
    assert.ok(spots.every(spot => !(spot.load && spot.isWorking)), animalId)
  }
})

test('two different jobs are never done on the same spot', () => {
  for (const [width, height] of [[900, 500], [1062, 640], [1512, 850]]) {
    const scene = sceneOf(width, 841, height)
    // The dog is left out: it roams all over the ground looking for its bone.
    const spots = JOB_IDS.filter(id => id !== 'dog').flatMap(id => {
      const found = []
      for (let time = 0; time < 200000; time += 200) {
        const spot = workMotion({ scene, size: 'big', animalId: id, time, number: 1, lane: 0 })
        if (spot.isWorking && !found.some(other => Math.hypot(other.x - spot.x, other.y - spot.y) < 5)) {
          found.push({ id, x: spot.x, y: spot.y })
        }
      }
      return found
    })
    const hidden = spots.flatMap(a => spots
      .filter(b => a.id < b.id && Math.abs(a.x - b.x) < CELLS.big.width / 2 && Math.abs(a.y - b.y) < CELLS.big.image / 2)
      .map(b => `${a.id}-${b.id}`))

    assert.deepEqual(hidden, [], `${width}x${height}`)
  }
})

test('an idle agent is told in amber, readable on light and dark', async () => {
  const { idleColor } = await import('../agentes-claude/animales.js')
  const rgb = color => [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16))
  const luminance = color => rgb(color)
    .map(value => value / 255)
    .map(value => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
    .reduce((total, value, channel) => total + value * [0.2126, 0.7152, 0.0722][channel], 0)
  const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

  for (const [isDark, background] of [[true, '#1a1b1f'], [false, '#ffffff']]) {
    const [red, green, blue] = rgb(idleColor(isDark))
    // Amber: clearly more green than a red of error.
    assert.ok(green > red * 0.6 && blue < green, idleColor(isDark))
    assert.ok(contrast(idleColor(isDark), background) >= 4.5, `${idleColor(isDark)} on ${background}`)
  }
})

test('two chicks on the farm look different, and each keeps its look', async () => {
  const { assignVariants } = await import('../agentes-claude/animales.js')
  const chick = key => ({ key, animalId: 'chick' })
  const both = assignVariants(new Map(), [chick('a'), { key: 'd', animalId: 'dog' }, chick('b')])

  assert.deepEqual([both.get('a'), both.get('d'), both.get('b')], ['chick', 'dog', 'chickb'])
  // The first leaves: the second keeps its cap and the next one takes the free look.
  const later = assignVariants(both, [chick('b'), chick('c')])
  assert.deepEqual([...later], [['b', 'chickb'], ['c', 'chick']])
})

// Herdr keeps only some 130 pictures that are not on screen: one file for each frame made them blink.
// Two sheets for each animal: what a working one alternates all the time, and the rest, to save memory.
test('walking and working share one sheet, celebrating and sleeping another', () => {
  const cellsOf = poses => poses.flatMap(pose => ['left', 'right'].flatMap(facing =>
    Array.from({ length: MOTIONS[pose]?.frames ?? 1 }, (_, frame) => spriteFor('owl', pose, frame, facing))))

  for (const [poses, file] of [[['walk', 'work'], 'owl.png'], [['celebrate', 'sleep'], 'owl-end.png']]) {
    const cells = cellsOf(poses)

    assert.deepEqual([...new Set(cells.map(cell => cell.file))], [file])
    const sheet = file.includes('-end') ? 'end' : 'main'
    assert.ok(cells.every(({ column, row }) => column < SHEET.columns[sheet] && row < SHEET.rows[sheet]))
  }
  const moving = ['walk', 'work', 'celebrate'].flatMap(pose => cellsOf([pose]).map(cell => `${cell.file} ${cell.column},${cell.row}`))
  assert.equal(new Set(moving).size, moving.length)
})

// The bottom fence took the gap between two lanes away: two dogs were drawn as one.
test('two animals of one job never do it on top of each other', () => {
  for (const [width, height] of [[900, 500], [1062, 640], [1512, 850]]) {
    const scene = sceneOf(width, 841, height)
    // Each dog has a route of its own number, checked apart.
    for (const id of JOB_IDS.filter(id => id !== 'dog')) {
      const spotsOf = lane => times.concat(times.map(time => time + 120000))
        .map(time => workMotion({ scene, size: 'big', animalId: id, time, number: 1, lane }))
        .filter(spot => spot.isWorking)
      const lanes = [0, 1, 2].map(spotsOf)
      // Same number and time: the same end of the route, at the same moment.
      for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) {
        const hidden = lanes[a].filter((spot, index) =>
          Math.abs(spot.x - lanes[b][index].x) < CELLS.big.width / 4 && Math.abs(spot.y - lanes[b][index].y) < CELLS.big.image / 4)
        assert.equal(hidden.length, 0, `${width}x${height} ${id} ${a}/${b}`)
      }
    }
  }
})

test('a lane beside the route walks as smoothly as the route and never backwards', () => {
  for (const [width, height] of [[900, 500], [1062, 640], [1512, 850]]) {
    const scene = sceneOf(width, 841, height)
    for (const id of JOB_IDS) {
      for (const lane of [1, 2]) {
        const spots = Array.from({ length: 900 }, (_, step) =>
          workMotion({ scene, size: 'big', animalId: id, time: step * MOVE_MS, number: 1, lane }))
        const pairs = spots.slice(1).map((spot, index) => [spots[index], spot])
        const jumps = pairs.filter(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y) >= 30)
        const backwards = pairs.filter(([a, b]) => (b.x - a.x >= 1 && b.facing !== 'right') || (a.x - b.x >= 1 && b.facing !== 'left'))

        assert.deepEqual([jumps.length, backwards.length], [0, 0], `${width}x${height} ${id} lane ${lane}`)
      }
    }
  }
})

test('a slow animal advances evenly, without pixel steps', () => {
  const scene = SCENE()
  const spots = Array.from({ length: 900 }, (_, step) =>
    workMotion({ scene, size: 'big', animalId: 'turtle', time: step * MOVE_MS, number: 1, lane: 0 }))
  const steps = spots.slice(1).map((spot, index) => ({ x: spot.x - spots[index].x, still: spot.isWorking || spots[index].isWorking }))
  const changes = steps.slice(1).flatMap((step, index) =>
    step.still || steps[index].still ? [] : [Math.abs(step.x - steps[index].x)])

  assert.ok(changes.length > 100)
  assert.ok(Math.max(...changes) < 0.5, `${Math.max(...changes)}`)
})

test('no animal jumps at any point of its cycle, sampled as finely as the screen', () => {
  const FRAME = 16
  for (const [width, height] of [[900, 500], [1512, 850]]) {
    const scene = sceneOf(width, 841, height)
    for (const id of JOB_IDS) {
      let previous = null
      for (let time = 0; time < 150000; time += FRAME) {
        const spot = workMotion({ scene, size: 'big', animalId: id, time, number: 2, lane: 0 })
        const step = previous ? Math.hypot(spot.x - previous.x, spot.y - previous.y) : 0
        assert.ok(step < 5, `${width} ${id} at ${time}: ${step}`)
        previous = spot
      }
    }
  }
})

test('the farm moves ten times a second and glides a bit longer than a tick', () => {
  assert.ok(MOVE_MS <= 100)
  assert.equal(MOVE_MS % FRAME_MS, 0)
  assert.ok(GLIDE_MS > MOVE_MS && GLIDE_MS <= MOVE_MS * 1.5)
})

test('a box glides only from a recent position of the same life', () => {
  const last = { anchor: 'job/big', time: 1000 }

  assert.equal(isContinuous(last, { anchor: 'job/big', time: 1100 }), true)
  assert.equal(isContinuous(undefined, { anchor: 'job/big', time: 1100 }), false)
  assert.equal(isContinuous(last, { anchor: 'rest/3/big', time: 1100 }), false)
  assert.equal(isContinuous(last, { anchor: 'job/big', time: 9000 }), false)
})

// The part of each picture a tool must touch, as fractions of its box.
const SURFACES = {
  caballete: { x: [0.26, 0.77], y: [0.23, 0.64] },
  paja: { x: [0.03, 0.82], y: [0.28, 0.9] },
  flores: { x: [0.05, 0.95], y: [0.3, 0.7] },
}
// Where the tool of each animal is in its frame, looking left, through its whole swing.
const TOOLS = {
  peacock: { item: 'caballete', x: 0.01, y: [0.41, 0.74] },
  pig: { item: 'paja', x: 0.18, y: [0.75, 0.75] },
  horse: { item: 'paja', x: 0.15, y: [0.65, 0.65] },
  bee: { item: 'flores', x: 0.33, y: [0.85, 0.85] },
}
const TOUCH_SCENES = [[320, 600], [375, 700], [900, 500], [1062, 640], [1512, 850]]

const toolPoint = (spot, size, tool, height) => {
  const side = CELLS[size].image * spot.scale
  const left = spot.x + (CELLS[size].width - side) / 2
  const top = spot.y + CELLS[size].headroom + CELLS[size].image - side

  return { x: left + side * (spot.facing === 'left' ? tool.x : 1 - tool.x), y: top + side * height }
}

const workingSpots = ({ scene, size, animalId, lane }) =>
  times.map(time => workMotion({ scene, size, animalId, time, number: 1, lane })).filter(spot => spot.isWorking)

test('every tool touches its object while the job is being done', () => {
  for (const [width, height] of TOUCH_SCENES) {
    const scene = sceneOf(width, height)
    for (const [animalId, tool] of Object.entries(TOOLS)) {
      for (const size of ['big', 'small']) {
        for (const lane of [0, 1, 2, 3]) {
          const spots = workingSpots({ scene, size, animalId, lane })
          const label = `${width} ${animalId} ${size} lane ${lane}`
          assert.ok(spots.length > 0, label)
          for (const spot of spots) {
            const prop = spot.prop ?? stationsOf(scene).find(station => station.item === tool.item)
            const surface = SURFACES[tool.item]
            for (const swing of tool.y) {
              const point = toolPoint(spot, size, tool, swing)
              const u = (point.x - prop.x) / prop.width
              const v = (point.y - prop.y) / prop.height
              assert.ok(u >= surface.x[0] && u <= surface.x[1], `${label}: x ${u}`)
              assert.ok(v >= surface.y[0] && v <= surface.y[1], `${label}: y ${v} swing ${swing}`)
            }
            assert.ok(prop.x >= 0 && prop.x + prop.width <= scene.width, `${label}: prop inside`)
            // Standing props are behind whoever works on them; flat ones are under everybody.
            if (tool.item !== 'flores') assert.ok(spot.ground > prop.y + prop.height * 0.7, `${label}: in front`)
          }
        }
      }
    }
  }
})

test('a job with an object is done only at the end that has it', () => {
  const scene = SCENE()
  for (const animalId of Object.keys(TOOLS)) {
    const spots = workingSpots({ scene, size: 'big', animalId, lane: 0 })

    assert.equal(new Set(spots.map(spot => `${Math.round(spot.x)},${Math.round(spot.y)},${spot.facing}`)).size, 1, animalId)
  }
})

test('two painters share a canvas from both sides and a third one gets its own', () => {
  const scene = SCENE()
  const [first, second, third] = [0, 1, 2].map(lane => workingSpots({ scene, size: 'big', animalId: 'peacock', lane })[0])

  assert.notEqual(first.facing, second.facing)
  assert.deepEqual([first.prop, second.prop], [null, null])
  assert.equal(third.prop?.item, 'caballete')
})

const dogAt = (scene, time, number = 1, size = 'big') => workMotion({ scene, size, animalId: 'dog', time, number, lane: 0 })
const DOG_SCENES = [[375, 700], [900, 500], [1512, 850]]
const dogTimes = Array.from({ length: 4000 }, (_, step) => step * 100)

test('a searching dog digs here and there all over the ground', () => {
  const scene = SCENE()
  const spots = dogTimes.map(time => dogAt(scene, time))
  const digs = new Set(spots.filter(spot => spot.isWorking).map(spot => `${Math.round(spot.x)},${Math.round(spot.y)}`))
  const xs = spots.map(spot => spot.x)
  const ys = spots.map(spot => spot.y)

  assert.ok(digs.size >= 6, `${digs.size}`)
  assert.ok(Math.max(...xs) - Math.min(...xs) > scene.width * 0.5)
  assert.ok(Math.max(...ys) - Math.min(...ys) > (scene.height - scene.horizon) * 0.35)
})

test('a searching dog never steps on the water or through a standing thing', () => {
  for (const [width, height] of DOG_SCENES) {
    const scene = sceneOf(width, height)
    const { shore } = pondZonesOf(scene.pond)
    const things = stationFootprints(scene)
    for (const number of [1, 2, 7]) {
      for (const time of dogTimes) {
        const [x, y] = feetOf(dogAt(scene, time, number, 'small'), 'small')
        assert.ok(insideBy(shore, x, y) > 1, `${width} ${number} ${time} water`)
        assert.ok(things.every(thing => x < thing.x || x > thing.x + thing.width || y < thing.y || y > thing.y + thing.height),
          `${width} ${number} ${time} thing`)
      }
    }
  }
})

test('each dog has a route of its own, the same every time', () => {
  const scene = SCENE()
  const route = number => dogTimes.slice(0, 300).map(time => [dogAt(scene, time, number).x, dogAt(scene, time, number).y])

  assert.deepEqual(route(1), route(1))
  assert.notDeepEqual(route(1), route(2))
})

const holesAt = (time, extra = {}) => holesOf({ scene: SCENE(), size: 'big', number: 1, time, ...extra })

test('a hole grows while it is dug, stays for a while and goes away', () => {
  const scene = SCENE()
  const from = 1_000_000
  const startsDigging = dogTimes.map(time => from + time)
    .find(time => dogAt(scene, time).isWorking && !dogAt(scene, time - 100).isWorking)
  const newest = time => holesAt(time, { from: startsDigging - 100 })[0]

  assert.equal(holesAt(startsDigging - 200, { from: startsDigging - 200 }).length, 0)
  assert.ok(newest(startsDigging + 300).size < newest(startsDigging + 2000).size)
  assert.equal(newest(startsDigging + 3000).opacity, 1)
  const gone = holesAt(startsDigging + 2400 + HOLE_MS + 100, { from: startsDigging - 100, until: startsDigging + 100 })
  assert.equal(gone.length, 0)
})

test('a dog that stops digging keeps its holes until they fade', () => {
  const stopped = 1_000_000
  const before = holesAt(stopped, { until: stopped })
  const later = holesAt(stopped + 3000, { until: stopped })

  assert.ok(before.length > 0)
  assert.ok(later.length > 0 && later.length <= before.length)
})

test('the holes on screen are few, the newest ones', () => {
  const many = Array.from({ length: MAX_HOLES + 5 }, (_, index) => ({ age: index }))

  assert.deepEqual(capHoles([...many].reverse()).map(hole => hole.age), many.slice(0, MAX_HOLES).map(hole => hole.age))
})

test('the product of an animal has three levels by its context', () => {
  const levels = [undefined, 0, 49999, 50000, 120000, 120001].map(productLevel)

  assert.deepEqual(levels, [null, 1, 1, 2, 2, 3])
})

test('a high context is warned of from 150 thousand tokens', () => {
  assert.deepEqual([undefined, 149999, 150000].map(isContextHigh), [false, false, true])
})

test('the silo adds the context of the agents that tell it', () => {
  assert.equal(contextTotal([{ tokens: 1000 }, { tokens: undefined }, { tokens: 2500 }]), 3500)
  assert.equal(contextTotal([]), 0)
})

test('the silo has four levels and is full at half a million', () => {
  const levels = [0, 166666, 166667, 333334, 499999, 500000, 900000].map(siloLevel)

  assert.deepEqual(levels, [0, 0, 1, 2, 2, 3, 3])
})

test('an exact figure has its thousands apart', () => {
  assert.deepEqual([7, 1000, 1234567].map(formatExact), ['7', '1.000', '1.234.567'])
})

test('the silo stands by the barn and nobody rests or digs on it', () => {
  for (const [width, height] of [[900, 500], [1512, 850]]) {
    const scene = sceneOf(width, height)
    const { silo, barn } = scene

    assert.ok(silo.x >= barn.x && silo.x + silo.width <= scene.width && silo.y >= 0 && silo.height >= barn.height / 2, `${width}`)
    assert.ok(slotsOf(scene, 'big').every(slot => !overlap(boxOf(slot, 'big'), silo)), `${width}`)
  }
})

test('every animal has a product, drawn in three sizes by day and by night, and the silo in four', () => {
  const products = JOB_IDS.map(productOfAnimal)
  const names = products.flatMap(name => [1, 2, 3].map(level => `${name}-${level}`))
    .concat([0, 1, 2, 3].map(level => `silo-${level}`))
  const files = [false, true].flatMap(isDark => names.map(name => sceneryFor(isDark).file(name)))

  assert.equal(new Set(products).size, JOB_IDS.length)
  assert.deepEqual(files.filter(file => !existsSync(new URL(`../agentes-claude/granja3d/${file}`, import.meta.url))), [])
})

const FARM_SIZES = [[320, 600], [375, 700], [900, 500], [1062, 640], [1122, 841, 700], [1512, 850]]
const overlapping = boxes => boxes.flatMap(([name, box], index) =>
  boxes.slice(index + 1).filter(([, other]) => overlap(box, other)).map(([other]) => `${name}/${other}`))
const thingsOf = scene => [
  ['granero', scene.barn], ['silo', scene.silo], ['arbol', scene.tree], ['cartel', scene.sign],
  ...stationsOf(scene).map(station => [station.item, station]),
]

test('no thing of the farm covers another one, in wide and in narrow windows', () => {
  for (const size of FARM_SIZES) {
    const scene = sceneOf(...size)

    assert.deepEqual(overlapping(thingsOf(scene)), [], `${size}`)
    for (const [name, box] of thingsOf(scene)) {
      assert.ok(box.x >= 0 && box.x + box.width <= scene.width && box.y >= 0 && box.y + box.height <= scene.height, `${size} ${name}`)
    }
  }
})

const crew = ids => ids.map((animalId, index) => ({ key: `k${index}`, animalId }))
const centerOf = box => [box.x + box.width / 2, box.y + box.height / 2]

test('every product has a place of its own, covering nothing', () => {
  const agents = crew([...JOB_IDS, 'bee', 'bee', 'peacock'])
  for (const size of FARM_SIZES) {
    const scene = sceneOf(...size)

    // A window this narrow draws its animals small when there are this many.
    const spots = productSpots({ scene, size: scene.width > 600 ? 'big' : 'small', agents })

    assert.deepEqual([...spots.keys()].sort(), agents.map(agent => agent.key).sort(), `${size}`)
    const piles = [...spots].map(([key, box]) => [key, box])
    assert.deepEqual(overlapping([...thingsOf(scene), ...piles]).filter(pair => pair.includes('k')), [], `${size}`)
    assert.ok(piles.every(([, box]) => box.x >= 0 && box.x + box.width <= scene.width && box.y >= 0 && box.y + box.height <= scene.height), `${size}`)
  }
})

test('a product stands beside the object of its job', () => {
  const scene = sceneOf(1512, 850)
  const objects = { bee: 'colmena', monkey: 'caseta', owl: 'papeles', pig: 'paja', horse: 'paja', squirrel: 'huellas', dog: 'bosque' }
  const agents = crew(Object.keys(objects))

  const spots = productSpots({ scene, size: 'big', agents })

  for (const { key, animalId } of agents) {
    const station = stationsOf(scene).find(other => other.item === objects[animalId])
    const [[x, y], [atX, atY]] = [centerOf(spots.get(key)), centerOf(station)]
    assert.ok(Math.hypot(x - atX, y - atY) < station.width / 2 + 3 * spots.get(key).width, `${animalId} ${Math.hypot(x - atX, y - atY)}`)
  }
})

test('a product stays where it is when others come and go', () => {
  const scene = SCENE()
  const before = productSpots({ scene, size: 'big', agents: crew(['bee', 'bee', 'bee']) })

  const after = productSpots({ scene, size: 'big', agents: crew(['bee', 'bee', 'bee']).slice(1), previous: before })

  assert.equal(after.size, 2)
  assert.deepEqual([...after], [...before].slice(1))
})

test('a hole is under the paws of the dog, on the side it looks to', () => {
  const scene = SCENE()
  const from = 1_000_000
  const facings = new Set()
  for (const time of dogTimes.map(step => from + step)) {
    const dog = dogAt(scene, time)
    if (!dog.isWorking) continue
    const [hole] = holesAt(time, { from })
    if (!hole) continue
    const picture = CELLS.big.image * dog.scale
    const paws = dog.x + CELLS.big.width / 2 + picture * (dog.facing === 'left' ? -0.17 : 0.17)
    assert.equal(hole.facing, dog.facing)
    assert.ok(Math.abs(hole.x - paws) < 0.5, `${hole.x} ${paws}`)
    assert.ok(Math.abs(hole.width - picture * 0.6) < 0.5, `${hole.width}`)
    facings.add(dog.facing)
  }

  assert.deepEqual([...facings].sort(), ['left', 'right'])
})

test('a resting owl perches, and only the owl does', () => {
  const rest = ['still', 'stopped'].flatMap(pose => ['left', 'right'].map(facing => spriteFor('owl', pose, 3, facing)))

  assert.deepEqual(rest.map(({ file, sheet, column, row }) => [file, sheet, column, row]), [
    ['owl-end.png', 'end', 7, 0], ['owl-end.png', 'end', 7, 1], ['owl-end.png', 'end', 7, 0], ['owl-end.png', 'end', 7, 1],
  ])
  assert.deepEqual(spriteFor('pig', 'still', 3, 'left'), { file: 'pig.png', sheet: 'main', column: 0, row: 0 })
})

test('a route to a station reaches it, wherever the station had to move', () => {
  const ends = { bee: 'colmena', monkey: 'caseta' }
  for (const size of FARM_SIZES) {
    const scene = sceneOf(...size)
    for (const [animalId, item] of Object.entries(ends)) {
      const station = stationsOf(scene).find(other => other.item === item)
      const feet = times.map(time => workMotion({ scene, size: 'small', animalId, time, number: 1, lane: 0 }))
        .map(spot => [spot.x + CELLS.small.width / 2, spot.y + CELLS.small.headroom + CELLS.small.image])
      const nearest = Math.min(...feet.map(([x, y]) =>
        Math.hypot(x - station.x - station.width / 2, y - station.y - station.height * 0.7)))

      assert.ok(nearest <= station.width + CELLS.small.width / 2, `${size} ${animalId} ${nearest}`)
    }
  }
})
