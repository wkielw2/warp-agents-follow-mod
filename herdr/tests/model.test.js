import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  accessibleName,
  buildView,
  cleanModel,
  formatElapsed,
  formatTokens,
  layoutFor,
  metricsText,
  modelLabel,
  parseHead,
  parseMeta,
  parseTail,
  stripUnsafeChars,
  actionText,
} from '../agentes-claude/model.js'

const NOW = Date.parse('2026-01-15T12:00:00.000Z')
const SECOND = 1000
const MINUTE = 60 * SECOND
const DAY = 24 * 60 * MINUTE

const record = (overrides = {}) => ({
  id: 'a1',
  sessionId: 'abcd1234-session',
  parentId: null,
  type: 'revisor',
  description: 'Revisa el ejemplo',
  model: undefined,
  tokens: undefined,
  cwd: '/tmp/proyecto-demo',
  isWorktree: false,
  startedAt: NOW - 10 * MINUTE,
  lastTs: NOW - 10 * SECOND,
  finished: false,
  metaMtimeMs: null,
  pendingTool: false,
  interrupted: false,
  ...overrides,
})

const view = records => buildView(records, NOW)
const groupsOf = records => view(records)?.groups ?? []
const linesOf = records => groupsOf(records).flatMap(group => group.lines)
const endedOf = records => view(records)?.ended ?? []
const agentOf = (records, id) =>
  [...linesOf(records).map(line => line.agent), ...endedOf(records)].find(agent => agent.id === id)
const statusOf = overrides => agentOf([record(overrides)], 'a1')?.status
const lineOf = (records, id) => linesOf(records).find(line => line.agent.id === id)

const jsonl = (...entries) => entries.map(entry => JSON.stringify(entry)).join('\n')
const at = seconds => new Date(NOW + seconds * SECOND).toISOString()
const userLine = (content, seconds = 0) => ({ type: 'user', timestamp: at(seconds), message: { role: 'user', content } })
const assistantLine = (content, extra = {}, seconds = 0) => ({
  type: 'assistant',
  timestamp: at(seconds),
  message: { role: 'assistant', content, ...extra },
})
const toolUse = { type: 'tool_use', id: 't1', name: 'Read', input: {} }

test('an agent without finished is running when it wrote 10 s ago', () => {
  assert.equal(statusOf({ lastTs: NOW - 10 * SECOND }), 'running')
})

test('an agent without finished is idle when it wrote 3 min ago', () => {
  assert.equal(statusOf({ lastTs: NOW - 3 * MINUTE }), 'idle')
})

test('an agent silent for exactly 2 min is still running', () => {
  assert.equal(statusOf({ lastTs: NOW - 2 * MINUTE }), 'running')
})

test('an agent without any timestamp is running', () => {
  assert.equal(statusOf({ lastTs: null }), 'running')
})

test('a pending tool keeps the agent running after 5 min', () => {
  assert.equal(statusOf({ pendingTool: true, lastTs: NOW - 5 * MINUTE }), 'running')
})

test('a pending tool does not keep the agent running after 12 min', () => {
  assert.equal(statusOf({ pendingTool: true, lastTs: NOW - 12 * MINUTE }), 'idle')
})

test('a quiet parent with a running child is running and both count as active', () => {
  const records = [record({ lastTs: NOW - 5 * MINUTE }), record({ id: 'a2', parentId: 'a1' })]

  assert.equal(agentOf(records, 'a1')?.status, 'running')
  assert.equal(view(records)?.activeCount, 2)
})

test('finished with the last line next to the meta mtime is done', () => {
  const lastTs = NOW - MINUTE

  assert.equal(statusOf({ finished: true, lastTs, metaMtimeMs: lastTs + SECOND }), 'done')
})

test('finished with a line written 1 min after the meta is running again', () => {
  assert.equal(statusOf({ finished: true, lastTs: NOW - 10 * SECOND, metaMtimeMs: NOW - 70 * SECOND }), 'running')
})

test('finished days ago without meta mtime is done and no longer listed', () => {
  const old = record({ finished: true, lastTs: NOW - 3 * DAY, metaMtimeMs: null })
  const child = record({ id: 'a2', parentId: 'a1' })

  assert.equal(agentOf([old, child], 'a1')?.status, 'done')
  assert.equal(view([old])?.endedCount, 0)
})

