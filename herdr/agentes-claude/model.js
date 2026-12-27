// Pure model of the pane: it imports nothing, so it runs both in Herdr and in `node --test`.

export const IDLE_MS = 120000
export const TOOL_IDLE_MS = 660000
export const KEEP_ENDED_MS = 300000
export const MAX_ENDED = 10
export const WINDOW_MIN = 65
export const MAX_INDENT = 4

// The meta file is rewritten right after the last line; anything later than
// this means the agent was resumed.
const RESUME_GRACE_MS = 5000
const DEFAULT_TYPE = 'agente'
const SHORT_ID_LENGTH = 4
const INTERRUPTED_MARK = '[Request interrupted'
const FULL_WIDTH_FROM = 640
const TOKENS_WIDTH_FROM = 360

// Texts read from disk are written by the model, so they may carry terminal
// escape sequences, invisible format characters, line separators, blank
// fillers (Hangul) or lone surrogates.
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u115f\u1160\u3164\uffa0\p{Cf}\p{Cs}]/gu
// Not `\s`, which would also replace the ideographic space of Japanese text.
const LINE_BREAKS = /[\t\n\v\f\r\u0085\u2028\u2029]+/g

export const stripUnsafeChars = text => text.replace(UNSAFE_CHARS, '')

const cleanText = value => (typeof value === 'string' ? stripUnsafeChars(value) : '')

const cleanLine = value =>
  typeof value === 'string' ? stripUnsafeChars(value.replace(LINE_BREAKS, ' ')).trim() : ''

// A model id is short; anything longer is cut before it is parsed or drawn.
const MAX_MODEL_LENGTH = 64

export const cleanModel = model => {
  if (typeof model !== 'string') return undefined
  const clean = Array.from(stripUnsafeChars(model)).slice(0, MAX_MODEL_LENGTH).join('').trim()

  return clean === '' ? undefined : clean
}

// Bedrock spells a model `us.anthropic.claude-…-v1:0`, Vertex `claude-…@20250929`.
const MODEL_PROVIDER_PREFIX = /^(?:[a-z]+\.)?anthropic\./
const MODEL_REVISION_SUFFIX = /-v\d+(?::\d+)?$/
const MODEL_DATE_SUFFIX = /[-@]\d{8}$/
const MODEL_FAMILY_VERSION = /^([a-z]+)-(\d+(?:-\d+)*)$/
// Older ids put the version first: `claude-3-5-sonnet`.
const MODEL_VERSION_FAMILY = /^(\d+(?:-\d+)*)-([a-z]+)$/

// Drops a context window tag such as `[1m]` without a regex, whose search
// would be quadratic on a long run of `[`.
const withoutContextSuffix = id => {
  const start = id.lastIndexOf('[')

  return id.endsWith(']') && start >= 0 ? id.slice(0, start) : id
}

/** Short model name: `claude-opus-5-5` → `opus 5.5`; an unknown id is shown without `claude-`. */
export const modelLabel = model => {
  const id = withoutContextSuffix((cleanModel(model) ?? '').toLowerCase())
    .replace(MODEL_PROVIDER_PREFIX, '')
    .replace(/^claude-/, '')
    // Bedrock puts the revision after the date, Vertex the date after it.
    .replace(MODEL_DATE_SUFFIX, '')
    .replace(MODEL_REVISION_SUFFIX, '')
    .replace(MODEL_DATE_SUFFIX, '')
  const [, family, version] = MODEL_FAMILY_VERSION.exec(id) ?? []
  if (family && version) return `${family} ${version.replaceAll('-', '.')}`
  const [, oldVersion, oldFamily] = MODEL_VERSION_FAMILY.exec(id) ?? []
  if (oldFamily && oldVersion) return `${oldFamily} ${oldVersion.replaceAll('-', '.')}`

  return id
}

const USAGE_FIELDS = ['input_tokens', 'output_tokens', 'cache_read_input_tokens', 'cache_creation_input_tokens']

/** Tokens of one request (input + cache + output); undefined when the total is not a usable count. */
export const stepTokens = usage => {
  if (typeof usage !== 'object' || usage === null) return undefined
  const total = Math.floor(
    USAGE_FIELDS.reduce((sum, name) => {
      const value = usage[name]

      return sum + (Number.isFinite(value) && value >= 0 ? value : 0)
    }, 0),
  )

  return total >= 1 && total <= Number.MAX_SAFE_INTEGER ? total : undefined
}

