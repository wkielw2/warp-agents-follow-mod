// Reads the subagent files of Claude Code, only what changed. It does not import
// `herdr`: the effects are injected, so it also runs in `node --test`.
import { USAGE_FILE_LIMIT, WINDOW_MIN, parseHead, parseMainTail, parseMeta, parseSessionEntry, parseTail, parseUsage } from './model.js'

const FIND = '/usr/bin/find'
const STAT = '/usr/bin/stat'
const HEAD = '/usr/bin/head'
const TAIL = '/usr/bin/tail'
const ENV = '/usr/bin/env'
const PS = '/bin/ps'
// The registry writes the start of a process in UTC and in the C locale: `ps` has to say it alike.
const PS_AS_THE_REGISTRY = ['LC_ALL=C', 'TZ=UTC', PS, '-o', 'pid=,lstart=', '-p']
/** A program that has not ended by then is given up. */
export const EXEC_TIMEOUT_MS = 2000
/** A scan launches no more programs after this long: what is left waits for the next one. */
export const SCAN_BUDGET_MS = 8000
/** By then a read that has not come back never will; longer than the slowest scan, so two never overlap. */
export const LOST_READ_MS = 12000
export const MAX_MAIN_SESSIONS = 8
const SMALL_READ_BYTES = 262144
// The first turn of a main session, with its folder, comes within a few KiB.
const MAIN_HEAD_BYTES = 65536
const LARGE_READ_BYTES = 2097152
// A meta is a few hundred bytes: a cut one is not valid JSON and counts as unreadable.
const META_READ_BYTES = 65536
const MAX_AGENTS_AT_ONCE = 8
const CLAUDE_FOLDER = /^\.claude(-.+)?$/
const AGENT_FILE = /^(.*)\/agent-([^/]+?)(\.meta\.json|\.jsonl)$/
const SESSION_FOLDER = /\/([^/]+)\/subagents\//
const MAIN_FILE = /\/([\w-]+)\.jsonl$/
// Only `<pid>.json`: the keys that lie beside them are never opened.
const SESSION_FILE = /\/(\d+)\.json$/
// The fraction of the second too: `busy` and `idle` take the same room, so the size says nothing.
const SESSION_STAT = '%Fm%t%z%t%N'
const SESSION_STAT_LINE = /^([\d.]+)\t(\d+)\t(.*)$/s
const PS_LINE = /^\s*(\d+)\s+(.*?)\s*$/
const STAT_LINE = /^(\d+)\t(\d+)\t(.*)$/s
// A parent id builds a path, so it may not leave the folder of its child.
const SAFE_ID = /^[\w-]+$/
// The status line leaves the usage of a profile beside its `projects` folder.
const USAGE_FILE = 'agentes-uso.json'

const readFailed = (message, cause) => Object.assign(new Error(message, { cause }), { code: 'READ_FAILED' })

const newCandidate = (dir, id) => ({ key: `${dir}/agent-${id}`, dir, id, meta: null, jsonl: null })

const candidatesOf = stdout => {
  const candidates = new Map()
  for (const line of stdout.split('\n')) {
    const [, seconds, size, path] = STAT_LINE.exec(line) ?? []
    const [, dir, id, extension] = AGENT_FILE.exec(path ?? '') ?? []
    if (!id) continue
    const found = candidates.get(`${dir}/agent-${id}`) ?? newCandidate(dir, id)
    const stamp = `${seconds}:${size}`
    const file = { mtimeMs: Number(seconds) * 1000, size: Number(size), stamp }
    candidates.set(found.key, { ...found, [extension === '.jsonl' ? 'jsonl' : 'meta']: file })
  }

  return candidates
}

const mapWithLimit = async (items, limit, task) => {
  const queue = [...items]
  const worker = async () => {
    while (queue.length > 0) await task(queue.shift())
  }
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, worker))
}

const emptyEntry = () => ({
  meta: null,
  metaStamp: undefined,
  metaMtimeMs: null,
  isMetaBad: false,
  head: null,
  tail: null,
  tailStamp: undefined,
  failures: new Set(),
})

