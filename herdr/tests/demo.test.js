import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { access, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { buildView } from '../agentes-claude/model.js'
import { createReader } from '../agentes-claude/reader.js'

const SCRIPT = fileURLToPath(new URL('../tools/demo.mjs', import.meta.url))
// Runs the pauses of `vida` at once and reports how long each one asked for.
const NO_PAUSES = `data:text/javascript,${encodeURIComponent(`
  globalThis.setTimeout = (done, ms) => { process.stderr.write(ms + '\\n'); return setImmediate(done) }
`)}`

const temporary = t => {
  const dir = mkdtempSync(join(tmpdir(), 'herdr-demo-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))

  return dir
}

const demo = (args, flags = []) => spawnSync(process.execPath, [...flags, SCRIPT, ...args], { encoding: 'utf8' })

const exec = (command, args, { timeout }) => new Promise(resolve => {
  execFile(command, args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) =>
    resolve({ code: error ? (error.code ?? 1) : 0, stdout, stderr }))
})

const exists = path => access(path).then(() => true, () => false)

// What the pane would read from the folder, with the real reader and programs.
const readPane = async root => {
  const reader = createReader({ exec, exists, readdir, home: root })
  const { records, unreadable } = await reader.scan([root])
  const view = buildView(records, Date.now())
  const agents = [...view.groups.flatMap(group => group.lines.map(line => line.agent)), ...view.ended, ...view.unlisted]

  return { records, unreadable, view, byId: new Map(agents.map(agent => [agent.id, agent])) }
}

const written = async (t, name, flags) => {
  const root = temporary(t)
  const result = demo([root, name], flags)
  assert.equal(result.status, 0, result.stderr)

  return { ...(await readPane(root)), result }
}

const idsIn = (byId, status) => [...byId.values()].filter(agent => agent.status === status).map(agent => agent.id).sort()

test('a missing or unknown scenario is refused without creating the folder', t => {
  const root = join(temporary(t), 'nueva')

  for (const args of [[], [root], [root, 'otro'], [root, 'toString']]) {
    const result = demo(args)
    assert.equal(result.status, 1, String(args))
    assert.match(result.stderr, /^Uso: /)
  }
  assert.equal(existsSync(root), false)
})

test('a folder with content is left untouched', t => {
  const root = temporary(t)
  writeFileSync(join(root, 'propio.txt'), 'x')

  const result = demo([root, 'base'])

  assert.equal(result.status, 1)
  assert.match(result.stderr, /no está vacía/)
  assert.deepEqual(readdirSync(root, { recursive: true }), ['propio.txt'])
  assert.equal(readFileSync(join(root, 'propio.txt'), 'utf8'), 'x')
})

test('vacio leaves a folder the pane reads as having no agents', async t => {
  const { records, unreadable } = await written(t, 'vacio')

  assert.deepEqual(records, [])
  assert.equal(unreadable, 0)
})

test('base shows three sessions, a quiet agent, a family and more ended ones than the list holds', async t => {
  const { records, unreadable, view, byId } = await written(t, 'base')

  assert.equal(records.length, 19)
  assert.equal(unreadable, 0)
  assert.equal(view.sessionCount, 3)
  assert.equal(byId.get('revisor').parentId, 'explorador')
  assert.equal(byId.get('callado').status, 'idle')
  assert.equal(byId.get('hijo').status, 'running')
  assert.equal(view.ended.length, 10)
  assert.equal(view.unlisted.length, 2)
})

test('granja shows one agent of each kind in the four states', async t => {
  const { records, unreadable, byId } = await written(t, 'granja')

  assert.equal(records.length, 14)
  assert.equal(unreadable, 0)
  assert.deepEqual(idsIn(byId, 'idle'), ['comodin', 'prueba'])
  assert.deepEqual(idsIn(byId, 'done'), ['escudo', 'texto'])
  assert.deepEqual(idsIn(byId, 'stopped'), ['pluma', 'rastro'])
  assert.equal(idsIn(byId, 'running').length, 8)
})

test('extremo gives sixty agents with exactly one that cannot be read', async t => {
  const { records, unreadable, byId } = await written(t, 'extremo')

  assert.equal(records.length, 60)
  // The one without permissions; the one cut in half still reads.
  assert.equal(unreadable, 1)
  assert.equal(byId.get('extremo-00').type.startsWith('nombre-muy-largo-'), true)
  assert.equal(byId.get('extremo-04').status, 'running')
})

test('vida brings agents in and ends some of them, pausing twice', async t => {
  const { records, byId, result } = await written(t, 'vida', ['--import', NO_PAUSES])

  assert.equal(result.stderr, '8000\n8000\n')
  assert.equal(records.length, 6)
  assert.deepEqual(idsIn(byId, 'running'), ['obra', 'ojo', 'plan'])
  assert.deepEqual(idsIn(byId, 'done'), ['escudo', 'obra-2'])
  assert.deepEqual(idsIn(byId, 'stopped'), ['datos'])
})
