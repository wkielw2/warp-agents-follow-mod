import { test } from 'node:test'
import assert from 'node:assert/strict'

import { MAIN_LINGER_MS, MAIN_MODEL_IDLE_MS, TOOL_IDLE_MS, buildView, isMainWorking, parseMainTail, parseSessionEntry, pickMains }
  from '../agentes-claude/model.js'
import { MAX_MAIN_SESSIONS, SCAN_BUDGET_MS, createReader } from '../agentes-claude/reader.js'
import { CELLS, FARMER_LOOKS, HOUSE, bedOf, doorOf, gateOf, stationsOf, travelSpot, troughSpot, wayToBed, assignVariants,
  barnDoor, habitatOf, sceneOf, standOf, wayToBarn, workMotion } from '../agentes-claude/animales.js'
import { HARVEST_MS, STAGES, doingOf, settled, stageOf, stepFarmer } from '../agentes-claude/huerto.js'
import { callOf, farmWindow, idOf, nodesOf, recordsOf } from './stubs/farm.js'

const NOW = Date.parse('2026-01-15T12:00:00.000Z')
// The margin of `animales.js` between the pane and the farm.
const PAGE_MARGIN = 16
const at = secondsAgo => new Date(NOW - secondsAgo * 1000).toISOString()

const lines = (...entries) => entries.map(JSON.stringify).join('\n')
const prompt = (extra = {}) => ({ type: 'user', timestamp: at(30), message: { content: 'haz algo' }, ...extra })
const said = (stop, content, extra = {}) =>
  ({ type: 'assistant', timestamp: at(20), message: { stop_reason: stop, content }, ...extra })
const toolUse = (name = 'Bash', id = 't1') => ({ type: 'tool_use', id, name, input: { command: 'secreto' } })
const toolResult = (id = 't1') => prompt({ message: { content: [{ type: 'tool_result', tool_use_id: id }] } })
const text = { type: 'text', text: 'hecho' }

const isOpen = (...entries) => parseMainTail(lines(...entries)).isOpen

test('a prompt, a pending tool or a tool result leaves the turn open', () => {
  assert.equal(isOpen(prompt()), true)
  assert.equal(isOpen(prompt(), said('tool_use', [toolUse()])), true)
  assert.equal(isOpen(said('tool_use', [toolUse()]), toolResult()), true)
})

test('a final answer closes the turn', () => {
  assert.equal(isOpen(prompt(), said('end_turn', [text])), false)
})

test('the end of the turn written by Claude Code closes it', () => {
  assert.equal(isOpen(prompt(), { type: 'system', subtype: 'turn_duration', timestamp: at(1) }), false)
})

test('thinking alone does not close the turn: the answer is still being written', () => {
  assert.equal(isOpen(prompt(), said('end_turn', [{ type: 'thinking' }])), true)
})

test('an interruption, an API error and a local command leave no turn open', () => {
  assert.equal(isOpen(prompt({ message: { content: '[Request interrupted by user]' } })), false)
  assert.equal(isOpen(prompt(), said('stop_sequence', [text], { isApiErrorMessage: true })), false)
  assert.equal(isOpen(said('end_turn', [text]),
    prompt({ isMeta: true, message: { content: '<local-command-caveat>x' } }),
    prompt({ message: { content: '<command-name>/model</command-name>' } }),
    prompt({ message: { content: '<local-command-stdout>x' } })), false)
})

test('a message from another agent opens a turn although it is marked as meta', () => {
  assert.equal(isOpen(said('end_turn', [text]), prompt({ isMeta: true, origin: { kind: 'peer' } })), true)
})

test('a question to the person is not work', () => {
  const read = parseMainTail(lines(prompt(), said('tool_use', [toolUse('AskUserQuestion')])))

  assert.equal(read.isOpen, false)
})

test('the action of a pending command says nothing of the command', () => {
  const read = parseMainTail(lines(prompt(), said('tool_use', [toolUse()])))

  assert.equal(read.action, 'Ejecutando un comando')
  assert.equal(read.isToolPending, true)
})

test('a tail with no turn says so', () => {
  assert.equal(parseMainTail(lines({ type: 'last-prompt' })).hasSignal, false)
})

const session = extra => ({ isOpen: true, isToolPending: false, lastTs: NOW, endedTs: null, ...extra })

test('an open turn silent for too long is not work, longer with a tool running', () => {
  const silent = session({ lastTs: NOW - MAIN_MODEL_IDLE_MS - 1 })

  assert.equal(isMainWorking(silent, NOW, false), false)
  assert.equal(isMainWorking({ ...silent, isToolPending: true }, NOW, false), true)
  assert.equal(isMainWorking(session({ isToolPending: true, lastTs: NOW - TOOL_IDLE_MS - 1 }), NOW, false), false)
})

test('a silent open turn with agents running is still work', () => {
  assert.equal(isMainWorking(session({ lastTs: NOW - TOOL_IDLE_MS - 1 }), NOW, true), true)
})

test('a turn just closed lingers a moment so the farmer does not go and come back', () => {
  const closed = session({ isOpen: false, endedTs: NOW - MAIN_LINGER_MS + 1 })

  assert.equal(isMainWorking(closed, NOW, false), true)
  assert.equal(isMainWorking({ ...closed, endedTs: NOW - MAIN_LINGER_MS - 1 }, NOW, false), false)
})