test('an interrupted agent is stopped and ends at its last line', () => {
  const agent = agentOf([record({ interrupted: true, lastTs: NOW - MINUTE })], 'a1')

  assert.equal(agent?.status, 'stopped')
  assert.equal(agent?.endedAt, NOW - MINUTE)
})

test('a last user text starting with the interrupt mark, then an attachment, is interrupted', () => {
  const tail = jsonl(
    userLine([{ type: 'text', text: '[Request interrupted by user]' }]),
    { type: 'attachment', timestamp: at(1) },
  )

  const parsed = parseTail(tail)

  assert.equal(parsed?.interrupted, true)
  assert.equal(parsed?.lastTs, NOW + SECOND)
})

test('a tool_result quoting the interrupt mark mid text is not interrupted', () => {
  const tail = jsonl(
    userLine([
      { type: 'tool_result', tool_use_id: 't1', content: '[Request interrupted by user]' },
      { type: 'text', text: 'the log says [Request interrupted by user]' },
    ]),
  )

  assert.equal(parseTail(tail)?.interrupted, false)
})

test('a last assistant line with a tool_use block is a pending tool', () => {
  assert.equal(parseTail(jsonl(assistantLine([toolUse])))?.pendingTool, true)
})

test('a tool_result after the tool_use clears the pending tool', () => {
  const tail = jsonl(assistantLine([toolUse]), userLine([{ type: 'tool_result', tool_use_id: 't1' }]))

  assert.equal(parseTail(tail)?.pendingTool, false)
})

test('a split first line, a cut last line and non-object lines are ignored', () => {
  const tail = ['ent":[]}}', 'null', '7', JSON.stringify(assistantLine([], { model: 'claude-opus-5-5' })), '{"type":"us']

  const parsed = parseTail(tail.join('\n'))

  assert.equal(parsed?.hasAssistant, true)
  assert.equal(parsed?.model, 'claude-opus-5-5')
  assert.equal(parsed?.lastTs, NOW)
})

test('an empty tail has no timestamp and no assistant', () => {
  const parsed = parseTail('')

  assert.equal(parsed?.lastTs, null)
  assert.equal(parsed?.hasAssistant, false)
})

test('tokens add input, both cache fields and output of the last assistant', () => {
  const usage = { input_tokens: 100, cache_read_input_tokens: 200, cache_creation_input_tokens: 300, output_tokens: 50 }

  assert.equal(parseTail(jsonl(assistantLine([], { usage })))?.tokens, 650)
})

test('a last assistant without usage has no tokens', () => {
  const parsed = parseTail(jsonl(assistantLine([], { model: 'haiku' })))

  assert.equal(parsed?.model, 'haiku')
  assert.equal(parsed?.tokens, undefined)
})

test('parseMeta reads the fields kept on disk', () => {
  const meta = JSON.stringify({
    agentType: 'revisor',
    description: 'Revisa',
    parentAgentId: 'p1',
    finished: true,
    model: 'haiku',
    worktreePath: '/tmp/w',
  })

  assert.deepEqual(parseMeta(meta), {
    type: 'revisor',
    description: 'Revisa',
    parentId: 'p1',
    finished: true,
    model: 'haiku',
    isWorktree: true,
  })
})

test('parseMeta fills the absent fields of a running agent', () => {
  assert.deepEqual(parseMeta('{}'), {
    type: '',
    description: '',
    parentId: null,
    finished: false,
    model: undefined,
    isWorktree: false,
  })
})

test('parseMeta returns null for invalid JSON and for JSON that is not an object', () => {
  assert.deepEqual(['{', 'null', '3', '[]'].map(parseMeta), [null, null, null, null])
})

test('parseHead reads start, folder and session of the prompt line', () => {
  const line = JSON.stringify({ type: 'user', timestamp: at(0), cwd: '/tmp/demo', sessionId: 's1' })

  assert.deepEqual(parseHead(line), { startedAt: NOW, cwd: '/tmp/demo', sessionId: 's1' })
})

test('parseHead of a half written line has no values', () => {
  assert.deepEqual(parseHead('{"timestamp":"2026'), { startedAt: null, cwd: null, sessionId: null })
})