export const createReader = ({ exec, exists, readdir, home, now = Date.now }) => {
  const cache = new Map()
  const usageCache = new Map()
  const mainCache = new Map()
  const openCache = new Map()
  let openKnown = null
  const execTimed = (command, args) => exec(command, args, { timeout: EXEC_TIMEOUT_MS })
  let deadline = Infinity

  const findRoots = async override => {
    if (Array.isArray(override) && override.length > 0) return override
    const names = (await readdir(home)).filter(name => CLAUDE_FOLDER.test(name)).sort()
    const roots = names.map(name => `${home}/${name}/projects`)
    const found = await Promise.all(roots.map(root => exists(root)))

    return roots.filter((_, index) => found[index])
  }

  const listFiles = async roots => {
    if (roots.length === 0) throw readFailed('No hay carpetas de proyectos de Claude Code que leer')
    const args = [
      ...roots,
      '-path', '*/subagents/*',
      '(', '-name', 'agent-*.jsonl', '-o', '-name', 'agent-*.meta.json', ')',
      '-mmin', `-${WINDOW_MIN}`,
      '-exec', STAT, '-f', '%m%t%z%t%N', '{}', '+',
    ]
    let result
    try {
      result = await execTimed(FIND, args)
    } catch (error) {
      throw readFailed('No se ha podido ejecutar find', error)
    }
    if (result.code !== 0 && result.stdout === '') {
      throw readFailed(`find ha terminado con código ${result.code}: ${result.stderr}`)
    }

    return candidatesOf(result.stdout)
  }

  // The stdout of a program, or null when it fails.
  const run = async (command, args) => {
    if (now() > deadline) return null
    try {
      const { code, stdout } = await execTimed(command, args)

      return code === 0 ? stdout : null
    } catch {
      return null
    }
  }

  // Herdr refuses, throwing at once, to look outside the home folder: then the program says what there is.
  const mayExist = async path => {
    try {
      return await exists(path)
    } catch {
      return true
    }
  }

  const setFailure = (entry, source, hasFailed) =>
    hasFailed ? entry.failures.add(source) : entry.failures.delete(source)

  const loadMeta = async (candidate, entry) => {
    const file = candidate.meta
    const isFresh = file ? entry.metaStamp !== file.stamp : entry.metaStamp === undefined
    if (file) entry.metaMtimeMs = file.mtimeMs
    if (!isFresh) return
    const path = `${candidate.key}.meta.json`
    const text = await run(HEAD, ['-c', String(META_READ_BYTES), path])
    // Not written yet is no failure; either way there is nothing to remember, so it is read again.
    if (text === null) return setFailure(entry, 'meta', await mayExist(path))
    setFailure(entry, 'meta', false)
    const meta = parseMeta(text)
    entry.isMetaBad = meta === null
    entry.meta = meta ?? entry.meta
    entry.metaStamp = file?.stamp ?? null
  }

  // Sizes are bytes and `stdout` is characters, so only the file size says a read was cut.
  const mayBeCut = file => file === null || file.size > SMALL_READ_BYTES

  const loadHead = async (candidate, entry) => {
    if ((entry.head?.startedAt ?? null) !== null) return
    const path = `${candidate.key}.jsonl`
    let stdout = await run(HEAD, ['-c', String(SMALL_READ_BYTES), path])
    let head = stdout === null ? null : parseHead(stdout)
    if (head && head.startedAt === null && mayBeCut(candidate.jsonl)) {
      stdout = await run(HEAD, ['-c', String(LARGE_READ_BYTES), path])
      head = stdout === null ? null : parseHead(stdout)
    }
    setFailure(entry, 'head', head === null)
    if (head !== null) entry.head = head
  }

  const tailOf = async (path, bytes) => {
    const stdout = await run(TAIL, ['-c', String(bytes), path])

    return stdout === null ? null : parseTail(stdout)
  }

  const loadTail = async (candidate, entry) => {
    const file = candidate.jsonl
    const isFresh = entry.tail === null || (file !== null && entry.tailStamp !== file.stamp)
    if (!isFresh) return
    const path = `${candidate.key}.jsonl`
    let tail = await tailOf(path, SMALL_READ_BYTES)
    if (tail && !tail.hasAssistant && mayBeCut(file)) tail = await tailOf(path, LARGE_READ_BYTES)
    setFailure(entry, 'tail', tail === null)
    if (tail === null) return
    const { model, tokens } = tail.hasAssistant ? tail : (entry.tail ?? tail)
    entry.tail = { ...tail, model, tokens }
    entry.tailStamp = file?.stamp ?? null
  }

  // Resolves to false when the agent has no file on disk.
  const load = async candidate => {
    const entry = cache.get(candidate.key) ?? emptyEntry()
    const hasJsonl = candidate.jsonl !== null || (await exists(`${candidate.key}.jsonl`))
    const hasMeta = candidate.meta !== null || entry.meta !== null || (await exists(`${candidate.key}.meta.json`))
    if (!hasJsonl && !hasMeta) return false
    cache.set(candidate.key, entry)
    if (hasMeta) await loadMeta(candidate, entry)
    if (hasJsonl) {
      await loadHead(candidate, entry)
      await loadTail(candidate, entry)
    }

    return true
  }

  const missingParents = (loaded, seen) => {
    const parents = new Map()
    for (const { key, dir } of loaded) {
      const parentId = cache.get(key).meta?.parentId
      if (!parentId || !SAFE_ID.test(parentId)) continue
      const parent = newCandidate(dir, parentId)
      if (!seen.has(parent.key)) parents.set(parent.key, parent)
    }

    return [...parents.values()]
  }

  // Loads the candidates and then, wave after wave, the parents they name.
  const loadWithAncestors = async candidates => {
    const seen = new Set(candidates.keys())
    const loaded = []
    let wave = [...candidates.values()]
    while (wave.length > 0) {
      const present = []
      await mapWithLimit(wave, MAX_AGENTS_AT_ONCE, async candidate => {
        if (await load(candidate)) present.push(candidate)
      })
      loaded.push(...present)
      wave = missingParents(present, seen)
      for (const parent of wave) seen.add(parent.key)
    }

    return loaded.sort((a, b) => (a.key < b.key ? -1 : 1))
  }

  const toRecord = ({ key, id }) => {
    const { meta, head, tail, metaMtimeMs } = cache.get(key)

    return {
      id,
      sessionId: head?.sessionId ?? SESSION_FOLDER.exec(key)?.[1] ?? '',
      parentId: meta?.parentId ?? null,
      type: meta?.type ?? '',
      description: meta?.description ?? '',
      model: tail?.model ?? meta?.model,
      tokens: tail?.tokens,
      cwd: head?.cwd ?? '',
      isWorktree: meta?.isWorktree ?? false,
      startedAt: head?.startedAt ?? null,
      lastTs: tail?.lastTs ?? null,
      finished: meta?.finished ?? false,
      metaMtimeMs,
      pendingTool: tail?.pendingTool ?? false,
      interrupted: tail?.interrupted ?? false,
      action: tail?.action ?? '',
    }
  }

  const isUnreadable = ({ key }) => {
    const { failures, isMetaBad } = cache.get(key)

    return failures.size > 0 || isMetaBad
  }

  // The window of time is applied by `find` itself.
  const scan = async roots => {
    deadline = now() + SCAN_BUDGET_MS
    const loaded = await loadWithAncestors(await listFiles(roots))
    const kept = new Set(loaded.map(candidate => candidate.key))
    for (const key of cache.keys()) if (!kept.has(key)) cache.delete(key)

    return { records: loaded.map(toRecord), unreadable: loaded.filter(isUnreadable).length }
  }

  // Its own programs, outside the budget of a scan. A failed read keeps the last data.
  const loadUsage = async path => {
    try {
      if (!(await mayExist(path))) return usageCache.delete(path)
      const { code, stdout } = await execTimed(HEAD, ['-c', String(USAGE_FILE_LIMIT + 1), path])
      if (code !== 0) return
      const data = parseUsage(stdout)
      if (data) usageCache.set(path, data)
      else usageCache.delete(path)
    } catch {
      // The same as a failed program: the last data stays.
    }
  }

  const readUsage = async roots => {
    const folders = roots.map(root => root.replace(/\/+[^/]+\/*$/, ''))
    await Promise.all(folders.map(folder => loadUsage(`${folder}/${USAGE_FILE}`)))

    return folders.flatMap(folder => {
      const data = usageCache.get(`${folder}/${USAGE_FILE}`)

      return data ? [{ profile: folder.slice(folder.lastIndexOf('/') + 1), data }] : []
    })
  }

  // The transcripts of the main sessions lie beside the folders of their subagents.
  const listMains = async roots => {
    const args = [
      ...roots, '-mindepth', '2', '-maxdepth', '2', '-type', 'f', '-name', '*.jsonl',
      '-mmin', `-${WINDOW_MIN}`, '-exec', STAT, '-f', '%m%t%z%t%N', '{}', '+',
    ]
    const { code, stdout } = await execTimed(FIND, args)
    if (code !== 0 && stdout === '') return null

    return stdout.split('\n').flatMap(line => {
      const [, seconds, size, path] = STAT_LINE.exec(line) ?? []
      const [, sessionId] = MAIN_FILE.exec(path ?? '') ?? []

      return sessionId ? [{ path, sessionId, seconds: Number(seconds), size: Number(size), stamp: `${seconds}:${size}` }] : []
    }).sort((a, b) => b.seconds - a.seconds || (a.path < b.path ? -1 : 1)).slice(0, MAX_MAIN_SESSIONS)
  }

  const mainTailOf = async (path, bytes) => {
    const stdout = await run(TAIL, ['-c', String(bytes), path])

    return stdout === null ? null : parseMainTail(stdout)
  }

  const loadMain = async ({ path, sessionId, size, stamp }) => {
    const entry = mainCache.get(path) ?? { sessionId, stamp: undefined, turn: null, cwd: null }
    mainCache.set(path, entry)
    if (entry.stamp !== stamp) {
      let turn = await mainTailOf(path, SMALL_READ_BYTES)
      if (turn && !turn.hasSignal && size > SMALL_READ_BYTES) turn = await mainTailOf(path, LARGE_READ_BYTES)
      if (turn === null) return
      // One huge line may take up the whole tail: the turn known before goes on, seen alive now.
      entry.turn = turn.hasSignal ? turn : entry.turn && { ...entry.turn, lastTs: turn.lastTs ?? entry.turn.lastTs }
      entry.stamp = stamp
    }
    if (entry.turn && entry.cwd === null) {
      const stdout = await run(HEAD, ['-c', String(MAIN_HEAD_BYTES), path])
      entry.cwd = stdout === null ? null : parseHead(stdout).cwd
    }
  }

  // Runs after `scan`, within what is left of its budget. A failed listing keeps what was known.
  const scanMain = async roots => {
    let files = null
    try {
      // Past the budget nothing more is launched, or two reads would end up overlapping.
      if (roots.length > 0 && now() <= deadline) files = await listMains(roots)
    } catch {
      // The farmers are an extra: they never fail the reading of the agents.
    }
    if (files !== null) {
      await mapWithLimit(files, MAX_AGENTS_AT_ONCE, loadMain)
      const kept = new Set(files.map(file => file.path))
      for (const path of mainCache.keys()) if (!kept.has(path)) mainCache.delete(path)
    }

    return [...mainCache.values()].filter(entry => entry.turn)
      .map(({ sessionId, cwd, turn }) => ({ sessionId, cwd: cwd ?? '', ...turn }))
  }

  // The processes alive among these, or null when it cannot be told.
  const startsOf = async pids => {
    const { code, stdout, stderr } = await execTimed(ENV, [...PS_AS_THE_REGISTRY, pids.join(',')])
    // `ps` ends with 1 and says nothing when none of them is alive.
    if (code !== 0 && !(code === 1 && !stderr)) return null

    return new Map(stdout.split('\n').flatMap(line => {
      const [, pid, started] = PS_LINE.exec(line) ?? []

      return pid ? [[Number(pid), started.replace(/\s+/g, ' ')]] : []
    }))
  }

  const loadSession = async ({ path, stamp }) => {
    if (openCache.get(path)?.stamp === stamp) return
    const stdout = await run(HEAD, ['-c', String(META_READ_BYTES), path])
    // One caught half written is read again the next time; meanwhile what it said before stands.
    const session = stdout === null ? null : parseSessionEntry(stdout)
    if (session) openCache.set(path, { stamp, session })
  }

  const listSessions = async folders => {
    const args = [...folders, '-maxdepth', '1', '-type', 'f', '-name', '*.json', '-exec', STAT, '-f', SESSION_STAT, '{}', '+']
    const { code, stdout } = await execTimed(FIND, args)
    if (code !== 0 && stdout === '') return null

    return stdout.split('\n').flatMap(line => {
      const [, seconds, size, path] = SESSION_STAT_LINE.exec(line) ?? []

      return SESSION_FILE.test(path ?? '') ? [{ path, stamp: `${seconds}:${size}` }] : []
    })
  }

  // The terminals of Claude Code that are open, as its registry of sessions says: the file of a
  // closed one is gone, or its process is. Null when there is no registry to go by.
  const scanOpen = async roots => {
    try {
      if (now() > deadline) return openKnown
      const all = roots.map(root => `${root.replace(/\/+[^/]+\/*$/, '')}/sessions`)
      const found = await Promise.all(all.map(folder => exists(folder)))
      const folders = all.filter((_, index) => found[index])
      const files = folders.length > 0 ? await listSessions(folders) : null
      if (files === null) return openKnown
      await mapWithLimit(files, MAX_AGENTS_AT_ONCE, loadSession)
      const listed = new Set(files.map(file => file.path))
      for (const path of openCache.keys()) if (!listed.has(path)) openCache.delete(path)
      const sessions = [...openCache].flatMap(([path, { session }]) =>
        session && Number(SESSION_FILE.exec(path)[1]) === session.pid ? [session] : [])
      if (now() > deadline) return openKnown
      const starts = sessions.length > 0 ? await startsOf(sessions.map(session => session.pid)) : new Map()
      if (starts === null) return openKnown
      // A process that took the pid of a closed terminal started at another time.
      openKnown = sessions
        .filter(({ pid, procStart }) => starts.has(pid) && (!procStart || starts.get(pid) === procStart.replace(/\s+/g, ' ')))
        .map(({ pid, sessionId, cwd, status }) => ({ pid, sessionId, cwd, status }))
        .sort((a, b) => a.pid - b.pid)
    } catch {
      // The farmers are an extra: they never fail the reading of the agents.
    }

    return openKnown
  }

  return { findRoots, scan, scanMain, scanOpen, readUsage }
}