const main = (sessionId, extra = {}) => ({
  sessionId, cwd: `/demo/${sessionId}`, isOpen: true, isToolPending: true, lastTs: NOW, endedTs: null,
  tokens: 1000, action: 'Leyendo demo.js', ...extra,
})
const record = sessionId => ({
  id: 'a1', sessionId, parentId: null, type: 'revisor', description: '', cwd: '/demo/otra', startedAt: NOW - 5000,
  lastTs: NOW, finished: false, metaMtimeMs: NOW, pendingTool: true, interrupted: false, action: '',
})

test('the view lists the main sessions at work apart from the subagents', () => {
  const view = buildView([record('uno')], NOW, [main('uno'), main('dos'), main('tres', { isOpen: false })])

  assert.deepEqual(view.mains.map(one => [one.sessionId, one.project, one.isSupervising]),
    [['dos', 'dos', false], ['uno', 'otra', true]])
  assert.equal(view.activeCount, 1)
  assert.equal(view.sessionCount, 1)
})

test('at most four farmers, and whoever is in keeps its place', () => {
  const mains = ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({ sessionId: id, lastTs: NOW - index }))

  const picked = pickMains(['e'], mains).map(one => one.sessionId)

  assert.deepEqual(picked, ['e', 'a', 'b', 'c'])
})

const ROOT = '/home/demo/.claude/projects'
const fileOf = id => `${ROOT}/proyecto/${id}.jsonl`

// Virtual disk of main transcripts: `find` lists them all, `head` and `tail` read their text.
const disk = (sessions, now) => {
  const calls = []
  const files = new Map(sessions.map(one => [fileOf(one.id), one]))
  const exec = async (command, args) => {
    const name = command.split('/').at(-1)
    calls.push([name, ...args])
    if (name === 'find') {
      return { code: 0, stderr: '', stdout: [...files].map(([path, one]) =>
        `${one.mtime ?? 100}\t${one.size ?? 500}\t${path}\n`).join('') }
    }
    const one = files.get(args.at(-1))
    if (one.fails) return { code: 1, stdout: '', stderr: 'denied' }
    const stdout = name === 'head'
      ? lines(prompt({ cwd: `/demo/${one.id}` }))
      : Number(args[1]) > 262144 && one.largeTail ? one.largeTail : one.tail

    return { code: 0, stdout, stderr: '' }
  }
  const reader = createReader({ exec, exists: async () => true, readdir: async () => [], home: '/home/demo', now })

  return { calls, files, reader, names: () => calls.map(call => call[0]) }
}

const openTail = lines(prompt())

test('the main transcripts are read with their folder, and again only when they change', async () => {
  const { reader, names, files } = disk([{ id: 'uno', tail: openTail }])

  const [first] = await reader.scanMain([ROOT])
  await reader.scanMain([ROOT])
  files.get(fileOf('uno')).mtime = 200
  await reader.scanMain([ROOT])

  assert.equal(first.sessionId, 'uno')
  assert.equal(first.cwd, '/demo/uno')
  assert.equal(first.isOpen, true)
  assert.deepEqual(names(), ['find', 'tail', 'head', 'find', 'find', 'tail'])
})

test('only the transcripts beside the project folders are looked for, and recent ones', async () => {
  const { reader, calls } = disk([])

  await reader.scanMain([ROOT])

  assert.deepEqual(calls[0].slice(1, 12),
    [ROOT, '-mindepth', '2', '-maxdepth', '2', '-type', 'f', '-name', '*.jsonl', '-mmin', '-65'])
})

test('only the most recent sessions are read', async () => {
  const { reader } = disk(Array.from({ length: MAX_MAIN_SESSIONS + 3 }, (_, index) =>
    ({ id: `s${index}`, mtime: 100 + index, tail: openTail })))

  const mains = await reader.scanMain([ROOT])

  assert.equal(mains.length, MAX_MAIN_SESSIONS)
  assert.ok(mains.every(one => one.sessionId !== 's0'))
})

test('a tail taken up by one huge line is read further back', async () => {
  const { reader } = disk([{ id: 'uno', size: 900000, tail: 'cortada', largeTail: openTail }])

  const [read] = await reader.scanMain([ROOT])

  assert.equal(read.isOpen, true)
})

test('with no turn at all in sight the last known turn stays', async () => {
  const { reader, files } = disk([{ id: 'uno', tail: openTail }])
  await reader.scanMain([ROOT])
  Object.assign(files.get(fileOf('uno')), { mtime: 200, tail: 'cortada' })

  const [read] = await reader.scanMain([ROOT])

  assert.equal(read.isOpen, true)
})

test('a session that cannot be read is left out without failing the others', async () => {
  const { reader } = disk([{ id: 'uno', fails: true }, { id: 'dos', tail: openTail }])

  const mains = await reader.scanMain([ROOT])

  assert.deepEqual(mains.map(one => one.sessionId), ['dos'])
})

const scene = sceneOf(1470, 841)
const feetOf = motion => ({ x: motion.x + CELLS.big.width / 2, y: motion.y + CELLS.big.headroom + CELLS.big.image })
const WAY = { toBarn: 100, toBed: 200 }
const step = (state, dt, isAsleep) => stepFarmer(state, { ...WAY, dt, isAsleep, speed: 50 })
const doing = (state, isAsleep) => doingOf(state, { ...WAY, isAsleep })
const awake = (worked = 0) => settled({ ...WAY, isAsleep: false, worked })

