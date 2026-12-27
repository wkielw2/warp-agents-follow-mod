// Builds the farm window of `main.js` with made-up agents.
import { register } from 'node:module'

const STUB = new URL('./herdr.js', import.meta.url).href
const HOOKS = `export const resolve = (specifier, context, next) =>
  ['gpui-kit', 'gpui-base', 'herdr', 'fs/promises'].includes(specifier) && context.parentURL?.includes('/agentes-claude/')
    ? { url: ${JSON.stringify(STUB)}, shortCircuit: true }
    : next(specifier, context)`
register(`data:text/javascript,${encodeURIComponent(HOOKS)}`)

const { default: ClaudeAgents } = await import('../../agentes-claude/main.js')

const TYPES = ['planificador', 'ejecutor', 'revisor', 'tester', 'documentador', 'depurador', 'disenador',
  'security-test', 'Explore', 'general-purpose']

export const recordsOf = (count, now = Date.now(), extra = {}) => Array.from({ length: count }, (_, index) => ({
  id: `a${index}`,
  sessionId: 'sesion-demo',
  parentId: null,
  type: TYPES[index % TYPES.length],
  description: 'Tarea de ejemplo',
  model: 'claude-sonnet-5-6',
  tokens: 30000,
  cwd: '/demo/proyecto-demo',
  isWorktree: false,
  startedAt: now - 60000,
  lastTs: now,
  finished: false,
  metaMtimeMs: now - 60000,
  pendingTool: true,
  interrupted: false,
  action: 'Leyendo demo.js',
  ...extra,
}))

export const farmWindow = ({ width = 1470, height = 841 } = {}) => {
  const views = []
  const spawned = []
  const cx = {
    focus_handle: () => ({}),
    new: (View, viewProps) => {
      const view = new View()
      view.init(viewProps)
      views.push(view)

      return view
    },
    notify: () => {},
    spawn: task => spawned.push(task(cx)),
    timer: { every: () => {} },
  }
  const app = new ClaudeAgents()
  app.init(undefined, cx)
  app.paneSize = { width, height }

  return { app, cx, views, spawned }
}

// Every node of a drawn tree.
export const nodesOf = node => (node && typeof node === 'object' && node.calls
  ? [node, ...node.kids.flatMap(nodesOf)]
  : [])
export const callOf = (node, name) => node.calls.find(call => call[0] === name)?.[1]
export const idOf = node => callOf(node, 'id')?.[0] ?? ''
