import { test } from 'node:test'
import assert from 'node:assert/strict'

import { EXEC_TIMEOUT_MS, LOST_READ_MS, SCAN_BUDGET_MS, createReader } from '../agentes-claude/reader.js'

const NOW = Date.parse('2026-01-15T12:00:00.000Z')
const MTIME = Math.floor(NOW / 1000)
const ROOT = '/home/demo/.claude/projects'
const SESSION = 'abcd1234-session'
const DIR = `${ROOT}/proyecto/${SESSION}/subagents`
const SMALL_TAIL = '262144'
const LARGE_TAIL = '2097152'

const headLine = () =>
  JSON.stringify({ type: 'user', timestamp: new Date(NOW - 60000).toISOString(), cwd: '/tmp/proyecto-demo', sessionId: SESSION })

const assistantTail = (model = 'claude-opus-5-5') =>
  JSON.stringify({
    type: 'assistant',
    timestamp: new Date(NOW - 1000).toISOString(),
    message: { model, usage: { input_tokens: 10, output_tokens: 5 }, content: [] },
  })

const userTail = () =>
  JSON.stringify({ type: 'user', timestamp: new Date(NOW).toISOString(), message: { content: 'sigue' } })

// Virtual disk: `listed` files are the ones `find` returns; the rest exist but are old.
const fakeDisk = () => {
  const files = new Map()
  const calls = []
  const state = { findCode: 0, running: 0, maxRunning: 0, failing: new Set() }

  const add = (path, { text = '', size = text.length, mtime = MTIME, listed = true } = {}) =>
    files.set(path, { text, size, mtime, listed })

  const addAgent = (id, { dir = DIR, meta = {}, head = headLine(), tail = assistantTail() } = {}) => {
    add(`${dir}/agent-${id}.meta.json`, { text: JSON.stringify({ agentType: 'revisor', ...meta }) })
    add(`${dir}/agent-${id}.jsonl`, { text: tail })
    files.get(`${dir}/agent-${id}.jsonl`).head = head
  }

  const runFind = () => ({
    code: state.findCode,
    stderr: '',
    stdout: [...files]
      .filter(([, file]) => file.listed)
      .map(([path, file]) => `${file.mtime}\t${file.size}\t${path}\n`)
      .join(''),
  })

  const runRead = (command, args) => {
    const path = args.at(-1)
    const file = files.get(path)
    if (!file || state.failing.has(`${command} ${path}`)) return { code: 1, stdout: '', stderr: 'denied' }
    if (command === '/usr/bin/head' && path.endsWith('.meta.json')) {
      return { code: 0, stdout: file.text.slice(0, Number(args[1])), stderr: '' }
    }
    if (command === '/usr/bin/head') {
      return { code: 0, stdout: args[1] === LARGE_TAIL ? (file.largeHead ?? file.head) : file.head, stderr: '' }
    }
    const text = args[1] === LARGE_TAIL ? (file.largeText ?? file.text) : file.text

    return { code: 0, stdout: text, stderr: '' }
  }

  const exec = async (command, args, options) => {
    calls.push({ command, args, options })
    if (command === '/usr/bin/find') return runFind()
    state.running += 1
    state.maxRunning = Math.max(state.maxRunning, state.running)
    await new Promise(resolve => setImmediate(resolve))
    state.running -= 1

    return runRead(command, args)
  }

  const dependencies = {
    exec,
    exists: async path => files.has(path),
    readdir: async () => [],
    home: '/home/demo',
  }
  const commands = from => calls.slice(from).map(call => call.command.split('/').at(-1))

  return { files, calls, state, add, addAgent, commands, dependencies }
}

const setup = () => {
  const disk = fakeDisk()

  return { disk, reader: createReader(disk.dependencies) }
}

const jsonlOf = (disk, id) => disk.files.get(`${DIR}/agent-${id}.jsonl`)
const scan = reader => reader.scan([ROOT], NOW)

test('a second scan without changes only runs find', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  const first = await scan(reader)
  const firstCalls = disk.calls.length

  const second = await scan(reader)

  assert.deepEqual(disk.commands(0).slice(0, firstCalls).sort(), ['find', 'head', 'head', 'tail'])
  assert.deepEqual(disk.commands(firstCalls), ['find'])
  assert.deepEqual(second.records, first.records)
  assert.equal(second.records.length, 1)
})

test('a jsonl that changes size is tailed again and not headed', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  await scan(reader)
  const firstCalls = disk.calls.length
  jsonlOf(disk, 'a1').size += 100

  await scan(reader)

  assert.deepEqual(disk.commands(firstCalls), ['find', 'tail'])
})