const ids = (count, from = 0) => Array.from({ length: count }, (_, index) => `toolu_${from + index}`)
const work = (state, actionIds, dt = 100) => stepFarmer(state, { ...WAY, dt, isAsleep: false, speed: 50, actionIds })

test('the crop grows with each action of the session, not with time', () => {
  assert.equal(stageOf(work(awake(), [], 600000)), 1)
  assert.deepEqual([4, 5, 15, 30].map(count => stageOf(work(awake(), ids(count)))), [1, 2, 3, 4])
  assert.deepEqual([1, 5, 15].map(count => doing(work(awake(), ids(count)), false)), ['sow', 'water', 'work'])
  assert.deepEqual(new Set([1, 8000, 16000].map(dt => doing(work(awake(), ids(30), dt), false))), new Set(['work', 'water']))
})

test('an action seen in one reading after another grows the crop only once', () => {
  const state = work(work(awake(), ids(3)), ids(5))

  assert.equal(state.seen.length, 5)
  assert.equal(work(state, ids(2, 3)).seen.length, 5)
})

test('what was harvested does not grow the next crop, though its turn is still in sight', () => {
  const harvest = step(work(awake(), ids(20)), HARVEST_MS, true)

  const after = work(step(harvest, 2000, false), ids(22))
  const back = work(work(after, ids(22), 10000), ids(22))

  assert.equal(back.seen.length, 2)
})

test('when the turn ends it harvests, leaves the crop at the barn and goes to bed', () => {
  let state = step(work(awake(), ids(5)), HARVEST_MS / 2, true)
  assert.equal(doing(state, true), 'harvest')
  assert.equal(stageOf(state), 2)
  state = step(state, HARVEST_MS / 2, true)
  assert.equal(stageOf(state), 0)
  assert.equal(doing(state, true), 'carry')
  state = step(state, 2000, true)
  assert.deepEqual([state.walked, state.isCarrying, doing(state, true)], [100, false, 'walk'])
  state = step(state, 9000, true)
  assert.deepEqual([state.walked, doing(state, true)], [300, 'bed'])
})

test('woken with the crop in its arms it delivers it before going back', () => {
  const carrying = step(step(awake(20000), HARVEST_MS, true), 1000, true)

  const delivered = step(carrying, 2000, false)

  assert.deepEqual([doing(carrying, false), delivered.walked, delivered.isCarrying], ['carry', 100, false])
  assert.equal(step(delivered, 2000, false).walked, 0)
})

test('a turn that never reached the plot has nothing to harvest', () => {
  assert.equal(doing(step(awake(0), 1000, true), true), 'walk')
})

test('each farmer has a look and a plot of its own', () => {
  const looks = assignVariants(new Map(), ['a', 'b', 'c', 'd'].map(key => ({ key, animalId: 'farmer' })))

  assert.deepEqual([...looks.values()], FARMER_LOOKS)
  assert.equal(new Set([0, 1, 2, 3].map(look => JSON.stringify(standOf(scene, look)))).size, 4)
})

test('the plots are free ground of the farm, and the way to the barn ends at its door', () => {
  const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
  for (const one of [sceneOf(900, 841, 500), sceneOf(1470, 841), sceneOf(1512, 841, 850), sceneOf(420, 841, 500)]) {
    const things = [one.barn, one.silo, one.pond, one.house, one.sign, troughSpot(one), ...stationsOf(one)]

    assert.ok(one.plots.every(plot => !things.some(thing => overlap(plot, thing))), `${one.width}`)
    assert.ok(one.plots.every(plot => plot.y >= one.barn.y + one.barn.height && plot.x >= 0 && plot.x + plot.width <= one.width))
    const { x, y } = wayToBarn({ scene: one, size: 'big', look: 3 }).at(1)
    assert.deepEqual({ x, y }, barnDoor(one))
  }
})

const read = (app, records, mains) => app.applyReading({ records, unreadable: 0, mains })
const farmMain = (extra = {}) => ({
  sessionId: 'sesion-demo', cwd: '/demo/proyecto-demo', isOpen: true, isToolPending: true, lastTs: Date.now(),
  endedTs: null, tokens: 42000, action: 'Ejecutando un comando', ...extra,
})
const drawn = app => nodesOf(app.farmContent())
const farmersOf = nodes => nodes.filter(node => idOf(node).startsWith('farm-farmer-'))
const silosOf = nodes => callOf(nodes.find(node => idOf(node) === 'farm-silo'), 'tooltip')[0]
const listOf = app => nodesOf(app.render())
const textOf = node => JSON.stringify(node, (key, value) => (typeof value === 'function' ? undefined : value))

test('a main session at work is a farmer that says whose it is, and nothing of its command', () => {
  const { app } = farmWindow()
  read(app, [], [farmMain()])

  const [farmer, ...others] = farmersOf(drawn(app))

  assert.equal(others.length, 0)
  assert.equal(callOf(farmer, 'tooltip')[0],
    'Sesión principal · proyecto-demo · trabajando · contexto 42.000 tokens · Ejecutando un comando')
})

test('a farmer counts neither as a subagent nor in the silo', () => {
  const { app } = farmWindow()
  read(app, recordsOf(1), [farmMain()])

  const nodes = drawn(app)

  assert.match(callOf(farmersOf(nodes)[0], 'tooltip')[0], /supervisando/)
  assert.equal(app.view.activeCount, 1)
  assert.match(silosOf(nodes), /30\.000 tokens/)
})