test('parseHead does not start an agent at the messages inherited from its parent session', () => {
  const origin = { cwd: '/tmp/demo', sessionId: 's1' }
  const text = [
    { type: 'attachment', timestamp: at(-20 * MINUTE), ...origin },
    { type: 'attachment', timestamp: at(-10 * MINUTE), ...origin },
    { type: 'user', timestamp: at(0), ...origin },
  ].map(entry => JSON.stringify(entry)).join('\n')

  assert.deepEqual(parseHead(text), { startedAt: NOW, cwd: '/tmp/demo', sessionId: 's1' })
})

test('parseHead has no start until the prompt line is written', () => {
  const text = JSON.stringify({ type: 'attachment', timestamp: at(0), cwd: '/tmp/demo', sessionId: 's1' })

  assert.deepEqual(parseHead(text), { startedAt: null, cwd: '/tmp/demo', sessionId: 's1' })
})

test('only the 10 most recent ended agents are listed', () => {
  const records = Array.from({ length: 12 }, (_, index) =>
    record({ id: `a${index}`, finished: true, lastTs: NOW - index * SECOND, metaMtimeMs: NOW }),
  )

  assert.deepEqual(
    endedOf(records).map(agent => agent.id),
    ['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9'],
  )
  assert.equal(view(records)?.endedCount, 10)
})

test('an agent ended exactly 5 min ago is listed and 1 ms older is not', () => {
  const ended = (id, age) => record({ id, finished: true, lastTs: NOW - age, metaMtimeMs: NOW - age })

  const records = [ended('kept', 5 * MINUTE), ended('gone', 5 * MINUTE + 1)]

  assert.deepEqual(endedOf(records).map(agent => agent.id), ['kept'])
})

test('a done parent of a running child stays in the tree and not in ended', () => {
  const records = [
    record({ finished: true, lastTs: NOW - MINUTE, metaMtimeMs: NOW - MINUTE }),
    record({ id: 'a2', parentId: 'a1', startedAt: NOW - MINUTE }),
  ]

  assert.deepEqual(linesOf(records).map(line => [line.agent.id, line.agent.status, line.guide]), [
    ['a1', 'done', ''],
    ['a2', 'running', '└─ '],
  ])
  assert.deepEqual(endedOf(records), [])
})

for (const order of [['a1', 'a2'], ['a2', 'a1']]) {
  test(`a parent cycle listed as ${order.join(',')} ends and shows both agents once`, () => {
    const byId = {
      a1: record({ id: 'a1', parentId: 'a2', lastTs: NOW - 5 * MINUTE }),
      a2: record({ id: 'a2', parentId: 'a1' }),
    }

    const lines = linesOf(order.map(id => byId[id]))

    assert.deepEqual(lines.map(line => line.agent.id).sort(), ['a1', 'a2'])
    assert.deepEqual(lines.map(line => line.agent.status), ['running', 'running'])
  })
}

test('an agent whose parent is absent is a root', () => {
  const line = lineOf([record({ parentId: 'missing' })], 'a1')

  assert.equal(line?.guide, '')
  assert.equal(line?.level, 0)
})

test('siblings are drawn by start time with tree guides', () => {
  const records = [
    record({ id: 'root', startedAt: NOW - 9 * MINUTE }),
    record({ id: 'late', parentId: 'root', startedAt: NOW - MINUTE }),
    record({ id: 'early', parentId: 'root', startedAt: NOW - 5 * MINUTE }),
    record({ id: 'leaf', parentId: 'early', startedAt: NOW - MINUTE }),
  ]

  assert.deepEqual(linesOf(records).map(line => [line.agent.id, line.guide, line.detailGuide]), [
    ['root', '', '│ '],
    ['early', '├─ ', '│  │ '],
    ['leaf', '│  └─ ', '│       '],
    ['late', '└─ ', '     '],
  ])
})