test('an empty first head is repeated on the next scan until startedAt is known', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1', { head: '' })
  const first = await scan(reader)
  jsonlOf(disk, 'a1').head = headLine()

  const second = await scan(reader)

  assert.equal(first.records[0]?.startedAt, null)
  assert.equal(second.records[0]?.startedAt, NOW - 60000)
})

test('a prompt beyond the first head is found with a larger one', async () => {
  const { disk, reader } = setup()
  const inherited = JSON.stringify({ type: 'attachment', timestamp: new Date(NOW - 900000).toISOString() })
  // Non-ASCII text: fewer characters than bytes, so only the file size tells it was cut.
  disk.addAgent('a1', { head: inherited })
  jsonlOf(disk, 'a1').size = 400000
  jsonlOf(disk, 'a1').largeHead = `${inherited}\n${headLine()}`

  const { records } = await scan(reader)

  assert.equal(records[0]?.startedAt, NOW - 60000)
})

test('an agent whose meta is the only file found is still complete', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  jsonlOf(disk, 'a1').listed = false

  const { records } = await scan(reader)

  assert.equal(records[0]?.startedAt, NOW - 60000)
  assert.equal(records[0]?.lastTs, NOW - 1000)
  assert.equal(records[0]?.tokens, 15)
  assert.equal(records[0]?.metaMtimeMs, MTIME * 1000)
})

test('an agent whose jsonl is the only file found reads its meta once', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1', { meta: { description: 'Revisa' } })
  disk.files.get(`${DIR}/agent-a1.meta.json`).listed = false
  await scan(reader)

  const { records } = await scan(reader)

  assert.equal(records[0]?.type, 'revisor')
  assert.equal(records[0]?.description, 'Revisa')
  assert.equal(records[0]?.metaMtimeMs, null)
  assert.equal(disk.calls.filter(call => call.args.at(-1).endsWith('.meta.json')).length, 1)
})

test('a large tail without assistant lines is retried with the larger window', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  await scan(reader)
  const firstCalls = disk.calls.length
  Object.assign(jsonlOf(disk, 'a1'), { text: userTail(), size: 500000 })

  const { records } = await scan(reader)

  const tails = disk.calls.slice(firstCalls).filter(call => call.command === '/usr/bin/tail')
  assert.deepEqual(tails.map(call => call.args[1]), [SMALL_TAIL, LARGE_TAIL])
  assert.equal(records[0]?.model, 'claude-opus-5-5')
  assert.equal(records[0]?.tokens, 15)
  assert.equal(records[0]?.lastTs, NOW)
})

test('a parent outside the window is included in the records', async () => {
  const { disk, reader } = setup()
  disk.addAgent('parent')
  disk.addAgent('child', { meta: { parentAgentId: 'parent' } })
  for (const [path, file] of disk.files) file.listed = !path.includes('agent-parent')

  const { records } = await scan(reader)

  assert.deepEqual(records.map(record => record.id).sort(), ['child', 'parent'])
})

test('no more than 8 agents are read at once', async () => {
  const { disk, reader } = setup()
  for (let index = 0; index < 60; index += 1) disk.addAgent(`a${index}`)

  const { records } = await scan(reader)

  assert.equal(records.length, 60)
  assert.equal(disk.state.maxRunning, 8)
})

test('a failing tail counts one unreadable agent on every scan and keeps the rest', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  disk.addAgent('a2')
  disk.state.failing.add(`/usr/bin/tail ${DIR}/agent-a1.jsonl`)
  await scan(reader)

  const { records, unreadable } = await scan(reader)

  assert.equal(unreadable, 1)
  assert.equal(records.find(record => record.id === 'a2')?.tokens, 15)
  assert.equal(records.find(record => record.id === 'a1')?.type, 'revisor')
})

test('find failing without output rejects with READ_FAILED', async () => {
  const { disk, reader } = setup()
  disk.state.findCode = 1

  await assert.rejects(scan(reader), { code: 'READ_FAILED' })
})

test('find failing with output still processes it', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  disk.state.findCode = 1

  const { records } = await scan(reader)

  assert.deepEqual(records.map(record => record.id), ['a1'])
})

test('paths with spaces and tabs in a folder are kept whole', async () => {
  const { disk, reader } = setup()
  const dir = `${ROOT}/mi proyecto\tcon tab/${SESSION}/subagents`
  disk.addAgent('a1', { dir })

  const { records } = await scan(reader)

  assert.equal(records[0]?.tokens, 15)
  assert.ok(disk.calls.some(call => call.args.at(-1) === `${dir}/agent-a1.jsonl`))
})