test('the list names the main session even with no subagents', () => {
  const { app } = farmWindow()
  read(app, [], [farmMain()])

  const list = textOf(listOf(app))

  assert.match(list, /Sesión principal/)
  assert.doesNotMatch(list, /Sin agentes en ejecución/)
})

const openSession = (sessionId = 'sesion-demo', extra = {}) => ({ pid: 100, sessionId, cwd: '/demo/proyecto-demo', status: 'idle', ...extra })
const readOpen = (app, mains, open) => app.applyReading({ records: [], unreadable: 0, mains, open })
const phaseOfFarmer = app => app.phaseOf(app.presentFarmers()[0]).phase
const spotOf = app => ['left', 'top'].map(name => callOf(farmersOf(drawn(app))[0], name)[0])

test('a farmer sleeps while its session is open and only leaves when it is closed', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  readOpen(app, [], [])
  readOpen(app, [farmMain()], [openSession('sesion-demo', { status: 'busy' })])
  t.mock.timers.tick(5000)
  readOpen(app, [], [openSession()])
  const inside = phaseOfFarmer(app)
  t.mock.timers.tick(3 * 3600000)
  readOpen(app, [], [openSession()])
  const [sleeper] = farmersOf(drawn(app))
  assert.equal(inside, 'dentro')
  assert.equal(phaseOfFarmer(app), 'dentro')
  assert.match(callOf(sleeper, 'tooltip')[0], /durmiendo/)
  assert.doesNotMatch(callOf(sleeper, 'tooltip')[0], /Ejecutando/)
  assert.match(textOf(sleeper), /farmer-end\.png/)

  readOpen(app, [], [])
  assert.equal(phaseOfFarmer(app), 'saliendo')
  t.mock.timers.tick(5000)
  readOpen(app, [], [])
  assert.equal(farmersOf(drawn(app)).length, 0)
})

const isSitting = app => textOf(farmersOf(drawn(app))[0]).includes('farmer-end.png')
const boardOf = app => drawn(app).find(node => idOf(node) === 'farm-house-board')
const busyOne = app => readOpen(app, [farmMain({ lastTs: Date.now() })], [openSession('sesion-demo', { status: 'busy' })])
const walkUntil = (t, app, isThere) => {
  for (let step = 0; step < 400 && !isThere(); step++) {
    t.mock.timers.tick(250)
    drawn(app)
  }
}
const apart = ([x, y], [otherX, otherY]) => Math.hypot(x - otherX, y - otherY)

test('a farmer harvests, goes by the barn to its bed and comes back to its plot when it wakes', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  busyOne(app)
  drawn(app)
  t.mock.timers.tick(5000)
  busyOne(app)
  const atWork = spotOf(app)
  readOpen(app, [], [openSession()])
  drawn(app)
  t.mock.timers.tick(500)
  assert.ok(!isSitting(app))
  assert.ok(apart(spotOf(app), atWork) < 40, `${spotOf(app)} ${atWork}`)
  walkUntil(t, app, () => isSitting(app))
  const seated = spotOf(app)
  assert.ok(isSitting(app))
  t.mock.timers.tick(47000)
  assert.ok(isSitting(app))
  assert.deepEqual(spotOf(app), seated)

  busyOne(app)
  drawn(app)
  t.mock.timers.tick(500)
  // Getting up, the picture goes from lying on the mattress to standing on the floor.
  assert.ok(apart(spotOf(app), seated) < 90, `${spotOf(app)} ${seated}`)
  walkUntil(t, app, () => app.naps.values().next().value.walked === 0)
  assert.ok(apart(spotOf(app), atWork) < 30, `${spotOf(app)} ${atWork}`)
})

const sleepingOnes = count => Array.from({ length: count }, (_, index) => openSession(`s${index}`, { pid: 100 + index }))
const sceneNow = app => sceneOf(1058 + 2 * PAGE_MARGIN, 0, 488)

test('whoever sleeps lies in a bed of the house, one each, with no shadow', () => {
  const { app } = farmWindow()
  readOpen(app, [], sleepingOnes(4))
  const scene = sceneNow(app)
  const farmers = farmersOf(drawn(app))
  const pictures = farmers.map(farmer => nodesOf(farmer).filter(node => node.tag === 'image'))

  assert.ok(farmers.every(farmer => textOf(farmer).includes('-end.png')))
  assert.ok(pictures.every(images => images.every(image => !/sombra/.test(image.args[0]))))
  assert.equal(new Set(farmers.map(farmer => `${callOf(farmer, 'left')[0]},${callOf(farmer, 'top')[0]}`)).size, 4)
  assert.ok([0, 1, 2, 3].every(look => {
    const { x, y } = bedOf(scene, look)

    return farmers.some(farmer => Math.abs(callOf(farmer, 'left')[0] + CELLS.big.width / 2 - x) <= 1
      && callOf(farmer, 'top')[0] < y)
  }))
  assert.match(textOf(drawn(app)), /casa-(dia|noche)/)
})