export const formatElapsed = ms => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = n => String(n).padStart(2, '0')

  if (hours > 0) return `${hours}h ${pad(minutes)}m`
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`

  return `${seconds}s`
}

/** Compact count, always truncated: `999 tok`, `12,3k tok`, `1,2M tok`. */
export const formatTokens = count => {
  if (!Number.isFinite(count) || count < 1) return '0 tok'
  const n = Math.floor(count)
  if (n < 1000) return `${n} tok`
  const [divisor, unit] = n < 1e6 ? [1000, 'k'] : [1e6, 'M']
  if (n >= divisor * 100) return `${Math.floor(n / divisor)}${unit} tok`
  const tenths = Math.floor(n / (divisor / 10))

  return `${Math.floor(tenths / 10)},${tenths % 10}${unit} tok`
}

export const metricsText = (elapsed, tokens) =>
  tokens === undefined ? elapsed : `${formatTokens(tokens)} · ${elapsed}`

const isObject = value => typeof value === 'object' && value !== null && !Array.isArray(value)

const parseObject = text => {
  try {
    const value = JSON.parse(text)

    return isObject(value) ? value : null
  } catch (error) {
    // A half written or cut line is expected while an agent is writing.
    if (error instanceof SyntaxError) return null
    throw error
  }
}

const toMs = value => {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN

  return Number.isFinite(ms) ? ms : null
}

const textOrNull = value => (typeof value === 'string' && value !== '' ? value : null)

export const parseMeta = text => {
  const meta = parseObject(text)
  if (!meta) return null

  return {
    type: textOrNull(meta.agentType) ?? '',
    description: textOrNull(meta.description) ?? '',
    parentId: textOrNull(meta.parentAgentId),
    finished: meta.finished === true,
    model: cleanModel(meta.model),
    isWorktree: textOrNull(meta.worktreePath) !== null,
  }
}

const parseLines = text => text.split('\n').map(parseObject).filter(Boolean)

const isTurn = entry => entry.type === 'user' || entry.type === 'assistant'

// A subagent file opens with messages inherited from its parent session, dated
// before the agent existed: it starts at its own first turn (the prompt).
export const parseHead = text => {
  const entries = parseLines(text)
  const prompt = entries.find(isTurn)
  const origin = prompt ?? entries[0]

  return {
    startedAt: toMs(prompt?.timestamp),
    cwd: textOrNull(origin?.cwd),
    sessionId: textOrNull(origin?.sessionId),
  }
}

const blocksOf = message => (Array.isArray(message?.content) ? message.content.filter(isObject) : [])

const MAX_ACTION_LENGTH = 40
const URL_TOKEN = /:\/\//
// Anything else in place of a tool name was made up by the model.
const TOOL_NAME = /^[\w-]+$/
const PATH_SEPARATOR = /[\\/]/

// An address is not a file: its last part may carry a token.
const baseName = path => {
  const line = cleanLine(path)

  return URL_TOKEN.test(line) ? '' : line.split(PATH_SEPARATOR).filter(Boolean).pop() ?? ''
}

const fileAction = (verb, input) => {
  const name = baseName(input?.file_path ?? input?.notebook_path)

  return `${verb} ${name || 'un archivo'}`
}

const ACTIONS = new Map([
  ['Read', input => fileAction('Leyendo', input)],
  ['Edit', input => fileAction('Editando', input)],
  ['MultiEdit', input => fileAction('Editando', input)],
  ['Write', input => fileAction('Editando', input)],
  ['NotebookEdit', input => fileAction('Editando', input)],
  // Neither the command nor its description: both are written by the model and may carry secrets.
  ['Bash', () => 'Ejecutando un comando'],
  ['Grep', () => 'Buscando en el código'],
  ['Glob', () => 'Buscando en el código'],
  ['WebFetch', () => 'Consultando la web'],
  ['WebSearch', () => 'Consultando la web'],
  ['Agent', () => 'Lanzando un ayudante'],
  ['Task', () => 'Lanzando un ayudante'],
])

const toolAction = name => {
  const tool = name.split('__').pop()

  return TOOL_NAME.test(tool) ? `Usando ${tool}` : 'Usando una herramienta'
}

/** Short summary of a tool_use block, safe to show on screen. */
export const actionText = block => {
  if (!block) return ''
  const name = cleanLine(block.name)
  const text = ACTIONS.get(name)?.(block.input) ?? toolAction(name)
  const characters = Array.from(text)

  return characters.length > MAX_ACTION_LENGTH
    ? `${characters.slice(0, MAX_ACTION_LENGTH - 1).join('')}…`
    : text
}

// The tool still without result; with all answered, the last one used.
const currentTool = entries => {
  const blocks = entries.flatMap(entry => blocksOf(entry.message))
  const answered = new Set(blocks.filter(block => block.type === 'tool_result').map(block => block.tool_use_id))
  const uses = blocks.filter(block => block.type === 'tool_use')

  return uses.findLast(block => !answered.has(block.id)) ?? uses.at(-1)
}

// Only the message's own text counts: a tool_result may quote the mark.
const textsOf = message =>
  typeof message?.content === 'string'
    ? [message.content]
    : blocksOf(message)
        .filter(block => block.type === 'text' && typeof block.text === 'string')
        .map(block => block.text)

export const parseTail = text => {
  const entries = parseLines(text)
  const lastAssistant = entries.findLast(entry => entry.type === 'assistant')
  const lastTurn = entries.findLast(isTurn)

  return {
    lastTs: entries.map(entry => toMs(entry.timestamp)).findLast(ms => ms !== null) ?? null,
    model: cleanModel(lastAssistant?.message?.model),
    tokens: stepTokens(lastAssistant?.message?.usage),
    pendingTool: lastTurn?.type === 'assistant' && blocksOf(lastTurn.message).some(block => block.type === 'tool_use'),
    interrupted:
      lastTurn?.type === 'user' && textsOf(lastTurn.message).some(one => one.startsWith(INTERRUPTED_MARK)),
    hasAssistant: lastAssistant !== undefined,
    action: actionText(currentTool(entries)),
  }
}

const isEnded = status => status === 'done' || status === 'stopped'

const wasResumed = (record, now) => {
  const finishedAt = record.metaMtimeMs ?? now - WINDOW_MIN * 60000

  return record.lastTs !== null && record.lastTs > finishedAt + RESUME_GRACE_MS
}

// State of one agent on its own, before looking at its children.
const ownState = (record, now) => {
  if (record.finished && !wasResumed(record, now)) {
    return { status: 'done', endedAt: record.lastTs ?? record.metaMtimeMs }
  }
  if (record.interrupted) return { status: 'stopped', endedAt: record.lastTs }
  const limit = record.pendingTool ? TOOL_IDLE_MS : IDLE_MS
  const isSilent = record.lastTs !== null && now - record.lastTs > limit

  return { status: isSilent ? 'idle' : 'running', endedAt: null }
}

const toAgent = (record, now) => ({
  ...record,
  type: cleanText(record.type) || DEFAULT_TYPE,
  description: cleanLine(record.description),
  model: cleanModel(record.model),
  cwd: cleanText(record.cwd),
  ...ownState(record, now),
})

const ancestorsOf = (agent, byId) => {
  const ancestors = []
  const seen = new Set([agent.id])
  let parent = byId.get(agent.parentId)
  while (parent && !seen.has(parent.id)) {
    ancestors.push(parent)
    seen.add(parent.id)
    parent = byId.get(parent.parentId)
  }

  return ancestors
}

// A parent waiting for a running child is working too. Climbing from each
// running agent keeps the result independent of the order of the records.
const wakeParents = byId => {
  for (const agent of [...byId.values()].filter(one => one.status === 'running')) {
    for (const ancestor of ancestorsOf(agent, byId)) {
      if (isEnded(ancestor.status)) break
      ancestor.status = 'running'
    }
  }
}

const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

// An unknown start goes last; the id breaks ties so rows never swap between reads.
const byStart = (a, b) =>
  (a.startedAt ?? Number.MAX_SAFE_INTEGER) - (b.startedAt ?? Number.MAX_SAFE_INTEGER) || compareText(a.id, b.id)

const liveTreeOf = byId => {
  const included = new Map()
  for (const agent of [...byId.values()].filter(one => !isEnded(one.status))) {
    for (const node of [agent, ...ancestorsOf(agent, byId)]) included.set(node.id, node)
  }

  return included
}

const childrenByParent = included => {
  const childrenOf = new Map()
  for (const agent of [...included.values()].sort(byStart)) {
    const parentKey = included.has(agent.parentId) ? agent.parentId : null
    childrenOf.set(parentKey, [...(childrenOf.get(parentKey) ?? []), agent])
  }

  return childrenOf
}

/**
 * Rows of one session's tree. `level` is 0 for a root and keeps counting,
 * while the guides stop growing at `MAX_INDENT`: `level > MAX_INDENT` means
 * the indent was capped.
 */
const treeLines = included => {
  const childrenOf = childrenByParent(included)
  const lines = []
  const visited = new Set()

  const visit = (agent, { prefix, connector, segment, level }) => {
    visited.add(agent.id)
    const children = (childrenOf.get(agent.id) ?? []).filter(child => !visited.has(child.id))
    const ownPrefix = prefix + segment
    const isCapped = level >= MAX_INDENT
    const childPrefix = isCapped ? prefix : ownPrefix
    const continuation = children.length > 0 ? '│ ' : '  '
    const cappedDetail = children.length > 0 ? `${prefix}│    ` : `${ownPrefix}  `
    // A capped child shares this column, so the guide has to go on down to it.
    const goesOn = isCapped && children.length > 0 && connector === '└─ '
    lines.push({
      agent,
      guide: prefix + (goesOn ? '├─ ' : connector),
      detailGuide: isCapped ? cappedDetail : ownPrefix + continuation,
      level,
    })
    children.forEach((child, index) => {
      const isLast = index === children.length - 1
      visit(child, {
        prefix: childPrefix,
        connector: isLast ? '└─ ' : '├─ ',
        segment: isLast ? '   ' : '│  ',
        level: level + 1,
      })
    })
  }
  const visitAsRoot = agent => visit(agent, { prefix: '', connector: '', segment: '', level: 0 })

  for (const root of childrenOf.get(null) ?? []) visitAsRoot(root)
  // Parent links that loop leave no root to reach them: show them as roots.
  for (const agent of [...included.values()].sort(byStart)) {
    if (!visited.has(agent.id)) visitAsRoot(agent)
  }

  return lines
}

const sessionsOf = (records, now) => {
  const sessions = new Map()
  for (const record of records) {
    const byId = sessions.get(record.sessionId) ?? new Map()
    sessions.set(record.sessionId, byId.set(record.id, toAgent(record, now)))
  }

  return [...sessions].map(([sessionId, byId]) => {
    wakeParents(byId)
    const included = liveTreeOf(byId)
    const agents = [...byId.values()]

    return { sessionId, agents, included, lines: treeLines(included) }
  })
}

const sessionCwd = agents => {
  const candidates = agents.filter(agent => agent.cwd !== '')
  candidates.sort((a, b) => Number(a.isWorktree) - Number(b.isWorktree) || byStart(a, b))

  return candidates[0]?.cwd ?? ''
}

const pathParts = path => path.split('/').filter(Boolean)

// Folder name of each session, with its parent when two folders share the name.
const projectNames = (sessions, mains) => {
  // A session with no agents to tell is named by the folder of its own transcript.
  const cwdById = new Map(mains.map(main => [main.sessionId, cleanText(main.cwd)]))
  for (const session of sessions) {
    cwdById.set(session.sessionId, sessionCwd(session.agents) || (cwdById.get(session.sessionId) ?? ''))
  }
  const cwds = [...new Set(cwdById.values())]
  const nameOf = cwd => pathParts(cwd).at(-1) ?? ''
  const isShared = cwd => cwds.filter(other => nameOf(other) === nameOf(cwd)).length > 1
  const labelOf = cwd => (isShared(cwd) ? pathParts(cwd).slice(-2).join('/') : nameOf(cwd))

  return new Map([...cwdById].map(([sessionId, cwd]) => [sessionId, labelOf(cwd)]))
}

const firstLiveStart = lines =>
  Math.min(...lines.filter(line => !isEnded(line.agent.status)).map(line => line.agent.startedAt ?? Infinity))

const toGroup = (session, project) => ({
  sessionId: session.sessionId,
  shortId: cleanText(session.sessionId).slice(0, SHORT_ID_LENGTH),
  project,
  activeCount: session.lines.filter(line => line.agent.status === 'running').length,
  lines: session.lines,
})

const recentEnded = (sessions, now) =>
  sessions
    .flatMap(({ sessionId, agents, included }) =>
      agents
        .filter(agent => isEnded(agent.status) && !included.has(agent.id))
        .filter(agent => agent.endedAt !== null && now - agent.endedAt <= KEEP_ENDED_MS)
        .map(agent => ({ sessionId, agent })),
    )
    .sort((a, b) => b.agent.endedAt - a.agent.endedAt || compareText(a.agent.id, b.agent.id))

// The main sessions with a farmer, in an order that does not change between reads. With the
// registry of open sessions, one for each of them: it sleeps unless it is at work. Without it,
// only the ones whose transcript says they are at work.
const mainsOnFarm = (mains, sessions, now, open) => {
  const busy = new Set(sessions
    .filter(session => session.agents.some(agent => agent.status === 'running'))
    .map(session => session.sessionId))
  const isAtWork = main => isMainWorking(main, now, busy.has(main.sessionId))
  const read = new Map(mains.map(main => [main.sessionId, main]))
  const listed = open === null
    ? mains.filter(isAtWork)
    : open.map(({ pid, sessionId, cwd, status }) => {
      const main = read.get(sessionId) ?? { isOpen: false, endedTs: null, lastTs: null, action: '' }
      // What the terminal says of itself goes before what its transcript lets guess.
      const isWorking = busy.has(sessionId) || status === 'busy' || (status !== 'idle' && isAtWork(main))

      return { ...main, sessionId, cwd, farmerId: `pid-${pid}`, isAsleep: !isWorking }
    })

  return listed
    .map(main => ({ ...main, isSupervising: busy.has(main.sessionId) }))
    .sort((a, b) => compareText(a.sessionId, b.sessionId))
}

export const buildView = (records, now, mains = [], open = null) => {
  const sessions = sessionsOf(records, now)
  const liveSessions = sessions
    .filter(session => session.lines.length > 0)
    .sort(
      (a, b) => firstLiveStart(a.lines) - firstLiveStart(b.lines) || compareText(a.sessionId, b.sessionId),
    )
  const allEnded = recentEnded(sessions, now)
  const endedRows = allEnded.slice(0, MAX_ENDED)
  const working = mainsOnFarm(mains, sessions, now, open)
  const shownIds = new Set([...liveSessions, ...endedRows, ...working].map(one => one.sessionId))
  const projects = projectNames(
    sessions.filter(session => shownIds.has(session.sessionId)),
    working,
  )
  const groups = liveSessions.map(session => toGroup(session, projects.get(session.sessionId)))
  const ended = endedRows.map(({ sessionId, agent }) => ({ ...agent, project: projects.get(sessionId) }))

  return {
    activeCount: groups.reduce((sum, group) => sum + group.activeCount, 0),
    sessionCount: groups.length,
    endedCount: ended.length,
    groups,
    ended,
    // Apart from the groups: a main session is not a subagent and counts nowhere.
    mains: working.map(main => ({ ...main, project: projects.get(main.sessionId) })),
    // Past the cap of the list: the farm still has to see them celebrate and leave.
    unlisted: allEnded.slice(MAX_ENDED).map(({ agent }) => agent),
  }
}

/** What gives way as the pane narrows; an unknown width (0, undefined) is full width. */
export const layoutFor = width => {
  const panelWidth = width || Infinity
  const isNarrow = panelWidth < TOKENS_WIDTH_FROM

  return {
    modelOnSecondLine: panelWidth < FULL_WIDTH_FROM,
    showTokens: !isNarrow,
    halfIndent: isNarrow,
    headerTwoLines: isNarrow,
  }
}

const STATUS_WORDS = { running: 'en ejecución', idle: 'sin actividad', done: 'terminado', stopped: 'detenido' }

const statusPhrase = (agent, now) =>
  agent.status === 'idle' && agent.lastTs !== null
    ? `${STATUS_WORDS.idle} ${formatElapsed(now - agent.lastTs)}`
    : STATUS_WORDS[agent.status]

export const accessibleName = (agent, now) => {
  const end = isEnded(agent.status) ? agent.endedAt : now
  const hasElapsed = agent.startedAt !== null && end !== null

  return [
    agent.type,
    statusPhrase(agent, now),
    agent.model && modelLabel(agent.model),
    hasElapsed && formatElapsed(end - agent.startedAt),
  ]
    .filter(Boolean)
    .join(', ')
}

/** A usage file is a few hundred bytes: a bigger one is not ours. */
export const USAGE_FILE_LIMIT = 4096
export const FIVE_HOURS_MS = 18000000
export const APPLE_COUNT = 10
export const TROUGH_LEVELS = 4
export const HIGH_USAGE = 80
const USAGE_WINDOWS = ['five_hour', 'seven_day']
// Past this a time in seconds is really one in milliseconds.
const MAX_EPOCH_SECONDS = 1e11
const WEEK_DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

const isWithin = (value, max) => typeof value === 'number' && value >= 0 && value <= max

const windowOf = raw => (isWithin(raw?.used_percentage, 100) && isWithin(raw.resets_at, MAX_EPOCH_SECONDS)
  ? { used: raw.used_percentage, resetsAt: raw.resets_at * 1000 }
  : null)

/** The windows of a usage file that can be trusted, or null when there is none. */
export const parseUsage = text => {
  if (text.length > USAGE_FILE_LIMIT) return null
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  const windows = USAGE_WINDOWS.flatMap(kind => {
    const found = windowOf(raw?.[kind])

    return found ? [[kind, found]] : []
  })
  if (windows.length === 0) return null
  const updatedAt = isWithin(raw.updated_at, MAX_EPOCH_SECONDS) ? raw.updated_at * 1000 : null

  return { ...Object.fromEntries(windows), updatedAt }
}

// The profile with the most spent; a window that has reset counts as nothing spent.
const windowAcross = (snapshots, kind, now) => {
  const profiles = snapshots.flatMap(({ profile, data }) => {
    const found = data?.[kind]
    if (!found) return []
    const isOver = found.resetsAt <= now

    return [{ profile, used: isOver ? 0 : found.used, resetsAt: isOver ? null : found.resetsAt, updatedAt: data.updatedAt }]
  })
  if (profiles.length === 0) return null
  const [top] = [...profiles].sort((a, b) =>
    b.used - a.used || Number(b.resetsAt !== null) - Number(a.resetsAt !== null) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0))

  return { used: top.used, resetsAt: top.resetsAt, updatedAt: top.updatedAt, profiles }
}

/** What the farm shows of the usage of every profile, or null with no data at all. */
export const usageOf = (snapshots, now) => {
  const [fiveHour, sevenDay] = USAGE_WINDOWS.map(kind => windowAcross(snapshots, kind, now))

  return fiveHour || sevenDay ? { five_hour: fiveHour, seven_day: sevenDay } : null
}

export const fallenApples = used => Math.floor(used / (100 / APPLE_COUNT))

export const troughLevel = used => Math.ceil((100 - used) / (100 / TROUGH_LEVELS))

/** How far the five hours have gone, from 0 to 1, or null with no data. */
export const astroShare = (window, now) => {
  if (!window) return null
  if (window.resetsAt === null) return 0

  return Math.min(1, Math.max(0, 1 - (window.resetsAt - now) / FIVE_HOURS_MS))
}

export const isUsageHigh = usage => Object.values(usage ?? {}).some(window => window !== null && window.used >= HIGH_USAGE)

const percent = used => `${String(Math.round(used * 100) / 100).replace('.', ',')} %`

// The local time, with the day of the week when it is not today.
const clockOf = (ms, now) => {
  const time = new Date(ms)
  const clock = [time.getHours(), time.getMinutes()].map(part => String(part).padStart(2, '0')).join(':')

  return time.toDateString() === new Date(now).toDateString() ? clock : `${WEEK_DAYS[time.getDay()]} ${clock}`
}

const shortWindow = (label, window, { now, isShort }) => {
  if (!window) return `${label} sin datos`
  if (isShort) return `${label} ${percent(window.used)}`
  const reset = window.resetsAt === null ? 'ventana nueva' : `hasta ${clockOf(window.resetsAt, now)}`

  return `${label} ${percent(window.used)} (${reset})`
}

/**
 * The line of the list; a high usage is said in words, not with colour alone. A short one leaves
 * the reset times to the tooltip.
 */
export const usageLine = (usage, now, { isShort = false } = {}) => {
  if (!usage) return 'Uso: sin datos'
  const prefix = isUsageHigh(usage) ? '⚠ Uso alto' : 'Uso'

  const [fiveHours, week] = [['5 h', usage.five_hour], ['semana', usage.seven_day]]
    .map(([label, window]) => shortWindow(label, window, { now, isShort }))

  return `${prefix}: ${fiveHours} · ${week}`
}

const resetText = (window, now) =>
  window.resetsAt === null ? 'ventana nueva' : `se reinicia ${clockOf(window.resetsAt, now)}`
const dataTime = (window, now) => (window.updatedAt === null ? 'sin hora' : clockOf(window.updatedAt, now))

/** The hover text of one window, with the figures of each profile. */
export const usageTooltip = (kind, window, now) => {
  const name = kind === 'five_hour' ? 'Uso de 5 horas' : 'Semana'
  if (!window) return `${name}: sin datos`
  const reset = window.resetsAt === null ? 'ventana nueva' : clockOf(window.resetsAt, now)

  return [
    `${name}: ${percent(window.used)} gastado`,
    `Se reinicia: ${reset}`,
    `Último dato: ${dataTime(window, now)}`,
    ...window.profiles.map(one =>
      `${one.profile}: ${percent(one.used)} · ${resetText(one, now)} · dato de ${dataTime(one, now)}`),
  ].join('\n')
}

/** How long a turn just closed still counts as work: turns chain, and the farmer would go and come back. */
export const MAIN_LINGER_MS = 8000
/** How long an open turn may wait for the model, with no tool running, before it counts as abandoned. */
export const MAIN_MODEL_IDLE_MS = 300000
export const MAX_FARMERS = 4
const CLOSING_SUBTYPES = new Set(['turn_duration', 'stop_hook_summary'])
// With these the model goes on by itself; with any other reason it has finished.
const GOING_ON_REASONS = new Set(['tool_use', 'pause_turn'])
const MAIN_QUERY = 'repl_main_thread'
// Tools that leave the session waiting for the person.
const ASKING_TOOLS = new Set(['AskUserQuestion', 'ExitPlanMode'])
// What a command of the client itself writes: it opens no turn of the model.
const COMMAND_OUTPUT = /^<(local-command-stdout|local-command-stderr|bash-stdout|bash-stderr)>/
const COMMAND_ECHO = /^<(local-command-caveat|command-name|command-message|bash-input)>/

// Whether a message of the person's side opens a turn (true), closes it (false) or says nothing (null).
const userSignal = entry => {
  const blocks = blocksOf(entry.message)
  if (blocks.some(block => block.type === 'tool_result')) return true
  const texts = textsOf(entry.message)
  if (texts.some(one => one.startsWith(INTERRUPTED_MARK) || COMMAND_OUTPUT.test(one))) return false
  if (entry.isCompactSummary || texts.some(one => COMMAND_ECHO.test(one))) return null
  // Meta messages with an origin come from another agent or a task: the model answers them.
  if (entry.isMeta && !entry.origin) return null

  return true
}

const assistantSignal = entry => {
  if (entry.isApiErrorMessage) return false
  const reason = entry.message?.stop_reason
  if (!reason || GOING_ON_REASONS.has(reason)) return true
  const blocks = blocksOf(entry.message)

  // The thinking is written apart, before the answer it belongs to.
  return blocks.length > 0 && blocks.every(block => block.type === 'thinking')
}

const turnSignal = entry => {
  if (entry.isSidechain) return null
  if (entry.type === 'system') return CLOSING_SUBTYPES.has(entry.subtype) ? false : null
  if (entry.type === 'user') return userSignal(entry)
  // The model is asked again with no message of the person in between: after a hook or a task.
  if (entry.type === 'api-request') return entry.querySource === MAIN_QUERY ? true : null

  return entry.type === 'assistant' ? assistantSignal(entry) : null
}

// The transcript is not trusted: only the model names tools and only the user side answers them.
const toolBlocksOf = entry => {
  if (entry.isSidechain || entry.isApiErrorMessage) return []
  const kind = { assistant: 'tool_use', user: 'tool_result' }[entry.type]

  return kind ? blocksOf(entry.message).filter(block => block.type === kind) : []
}

const unansweredTools = entries => {
  const blocks = entries.flatMap(toolBlocksOf)
  const answered = new Set(blocks.filter(block => block.type === 'tool_result').map(block => block.tool_use_id))

  return blocks.filter(block => block.type === 'tool_use' && !answered.has(block.id))
}

// Enough to tell a ripe crop, without keeping a long turn whole.
const MAX_ACTION_IDS = 200

// Only which actions there were, to count them: nothing of what they did.
const actionIdsOf = entries => entries.flatMap(toolBlocksOf)
  .filter(block => block.type === 'tool_use' && typeof block.id === 'string')
  .map(block => block.id).slice(-MAX_ACTION_IDS)

// `ps` refuses the whole list when one pid is out of range.
const MAX_PID = 99999

/** What an entry of the registry of sessions says of a terminal; only these fields are kept. */
export const parseSessionEntry = text => {
  let entry
  try {
    entry = JSON.parse(text)
  } catch {
    return null
  }
  const { pid, sessionId, cwd, status, procStart, kind } = entry ?? {}
  if (kind !== 'interactive' || !Number.isInteger(pid) || pid <= 0 || pid > MAX_PID
    || typeof sessionId !== 'string' || !/^[\w-]+$/.test(sessionId)) return null

  return { pid, sessionId, cwd: cleanText(cwd), status, procStart: cleanText(procStart) }
}

/** What the tail of the transcript of a main session says of its turn. */
export const parseMainTail = text => {
  const entries = parseLines(text)
  const signals = entries.map(turnSignal)
  const last = signals.findLastIndex(signal => signal !== null)
  const lastClosed = signals.lastIndexOf(false)
  const pending = unansweredTools(entries.slice(lastClosed + 1))
  const isWaiting = pending.some(block => ASKING_TOOLS.has(block.name))
  const isOpen = signals[last] === true && !isWaiting
  const lastAssistant = entries.findLast(entry => entry.type === 'assistant' && !entry.isSidechain && !entry.isApiErrorMessage)

  return {
    hasSignal: last >= 0,
    isOpen,
    actionIds: actionIdsOf(entries.slice(lastClosed + 1)),
    isToolPending: isOpen && pending.length > 0,
    lastTs: entries.map(entry => toMs(entry.timestamp)).findLast(ms => ms !== null) ?? null,
    // Not `lastTs`: notes written long after the turn would bring the farmer back.
    endedTs: isOpen || isWaiting || last < 0 ? null : toMs(entries[last].timestamp),
    model: cleanModel(lastAssistant?.message?.model),
    tokens: stepTokens(lastAssistant?.message?.usage),
    action: actionText(currentTool(entries.map(entry => ({ message: { content: toolBlocksOf(entry) } })))),
  }
}

/** Whether a main session is at work; one waiting for its own agents is, however long it takes. */
export const isMainWorking = (main, now, hasRunningAgents) => {
  if (!main.isOpen) return main.endedTs !== null && now - main.endedTs < MAIN_LINGER_MS
  if (hasRunningAgents) return true
  const limit = main.isToolPending ? TOOL_IDLE_MS : MAIN_MODEL_IDLE_MS

  return main.lastTs !== null && now - main.lastTs < limit
}

/** The sessions with a farmer on the farm, when there are more than looks: whoever is at work,
 * then who is already there, then who has agents running (its transcript is silent meanwhile)
 * and then the most recent ones. */
export const pickMains = (previousIds, mains) => {
  const staying = new Set(previousIds)
  const stays = main => Number(staying.has(main.farmerId ?? main.sessionId))

  return [...mains]
    .sort((a, b) => Number(Boolean(a.isAsleep)) - Number(Boolean(b.isAsleep))
      || stays(b) - stays(a)
      || Number(Boolean(b.isSupervising)) - Number(Boolean(a.isSupervising))
      || (b.lastTs ?? 0) - (a.lastTs ?? 0) || compareText(a.sessionId, b.sessionId))
    .slice(0, MAX_FARMERS)
}