test('findRoots ignores .claude.json and folders without projects', async () => {
  const disk = fakeDisk()
  disk.add('/home/demo/.claude/projects')
  disk.add('/home/demo/.claude-personal/projects')
  disk.add('/home/demo/.claude.json/projects')
  disk.add('/home/demo/.claudex/projects')
  const names = ['.claude', '.claude-personal', '.claude-meso', '.claude.json', '.claudex', 'Documents']
  const reader = createReader({ ...disk.dependencies, readdir: async () => names })

  const roots = await reader.findRoots(undefined)

  assert.deepEqual(roots, ['/home/demo/.claude/projects', '/home/demo/.claude-personal/projects'])
})

test('findRoots returns a non empty override as it is', async () => {
  const { reader } = setup()

  const roots = await reader.findRoots(['/x'])

  assert.deepEqual(roots, ['/x'])
})

test('an invalid meta stays unreadable and keeps the data of the jsonl', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  disk.files.get(`${DIR}/agent-a1.meta.json`).text = '{"agentType":'
  const first = await scan(reader)

  const second = await scan(reader)

  assert.equal(first.unreadable, 1)
  assert.equal(second.unreadable, 1)
  assert.equal(second.records[0]?.tokens, 15)
})

test('every program has a time limit, so a read never hangs', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')

  await scan(reader)

  assert.ok(disk.calls.length > 0)
  assert.ok(disk.calls.every(call => call.options?.timeout === EXEC_TIMEOUT_MS))
})

test('a slow scan stops launching programs before it counts as lost', async () => {
  const disk = fakeDisk()
  let clock = 0
  const exec = (command, args, options) => {
    clock += EXEC_TIMEOUT_MS

    return disk.dependencies.exec(command, args, options)
  }
  const reader = createReader({ ...disk.dependencies, exec, now: () => clock })
  for (let index = 0; index < 20; index += 1) disk.addAgent(`a${index}`)

  const { records, unreadable } = await reader.scan([ROOT])

  assert.equal(records.length, 20)
  assert.ok(unreadable > 0)
  assert.ok(clock < LOST_READ_MS, `${clock}`)
  assert.ok(SCAN_BUDGET_MS + EXEC_TIMEOUT_MS < LOST_READ_MS)
})

test('a meta file is read with a size limit and an oversized one counts as unreadable', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1', { meta: { description: 'x'.repeat(200000) } })

  const { unreadable } = await scan(reader)

  const reads = disk.calls.filter(call => call.args.at(-1).endsWith('.meta.json'))
  assert.deepEqual(reads.map(call => [call.command, ...call.args.slice(0, 2)]), [['/usr/bin/head', '-c', '65536']])
  assert.equal(unreadable, 1)
})

test('a meta that cannot be read counts as unreadable and is tried again', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  disk.state.failing.add(`/usr/bin/head ${DIR}/agent-a1.meta.json`)
  const first = await scan(reader)
  disk.state.failing.clear()

  const second = await scan(reader)

  assert.equal(first.unreadable, 1)
  assert.equal(second.unreadable, 0)
  assert.equal(second.records[0]?.type, 'revisor')
})

test('a meta not written yet is not a failure', async () => {
  const { disk, reader } = setup()
  disk.addAgent('a1')
  const meta = `${DIR}/agent-a1.meta.json`
  disk.files.get(meta).listed = false
  const exists = async path => path !== meta || disk.calls.every(call => call.args.at(-1) !== meta)
  disk.state.failing.add(`/usr/bin/head ${meta}`)
  const late = createReader({ ...disk.dependencies, exists })

  const { unreadable } = await scan(late)

  assert.equal(unreadable, 0)
})

test('a meta that cannot be read nor looked up marks one agent and keeps the rest', async () => {
  const { disk } = setup()
  disk.addAgent('a1')
  disk.addAgent('a2')
  const meta = `${DIR}/agent-a1.meta.json`
  disk.state.failing.add(`/usr/bin/head ${meta}`)
  const exists = async path => {
    if (path === meta) throw new TypeError('outside every granted read root')

    return disk.dependencies.exists(path)
  }
  const reader = createReader({ ...disk.dependencies, exists })

  const { records, unreadable } = await scan(reader)

  assert.equal(unreadable, 1)
  assert.equal(records.length, 2)
})