test('the house takes the front left corner and nothing else stands in it', () => {
  for (const scene of [sceneOf(900, 841, 500), sceneOf(1062, 841, 640), sceneOf(1512, 841, 850)]) {
    const { house } = scene
    const overlaps = thing => thing.x < house.x + house.width && house.x < thing.x + thing.width
      && thing.y < house.y + house.height && house.y < thing.y + thing.height
    const things = [...stationsOf(scene), troughSpot(scene), scene.barn, scene.silo, scene.pond, scene.sign, gateOf(scene)]

    assert.ok(house.x < 20 && house.y + house.height > scene.height - 30)
    assert.deepEqual(things.filter(overlaps), [], `${scene.width}`)
    assert.equal(HOUSE.beds.length, 4)
  }
})

test('the board over the house says how many sessions sleep, beyond the four beds too', () => {
  const { app } = farmWindow()
  readOpen(app, [], [])
  assert.match(textOf(boardOf(app)), /0 durmiendo/)
  readOpen(app, [], sleepingOnes(6))

  assert.match(textOf(boardOf(app)), /6 durmiendo/)
  assert.equal(callOf(boardOf(app), 'tooltip')[0], '6 sesiones durmiendo')
})

test('after /clear the same terminal keeps its farmer', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  readOpen(app, [], [])
  readOpen(app, [], [openSession('antes')])
  t.mock.timers.tick(5000)
  readOpen(app, [], [openSession('despues')])

  assert.equal(app.presentFarmers().length, 1)
  assert.equal(phaseOfFarmer(app), 'dentro')
})

test('with the registry of sessions, only the open ones have a farmer', () => {
  const view = buildView([], NOW, [main('cerrada'), main('abierta', { isOpen: false })],
    [openSession('abierta'), openSession('nueva', { pid: 101, cwd: '/demo/nueva' })])

  assert.deepEqual(view.mains.map(one => [one.sessionId, one.farmerId, one.isAsleep, one.project]),
    [['abierta', 'pid-100', true, 'proyecto-demo'], ['nueva', 'pid-100'.replace('100', '101'), true, 'nueva']])
})

test('an idle session supervising its agents stays awake', () => {
  const view = buildView([record('uno')], NOW, [main('uno')], [openSession('uno')])

  assert.deepEqual(view.mains.map(one => [one.isAsleep, one.isSupervising]), [[false, true]])
})

test('whoever is at work has a farmer before a sleeper who was already there', () => {
  const sleepers = ['a', 'b', 'c'].map(sessionId => ({ sessionId, farmerId: sessionId, isAsleep: true }))
  const picked = pickMains(['a', 'b', 'c'], [...sleepers, { sessionId: 'd', farmerId: 'd', isAsleep: false }])

  assert.equal(picked[0].sessionId, 'd')
})

const HOME = '/home/demo/.claude'
const START = 'Sun Dec 27 10:07:59 2026'
const entry = (pid, extra = {}) => JSON.stringify({
  pid, sessionId: `s${pid}`, cwd: `/demo/${pid}`, kind: 'interactive', status: 'idle', procStart: START, name: 'secreto', ...extra,
})
const registry = (files, alive) => {
  const calls = []
  const state = { files, alive, psCode: null }
  const exec = async (command, args) => {
    const name = command.split('/').at(-1)
    calls.push([name, ...args])
    if (name === 'find') {
      return { code: 0, stderr: '', stdout: Object.keys(state.files).map(file => `${state.stamp ?? 100}\t300\t${HOME}/sessions/${file}\n`).join('') }
    }
    if (name === 'env') {
      if (state.psCode !== null) return { code: state.psCode, stdout: '', stderr: 'denied' }
      const stdout = Object.entries(state.alive).map(([pid, started]) => `  ${pid} ${started}    \n`).join('')

      return { code: stdout ? 0 : 1, stdout, stderr: '' }
    }

    return { code: 0, stderr: '', stdout: state.files[args.at(-1).split('/').at(-1)] }
  }
  const reader = createReader({ exec, exists: async () => true, readdir: async () => [], home: '/home/demo' })

  return { calls, state, open: () => reader.scanOpen([`${HOME}/projects`]) }
}

test('only the open interactive sessions come out of the registry, with nothing else of theirs', async () => {
  const { open, calls } = registry({
    '1.json': entry(1), '2.json': entry(2), '3.json': entry(3), '4.json': entry(4, { kind: 'bg' }),
    '1.abc.key': 'clave', '5.json': 'roto',
  }, { 1: START, 3: 'Sun Dec 27 11:00:00 2026', 4: START })

  assert.deepEqual(await open(), [{ pid: 1, sessionId: 's1', cwd: '/demo/1', status: 'idle' }])
  assert.ok(calls.every(call => !call.some(arg => arg.endsWith('.key'))))
})

test('a failed check of the processes keeps the sessions known, and none alive means all closed', async () => {
  const { open, state } = registry({ '1.json': entry(1) }, { 1: START })
  const first = await open()
  state.psCode = 2
  assert.deepEqual(await open(), first)
  state.psCode = null
  state.alive = {}
  assert.deepEqual(await open(), [])
})

test('at most four farmers are on the farm', () => {
  const { app } = farmWindow()
  read(app, [], ['a', 'b', 'c', 'd', 'e'].map(sessionId => farmMain({ sessionId })))

  assert.equal(farmersOf(drawn(app)).length, 4)
})