test('indent stops at 4 levels while the level keeps counting', () => {
  const records = Array.from({ length: 7 }, (_, index) =>
    record({ id: `n${index}`, parentId: index === 0 ? null : `n${index - 1}`, startedAt: NOW - (10 - index) * SECOND }),
  )

  const deepest = lineOf(records, 'n6')

  assert.equal(deepest?.level, 6)
  assert.equal(deepest?.guide, '         └─ ')
  assert.deepEqual(linesOf(records).map(line => line.guide.length), [0, 3, 6, 9, 12, 12, 12])
  assert.equal(Math.max(...linesOf(records).map(line => line.detailGuide.length)), 14)
})

test('a capped row with a child in its own column does not close the guide', () => {
  const records = Array.from({ length: 7 }, (_, index) =>
    record({ id: `n${index}`, parentId: index === 0 ? null : `n${index - 1}`, startedAt: NOW - (10 - index) * SECOND }),
  )

  const guides = linesOf(records).slice(4).map(line => line.guide.trim())

  assert.deepEqual(guides, ['├─', '├─', '└─'])
})

test('two sessions of one folder are two groups with their own short id, oldest first', () => {
  const records = [
    record({ id: 'b', sessionId: 'bbbb-2', startedAt: NOW - MINUTE }),
    record({ id: 'a', sessionId: 'aaaa-1', startedAt: NOW - 2 * MINUTE }),
  ]

  assert.deepEqual(groupsOf(records).map(group => [group.shortId, group.project, group.activeCount]), [
    ['aaaa', 'proyecto-demo', 1],
    ['bbbb', 'proyecto-demo', 1],
  ])
  assert.equal(view(records)?.sessionCount, 2)
})

test('a session without live agents has no group', () => {
  const records = [
    record({ finished: true, lastTs: NOW - MINUTE, metaMtimeMs: NOW - MINUTE }),
    record({ id: 'a2', sessionId: 'other', lastTs: NOW - 3 * MINUTE }),
  ]

  assert.deepEqual(groupsOf(records).map(group => [group.sessionId, group.activeCount]), [['other', 0]])
  assert.deepEqual(endedOf(records).map(agent => agent.project), ['proyecto-demo'])
})

test('folders with the same name are told apart by their parent', () => {
  const records = [
    record({ id: 'x', sessionId: 's-x', cwd: '/a/x/demo' }),
    record({ id: 'y', sessionId: 's-y', cwd: '/a/y/demo' }),
  ]

  assert.deepEqual(groupsOf(records).map(group => group.project).sort(), ['x/demo', 'y/demo'])
})

test('the project comes from an agent outside a worktree', () => {
  const records = [
    record({ id: 'w', cwd: '/tmp/copia-temporal', isWorktree: true, startedAt: NOW - 20 * MINUTE }),
    record({ id: 'm' }),
  ]

  assert.deepEqual(groupsOf(records).map(group => group.project), ['proyecto-demo'])
})

test('unsafe characters are removed from texts, keeping other scripts', () => {
  const agent = agentOf(
    [record({ type: 'rev\u200bisor', description: '\u001b[31mレビュー\u202e　実行\nfin\u0007' })],
    'a1',
  )

  assert.equal(agent?.type, 'revisor')
  assert.equal(agent?.description, '[31mレビュー　実行 fin')
})

test('an agent without type is called agente', () => {
  assert.equal(agentOf([record({ type: '' })], 'a1')?.type, 'agente')
})

for (const [width, expected] of [
  [1280, [false, true, false, false]],
  [640, [false, true, false, false]],
  [639, [true, true, false, false]],
  [375, [true, true, false, false]],
  [360, [true, true, false, false]],
  [359, [true, false, true, true]],
  [320, [true, false, true, true]],
  [0, [false, true, false, false]],
  [undefined, [false, true, false, false]],
]) {
  test(`layout at width ${width}`, () => {
    const [modelOnSecondLine, showTokens, halfIndent, headerTwoLines] = expected

    assert.deepEqual(layoutFor(width), { modelOnSecondLine, showTokens, halfIndent, headerTwoLines })
  })
}

test('the accessible name joins type, state, model and elapsed time', () => {
  const agent = { ...record({ model: 'claude-opus-5-5', startedAt: NOW - 125 * SECOND }), status: 'running' }

  assert.equal(accessibleName(agent, NOW), 'revisor, en ejecución, opus 5.5, 2m 05s')
})

