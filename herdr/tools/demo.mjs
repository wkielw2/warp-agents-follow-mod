// Writes made-up subagent files with current dates to try the pane by hand:
// node herdr/tools/demo.mjs <dir> <base|extremo|vacio|granja|vida>
import { chmod, mkdir, readdir, utimes, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const SECOND = 1000
const MINUTE = 60 * SECOND
const ENDED_COUNT = 12
const EXTREME_COUNT = 60
const LONG_NAME_LENGTH = 120
const PROJECT = 'proyecto-demo'
const SHOP = 'tienda-ejemplo'
const SESSION_A = 'a1f3c9e2-0000-4000-8000-000000000001'
const SESSION_B = 'b7d20a54-0000-4000-8000-000000000002'
const SESSION_C = 'c9e4f118-0000-4000-8000-000000000003'

let now = Date.now()

const lineAt = (type, ms, extra) => ({ type, timestamp: new Date(ms).toISOString(), ...extra })

const jsonlText = ({ session, project, startedMs, lastMs, model, tokens, isCut, isStopped, tool }) => {
  const message = {
    content: [{ type: 'text', text: 'Respuesta inventada' }, ...(tool ? [{ type: 'tool_use', id: 'demo', ...tool }] : [])],
    ...(model && { model }),
    ...(tokens && { usage: { input_tokens: tokens, output_tokens: 0 } }),
  }
  const head = lineAt('user', startedMs, {
    cwd: `/demo/${project}`,
    sessionId: session,
    message: { content: 'Tarea inventada' },
  })
  const interruption = lineAt('user', lastMs, { message: { content: '[Request interrupted by user]' } })
  const entries = [head, lineAt('assistant', lastMs, { message }), ...(isStopped ? [interruption] : [])]
  const lines = entries.map(line => JSON.stringify(line))
  const tail = isCut ? '{"type":"assistant","message":{"content":[{"type":"te' : ''

  return `${lines.join('\n')}\n${tail}`
}

const writeAgent = async (root, agent) => {
  const {
    id,
    session = SESSION_A,
    project = PROJECT,
    type = 'general-purpose',
    description = 'Tarea de ejemplo',
    model = 'claude-sonnet-5-6',
    tokens = 1200,
    startedAgo = 2 * MINUTE,
    lastAgo = 5 * SECOND,
    parentId,
    finished = false,
    isCut = false,
    isStopped = false,
    tool,
  } = agent
  const folder = join(root, 'proyecto', session, 'subagents')
  const base = join(folder, `agent-${id}`)
  const startedMs = now - startedAgo
  const lastMs = now - lastAgo
  const meta = {
    agentType: type,
    description,
    ...(model && { model }),
    ...(parentId && { parentAgentId: parentId }),
    ...(finished && { finished: true }),
  }
  await mkdir(folder, { recursive: true })
  await writeFile(`${base}.meta.json`, JSON.stringify(meta))
  await writeFile(`${base}.jsonl`, jsonlText({ session, project, startedMs, lastMs, model, tokens, isCut, isStopped, tool }))
  // A finished meta is rewritten right after the last line; a later one reads as resumed.
  const metaTime = new Date(finished ? lastMs : startedMs)
  await utimes(`${base}.meta.json`, metaTime, metaTime)
  await utimes(`${base}.jsonl`, new Date(lastMs), new Date(lastMs))

  return `${base}.jsonl`
}

const baseAgents = () => [
  { id: 'explorador', type: 'explorador', description: 'Localiza los archivos del ejemplo', tokens: 18400 },
  { id: 'revisor', type: 'revisor', description: 'Revisa el cambio de ejemplo', parentId: 'explorador' },
  { id: 'tester', type: 'tester', description: 'Escribe pruebas de ejemplo', session: SESSION_B },
  { id: 'veterano', type: 'ejecutor', description: 'Tarea larga de ejemplo', startedAgo: 10 * MINUTE },
  { id: 'callado', type: 'documentador', session: SESSION_B, startedAgo: 8 * MINUTE, lastAgo: 4 * MINUTE },
  { id: 'jefe', type: 'planificador', project: SHOP, session: SESSION_C, finished: true, lastAgo: 30 * SECOND },
  { id: 'hijo', type: 'ejecutor', project: SHOP, session: SESSION_C, parentId: 'jefe' },
  ...Array.from({ length: ENDED_COUNT }, (_, index) => ({
    id: `terminado-${index + 1}`,
    type: 'revisor',
    description: `Terminado de ejemplo ${index + 1}`,
    finished: true,
    startedAgo: 6 * MINUTE,
    lastAgo: (index + 1) * 15 * SECOND,
  })),
]

const extremeAgents = () =>
  Array.from({ length: EXTREME_COUNT }, (_, index) => ({
    id: `extremo-${String(index).padStart(2, '0')}`,
    description: `Agente de ejemplo ${index}`,
    startedAgo: (EXTREME_COUNT - index) * SECOND,
  })).map((agent, index) => {
    const special = [
      { type: 'nombre-muy-largo-'.repeat(10).slice(0, LONG_NAME_LENGTH) },
      { description: 'サンプルの説明です。長い日本語の文章を表示して確認します。' },
      { model: null, tokens: null },
      { isUnreadable: true },
      { isCut: true },
    ][index]

    return { ...agent, ...special }
  })

// One animal of each kind, in the four states of the pane.
const farmAgents = () => {
  const idle = { startedAgo: 8 * MINUTE, lastAgo: 4 * MINUTE }
  const done = { finished: true, lastAgo: 0 }
  const stopped = { isStopped: true }

  return [
    { id: 'plan', type: 'planificador', tool: { name: 'Read', input: { file_path: '/demo/plan.md' } } },
    { id: 'obra', type: 'ejecutor', tool: { name: 'Edit', input: { file_path: '/demo/colmena.js' } } },
    { id: 'ojo', type: 'calidad-codigo:revisor', parentId: 'obra' },
    { id: 'prueba', type: 'tester', ...idle },
    { id: 'texto', type: 'documentador', ...done },
    { id: 'rastro', type: 'depurador', ...stopped },
    { id: 'color', type: 'disenador', session: SESSION_B },
    { id: 'escudo', type: 'security-test', session: SESSION_B, ...done },
    { id: 'mapa', type: 'Explore', session: SESSION_B, tool: { name: 'Grep', input: {} } },
    { id: 'comodin', type: 'general-purpose', ...idle },
    { id: 'datos', type: 'analista', session: SESSION_C, project: SHOP },
    { id: 'senda', type: 'explorador', session: SESSION_C, project: SHOP },
    { id: 'pluma', type: 'redactor', session: SESSION_C, project: SHOP, ...stopped },
    // `null` and not absent, which would take the default type.
    { id: 'anonimo', type: null, session: SESSION_C, project: SHOP },
  ]
}

const STEP_PAUSE = 8 * SECOND

// Agents that arrive and finish while the window is open, to watch the way in and out.
const lifeSteps = () => {
  const late = [
    { id: 'obra-2', type: 'ejecutor' },
    { id: 'ojo', type: 'revisor' },
    { id: 'escudo', type: 'security-test' },
    { id: 'datos', type: 'analista' },
  ]
  const endings = [
    { id: 'obra-2', type: 'ejecutor', finished: true, lastAgo: 0 },
    { id: 'escudo', type: 'security-test', finished: true, lastAgo: 0 },
    { id: 'datos', type: 'analista', isStopped: true, lastAgo: 0 },
  ]

  return [late, endings]
}

const livingAgents = () => [{ id: 'obra', type: 'ejecutor' }, { id: 'plan', type: 'planificador' }]

const playSteps = async root => {
  for (const agents of lifeSteps()) {
    await new Promise(done => setTimeout(done, STEP_PAUSE))
    now = Date.now()
    for (const agent of agents) await writeAgent(root, agent)
  }
}

const SCENARIOS = { base: baseAgents, extremo: extremeAgents, vacio: () => [], granja: farmAgents, vida: livingAgents }

const main = async ([dir, name]) => {
  if (!dir || !Object.hasOwn(SCENARIOS, name ?? '')) {
    throw new Error('Uso: node herdr/tools/demo.mjs <dir> <base|extremo|vacio|granja|vida>')
  }
  const root = resolve(dir)
  await mkdir(root, { recursive: true })
  if ((await readdir(root)).length > 0) throw new Error(`La carpeta no está vacía: ${root}`)
  await mkdir(join(root, 'proyecto', SESSION_A, 'subagents'), { recursive: true })
  for (const agent of SCENARIOS[name]()) {
    const jsonlPath = await writeAgent(root, agent)
    if (agent.isUnreadable) await chmod(jsonlPath, 0o000)
  }
  process.stdout.write(`${root}\n`)
  if (name === 'vida') await playSteps(root)
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(`${error.message}\n`)
  process.exitCode = 1
})