test('a paused farm keeps its farmer where it is', () => {
  const { app, cx } = farmWindow()
  read(app, [], [farmMain()])
  app.togglePause(cx)
  const boxOf = () => ['left', 'top'].map(name => callOf(farmersOf(drawn(app))[0], name)[0])
  const before = boxOf()

  read(app, [], [])

  assert.deepEqual(boxOf(), before)
})

test('the main sessions are read only for the farm window', async () => {
  const { app } = farmWindow()
  app.isFarm = false
  let wasAsked = false
  app.reader = { findRoots: async () => [], scan: async () => ({ records: [], unreadable: 0 }), scanMain: async () => { wasAsked = true; return [] } }

  await app.read()

  assert.equal(wasAsked, false)
})

test('a session waiting for its agents goes before a more recent one', () => {
  const mains = ['a', 'b', 'c'].map(sessionId => ({ sessionId, lastTs: NOW }))

  const picked = pickMains([], [...mains, { sessionId: 'z', lastTs: NOW - 600000, isSupervising: true }])

  assert.equal(picked[0].sessionId, 'z')
})

test('a request of the main thread after a turn closed means the model is at it again', () => {
  const request = querySource => ({ type: 'api-request', querySource, timestamp: at(1) })
  const closed = { type: 'system', subtype: 'stop_hook_summary', timestamp: at(5) }

  assert.equal(isOpen(prompt(), closed, request('repl_main_thread')), true)
  assert.equal(isOpen(prompt(), closed, request('prompt_suggestion')), false)
})

test('a listing that would start past the budget of the read keeps what was known', async () => {
  let time = 0
  const { reader, names } = disk([{ id: 'uno', tail: openTail }], () => time)
  await reader.scanMain([ROOT])
  await reader.scan([ROOT])
  const before = names().length
  time = SCAN_BUDGET_MS + 1

  const mains = await reader.scanMain([ROOT])

  assert.equal(names().length, before)
  assert.equal(mains.length, 1)
})

const hands = (previous, ...entries) => assignVariants(previous, entries.map(([key, isLeaving = false]) => ({ key, animalId: 'farmer', isLeaving })))
const working = (looks, keys) => keys.map(key => looks.get(key))

test('the one who takes over from a leaving farmer does not repeat the look of another at work', () => {
  const before = hands(new Map(), ['a'], ['b'], ['c'])
  const after = hands(before, ['a'], ['c'], ['d'], ['b', true])
  assert.equal(new Set(working(after, ['a', 'c', 'd'])).size, 3)
  assert.equal(after.get('b'), before.get('b'))
})

test('a farmer who comes back to work to a taken look gets a free one', () => {
  const before = hands(new Map(), ['a'], ['b'], ['c'])
  const relieved = hands(before, ['a'], ['c'], ['d'], ['b', true])
  const back = hands(relieved, ['a'], ['d'], ['b'], ['c', true])
  assert.equal(new Set(working(back, ['a', 'd', 'b'])).size, 3)
})

test('only the model names a tool and only the answer to it closes it', () => {
  const stray = { type: 'tool_use', id: 'x', name: 'CANARIO', input: {} }
  const action = (...entries) => parseMainTail(lines(prompt(), ...entries)).action
  for (const extra of [{ type: 'progress' }, { type: 'user' }, { type: 'assistant', isSidechain: true }, { type: 'assistant', isApiErrorMessage: true }]) {
    assert.ok(!action({ ...extra, timestamp: at(5), message: { content: [stray] } })?.includes('CANARIO'), JSON.stringify(extra))
  }
  const running = said('tool_use', [toolUse()])
  const fakeAnswer = { type: 'progress', timestamp: at(5), message: { content: [{ type: 'tool_result', tool_use_id: 't1' }] } }
  assert.equal(parseMainTail(lines(prompt(), running, fakeAnswer)).isToolPending, true)
})

test('an entry with an impossible pid or a session that is not a text is not a terminal', () => {
  const parse = extra => parseSessionEntry(entry(7, extra))
  assert.ok(parse())
  for (const extra of [{ pid: 99999999999 }, { sessionId: 123 }, { sessionId: ['a'] }]) {
    assert.equal(parse(extra), null, JSON.stringify(extra))
  }
})

test('a change within the same second is seen, and a half written entry keeps the last one', async () => {
  const { open, state, calls } = registry({ '1.json': entry(1, { status: 'busy' }) }, { 1: START })
  await open()
  assert.ok(calls[0].includes('%Fm%t%z%t%N'))
  state.stamp = '100.000000002'
  state.files['1.json'] = entry(1)
  assert.equal((await open())[0].status, 'idle')
  state.stamp = '100.000000003'
  state.files['1.json'] = '{"pid":1,'
  assert.equal((await open())[0].status, 'idle')
})

test('two terminals on the same conversation are listed once', () => {
  const { app } = farmWindow()
  readOpen(app, [], [openSession('igual'), openSession('igual', { pid: 101 })])

  assert.equal(farmersOf(drawn(app)).length, 2)
  assert.equal(listOf(app).filter(node => idOf(node) === 'main-igual').length, 1)
})

// A working farmer that has been on its round a while, before being sent to bed.
const atWorkThenIdle = t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  busyOne(app)
  drawn(app)
  t.mock.timers.tick(5000)
  busyOne(app)
  const atWork = spotOf(app)
  readOpen(app, [], [openSession()])
  drawn(app)

  return { app, atWork }
}
// Positions of the farmer, one each 100 ms.
const framesFor = (t, app, ms) => Array.from({ length: ms / 100 }, () => {
  t.mock.timers.tick(100)

  return spotOf(app)
})
const STEP = HOUSE.speed / 10 + 1