test('the accessible name omits what is missing', () => {
  const agent = { ...record({ startedAt: null }), status: 'stopped', endedAt: NOW }

  assert.equal(accessibleName(agent, NOW), 'revisor, detenido')
})

test('the accessible name of an ended agent stops the clock at its end', () => {
  const agent = { ...record({ startedAt: NOW - MINUTE }), status: 'done', endedAt: NOW - 22 * SECOND }

  assert.equal(accessibleName(agent, NOW), 'revisor, terminado, 38s')
})

test('the accessible name of an idle agent says how long it has been silent', () => {
  const agent = { ...record({ lastTs: NOW - 250 * SECOND }), status: 'idle' }

  assert.equal(accessibleName(agent, NOW), 'revisor, sin actividad 4m 10s, 10m 00s')
})

test('ported formats keep the behaviour of the plugin', () => {
  assert.deepEqual([38000, 125000, 3840000].map(formatElapsed), ['38s', '2m 05s', '1h 04m'])
  assert.deepEqual([999, 12345, 1234567].map(formatTokens), ['999 tok', '12,3k tok', '1,2M tok'])
  assert.equal(metricsText('38s', 4100), '4,1k tok · 38s')
  assert.equal(metricsText('38s'), '38s')
  assert.equal(modelLabel('us.anthropic.claude-sonnet-4-5-20250929-v1:0'), 'sonnet 4.5')
  assert.equal(cleanModel(42), undefined)
  assert.equal(stripUnsafeChars('a\u0000b'), 'ab')
})

const use = (id, name, input) => ({ type: 'tool_use', id, name, input })
const actionOf = block => parseTail(jsonl(assistantLine([block])))?.action

test('the action says what the tool does, with the base name of the file only', () => {
  const actions = [
    use('1', 'Read', { file_path: '/inventada/carpeta/x.js' }),
    use('2', 'Edit', { file_path: 'C:\\inventada\\y.ts' }),
    use('3', 'Grep', { pattern: 'clave' }),
    use('4', 'WebFetch', { url: 'https://ejemplo.invalid/a' }),
    use('5', 'Agent', { prompt: 'encargo' }),
    use('6', 'mcp__servidor__consultar', {}),
  ].map(actionOf)

  assert.deepEqual(actions, [
    'Leyendo x.js', 'Editando y.ts', 'Buscando en el código', 'Consultando la web', 'Lanzando un ayudante', 'Usando consultar',
  ])
})

test('a command is told with a fixed text, never with its command or its description', () => {
  const secret = 'curl -H "clave: 123" https://ejemplo.invalid'

  const actions = [
    use('1', 'Bash', { command: secret }),
    use('2', 'Bash', { command: secret, description: 'Envía clave=123 a ejemplo.invalid' }),
  ].map(actionOf)

  assert.deepEqual(actions, ['Ejecutando un comando', 'Ejecutando un comando'])
})

test('an address given as a file, or a made up tool name, is not shown', () => {
  const actions = [
    use('1', 'Read', { file_path: 'https://ejemplo.invalid/a?token=123' }),
    use('2', 'curl -H clave:123', {}),
    use('3', 'mcp__servidor__https://ejemplo.invalid', {}),
  ].map(actionOf)

  assert.deepEqual(actions, ['Leyendo un archivo', 'Usando una herramienta', 'Usando una herramienta'])
})

test('a long or unsafe action is cut and cleaned', () => {
  const action = actionOf(use('1', 'Read', { file_path: `/demo/Comprueba\u001b[31m${'mucho-'.repeat(20)}.js` }))

  assert.equal(Array.from(action).length, 40)
  assert.ok(!action.includes('\u001b'))
})

test('the action is the last tool without result, or the last one, or none', () => {
  const two = assistantLine([use('1', 'Read', { file_path: 'a.js' }), use('2', 'Grep', {})])
  const resultOf = id => userLine([{ type: 'tool_result', tool_use_id: id }])

  assert.equal(parseTail(jsonl(two, resultOf('2')))?.action, 'Leyendo a.js')
  assert.equal(parseTail(jsonl(two, resultOf('1'), resultOf('2')))?.action, 'Buscando en el código')
  assert.equal(parseTail(jsonl(assistantLine([{ type: 'text', text: 'hola' }])))?.action, '')
})
