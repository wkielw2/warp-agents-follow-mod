import { test } from 'node:test'
import assert from 'node:assert/strict'

import { MAIN_LINGER_MS, MAIN_MODEL_IDLE_MS, TOOL_IDLE_MS, buildView, isMainWorking, parseMainTail, pickMains }
  from '../agentes-claude/model.js'
import { MAX_MAIN_SESSIONS, SCAN_BUDGET_MS, createReader } from '../agentes-claude/reader.js'
import { CELLS, FARMER_LOOKS, assignVariants, farmerMotion, sceneOf } from '../agentes-claude/animales.js'
import { callOf, farmWindow, idOf, nodesOf, recordsOf } from './stubs/farm.js'

const NOW = Date.parse('2026-01-15T12:00:00.000Z')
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

test('at most three farmers, and whoever is in keeps its place', () => {
  const mains = ['a', 'b', 'c', 'd'].map((id, index) => ({ sessionId: id, lastTs: NOW - index }))

  const picked = pickMains(['d'], mains).map(one => one.sessionId)

  assert.deepEqual(picked, ['d', 'a', 'b'])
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
const walkOf = slot => Array.from({ length: 2000 }, (_, step) =>
  farmerMotion({ scene, size: 'big', time: step * 100, slot }))

test('a farmer walks the ground inside the farm and stops to work', () => {
  const seen = walkOf(0)

  assert.ok(seen.some(one => one.isWorking) && seen.some(one => !one.isWorking))
  assert.ok(seen.every(one => one.ground === feetOf(one).y && one.ground > scene.horizon && one.ground <= scene.height))
  assert.ok(seen.every((one, index) => index === 0 || Math.abs(one.x - seen[index - 1].x) < 12))
})

test('each farmer has a look and a round of its own', () => {
  const looks = assignVariants(new Map(), ['a', 'b', 'c'].map(key => ({ key, animalId: 'farmer' })))

  assert.deepEqual([...looks.values()], FARMER_LOOKS)
  assert.notDeepEqual(walkOf(0)[0].x, walkOf(1)[0].x)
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

test('a farmer comes in by the gate, walks out when its session stops and is gone', t => {
  t.mock.timers.enable({ apis: ['Date'], now: NOW })
  const { app } = farmWindow()
  read(app, [], [])
  read(app, [], [farmMain()])
  const count = () => farmersOf(drawn(app)).length
  assert.equal(app.phaseOf(app.presentFarmers()[0]).phase, 'entrando')

  t.mock.timers.tick(5000)
  read(app, [], [farmMain({ isOpen: false, endedTs: Date.now() - 60000 })])
  const whileLeaving = [app.phaseOf(app.presentFarmers()[0]).phase, count()]
  t.mock.timers.tick(5000)
  read(app, [], [])

  assert.deepEqual(whileLeaving, ['saliendo', 1])
  assert.equal(count(), 0)
})

test('at most three farmers are on the farm', () => {
  const { app } = farmWindow()
  read(app, [], ['a', 'b', 'c', 'd'].map(sessionId => farmMain({ sessionId })))

  assert.equal(farmersOf(drawn(app)).length, 3)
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