test('woken half way it goes back the way it came, and sent to bed again it goes on without a jump', t => {
  const { app } = atWorkThenIdle(t)
  const going = [spotOf(app), ...framesFor(t, app, 1000)]

  busyOne(app)
  drawn(app)
  const back = framesFor(t, app, 500)
  readOpen(app, [], [openSession()])
  drawn(app)
  const again = framesFor(t, app, 500)

  assert.ok(!isSitting(app))
  assert.ok(apart(back.at(-1), going[5]) <= 1, `${back.at(-1)} ${going[5]}`)
  assert.ok(apart(again.at(-1), going.at(-1)) <= 1, `${again.at(-1)} ${going.at(-1)}`)
  const all = [...going, ...back, ...again]
  assert.ok(all.every((spot, index) => index === 0 || apart(spot, all[index - 1]) <= STEP))
  walkUntil(t, app, () => isSitting(app))
  assert.ok(isSitting(app))
})

test('a pause half way to bed holds the farmer, and the walk ends after it', t => {
  const { app } = atWorkThenIdle(t)
  framesFor(t, app, 1000)
  const cx = { notify: () => {} }
  app.togglePause(cx)
  const held = spotOf(app)

  t.mock.timers.tick(60000)
  assert.deepEqual(spotOf(app), held)
  assert.ok(!isSitting(app))
  app.togglePause(cx)
  walkUntil(t, app, () => isSitting(app))

  assert.ok(isSitting(app))
})

// Where the picture of whoever lies in a bed goes on the screen.
const lyingAt = (scene, look) => {
  const { x, y } = bedOf(scene, look)
  const side = scene.house.width * HOUSE.side

  return [x - CELLS.big.width / 2, y + side / 2 - 3 - CELLS.big.headroom - CELLS.big.image]
}

test('a window of another size finds the sleeper in the bed of the new house', () => {
  const { app } = farmWindow()
  readOpen(app, [], [openSession()])
  const first = app.paneSize
  drawn(app)

  for (const paneSize of [{ width: 1920, height: 1000 }, first]) {
    const before = spotOf(app)
    app.paneSize = paneSize
    const bed = lyingAt(sceneOf(...app.farmSize()), 0)

    assert.notDeepEqual(spotOf(app), before)
    assert.ok(apart(spotOf(app), bed) <= 1, `${spotOf(app)} ${bed}`)
    assert.ok(isSitting(app))
  }
})

test('a window resized while a farmer walks back to work does not leave it on its way to the house', t => {
  const { app } = atWorkThenIdle(t)
  walkUntil(t, app, () => isSitting(app))
  busyOne(app)
  drawn(app)
  framesFor(t, app, 500)

  app.paneSize = { width: 1920, height: 1000 }
  drawn(app)

  assert.equal(app.naps.values().next().value.walked, 0)
})

test('closing a sleeping session takes its farmer and its place on the board', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  readOpen(app, [], [openSession()])
  drawn(app)
  const feet = app.spots.values().next().value

  readOpen(app, [], [])

  assert.equal(phaseOfFarmer(app), 'saliendo')
  assert.match(textOf(boardOf(app)), /0 durmiendo/)
  assert.ok(!isSitting(app))
  // It gets up where its bed is: standing on the floor under it.
  assert.ok(apart(spotOf(app), [feet.x, feet.y]) <= 1, `${spotOf(app)} ${feet.x},${feet.y}`)
  t.mock.timers.tick(5000)
  readOpen(app, [], [])
  assert.equal(farmersOf(drawn(app)).length, 0)
  assert.equal(app.naps.size, 0)
})

const insideOf = ({ x, y, width, height }, spot) => spot.x > x + 1 && spot.x < x + width - 1 && spot.y > y + 1 && spot.y < y + height - 1

test('closing a sleeping session takes the farmer out by the side of the door, not over a wall', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  readOpen(app, [], [openSession()])
  drawn(app)
  const scene = sceneOf(...app.farmSize())
  const { house } = scene
  readOpen(app, [], [])
  const feet = () => {
    const [left, top] = spotOf(app)

    return { x: left + CELLS.big.width / 2, y: top + CELLS.big.headroom + CELLS.big.image }
  }
  const walk = []
  while (farmersOf(drawn(app)).length > 0 && walk.length < 100) {
    walk.push(feet())
    t.mock.timers.tick(50)
  }

  // Where each step out of the house goes through its wall.
  const exits = walk.flatMap((spot, index) => {
    const last = walk[index - 1]
    if (!last || !insideOf(house, last) || insideOf(house, spot)) return []
    const part = Math.min(1, (house.x + house.width - 1 - last.x) / (spot.x - last.x))

    return [{ x: last.x + (spot.x - last.x) * part, y: last.y + (spot.y - last.y) * part }]
  })

  assert.ok(exits.length > 0)
  const door = { x: house.x + house.width, y: doorOf(scene).y }
  assert.ok(exits.every(exit => apart([exit.x, exit.y], [door.x, door.y]) <= house.height * 0.12),
    `sale por ${JSON.stringify(exits)} y la puerta está en ${JSON.stringify(door)}`)
})

// Where the pictures of a farmer are on its way from its plot to the barn.
const roundSpots = (scene, slot) => Array.from({ length: 60 }, (_, step) => {
  const { x, y } = wayToBarn({ scene, size: 'big', look: slot }).at(step / 59)

  return { x: x - CELLS.big.width / 2, y: y - CELLS.big.headroom - CELLS.big.image }
})
const feetInside = (scene, spots) => spots.filter(spot => insideOf(scene.house, feetOf(spot)))

test('no round and no way in or out of the farm goes through the house', () => {
  for (const scene of [sceneOf(900, 841, 500), sceneOf(1470, 841), sceneOf(1512, 841, 850)]) {
    for (const slot of [0, 1, 2, 3]) {
      const spots = roundSpots(scene, slot)
      const travel = spots.flatMap(origin => ['entrando', 'saliendo'].flatMap(phase => Array.from({ length: 11 }, (_, step) =>
        travelSpot({ scene, size: 'big', habitat: 'tierra', phase, share: step / 10, origin }))))

      assert.deepEqual(feetInside(scene, spots), [], `${scene.width}/${slot}`)
      assert.deepEqual(feetInside(scene, travel), [], `${scene.width}/${slot}`)
    }
  }
})

const LAND = ['pig', 'monkey', 'squirrel', 'peacock', 'dog', 'horse', 'rabbit', 'chick']
const roundsInHouse = scene => LAND.filter(animalId => feetInside(scene, Array.from({ length: 220 }, (_, step) =>
  workMotion({ scene, size: 'big', animalId, time: step * 900, number: 1, lane: 0 }))).length > 0)

test('no land animal goes into the house on its round', () => {
  assert.ok(LAND.every(animalId => habitatOf(animalId) === 'tierra'))
  for (const scene of [sceneOf(900, 841, 500), sceneOf(1470, 841), sceneOf(1512, 841, 850)]) {
    assert.deepEqual(roundsInHouse(scene), [], `${scene.width}`)
  }
})

test('no land animal goes into the house on its round also with a small house', () => {
  assert.deepEqual(roundsInHouse(sceneOf(700, 600, 330)), [])
})

// The points of the way to bed before its last stretch, from the door in, that fall in the house.
const throughWalls = scene => [0, 1, 2, 3].flatMap(look => roundSpots(scene, look).flatMap(spot => {
  const way = wayToBed({ scene, size: 'big', from: feetOf(spot), look })
  const [door, bed] = [doorOf(scene), bedOf(scene, look)]
  const inHouse = way.length - Math.hypot(bed.x - door.x, bed.y - door.y) - 2

  return Array.from({ length: 51 }, (_, step) => way.at(step / 50))
    .filter((point, step) => way.length * step / 50 < inHouse && insideOf(scene.house, point))
}))

test('the way to bed goes round to the door', () => {
  for (const scene of [sceneOf(900, 841, 500), sceneOf(1470, 841), sceneOf(1512, 841, 850)]) {
    assert.equal(throughWalls(scene).length, 0, `${scene.width}`)
  }
})

test('the way to bed goes round to the door also with a small house', () => {
  for (const scene of [sceneOf(700, 600, 330), sceneOf(620, 841, 500), sceneOf(420, 841, 500)]) {
    assert.equal(throughWalls(scene).length, 0, `ancho de casa ${Math.round(scene.house.width)}`)
  }
})

test('in a narrow window the house, its beds and its door stay inside the farm', () => {
  for (const scene of [sceneOf(360, 841, 400), sceneOf(420, 841, 500), sceneOf(620, 420)]) {
    const { house } = scene

    assert.ok(house.x >= 0 && house.y >= scene.horizon && house.x + house.width <= scene.width && house.y + house.height <= scene.height)
    assert.ok([0, 1, 2, 3].every(look => insideOf(house, bedOf(scene, look))))
    assert.ok(doorOf(scene).x > house.x + house.width && doorOf(scene).x < scene.width)
  }
})

test('a failed reading does not get the sleeper out of its bed', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  readOpen(app, [], [openSession()])
  drawn(app)
  t.mock.timers.tick(1000)
  drawn(app)

  app.hasFailed = true

  assert.ok(isSitting(app))
})

test('without a registry of sessions there is nothing to say, so the transcripts decide', async () => {
  const reader = createReader({ exec: async () => assert.fail('no program'), exists: async () => false,
    readdir: async () => [], home: '/home/demo' })

  assert.equal(await reader.scanOpen([`${HOME}/projects`]), null)
})

test('a read of the registry past the budget keeps the sessions known and launches nothing', async () => {
  let time = 0
  const calls = []
  const reader = createReader({
    exec: async command => {
      const name = command.split('/').at(-1)
      calls.push(name)
      const stdout = { find: `100\t300\t${HOME}/sessions/1.json\n`, head: entry(1), env: `1 ${START}\n` }[name] ?? ''

      return { code: 0, stderr: '', stdout }
    },
    exists: async () => true, readdir: async () => [], home: '/home/demo', now: () => time,
  })
  await reader.scan([`${HOME}/projects`])
  const known = await reader.scanOpen([`${HOME}/projects`])
  const before = calls.length
  time = SCAN_BUDGET_MS + 1

  assert.equal(known.length, 1)
  assert.deepEqual(await reader.scanOpen([`${HOME}/projects`]), known)
  assert.equal(calls.length, before)
})
