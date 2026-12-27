// Pure model of the farm: it imports nothing, so it runs both in Herdr and in `node --test`.

const CELEBRATE_MS = 1500
const PAGE_MARGIN = 16
const HIDE_BELOW_HEIGHT = 320

// The box of one animal: room to jump, picture and label. Boxes never overlap on the ground.
export const CELLS = {
  big: { width: 104, image: 76, headroom: 4, height: 97 },
  small: { width: 52, image: 40, headroom: 6, height: 63 },
}

const animal = (id, name) => ({ id, name })

// A Map, so a type such as `constructor` never finds a property of an object.
const ROLES = new Map([
  ['planificador', animal('octopus', 'pulpo')],
  ['ejecutor', animal('bee', 'abeja')],
  ['revisor', animal('owl', 'búho')],
  ['tester', animal('pig', 'cerdo')],
  ['documentador', animal('monkey', 'mono')],
  ['depurador', animal('squirrel', 'ardilla')],
  ['disenador', animal('peacock', 'pavo real')],
  ['security-test', animal('turtle', 'tortuga')],
  ['explore', animal('dog', 'sabueso')],
  ['general-purpose', animal('horse', 'caballo')],
])

const RESERVES = [animal('rabbit', 'conejo'), animal('chick', 'pollito'), animal('penguin', 'pingüino')]

/** `calidad-codigo:Diseñador` → `disenador`. */
export const normalizeType = type =>
  type
    .slice(type.lastIndexOf(':') + 1)
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')

const hashOf = text => {
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)) >>> 0

  return hash
}

export const animalFor = type => {
  const name = normalizeType(type)

  return ROLES.get(name) ?? RESERVES[hashOf(name) % RESERVES.length]
}

// Looks of one animal, so two of them on the farm are told apart.
// The farmers, one for each main session on the farm: each look has a cap and a shirt of its own.
export const FARMER_LOOKS = ['farmer', 'farmerb', 'farmerc', 'farmerd']
const VARIANTS = new Map([['chick', ['chick', 'chickb']], ['farmer', FARMER_LOOKS]])

/**
 * The pictures of each agent: who has a look keeps it, a new one takes the least used. Who is
 * leaving keeps theirs without holding it back: two at work never share one while another is free.
 */
export const assignVariants = (previous, agents) => {
  const chosen = new Map()
  const staying = agents.filter(agent => !agent.isLeaving)
  const uses = (look, keys) => keys.filter(({ key }) => chosen.get(key) === look).length
  const looksOf = animalId => VARIANTS.get(animalId) ?? [animalId]
  const leastUsed = looks => looks.reduce((best, look) => (uses(look, staying) < uses(best, staying) ? look : best))
  // Who already had a look first, so that a newcomer never takes it from them.
  for (const { key, animalId } of staying) {
    const had = previous.get(key)
    if (had === undefined) continue
    const free = leastUsed(looksOf(animalId))
    chosen.set(key, uses(had, staying) > uses(free, staying) ? free : had)
  }
  for (const { key, animalId } of staying) {
    if (!chosen.has(key)) chosen.set(key, leastUsed(looksOf(animalId)))
  }
  for (const { key, animalId, isLeaving } of agents) {
    if (isLeaving) chosen.set(key, previous.get(key) ?? leastUsed(looksOf(animalId)))
  }

  return new Map(agents.map(({ key }) => [key, chosen.get(key)]))
}

export const isCelebrating = (agent, now) =>
  agent.status === 'done' && agent.endedAt !== null && now - agent.endedAt < CELEBRATE_MS

export const poseFor = (agent, now, isStill) => {
  if (agent.status === 'idle') return 'sleep'
  if (agent.status === 'stopped') return 'stopped'
  if (isStill) return 'still'
  if (agent.status === 'running') return 'work'

  return isCelebrating(agent, now) ? 'celebrate' : 'still'
}

/** How often a working animal moves. */
export const MOVE_MS = 100
/** How long each picture of a motion stays; a multiple of `MOVE_MS`, so every one gets the same time. */
export const FRAME_MS = MOVE_MS
/** Native slide between two positions: a bit longer than a tick, so it never stops in between. */
export const GLIDE_MS = 120
// After a longer gap (a pause, a stalled window) the next position is taken at once.
const GLIDE_GAP_MS = 500
// Coprime with the frames of every motion, so neighbour numbers start apart.
const PHASE_STEP = 5

/** Whether a box may slide from where it was last drawn, instead of showing up at its new place. */
export const isContinuous = (previous, next) =>
  previous !== undefined && previous.anchor === next.anchor && next.time - previous.time <= GLIDE_GAP_MS

// Each motion is a cycle of numbered frames: Herdr only plays a GIF in a focused window.
export const MOTIONS = {
  walk: { prefix: '', frames: 12 },
  work: { prefix: 'w', frames: 12 },
  celebrate: { prefix: 'c', frames: 6, ms: 150 },
}

// The pictures of an animal in two sheets: Herdr drops the pictures not on screen and each one comes
// back blank for a moment. Walking and working alternate all the time, so they share a sheet; the
// other is only loaded if the animal celebrates or sleeps. Every cell has a clear margin around it.
export const SHEET = { columns: { main: 12, end: 8, garden: 12 }, rows: { main: 4, end: 2, garden: 8 }, cell: 148, frame: 144 }
// What only the farmers do, in the third sheet of theirs: in the garden and on the way to the barn.
export const GARDEN_MOTIONS = {
  sow: { prefix: 's', frames: 6, ms: 140 },
  water: { prefix: 'g', frames: 6, ms: 140 },
  harvest: { prefix: 'h', frames: 6, ms: 200 },
  carry: { prefix: 'l', frames: 12 },
}
// Each motion takes two rows of its sheet, looking left and looking right.
const SHEET_ROWS = { walk: 0, work: 2, celebrate: 0 }
const GARDEN_ROWS = { sow: 0, water: 2, harvest: 4, carry: 6 }
const SLEEP_CELL = { column: 6, row: 0 }
// Who rests on a branch instead of standing on the first walking frame: its column of the end sheet.
const PERCHED = new Map([['owl', 7]])
const RESTING_POSES = new Set(['still', 'stopped'])
export const isPerched = (animalId, pose) => PERCHED.has(animalId) && RESTING_POSES.has(pose)

/** `walk`, `work`, `celebrate` and `sleep` move; at rest, one perches or stands on its first walking frame. */
export const spriteFor = (animalId, pose, frame, facing) => {
  if (pose === 'sleep') return { file: `${animalId}-end.png`, sheet: 'end', ...SLEEP_CELL }
  if (isPerched(animalId, pose)) {
    return { file: `${animalId}-end.png`, sheet: 'end', column: PERCHED.get(animalId), row: facing === 'right' ? 1 : 0 }
  }
  if (Object.hasOwn(GARDEN_ROWS, pose)) {
    const row = GARDEN_ROWS[pose] + (facing === 'right' ? 1 : 0)

    return { file: `${animalId}-huerto.png`, sheet: 'garden', column: frame, row }
  }
  const isMoving = Object.hasOwn(MOTIONS, pose)
  const sheet = pose === 'celebrate' ? 'end' : 'main'
  const row = (isMoving ? SHEET_ROWS[pose] : SHEET_ROWS.walk) + (facing === 'right' ? 1 : 0)

  return { file: `${animalId}${sheet === 'end' ? '-end' : ''}.png`, sheet, column: isMoving ? frame : 0, row }
}

/** Frame of a motion at `time`; the number shifts the phase. */
export const spriteFrame = (pose, time, number) => {
  const { frames, ms = FRAME_MS } = MOTIONS[pose] ?? GARDEN_MOTIONS[pose] ?? MOTIONS.walk

  return (Math.floor(time / ms) + number * PHASE_STEP) % frames
}

// The number shifts the phase, so neighbours do not move together.
export const frameFor = (viewAt, number) => (Math.floor(viewAt / 1000) + number) % 2

export const agentKey = agent => `${agent.sessionId}/${agent.id}`

const lowestFree = taken => {
  let number = 1
  while (taken.has(number)) number += 1

  return number
}

/** Present keys keep their number; new ones take the lowest free one, in order. */
export const assignNumbers = (previous, keys) => {
  const numbers = new Map(keys.filter(key => previous.has(key)).map(key => [key, previous.get(key)]))
  const taken = new Set(numbers.values())
  for (const key of keys) {
    if (numbers.has(key)) continue
    const number = lowestFree(taken)
    numbers.set(key, number)
    taken.add(number)
  }

  return numbers
}

const PRIORITY = { running: 0, idle: 1, stopped: 2, done: 3 }

/** The agents that fit in `slots`, chosen by status and returned in their own order. */
export const pickVisible = (agents, slots) => {
  const chosen = new Set(
    [...agents].sort((a, b) => PRIORITY[a.status] - PRIORITY[b.status]).slice(0, slots),
  )

  return agents.filter(agent => chosen.has(agent))
}

// Context of the last step of an agent (`stepTokens`), not what it has spent in all.
// Level 1 below the first limit, 2 up to the second one and 3 above it.
export const PRODUCT_LIMITS = { second: 50000, third: 120000 }
/** From here on the agent is marked: its context is high. A fixed figure: the limit of a model is not known. */
export const HIGH_CONTEXT = 150000
/** The silo is full with this much context among all the agents on the farm. */
export const SILO_CAPACITY = 500000
const SILO_STEPS = 3

// What each animal makes with its job: the name of its pictures, `<name>-<level>-<scheme>.png`.
const PRODUCTS = new Map([
  ['bee', 'miel'], ['peacock', 'lienzo'], ['dog', 'huesos'], ['squirrel', 'bellotas'], ['octopus', 'conchas'],
  ['owl', 'pergaminos'], ['monkey', 'libros'], ['pig', 'cesta'], ['turtle', 'refuerzo'], ['horse', 'heno'],
  ['rabbit', 'zanahorias'], ['chick', 'grano'], ['penguin', 'peces'],
])

export const productOfAnimal = animalId => PRODUCTS.get(animalId) ?? null

export const productLevel = tokens => {
  if (tokens === undefined) return null
  if (tokens < PRODUCT_LIMITS.second) return 1

  return tokens <= PRODUCT_LIMITS.third ? 2 : 3
}

export const isContextHigh = tokens => tokens !== undefined && tokens >= HIGH_CONTEXT

export const contextTotal = agents => agents.reduce((total, agent) => total + (agent.tokens ?? 0), 0)

/** Empty, one third, two thirds or full (0 to 3). */
export const siloLevel = total => Math.min(SILO_STEPS, Math.floor(total / (SILO_CAPACITY / SILO_STEPS)))

export const formatExact = count => String(Math.round(count)).replace(/\B(?=(\d{3})+$)/g, '.')

const HEX_COLOR = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i
// Perceived brightness weights of red, green and blue.
const LUMA = [0.299, 0.587, 0.114]
const DARK_BELOW = 128

/** Follows the colors of the theme on screen, which a layout may set apart from the system. */
export const isDarkColor = color => {
  const channels = HEX_COLOR.exec(color ?? '')?.slice(1)
  if (!channels) return false

  return channels.reduce((sum, channel, index) => sum + parseInt(channel, 16) * LUMA[index], 0) < DARK_BELOW
}

const BREATH_MS = 4000
const LETTER_MS = 2400
const LETTERS = 2

/** Breath from 0 to 1 and the «z» that rise from a sleeper; the number shifts the phase. */
// Amber, not the red of an error: an idle agent is only worth a look.
export const idleColor = isDark => (isDark ? '#e5b454' : '#8a5a00')

export const sleepMotion = (time, number) => {
  const phase = (time + number * BREATH_MS / 5) / BREATH_MS
  const letters = Array.from({ length: LETTERS }, (_, index) => {
    const rise = (time / LETTER_MS + index / LETTERS + number / 5) % 1

    return { rise, opacity: 1 - rise * rise }
  })

  return { breath: (1 - Math.cos(2 * Math.PI * phase)) / 2, letters }
}

/** Places start at one and stay with their agent while the scene still has them. */
export const assignPlaces = (previous, keys, capacity) =>
  assignNumbers(new Map([...previous].filter(([, place]) => place <= capacity)), keys)

// Flat colors behind and beside the rendered pictures of `granja3d/`.
const SCENERY = {
  day: { suffix: 'dia', sky: '#bfe2fb', grass: '#8fc45a', ink: '#1f3a5f', shine: '#e8f7ff' },
  night: { suffix: 'noche', sky: '#16203f', grass: '#4d7d4b', ink: '#dbe4ff', shine: '#9cb8e8' },
}

export const SCENE_ITEMS = [
  'granero', 'arbol', 'estanque', 'valla', 'puerta-abierta', 'puerta-cerrada', 'poste', 'suelo', 'lomas', 'nube',
  'sombra', 'onda', 'agujero', 'agujero-izq', 'hueso', 'manzana', ...Array.from({ length: 5 }, (_, level) => `abrevadero-${level}`), 'astro',
]

const withFiles = scenery => ({ ...scenery, file: item => `${item}-${scenery.suffix}.png` })
const DAY = withFiles(SCENERY.day)
const NIGHT = withFiles(SCENERY.night)

/** Colors of the landscape and the picture of each of its items. */
export const sceneryFor = isDark => (isDark ? NIGHT : DAY)

const SCENE_SHARE = 0.58
const UNKNOWN_SCENE_HEIGHT = 360
const HORIZON_SHARE = 0.28
// A low window gives up part of the farm so the list keeps some rows.
const ROOM_BELOW_SCENE = 220
const MIN_SHARED_SCENE = 180
const HILLS = { maxHeight: 112, share: 0.75, rise: 2 }
// The crests of the picture of the hills start this far down it.
const HILL_CREST = 0.083
const ASTRO = { share: 0.14, maxSide: 48, top: 10 }
const SIGN = { width: 56, height: 22, gap: 8 }
const TROUGH = { ratio: 12 / 7, side: 1.2, minWidth: 48, depth: 0.35, left: 14 }
/** The garden of the farmers, one plot for each, between the barn and the house: the width of a
 * plot (a share of the width of the farm, within limits), the shape of its picture, and in shares of
 * it where whoever works it stands. `above` is the room the board of the house takes. */
export const GARDEN = {
  width: 0.11, minWidth: 40, maxWidth: 112, ratio: 2.5, gap: 8, row: 1.6, stand: [0.24, 0.72], below: 34, above: 26, shrink: [1, 0.85, 0.7, 0.55, 0.45], smallest: 28,
}
/** The house of the farmers: how big it is (shares of the width of the farm and of the depth of its
 * ground), the shape of its picture, and in shares of it where the beds and the door are and how wide
 * the picture of a sleeper is. `tools/granja3d/escenario.py` prints `ratio`, `beds`, `door` and `side`.
 * Farmers walk to it at `speed` px/s. */
export const HOUSE = {
  width: 0.24, depth: 0.9, ratio: 1.823, side: 0.395, speed: 48,
  beds: [[0.279, 0.344], [0.721, 0.344], [0.279, 0.662], [0.721, 0.662]], door: [1.04, 0.778],
}
// Shares of the barn; its picture is half as wide as it is high. It stands beside the barn.
const SILO = { height: 0.72, ratio: 0.5, gap: 2 }
const POND_RATIO = 1.9
const NARROW_SCENE = 600
export const FRONT_FENCE = 24
// Labels may cover the front fence, never leave the scene.
const BOTTOM_MARGIN = 6
const SIDE_MARGIN = 14

const troughWidth = scene =>
  Math.max(TROUGH.minWidth, Math.min(scene.height * 0.17, scene.width * 0.08) * TROUGH.side)

export const hillsOf = horizon => {
  const height = Math.min(HILLS.maxHeight, horizon * HILLS.share)

  return { top: horizon - height + HILLS.rise, height }
}

const sharedHeight = windowHeight => Math.min(
  Math.round(windowHeight * SCENE_SHARE), Math.max(MIN_SHARED_SCENE, windowHeight - ROOM_BELOW_SCENE))

const box = (x, y, width, height) => ({ x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) })

// The barn and the tree keep their shape and stand a little below the horizon.
const standing = ({ horizon, height }, { side, ratio, at }) => {
  const base = horizon + height * 0.08

  return box(at(side * ratio), Math.max(0, base - side), side * ratio, side)
}

/** Width of the list when it stands beside the farm. */
export const LIST_WIDTH = 380
const MIN_SCENE_BESIDE_LIST = 600

/** Whether the list goes at the right of the farm; if the farm would get too narrow, it stays below. */
export const isListAside = width => width - LIST_WIDTH - 2 * PAGE_MARGIN >= MIN_SCENE_BESIDE_LIST

const SCAN_STEP = 6
const ROUNDING = 3

// The free spot of the whole ground nearest to the wanted one, or null.
const anywhere = (scene, wanted, taken) => {
  let best = null
  let distance = Infinity
  for (let y = 0; y <= scene.height - wanted.height; y += SCAN_STEP) {
    for (let x = 0; x <= scene.width - wanted.width; x += SCAN_STEP) {
      const away = Math.hypot(x - wanted.x, y - wanted.y)
      if (away < distance && isFreeFor(scene, { ...wanted, x, y }, taken)) {
        best = { ...wanted, x, y }
        distance = away
      }
    }
  }

  return best
}

// Two rows of two plots, placed once everything else is: the garden takes a free spot of the ground
// near the barn and the house, smaller where the room runs short, and moves nobody.
const placeGarden = scene => {
  const { width, barn, house } = scene
  const wanted = clamp(width * GARDEN.width, GARDEN.minWidth, GARDEN.maxWidth)
  const top = barn.y + barn.height
  const boxOf = (plot, columns) => {
    const height = plot / GARDEN.ratio * ((4 / columns - 1) * GARDEN.row + 1)
    const y = Math.max(top, Math.min(top + GARDEN.below, house.y - GARDEN.above - height))

    // With a little to spare, for what rounding each plot adds.
    return { ...box(SIDE_MARGIN, y, columns * plot + (columns - 1) * GARDEN.gap + ROUNDING, height + ROUNDING), columns }
  }
  const board = { ...house, y: house.y - GARDEN.above, height: house.height + GARDEN.above }
  const taken = [barn, scene.silo, orchardOf(scene), scene.pond, scene.sign, board, troughSpot(scene), ...stationsOf(scene)]
  let garden = null
  for (const share of GARDEN.shrink) {
    garden ??= clearOf(scene, boxOf(Math.max(GARDEN.minWidth, wanted * share), 2), taken)
  }
  // Nothing free beside its place: anywhere on the ground, the nearest to it, in one row or one
  // column if two by two does not fit, however small.
  for (const plot of [wanted, GARDEN.minWidth, GARDEN.smallest]) {
    for (const columns of [2, 4, 1]) garden ??= anywhere(scene, boxOf(plot, columns), taken)
  }
  garden ??= boxOf(GARDEN.smallest, 2)
  const { columns } = garden
  const plot = (garden.width - ROUNDING - (columns - 1) * GARDEN.gap) / columns
  const height = plot / GARDEN.ratio
  const plots = [0, 1, 2, 3].map(index => box(garden.x + (index % columns) * (plot + GARDEN.gap),
    garden.y + Math.floor(index / columns) * height * GARDEN.row, plot, height))

  return { garden: box(garden.x, garden.y, garden.width, garden.height), plots }
}

const gardens = new Map()

const gardenFor = scene => {
  const key = `${scene.width}x${scene.height}`
  if (!gardens.has(key)) {
    if (gardens.size >= CACHED_SCENES) gardens.clear()
    gardens.set(key, placeGarden(scene))
  }

  return gardens.get(key)
}

/**
 * Places of the fixed things of the farm, or null when there is no room to draw it.
 * `filledHeight` is the room measured for a farm that takes all the height there is.
 */
export const sceneOf = (width, windowHeight, filledHeight) => {
  if (!width || (windowHeight > 0 && windowHeight < HIDE_BELOW_HEIGHT)) return null
  const scene = {
    width: width - 2 * PAGE_MARGIN,
    // An unknown height (0, undefined) gets a middle one.
    height: filledHeight > 0
      ? Math.round(filledHeight)
      : windowHeight > 0 ? sharedHeight(windowHeight) : UNKNOWN_SCENE_HEIGHT,
  }
  scene.horizon = Math.round(scene.height * HORIZON_SHARE)
  const barn = standing(scene, {
    side: Math.min(scene.height * 0.36, scene.width * 0.2),
    ratio: 1.2,
    at: () => scene.width * 0.02,
  })
  const tree = standing(scene, {
    side: Math.min(scene.height * 0.42, scene.width * 0.24),
    ratio: 0.8,
    at: treeWidth => scene.width * 0.98 - treeWidth,
  })
  const groundHeight = scene.height - scene.horizon
  const pondShare = scene.width > NARROW_SCENE ? 0.38 : 0.55
  const pondWidth = Math.min(scene.width * pondShare, groundHeight * 1.35)
  const pondHeight = pondWidth / POND_RATIO
  const pond = box(scene.width * 0.97 - pondWidth, scene.height - pondHeight - 8, pondWidth, pondHeight)
  // The house of the farmers takes the front left corner; everything else makes room for it.
  const houseWidth = Math.min(scene.width * HOUSE.width, groundHeight * HOUSE.depth)
  const houseHeight = houseWidth / HOUSE.ratio
  const house = box(SIDE_MARGIN, scene.height - FRONT_FENCE - houseHeight, houseWidth, houseHeight)
  const sign = box(house.x + house.width + SIGN.gap, scene.height - FRONT_FENCE - SIGN.height, SIGN.width, SIGN.height)
  const hills = hillsOf(scene.horizon)
  const crest = Math.floor(hills.top + hills.height * HILL_CREST)
  const astro = Math.min(scene.height * ASTRO.share, ASTRO.maxSide, crest)

  const siloHeight = barn.height * SILO.height
  const siloWidth = siloHeight * SILO.ratio
  const silo = box(barn.x + barn.width + SILO.gap, barn.y + barn.height - siloHeight, siloWidth, siloHeight)

  const fixed = { ...scene, barn, silo, tree, pond, house, sign, astro: box(scene.width * 0.62, Math.min(ASTRO.top, crest - astro), astro, astro) }

  return { ...fixed, ...gardenFor(fixed) }
}

const HABITATS = new Map([
  ['octopus', 'agua'],
  ['turtle', 'agua'],
  ['penguin', 'agua'],
  ['bee', 'aire'],
  ['owl', 'aire'],
])

/** `agua`, `tierra` or `aire`: flyers rest on land and may cross the water. */
export const habitatOf = animalId => HABITATS.get(animalId) ?? 'tierra'

/** The water of the pond and its shore, as ellipses that match its drawing. */
export const pondZonesOf = pond => {
  const center = { cx: pond.x + pond.width / 2, cy: pond.y + pond.height / 2 }

  return {
    water: { ...center, rx: pond.width * 0.45, ry: pond.height * 0.42 },
    shore: { ...center, rx: pond.width / 2, ry: pond.height / 2 },
  }
}

const reachOf = (ellipse, x, y) => Math.hypot((x - ellipse.cx) / ellipse.rx, (y - ellipse.cy) / ellipse.ry)

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// Small seeded generator: the same window always gets the same farm.
const randomFrom = seed => {
  let state = seed

  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)

    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const SEED = 7
// Share of the water ellipse where feet may be.
const WATER_REACH = 0.92
const SAMPLES = 24
// The first ones go apart from each other; the next ones close gaps, so more fit.
const SPREAD_PLACES = 4
const STEP_X = 10
const STEP_Y = 6
// Herdr aborts a render after about 50 ms, so the work of a layout does not grow with the window.
const MAX_CANDIDATES = 1500
const MAX_PLACES = 24
// Feet stay at least this far below the horizon.
const FEET_MARGIN = 20

const boundsOf = (scene, cell) => ({
  left: SIDE_MARGIN,
  right: scene.width - SIDE_MARGIN - cell.width,
  top: Math.max(0, scene.horizon + FEET_MARGIN - cell.headroom - cell.image),
  bottom: scene.height - BOTTOM_MARGIN - cell.height,
})

// The same spacing until the grid would have too many points; then both steps grow together.
const gridStep = (width, height) => {
  const growth = Math.max(1, Math.sqrt(width * height / (STEP_X * STEP_Y * MAX_CANDIDATES)))

  return { x: Math.round(STEP_X * growth), y: Math.round(STEP_Y * growth) }
}

const candidatesOf = (scene, cell, taken) => {
  const { left, right, top, bottom } = boundsOf(scene, cell)
  // In a narrow scene the stations would leave no room to rest: there they only decorate.
  const stations = scene.width > NARROW_SCENE ? stationsOf(scene) : []
  const blocked = [scene.barn, scene.silo, scene.tree, scene.pond, scene.sign, scene.house, ...stations, ...taken]
  const found = []
  const step = gridStep(right - left, bottom - top)
  for (let y = top; y <= bottom; y += step.y) {
    for (let x = left; x <= right; x += step.x) {
      const candidate = { x, y, width: cell.width, height: cell.height }
      if (!blocked.some(other => overlaps(candidate, other))) found.push(candidate)
    }
  }

  return found
}

const distanceToNearest = (spot, others) =>
  others.reduce((nearest, other) => Math.min(nearest, Math.hypot(spot.x - other.x, spot.y - other.y)), Infinity)

// Places whose feet are in the water; the label may reach the shore.
const waterCandidates = (scene, cell) => {
  const { water } = pondZonesOf(scene.pond)
  const found = []
  const lowest = scene.height - cell.height
  // Only the box of the water, so its grid stays fine.
  const left = Math.max(0, water.cx - water.rx - cell.width / 2)
  const right = Math.min(scene.width - cell.width, water.cx + water.rx - cell.width / 2)
  const top = Math.max(0, water.cy - water.ry - cell.headroom - cell.image)
  const bottom = Math.min(lowest, water.cy + water.ry - cell.headroom - cell.image)
  const step = gridStep(right - left, bottom - top)
  for (let y = Math.ceil(top); y <= bottom; y += step.y) {
    for (let x = Math.ceil(left); x <= right; x += step.x) {
      const reach = reachOf(water, x + cell.width / 2, y + cell.headroom + cell.image)
      if (reach <= WATER_REACH) found.push({ x, y, width: cell.width, height: cell.height })
    }
  }

  return found
}

// Fills the ground spot by spot from a few random ones: scattered, not in lines.
// What came after the rest (`added`) is left out only once a spot on it comes up, so it moves no other place.
const fill = (candidates, taken, added) => {
  const random = randomFrom(SEED)
  const chosen = [...taken]
  let free = candidates.filter(spot => !taken.some(other => overlaps(spot, other)))
  while (free.length > 0 && chosen.length < MAX_PLACES) {
    const samples = Array.from({ length: SAMPLES }, () => free[Math.floor(random() * free.length)])
    const distances = samples.map(spot => distanceToNearest(spot, chosen))
    const pick = chosen.length < SPREAD_PLACES ? Math.max : Math.min
    const best = samples[distances.indexOf(pick(...distances))]
    if (added.some(thing => overlaps(best, thing))) {
      free = free.filter(spot => !added.some(thing => overlaps(spot, thing)))
      continue
    }
    chosen.push(best)
    free = free.filter(spot => !overlaps(spot, best))
  }

  return chosen
}

const FAR_SCALE = 0.8

// Nearer the front is lower on screen and a bit bigger.
const withDepth = (scene, cell) => spot => {
  const { top, bottom } = boundsOf(scene, cell)
  const depth = bottom > top ? Math.min(1, Math.max(0, (spot.y - top) / (bottom - top))) : 1

  return { x: spot.x, y: spot.y, scale: FAR_SCALE + (1 - FAR_SCALE) * depth }
}

// The small box that keeps the feet of a big one, inside it.
const shrunk = spot => ({
  x: spot.x + (CELLS.big.width - CELLS.small.width) / 2,
  y: spot.y + CELLS.big.headroom + CELLS.big.image - CELLS.small.headroom - CELLS.small.image,
  width: CELLS.small.width,
  height: CELLS.small.height,
})

const slotCache = new Map()
const CACHED_SCENES = 8

const candidatesFor = (scene, habitat, cell) =>
  habitat === 'agua' ? waterCandidates(scene, cell) : candidatesOf(scene, cell, [])

// Nobody rests on the garden while there is another place: its ones go last, after the `kept`
// first ones, which are the big places seen by the small animals.
const gardenLast = (scene, places, kept) => {
  const rest = places.slice(kept)
  const onGarden = place => overlaps(place, scene.garden)

  return [...places.slice(0, kept), ...rest.filter(place => !onGarden(place)), ...rest.filter(onGarden)]
}

// Kept one by one: if Herdr interrupts a render, the next one starts from what was already done.
const placesOf = (cache, scene, size, habitat) => {
  const key = `${size}/${habitat}`
  if (!cache.has(key)) {
    const taken = size === 'small' ? placesOf(cache, scene, 'big', habitat).map(shrunk) : []
    // In a narrow scene, as the stations, the second easel leaves no room to rest.
    const easel = scene.width > NARROW_SCENE ? propsOf(scene, CELLS.big, 'caballete').slice(1) : []
    const added = habitat === 'agua' ? [] : [orchardOf(scene), troughSpot(scene), scene.house, ...easel]
    const places = fill(candidatesFor(scene, habitat, CELLS[size]), taken, added)
    cache.set(key, gardenLast(scene, places, taken.length).map(withDepth(scene, CELLS[size])))
  }

  return cache.get(key)
}

/** Every place of the scene for one size and zone; place `n` of an agent is the item `n - 1`. */
export const slotsOf = (scene, size, habitat = 'tierra') => {
  const key = `${scene.width}x${scene.height}`
  if (!slotCache.has(key)) {
    if (slotCache.size >= CACHED_SCENES) slotCache.clear()
    slotCache.set(key, new Map())
  }

  return placesOf(slotCache.get(key), scene, size, habitat === 'agua' ? 'agua' : 'tierra')
}

/** Size of the animals, chosen by the highest places in use, and how many agents are drawn. */
export const farmLayout = (count, highest, width, height, filledHeight) => {
  const scene = sceneOf(width, height, filledHeight)
  if (!scene) return null
  const zonesOf = size => ({ tierra: slotsOf(scene, size, 'tierra'), agua: slotsOf(scene, size, 'agua') })
  const big = zonesOf('big')
  const size = highest.tierra <= big.tierra.length && highest.agua <= big.agua.length ? 'big' : 'small'
  const slots = size === 'big' ? big : zonesOf('small')
  const shown = Math.min(count, slots.tierra.length + slots.agua.length)

  return { scene, size, slots, shown, overflow: count - shown }
}

// Points of the ground as fractions: x from left to right, y from the back fence to the front one.
const STATIONS = [
  { item: 'colmena', at: [0.23, 0.04], ratio: 0.85 },
  { item: 'caballete', at: [0.57, 0.12], ratio: 0.8, minHeight: 64 },
  { item: 'caseta', at: [0.73, 0.04], ratio: 1.1 },
  { item: 'bosque', at: [1, 0.12], ratio: 1.3 },
  { item: 'paja', at: [0.3, 0.55], ratio: 1.4 },
  { item: 'papeles', at: [0.55, 0.55], ratio: 1.1 },
  { item: 'flores', at: [0.18, 0.92], ratio: 2, minHeight: 32 },
  { item: 'huellas', at: [0.46, 0.94], ratio: 3 },
]
export const STATION_ITEMS = STATIONS.map(station => station.item)

const FLY_ARC = 50
const HOP_ARC = 18
const HOP_LENGTH = 60

// `from` is home; `load` says the animal brings something back on the way home. An end with `touch` is
// worked out from the object: the job is done there only, with the tool on it. An end `beside` a station
// goes wherever that station is.
// Water jobs give their points as fractions of the pond from its center.
const JOBS = new Map([
  ['bee', { from: [0.23, 0.12], to: [0.1, 0.9], speed: 90, arc: 24, load: true, touch: 'to', beside: { from: 'colmena' } }],
  ['octopus', { from: [-0.35, -0.26], to: [0.36, 0.38], speed: 30, load: true }],
  ['owl', { speed: 80, arc: FLY_ARC, perch: { item: 'papeles' } }],
  ['pig', { from: [0.28, 0.6], to: [0.46, 0.84], speed: 45, touch: 'from' }],
  ['monkey', { from: [0.75, 0.14], to: [0.47, 0.63], speed: 55 }],
  ['dog', { speed: 55, search: true }],
  ['peacock', { from: [0.55, 0.14], to: [0.72, 0.3], speed: 20, touch: 'from' }],
  ['turtle', { from: [-0.8, 0.31], to: [0.8, 0.11], speed: 24 }],
  ['squirrel', { from: [0.42, 1], to: [0.48, 0.9], speed: 40 }],
  ['horse', { from: [0.08, 0.12], to: [0.37, 0.56], speed: 75, load: true, touch: 'to' }],
  ['rabbit', { from: [0.14, 0.45], to: [0.37, 0.72], speed: 50, hop: true }],
  ['chick', { from: [0.43, 0.22], to: [0.66, 0.43], speed: 35 }],
  ['penguin', { from: [0.5, -0.55], to: [-0.35, 0.6], speed: 30 }],
])
export const JOB_IDS = [...JOBS.keys()]

/** One animal per agent; workers of the same kind get lanes of their own. */
export const troupeOf = agents => {
  const taken = new Map()

  return agents.map(agent => {
    const animal = animalFor(agent.type)
    const lane = agent.status === 'running' ? taken.get(animal.id) ?? 0 : 0
    if (agent.status === 'running') taken.set(animal.id, lane + 1)

    return { agent, animal, lane }
  })
}

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))

// Where the feet can be: the whole ground, clear of the side rails.
const feetBounds = (scene, cell) => {
  const { left, right, top, bottom } = boundsOf(scene, cell)

  return {
    left: left + cell.width / 2,
    right: right + cell.width / 2,
    top: top + cell.headroom + cell.image,
    bottom: bottom + cell.headroom + cell.image,
  }
}

const groundPoint = (bounds, [fx, fy]) => ({
  x: bounds.left + fx * (bounds.right - bounds.left),
  y: bounds.top + fy * Math.max(0, bounds.bottom - bounds.top),
})

/** What lies flat on the ground never covers anybody. */
export const FLAT_STATIONS = new Set(['flores', 'huellas'])
/** Where each picture meets the ground, as a fraction of its height: an animal below it stands in front. */
export const FOOTING = { granero: 0.85, silo: 0.97, arbol: 0.88, abrevadero: 0.95, station: 0.7 }

// Where each tool is in its frame, looking left, and the point of its object it has to reach.
const TOUCHES = new Map([
  ['peacock', { item: 'caballete', tool: [0.01, 0.57], surface: [0.6, 0.43] }],
  ['pig', { item: 'paja', tool: [0.18, 0.75], surface: [0.72, 0.65] }],
  ['horse', { item: 'paja', tool: [0.15, 0.65], surface: [0.72, 0.62] }],
  ['bee', { item: 'flores', tool: [0.33, 0.85], surface: [0.6, 0.5] }],
])
// Extra copies of an object, one for each pair of workers, step away by these shares of a cell.
const COPY_STEP = { x: 1.1, y: 0.45 }
const COPY_ROOM = 0.8
const COPY_DEPTHS = [1, 0, -1]
// Two workers at each object, one per side, and no more than `MAX_LANES` of a kind.
const MAX_COPIES = 1
const CACHED_COPIES = 64
// The feet stay this far in front of the line where a standing object meets the ground.
const IN_FRONT = 1

const PUSH_STEP = 4
const PUSH_RINGS = 90

// The nearest place to `wanted` that covers nothing and keeps the foot of the thing on the ground.
const isFreeFor = (scene, spot, taken) => spot.x >= 0 && spot.x + spot.width <= scene.width && spot.y >= 0
  && spot.y + spot.height <= scene.height && spot.y + spot.height * FOOTING.station >= scene.horizon
  && !taken.some(other => overlaps(spot, other))

// Null when nothing near is free.
const clearOf = (scene, wanted, taken) => {
  const isFree = spot => isFreeFor(scene, spot, taken)
  if (isFree(wanted)) return wanted
  for (let ring = 1; ring <= PUSH_RINGS; ring += 1) {
    const reach = ring * PUSH_STEP
    // Sideways first: depth is what the tools and the routes are set to.
    for (const [dx, dy] of [[reach, 0], [-reach, 0], [0, reach / 2], [0, -reach / 2], [reach, reach / 2], [-reach, reach / 2]]) {
      const spot = { ...wanted, x: Math.round(wanted.x + dx), y: Math.round(wanted.y + dy) }
      if (isFree(spot)) return spot
    }
  }

  return null
}

// Sizes tried for a station that has no free place as it is: smaller beats standing in the pond.
const SHRINK = [1, 0.8, 0.6, 0.45]

const shrunkTo = ({ x, y, width, height, ...rest }, share) =>
  ({ ...rest, ...box(x, y + height * (1 - share), width * share, height * share) })

const placeStation = (scene, wanted, taken) => {
  for (const share of SHRINK) {
    const spot = clearOf(scene, shrunkTo(wanted, share), taken)
    if (spot) return spot
  }

  return wanted
}

const stationCache = new Map()

/** Place of each station: its base stands on its point of the ground, moved if it would cover something. */
export const stationsOf = scene => {
  const key = `${scene.width}x${scene.height}`
  if (!stationCache.has(key)) {
    if (stationCache.size >= CACHED_SCENES) stationCache.clear()
    const taken = [scene.barn, scene.silo, orchardOf(scene), scene.sign, scene.pond, scene.house]
    const placed = wantedStations(scene).map(wanted => {
      const spot = placeStation(scene, wanted, taken)
      taken.push(spot)

      return spot
    })
    stationCache.set(key, placed)
  }

  return stationCache.get(key)
}

const wantedStations = scene => {
  const side = Math.min(scene.height * 0.17, scene.width * 0.08)
  const groundHeight = scene.height - scene.horizon

  return STATIONS.map(({ item, at: [fx, fy], ratio, minHeight = 0 }) => {
    const height = Math.max(minHeight, FLAT_STATIONS.has(item) ? side * 0.5 : side)
    const width = height * ratio
    const base = scene.horizon + 14 + fy * (groundHeight - 22)

    return { item, ...box(fx * (scene.width - width), clamp(base - height, 0, scene.height - height), width, height) }
  })
}

const DWELL_MS = 2400
const MIN_TRAVEL_MS = 1500
const LANE_GAP = 0.45
// Golden ratio: the phases of consecutive numbers stay far apart.
const PHASE_SHARE = 0.618

// 0, +1, -1, +2, -2… lanes beside the route.
const laneOffset = lane => (lane === 0 ? 0 : Math.ceil(lane / 2) * (lane % 2 === 1 ? 1 : -1))

const smooth = share => share * share * (3 - 2 * share)

const WATER_MARGIN = 6

// Feet on land stay above the pond; the ramp beside it keeps the walk continuous.
const aboveWater = (pond, x, y) => {
  const beside = pond.x - WATER_MARGIN - x

  return Math.min(y, pond.y - WATER_MARGIN + Math.max(0, beside))
}

// A point pushed back inside the water, along the line to its center.
const inWater = (water, x, y) => {
  const reach = Math.max(1, reachOf(water, x, y) / WATER_REACH)

  return { x: water.cx + (x - water.cx) / reach, y: water.cy + (y - water.cy) / reach }
}

// How far a lane that does not fit moves along the route instead of beside it.
const LANE_SPILL = 1.4

// An end of the route seen from a lane: what the fence or the pond takes from its gap, it gets
// sideways. Only the ends move, so the walk between them stays straight.
const laneEnd = (scene, bounds, habitat, shift, { x, y }) => {
  const onGround = wanted => {
    const inside = clamp(wanted, bounds.top, Math.max(bounds.top, bounds.bottom))

    return habitat === 'tierra' ? aboveWater(scene.pond, x, inside) : inside
  }
  const lost = shift - (onGround(y + shift) - onGround(y))

  return { x: clamp(x + lost * LANE_SPILL, bounds.left, bounds.right), y }
}

const depthScale = (bounds, y) => FAR_SCALE
  + (1 - FAR_SCALE) * (bounds.bottom > bounds.top ? clamp((y - bounds.top) / (bounds.bottom - bounds.top), 0, 1) : 1)

// Feet of an animal that has the tip of its tool on the object `prop`, looking `facing`.
const spotOn = ({ scene, bounds, cell, touch, prop, facing }) => {
  const { item, tool: [toolX, toolY], surface: [u, v] } = touch
  const mirrored = share => (facing === 'left' ? share : 1 - share)
  const target = { x: prop.x + prop.width * mirrored(u), y: prop.y + prop.height * v }
  const ground = FLAT_STATIONS.has(item) ? bounds.top : prop.y + prop.height * FOOTING.station + IN_FRONT
  // The size of the animal depends on how far down it stands, and its feet on its size.
  let feet = target.y
  let picture = cell.image
  for (let round = 0; round < 4; round += 1) {
    picture = cell.image * depthScale(bounds, feet)
    feet = clamp(Math.max(target.y + picture * (1 - toolY), ground), bounds.top, Math.max(bounds.top, bounds.bottom))
  }

  // Up to the very edges of the scene: the side margin would take the tool off a small object.
  const wantedX = target.x + picture * (0.5 - mirrored(toolX))
  const x = clamp(wantedX, cell.width / 2, scene.width - cell.width / 2)

  // Short of the back of the ground, the tool would end up below its object.
  return { x, y: feet, isReached: x === wantedX && feet <= Math.max(target.y + picture * (1 - toolY), ground) }
}

// Where a copy of an object may go, `pair` steps away: beside it and in front (or behind).
const copyCandidate = (scene, cell, station, { pair, side, depth }) => {
  const step = pair * cell.width * COPY_STEP.x
  // Room on both sides of the copy for whoever works on it.
  const room = cell.width * COPY_ROOM
  const last = scene.width - station.width - room
  const lowest = Math.max(station.y, scene.height - FRONT_FENCE - station.height)

  return {
    ...station,
    x: Math.round(clamp(station.x + side * step, room, Math.max(room, last))),
    y: Math.round(clamp(station.y + depth * pair * cell.height * COPY_STEP.y, 0, lowest)),
  }
}

const isDryFor = (scene, animalId, spot) => habitatOf(animalId) !== 'tierra' || aboveWater(scene.pond, spot.x, spot.y) >= spot.y

// Whether whoever has a tool for this object can work on it there, from both sides.
const isWorkable = (scene, cell, prop) => [...TOUCHES]
  .filter(([, touch]) => touch.item === prop.item)
  .every(([animalId, touch]) => ['left', 'right'].every(facing => {
    const spot = spotOn({ scene, bounds: feetBounds(scene, cell), cell, touch, prop, facing })

    return spot.isReached && isDryFor(scene, animalId, spot)
  }))

const copyCache = new Map()

// Where a second object may go. An easel stands tall over whoever sleeps by it, so places of rest keep
// off it: it goes where the big animals would have it, for both sizes, and they share those places.
const copyChoices = (scene, cell, station, pair) => {
  const placed = station.item === 'caballete' ? CELLS.big : cell

  return [1, -1].flatMap(side => COPY_DEPTHS.map(depth => copyCandidate(scene, placed, station, { pair, side, depth })))
}

/** The object and its copies, `MAX_COPIES` at most, none covering anything. */
const propsOf = (scene, cell, item) => {
  const key = `${scene.width}x${scene.height}/${cell.width}/${item}`
  if (copyCache.has(key)) return copyCache.get(key)
  if (copyCache.size >= CACHED_COPIES) copyCache.clear()
  const stations = stationsOf(scene)
  const station = stations.find(other => other.item === item)
  const things = [scene.barn, scene.silo, orchardOf(scene), scene.pond, scene.sign, troughSpot(scene), scene.house, ...stations]
  const props = [station]
  for (let pair = 1; pair <= MAX_COPIES; pair += 1) {
    const taken = [...things, ...props]
    const free = copyChoices(scene, cell, station, pair).filter(prop => isFreeFor(scene, prop, taken))
    const copy = free.find(prop => isWorkable(scene, cell, prop)) ?? free[0]
      ?? clearOf(scene, copyCandidate(scene, cell, station, { pair, side: 1, depth: 1 }), taken)
    if (copy) props.push(copy)
  }
  copyCache.set(key, props)

  return props
}

// The extra copies of the standing objects, whether or not anybody works at them now.
const copiesOf = (scene, cell) => [...new Set([...TOUCHES.values()].map(touch => touch.item))]
  .filter(item => !FLAT_STATIONS.has(item))
  .flatMap(item => propsOf(scene, cell, item).slice(1))

/**
 * Where the job of an animal with an object is done, and the way it looks, or null when every place
 * at its objects is taken. The first worker comes from the side of the other end of its route, the
 * second one from the opposite side.
 */
const touchSpot = ({ scene, bounds, cell, animalId, lane, freeX }) => {
  const touch = TOUCHES.get(animalId)
  const props = propsOf(scene, cell, touch.item)
  const prop = props[Math.floor(lane / 2)]
  if (!prop) return null
  const home = freeX >= props[0].x + props[0].width / 2 ? 1 : -1
  const facing = (lane % 2 === 0 ? home : -home) > 0 ? 'left' : 'right'

  // In a low window an object may stand right beside the house: whoever walks there stays just
  // outside its ground, so that the way back goes round it. Flyers go over it.
  const spot = spotOn({ scene, bounds, cell, touch, prop, facing })
  const clear = scene.house.x + scene.house.width + HOUSE_MARGIN + 1
  const isInHouse = !JOBS.get(animalId)?.arc && holds(houseGround(scene), spot)
  // Only one can step aside: the others would pile up on it, so they wait their turn.
  if (isInHouse && lane > 0) return null

  return { ...spot, x: isInHouse ? clear : spot.x, facing, prop: prop === props[0] ? null : prop }
}

// Lanes that can be told apart beside a route.
const MAX_LANES = 4

/** Whether one more worker of a kind has a place of its own to do its job: the rest wait at theirs. */
export const hasLane = ({ scene, size, animalId, lane }) => {
  const job = JOBS.get(animalId)
  if (job.search) return true
  if (job.perch) return lane < PERCH.lanes
  const touch = TOUCHES.get(animalId)
  // Two at each object, one per side.
  const atObjects = job.touch && touch ? 2 * propsOf(scene, CELLS[size], touch.item).length : MAX_LANES

  return lane < Math.min(MAX_LANES, atObjects)
}

// Just in front of a station, at its middle.
const frontOf = (scene, item) => {
  const { x, y, width, height } = stationsOf(scene).find(station => station.item === item)

  return { x: x + width / 2, y: y + height * FOOTING.station + IN_FRONT }
}

// How far the post of a flyer is from where it works, in widths of its box, and how its lanes step.
const PERCH = { reach: 1, side: 0.25, height: 0.5, ratio: 0.5, top: 0.9, lane: 0.85, lanes: 3 }

// Beside its object, on the free side of the pile: the post it starts from and the place of its job.
const perchRoute = (scene, cell, item) => {
  const station = stationsOf(scene).find(other => other.item === item)
  const to = { x: station.x - cell.image * PERCH.side, y: station.y + station.height * FOOTING.station + IN_FRONT }

  return [{ x: to.x - cell.width * PERCH.reach, y: to.y }, to]
}

const postOf = (cell, { x, y }) => {
  const height = cell.image * PERCH.height

  return { x: x - height * PERCH.ratio / 2, y: y - height, width: height * PERCH.ratio, height }
}

/** Where the feet of a farmer go to lie down in the bed of a look: the middle of its mattress. */
export const bedOf = (scene, look) => {
  const { x, y, width, height } = scene.house
  const [across, down] = HOUSE.beds[look]

  return { x: x + width * across, y: y + height * down }
}

/** Just outside the door, on the right wall of the house. */
export const doorOf = scene => ({
  // In a small house the share alone would leave it inside the room kept round the walls.
  x: scene.house.x + Math.max(scene.house.width * HOUSE.door[0], scene.house.width + HOUSE_MARGIN + 2),
  y: scene.house.y + scene.house.height * HOUSE.door[1],
})

/** The way from a point of the ground to a bed, round the things to the door and in: how long it
 * is and the point at `share` of it. */
export const wayToBed = ({ scene, size, from, look }) => {
  const rounded = ({ x, y }) => ({ x: Math.round(x), y: Math.round(y) })
  const bounds = feetBounds(scene, CELLS[size])
  const outside = pathBetween(scene, bounds, rounded(from), rounded(doorOf(scene))).points
  // The way out keeps clear of the ramp of the pond and may start higher than the walker stands: it
  // walks there first, without a jump.
  // The door itself too: beside the pond its ramp would lift it, and the walker would cut the corner.
  const points = [rounded(from), ...outside, doorOf(scene), bedOf(scene, look)]
  const length = points.slice(1).reduce((total, point, index) => total + lengthOf(points[index], point), 0)

  return { length, at: share => pointAlong({ points, length }, share) }
}

/** The door of the barn, where the crop is left. */
export const barnDoor = ({ barn }) => ({ x: Math.round(barn.x + barn.width / 2), y: Math.round(barn.y + barn.height + 6) })

/** Where the feet of whoever works the plot of a look are. */
export const standOf = (scene, look) => {
  const { x, y, width, height } = scene.plots[look]
  const [across, down] = GARDEN.stand

  return { x: Math.round(x + width * across), y: Math.round(y + height * down) }
}

/** The way from the plot of a look to the door of the barn, as `wayToBed` gives it. */
export const wayToBarn = ({ scene, size, look }) => {
  const path = pathBetween(scene, feetBounds(scene, CELLS[size]), standOf(scene, look), barnDoor(scene))
  const points = [standOf(scene, look), ...path.points.slice(1, -1), barnDoor(scene)]
  const length = points.slice(1).reduce((total, point, index) => total + lengthOf(points[index], point), 0)

  return { length, at: share => pointAlong({ points, length }, share) }
}

/** How big a farmer is drawn with its feet at `y`: the further back, the smaller. */
export const farmerScale = (scene, size, y) => depthScale(feetBounds(scene, CELLS[size]), y)

const HOUSE_MARGIN = 6

// The ground the house takes, with a little room round it.
const houseGround = ({ house }) => ({
  x: house.x - HOUSE_MARGIN, y: house.y - HOUSE_MARGIN,
  width: house.width + 2 * HOUSE_MARGIN, height: house.height + 2 * HOUSE_MARGIN,
})

// A point of a route that would fall in the house is moved beside it, on the side of the farm.
const outOfHouse = (scene, point) => (holds(houseGround(scene), point)
  ? { ...point, x: scene.house.x + scene.house.width + 2 * HOUSE_MARGIN }
  : point)

// Ground a walker goes round: a standing thing from a bit under its top down to its foot.
const OBSTACLE = { from: 0.2, to: 0.8 }
const DETOUR_GAP = 6
const LOOK_BACK = 1

const obstaclesOf = scene => [
  scene.barn, scene.silo, troughSpot(scene), ...stationsOf(scene).filter(station => !FLAT_STATIONS.has(station.item)),
].map(({ x, y, width, height }) => ({ x, y: y + height * OBSTACLE.from, width, height: height * (OBSTACLE.to - OBSTACLE.from) }))
  .concat(houseGround(scene))

const holds = (rect, { x, y }) => x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height

// Whether a segment goes through a rectangle: it is clipped side by side.
const crosses = (rect, a, b) => {
  let enter = 0
  let leave = 1
  for (const [start, delta, low, high] of [
    [a.x, b.x - a.x, rect.x, rect.x + rect.width], [a.y, b.y - a.y, rect.y, rect.y + rect.height],
  ]) {
    if (delta === 0) {
      if (start < low || start > high) return false
    } else {
      const [first, second] = [(low - start) / delta, (high - start) / delta].sort((one, other) => one - other)
      enter = Math.max(enter, first)
      leave = Math.min(leave, second)
    }
  }

  return enter < leave
}

const lengthOf = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)

// Shortest way from `a` to `b` by the corners of the things; straight when there is none.
const detour = (scene, bounds, ...ends) => {
  // Feet on land never go below the ramp of the pond, so neither do the ends of a path.
  const [a, b] = ends.map(({ x, y }) => ({ x, y: aboveWater(scene.pond, x, y) }))
  const things = obstaclesOf(scene).filter(thing => !holds(thing, a) && !holds(thing, b))
  // The limit of the ramp bends at one point, so that one and both ends say whether a stretch is dry.
  const bend = scene.pond.x - WATER_MARGIN
  const staysDry = (from, to) => {
    if ((from.x - bend) * (to.x - bend) >= 0) return true
    const y = from.y + (to.y - from.y) * (bend - from.x) / (to.x - from.x)

    return aboveWater(scene.pond, bend, y) >= y
  }
  const isClear = (from, to) => staysDry(from, to) && !things.some(thing => crosses(thing, from, to))
  if (isClear(a, b)) return [a, b]
  const corners = things.flatMap(({ x, y, width, height }) => [x - DETOUR_GAP, x + width + DETOUR_GAP]
    .flatMap(cornerX => [y - DETOUR_GAP, y + height + DETOUR_GAP].map(cornerY => ({ x: cornerX, y: cornerY }))))
    .filter(point => point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom
      && aboveWater(scene.pond, point.x, point.y) >= point.y && !things.some(thing => holds(thing, point)))
  const nodes = [...corners, b]
  const best = new Map([[a, { length: 0, path: [a] }]])
  const open = new Set([a])
  while (open.size > 0) {
    const node = [...open].reduce((near, other) => (best.get(other).length < best.get(near).length ? other : near))
    open.delete(node)
    if (node === b) break
    for (const next of nodes) {
      const length = best.get(node).length + lengthOf(node, next)
      if (length < (best.get(next)?.length ?? Infinity) && isClear(node, next)) {
        best.set(next, { length, path: [...best.get(node).path, next] })
        open.add(next)
      }
    }
  }

  return best.get(b)?.path ?? [a, b]
}

const detourCache = new Map()
const CACHED_DETOURS = 256

const pathBetween = (scene, bounds, a, b) => {
  const key = `${scene.width}x${scene.height}/${bounds.top}/${a.x}/${a.y}/${b.x}/${b.y}`
  if (!detourCache.has(key)) {
    if (detourCache.size >= CACHED_DETOURS) detourCache.clear()
    const points = detour(scene, bounds, a, b)
    const length = points.slice(1).reduce((total, point, index) => total + lengthOf(points[index], point), 0)
    detourCache.set(key, { points, length })
  }

  return detourCache.get(key)
}

// The point a share of the way along a path, and which way it heads there.
const pointAlong = ({ points, length }, share) => {
  let left = share * length
  let index = 1
  while (index < points.length - 1 && left > lengthOf(points[index - 1], points[index])) {
    left -= lengthOf(points[index - 1], points[index])
    index += 1
  }
  const [from, to] = [points[index - 1], points[index]]
  const part = Math.min(1, left / (lengthOf(from, to) || 1))

  return { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part, dx: to.x - from.x }
}

const routeOf = (scene, bounds, cell, job, habitat) => {
  if (job.perch) return perchRoute(scene, cell, job.perch.item)
  if (habitat !== 'agua') {
    return ['from', 'to'].map(end => outOfHouse(scene, job.beside?.[end]
      ? frontOf(scene, job.beside[end])
      : groundPoint(bounds, job[end])))
  }
  const { water } = pondZonesOf(scene.pond)

  return [job.from, job.to].map(([u, v]) => ({ x: water.cx + u * water.rx, y: water.cy + v * water.ry }))
}

// Ground a standing thing takes: a strip around the line where it meets it.
const FOOTPRINT = { behind: 0.3, front: 0.05, margin: 14 }
// The trough is a gauge: nobody who roams stops right in front of it either.
const TROUGH_FRONT = 0.6

/** Where no feet may go: the line of the ground under the barn, the tree and the standing stations. */
export const stationFootprints = scene => [
  { ...scene.barn, item: 'granero' },
  { ...scene.silo, item: 'silo' },
  { ...scene.tree, item: 'arbol' },
  { ...troughSpot(scene), item: 'abrevadero' },
  ...stationsOf(scene).filter(station => !FLAT_STATIONS.has(station.item)),
].map(({ item, x, y, width, height }) => ({
  x: x - FOOTPRINT.margin,
  y: y + height * ((FOOTING[item] ?? FOOTING.station) - FOOTPRINT.behind),
  width: width + 2 * FOOTPRINT.margin,
  height: height * (FOOTPRINT.behind + (item === 'abrevadero' ? TROUGH_FRONT : FOOTPRINT.front)),
// The house takes its whole box: nobody stops in it or walks across it.
})).concat(houseGround(scene))

const SEARCH_GRID = { columns: 16, rows: 9 }
const SEARCH_STOPS = 12
const SEARCH_CHOICES = 8
const SEARCH_SAMPLE = 8
const SHORE_REACH = 1.12
// Shortest and longest trot between two holes, the longest as a share of the width.
const SEARCH_LEG = { min: 70, share: 0.45 }

// `reach` widens the things, so a path checked by samples does not clip their corners.
const isFreeGround = (shore, things, { x, y }, reach = 0) => reachOf(shore, x, y) > SHORE_REACH
  && !things.some(thing => x >= thing.x - reach && x <= thing.x + thing.width + reach
    && y >= thing.y - reach && y <= thing.y + thing.height + reach)

const isClearPath = (shore, things, a, b) => {
  const samples = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / SEARCH_SAMPLE)

  return Array.from({ length: samples + 1 }, (_, index) => index / Math.max(1, samples))
    .every(share => isFreeGround(shore, things, { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share }, SEARCH_SAMPLE / 2))
}

const shuffled = (items, random) => items
  .map(item => ({ item, at: random() }))
  .sort((a, b) => a.at - b.at)
  .map(({ item }) => item)

// A round of spots all over the free ground, each one reachable in a straight line from the one before.
const circuitOf = (scene, cell, number) => {
  const bounds = feetBounds(scene, cell)
  const { shore } = pondZonesOf(scene.pond)
  const things = stationFootprints(scene)
  const random = randomFrom(SEED + number * 977)
  const grid = []
  for (let row = 0; row < SEARCH_GRID.rows; row += 1) {
    for (let column = 0; column < SEARCH_GRID.columns; column += 1) {
      const point = groundPoint(bounds, [column / (SEARCH_GRID.columns - 1), row / (SEARCH_GRID.rows - 1)])
      if (isFreeGround(shore, things, point)) grid.push(point)
    }
  }
  const longest = Math.max(SEARCH_LEG.min * 2, scene.width * SEARCH_LEG.share)
  const stops = [grid[Math.floor(random() * grid.length)] ?? groundPoint(bounds, [0, 1])]
  while (stops.length < SEARCH_STOPS) {
    const last = stops.at(-1)
    const choices = shuffled(grid, random)
      .filter(point => {
        const distance = Math.hypot(point.x - last.x, point.y - last.y)

        return distance >= SEARCH_LEG.min && distance <= longest && distanceToNearest(point, stops) >= SEARCH_LEG.min / 2
      })
      .slice(0, SEARCH_CHOICES)
      .map(point => ({ point, away: distanceToNearest(point, stops) }))
      // The one least explored of a few, so the round covers the whole farm.
      .sort((a, b) => b.away - a.away)
    const next = choices.find(({ point }) => isClearPath(shore, things, last, point))?.point
      ?? grid.find(point => Math.hypot(point.x - last.x, point.y - last.y) >= SEARCH_LEG.min
        && isClearPath(shore, things, last, point))
    if (!next) break
    stops.push(next)
  }
  // When the last spot cannot reach the first one, the dog goes back over its own steps.
  const isClosed = stops.length > 2 && isClearPath(shore, things, stops.at(-1), stops[0])

  return isClosed ? stops : [...stops, ...stops.slice(1, -1).reverse()]
}

const circuits = new Map()
const CACHED_CIRCUITS = 64
// Each route costs a few milliseconds to work out: many dogs share a handful, apart by their phase.
const DOG_ROUTES = 4

// A round of legs through the stops: the way to each one and the stay there.
const legsOf = (stops, speed, dwell) => {
  let start = 0
  const legs = stops.map((from, index) => {
    const to = stops[(index + 1) % stops.length]
    const travel = Math.max(MIN_TRAVEL_MS, Math.hypot(to.x - from.x, to.y - from.y) / speed * 1000)
    const leg = { from, to, travel, start, facing: to.x > from.x ? 'right' : 'left' }
    start += travel + dwell

    return leg
  })

  return { legs, total: start }
}

const roundOf = ({ scene, size, number, speed, dwell }) => {
  const key = `${scene.width}x${scene.height}/${size}/${number}`
  if (!circuits.has(key)) {
    if (circuits.size >= CACHED_CIRCUITS) circuits.clear()
    circuits.set(key, legsOf(circuitOf(scene, CELLS[size], number), speed, dwell))
  }

  return circuits.get(key)
}

/** Legs of the search of a dog: a trot to a spot and the dig there. */
const searchOf = (scene, size, dog) =>
  roundOf({ scene, size, number: dog % DOG_ROUTES, speed: JOBS.get('dog').speed, dwell: DWELL_MS })

const searchPhase = (number, total) => ((number * PHASE_SHARE) % 1) * total

// Where somebody on a round is at `at`: on the way to a stop, or working there.
const onRound = ({ legs }, at) => {
  const { from, to, travel, start, facing } = legs.findLast(leg => leg.start <= at)
  const sinceStart = at - start
  const share = smooth(Math.min(1, sinceStart / travel))

  return {
    x: from.x + (to.x - from.x) * share,
    y: from.y + (to.y - from.y) * share,
    facing,
    share,
    isWorking: sinceStart >= travel,
    sinceWork: sinceStart - travel,
  }
}

const roundMotion = ({ scene, size, time, number, round }) => {
  const { x, y, facing, share, isWorking, sinceWork } =
    onRound(round, (time + searchPhase(number, round.total)) % round.total)
  const cell = CELLS[size]

  return {
    x: x - cell.width / 2,
    y: y - cell.headroom - cell.image,
    scale: depthScale(feetBounds(scene, cell), y),
    facing,
    load: null,
    prop: null,
    ground: y,
    isWorking,
    frame: framesOf({ isWorking, sinceWork, hops: 0, share, time, number }),
  }
}

const searchMotion = ({ scene, size, time, number }) =>
  roundMotion({ scene, size, time, number, round: searchOf(scene, size, number) })

export const MAX_HOLES = 12
/** How long a finished hole stays, fading in its last part. */
export const HOLE_MS = 12000
const HOLE_FADE_MS = 3000
// Where the paws scrape, ahead of the middle of the picture, and the width of the hole.
const HOLE_AHEAD = 0.17
const HOLE_WIDTH = 0.6
// The paws touch the ground a bit above the foot of the picture.
const HOLE_LIFT = 0.1

/**
 * The holes a dog has left that are still to be seen, newest first. Only what was dug after `from`
 * and begun before `until` counts, so nothing shows up that nobody saw being dug.
 */
export const holesOf = ({ scene, size, number, time, from = -Infinity, until = time }) => {
  const { legs, total } = searchOf(scene, size, number)
  const phase = searchPhase(number, total)
  const bounds = feetBounds(scene, CELLS[size])
  const round = Math.floor((time + phase) / total)
  const holes = []
  const rounds = Math.ceil((HOLE_MS + DWELL_MS) / total) + 1
  for (let back = 0; back <= rounds; back += 1) {
    for (const { to, travel, start, facing } of legs) {
      const dugFrom = (round - back) * total + start + travel - phase
      const age = time - dugFrom - DWELL_MS
      if (dugFrom < from || dugFrom > Math.min(until, time) || age >= HOLE_MS) continue
      const picture = CELLS[size].image * depthScale(bounds, to.y)
      holes.push({
        x: to.x + picture * HOLE_AHEAD * (facing === 'right' ? 1 : -1),
        y: to.y - picture * HOLE_LIFT,
        facing,
        width: picture * HOLE_WIDTH,
        size: Math.min(1, (time - dugFrom) / DWELL_MS),
        opacity: clamp((HOLE_MS - age) / HOLE_FADE_MS, 0, 1),
        age,
      })
    }
  }

  return holes.sort((a, b) => a.age - b.age)
}

/** The newest holes of all the dogs: the farm draws only so many. */
export const capHoles = holes => [...holes].sort((a, b) => a.age - b.age).slice(0, MAX_HOLES)

/**
 * Top left corner of the box of a working animal at `time`, where it looks, what it carries,
 * the line of the ground under it and the frame of its walk or of its job.
 */
export const workMotion = ({ scene, size, animalId, time, number, lane }) => {
  const job = JOBS.get(animalId)
  if (job.search) return searchMotion({ scene, size, time, number })
  const habitat = habitatOf(animalId)
  const isSwimming = habitat === 'agua'
  const cell = CELLS[size]
  const bounds = feetBounds(scene, cell)
  // Perched flyers are a whole box apart, so they never stack.
  const shift = job.perch
    ? laneOffset(lane % PERCH.lanes) * PERCH.lane * cell.height
    : laneOffset(lane) * LANE_GAP * cell.height
  const route = routeOf(scene, bounds, cell, job, habitat)
  const laned = isSwimming || job.perch || shift === 0
    ? route
    : route.map(end => laneEnd(scene, bounds, habitat, shift, end))
  const touchesAtStart = job.touch === 'from'
  const touch = job.touch
    ? touchSpot({ scene, bounds, cell, animalId, lane, freeX: route[touchesAtStart ? 1 : 0].x })
    : null
  const from = touch && touchesAtStart ? touch : laned[0]
  const to = touch && !touchesAtStart ? touch : laned[1]
  const isWalking = habitat === 'tierra'
  // The lanes of a job keep its rhythm, so they are compared at the same moment.
  const distance = isWalking ? pathBetween(scene, bounds, ...route).length : lengthOf(...route)
  const travel = Math.max(MIN_TRAVEL_MS, distance / job.speed * 1000)
  // With an object at one end only, the other one is a turn without stopping.
  const outDwell = !touch || !touchesAtStart ? DWELL_MS : 0
  const backDwell = !touch || touchesAtStart ? DWELL_MS : 0
  const out = travel + outDwell
  const cycle = out + travel + backDwell
  const at = (time + ((number * PHASE_SHARE) % 1) * cycle) % cycle
  const isBack = at >= out
  const sinceStart = isBack ? at - out : at
  const isWorking = sinceStart >= travel
  const share = smooth(Math.min(1, sinceStart / travel))
  const along = isBack ? 1 - share : share
  const hops = job.hop ? Math.max(1, Math.round(distance / HOP_LENGTH)) : 0
  const jump = hops ? Math.abs(Math.sin(share * hops * Math.PI)) * HOP_ARC : Math.sin(share * Math.PI) * (job.arc ?? 0)
  const lift = isSwimming || isWorking ? 0 : jump
  // The spot of a tool is exact: the lane only moves the ends that have no object.
  const start = { x: from.x, y: from.y + (touch && touchesAtStart ? 0 : shift) }
  const end = { x: to.x, y: to.y + (touch && !touchesAtStart ? 0 : shift) }
  const path = isWalking ? pathBetween(scene, bounds, start, end) : { points: [start, end], length: lengthOf(start, end) }
  const here = pointAlong(path, along)
  // It looks where it has just come from, not where the next stretch of a corner heads.
  const walked = pointAlong(path, clamp(along + (isBack ? 1 : -1) * LOOK_BACK / (path.length || 1), 0, 1))
  const goesRight = here.x === walked.x ? (here.dx > 0) !== isBack : here.x > walked.x
  let { x, y } = here
  if (isSwimming) {
    const { water } = pondZonesOf(scene.pond)
    const spot = inWater(water, x, y)
    x = spot.x
    y = Math.min(spot.y, scene.height - cell.height + cell.headroom + cell.image)
  } else {
    // The end with an object may reach past the side margin, never out of the scene.
    x = clamp(x, touch ? cell.width / 2 : bounds.left, touch ? scene.width - cell.width / 2 : bounds.right)
    y = clamp(y, bounds.top, Math.max(bounds.top, bounds.bottom))
    if (habitat === 'tierra') y = aboveWater(scene.pond, x, y)
  }
  const depth = bounds.bottom > bounds.top ? clamp((y - bounds.top) / (bounds.bottom - bounds.top), 0, 1) : 1
  const post = job.perch ? postOf(cell, { x: start.x, y: clamp(start.y, bounds.top, Math.max(bounds.top, bounds.bottom)) }) : null
  // On its post at the start of the route, down on the ground at the end of it.
  const perched = post ? post.height * PERCH.top * (1 - along) : 0
  const feet = isSwimming ? y : Math.max(y - lift - perched, cell.headroom + cell.image)
  // A flyer with no post goes over the barn and the silo, however far back it is.
  const isOverhead = habitat === 'aire' && !job.perch

  return {
    // Not rounded: whole pixels would turn a slow walk into uneven steps.
    x: x - cell.width / 2,
    y: feet - cell.headroom - cell.image,
    scale: FAR_SCALE + (1 - FAR_SCALE) * depth,
    facing: isWorking && touch ? touch.facing : goesRight ? 'right' : 'left',
    load: isBack && !isWorking && job.load ? `carga-${animalId}.png` : null,
    prop: touch?.prop ?? null,
    post,
    ground: isOverhead ? Math.max(y, silhouetteFoot(scene)) : y,
    isOverhead,
    isWorking,
    frame: framesOf({ isWorking, sinceWork: sinceStart - travel, hops, share, time, number }),
  }
}

// Just in front of the silo, the barn building that stands furthest forward.
const silhouetteFoot = ({ silo }) => silo.y + silo.height * FOOTING.silo + IN_FRONT

// The job starts on its first frame; the legs of a hopper follow each hop instead of the clock.
const framesOf = ({ isWorking, sinceWork, hops, share, time, number }) => {
  if (isWorking) return Math.floor(sinceWork / FRAME_MS) % MOTIONS.work.frames
  if (hops) return Math.floor(share * hops * MOTIONS.walk.frames) % MOTIONS.walk.frames

  return spriteFrame('walk', time, number)
}

const ENTER_MS = 2500
const LEAVE_MS = 2500
const GATE_WIDTH = 70
const GATE_AT = 0.34

const isEndedStatus = status => status === 'done' || status === 'stopped'

/**
 * When each agent got in and left, as seen by this window: the ones already there at the
 * first reading do not enter again, and the ones already ended are not in the farm.
 */
export const updateLife = (previous, agents, now, isFirst) =>
  new Map(agents.map(agent => {
    const key = agentKey(agent)
    const life = previous.get(key)
    const hasEnded = isEndedStatus(agent.status)
    if (!life) {
      if (hasEnded) return [key, { isGone: true }]

      return [key, { enteredAt: isFirst ? null : now, leftAt: null }]
    }
    const isOut = life.isGone || life.leftAt !== null
    if (!hasEnded) return [key, isOut ? { enteredAt: now, leftAt: null } : life]

    return [key, isOut ? life : { ...life, leftAt: now, isHappy: agent.status === 'done' }]
  }))

/** Where the agent is in its stay, and how far along the way in or out. */
export const phaseAt = (life, now) => {
  if (!life) return null
  if (life.isGone) return { phase: 'fuera', share: 1 }
  if (life.leftAt !== null) {
    const cheering = life.isHappy ? CELEBRATE_MS : 0
    const since = now - life.leftAt
    if (since < cheering) return { phase: 'celebrando', share: since / cheering }
    const share = (since - cheering) / LEAVE_MS

    return share < 1 ? { phase: 'saliendo', share } : { phase: 'fuera', share: 1 }
  }
  const share = life.enteredAt === null ? 1 : (now - life.enteredAt) / ENTER_MS

  return share < 1 ? { phase: 'entrando', share: Math.max(0, share) } : { phase: 'dentro', share: 1 }
}

/** The gate of the front fence, clear of the pond and of the ramp beside it. */
export const gateOf = scene => {
  const limit = scene.pond.x - GATE_WIDTH - WATER_MARGIN
  const beside = scene.house.x + scene.house.width + SIGN.gap + SIGN.width
  // Beside the house, but never in the pond: a narrow farm has no room for both.
  const x = Math.max(SIDE_MARGIN, Math.min(Math.max(beside, Math.min(scene.width * GATE_AT, scene.pond.x - scene.pond.height)), limit))

  return { x: Math.round(x), y: scene.height - FRONT_FENCE, width: GATE_WIDTH, height: FRONT_FENCE }
}

/**
 * Box of an animal on its way in or out. Walkers use the gate, flyers the sky and
 * swimmers come up (`sink` 1 is fully under water) where they live. `origin` is its spot inside.
 */
export const travelSpot = ({ scene, size, habitat, phase, share, origin }) => {
  const inside = smooth(phase === 'entrando' ? share : 1 - share)
  if (habitat === 'agua') return { ...origin, sink: 1 - inside }
  const cell = CELLS[size]
  const gate = gateOf(scene)
  const door = habitat === 'aire'
    ? { x: clamp(origin.x - scene.width * 0.15, 0, scene.width - cell.width), y: 0 }
    : { x: gate.x + (gate.width - cell.width) / 2, y: scene.height - cell.height - BOTTOM_MARGIN }
  let x = door.x + (origin.x - door.x) * inside
  let y = door.y + (origin.y - door.y) * inside
  if (habitat === 'tierra') {
    const feet = cell.headroom + cell.image
    // A walker whose straight way crosses the house goes round its corner.
    const toFeet = spot => ({ x: spot.x + cell.width / 2, y: spot.y + feet })
    const [from, to] = [toFeet(door), toFeet(origin)]
    if (crosses(houseGround(scene), from, to)) {
      const { house } = scene
      // Who is inside goes by the door; who only passes, round the corner.
      const way = holds(houseGround(scene), to)
        ? doorOf(scene)
        : { x: house.x + house.width + 2 * HOUSE_MARGIN, y: house.y - 2 * HOUSE_MARGIN }
      // Only the end at the gate keeps off the pond: lifting the door too would cross the wall.
      const start = { x: from.x, y: aboveWater(scene.pond, from.x, from.y) }
      const points = [start, way, to]
      const point = pointAlong({ points, length: lengthOf(start, way) + lengthOf(way, to) }, inside)
      x = point.x - cell.width / 2
      y = point.y - feet
    } else {
      y = aboveWater(scene.pond, x + cell.width / 2, y + feet) - feet
    }
  }
  const goesRight = (origin.x > door.x) === (phase === 'entrando')

  return { ...origin, x, y, facing: goesRight ? 'right' : 'left', sink: 0 }
}

const LABEL_GAP = 2

/**
 * Where each label goes, in the order given: a label that would cover an earlier one moves
 * below it, or above when there is no room left in the scene.
 */
export const labelSpots = (wanted, sceneHeight, fixed = []) =>
  wanted.reduce((placed, label) => {
    const lowest = sceneHeight - label.height
    const freeFrom = step => {
      let spot = { ...label, y: clamp(label.y, 0, lowest) }
      let other = placed.find(taken => overlaps(spot, taken))
      while (other) {
        const y = step > 0 ? other.y + other.height + LABEL_GAP : other.y - label.height - LABEL_GAP
        if (y < 0 || y > lowest) return null
        spot = { ...spot, y }
        other = placed.find(taken => overlaps(spot, taken))
      }

      return spot
    }

    return [...placed, freeFrom(1) ?? freeFrom(-1) ?? { ...label, y: clamp(label.y, 0, lowest) }]
  }, fixed).slice(fixed.length)

// Share of an animal behind a thing from which it can no longer be made out.
const HIDDEN_SHARE = 0.4

/** Whether a standing thing drawn in front of this `ground` hides most of the box. */
export const isCovered = (picture, ground, things) => things.some(thing => {
  if (thing.ground <= ground) return false
  const width = Math.min(picture.x + picture.width, thing.x + thing.width) - Math.max(picture.x, thing.x)
  const height = Math.min(picture.y + picture.height, thing.y + thing.height) - Math.max(picture.y, thing.y)

  return width > 0 && height > 0 && width * height > picture.width * picture.height * HIDDEN_SHARE
})

// Where the products of each animal are piled: by a station, the sign or the edge of the pond.
const PILE_HOME = new Map([
  ['bee', 'colmena'], ['peacock', 'caballete'], ['dog', 'bosque'], ['squirrel', 'huellas'], ['owl', 'papeles'],
  ['monkey', 'caseta'], ['pig', 'paja'], ['horse', 'paja'], ['rabbit', 'flores'], ['chick', 'sign'],
])
// The swimmers pile theirs around the pond, each kind at its own height of it.
const SHORE_PILES = new Map([['octopus', 0.2], ['turtle', 0.55], ['penguin', 0.9]])
/** Box of a pile as a share of an animal. */
export const PILE_SHARE = 0.5
// A small easel with its canvas needs more room than a pile to be made out.
const EASEL_GROWTH = 1.5
const PILE_RINGS = 24
const PILE_STEP = 0.55

// Offsets around the home of a pile, nearest first.
const PILE_OFFSETS = Array.from({ length: (2 * PILE_RINGS + 1) ** 2 }, (_, index) => [
  (index % (2 * PILE_RINGS + 1)) - PILE_RINGS, Math.floor(index / (2 * PILE_RINGS + 1)) - PILE_RINGS,
]).sort((a, b) => a[0] ** 2 + 2 * a[1] ** 2 - (b[0] ** 2 + 2 * b[1] ** 2))

// How many offsets, nearest first, still try to keep clear of the workers: farther out, a pile would
// no longer be beside its object.
const NEAR_OFFSETS = 600

// Where the first pile of an animal would go: right of its object, both on the same ground.
const pileHome = (scene, animalId, side) => {
  if (SHORE_PILES.has(animalId)) {
    return { x: scene.pond.x - side, y: scene.pond.y + scene.pond.height * SHORE_PILES.get(animalId) - side }
  }
  const name = PILE_HOME.get(animalId)
  const thing = name === 'sign' ? scene.sign : stationsOf(scene).find(station => station.item === name)

  // The owl works at the left of its desk: its scrolls stay with it.
  const x = animalId === 'owl' ? thing.x - side : thing.x + thing.width

  return { x, y: thing.y + thing.height - side }
}

// Whether a pile is on the side of its object where its animal works.
const isOnWorkSide = (scene, animalId, spot) => {
  if (animalId !== 'owl') return true
  const desk = stationsOf(scene).find(station => station.item === PILE_HOME.get(animalId))

  return spot.x + spot.width / 2 < desk.x + desk.width / 2
}

// The room of whoever is working at an object, in any lane, so no pile is left under it.
const toolRooms = (scene, cell) => {
  const bounds = feetBounds(scene, cell)

  const roomAt = ({ x, y }) => ({ x: x - cell.image / 2, y: y - cell.image, width: cell.image, height: cell.image })
  const tools = [...TOUCHES.keys()].flatMap(animalId => Array.from({ length: MAX_LANES }, (_, lane) => lane)
    .flatMap(lane => {
      const spot = touchSpot({ scene, bounds, cell, animalId, lane, freeX: scene.width })

      return spot ? [roomAt(spot)] : []
    }))
  const route = perchRoute(scene, cell, JOBS.get('owl').perch.item)
  const perches = Array.from({ length: PERCH.lanes }, (_, lane) => laneOffset(lane) * PERCH.lane * cell.height)
    .flatMap(shift => route.map(({ x, y }) => roomAt({ x, y: clamp(y + shift, bounds.top, Math.max(bounds.top, bounds.bottom)) })))

  return [...tools, ...perches]
}

const PILE_STEPS = Array.from({ length: 2 * PILE_RINGS + 1 }, (_, index) => index - PILE_RINGS)
const BLOCKED = { solid: 1, room: 2, sleeper: 4 }

// The offsets whose pile would reach into a stretch: they are in order, so they are one run.
const reached = (positions, from, length, side) => {
  let first = 0
  while (first < positions.length && positions[first] + side <= from) first += 1
  let end = first
  while (end < positions.length && positions[end] < from + length) end += 1

  return [first, end]
}

// Marks the offsets whose pile would cover one of the things, worked out thing by thing: far cheaper
// than trying every offset against every thing.
const blockedOffsets = ({ xs, ys, side }, layers) => {
  const marks = new Uint8Array(xs.length * ys.length)
  for (const [things, bit] of layers) {
    for (const thing of things) {
      const [left, right] = reached(xs, thing.x, thing.width, side)
      const [top, bottom] = reached(ys, thing.y, thing.height, side)
      for (let row = top; row < bottom && right > left; row += 1) {
        for (let at = row * xs.length + left; at < row * xs.length + right; at += 1) marks[at] |= bit
      }
    }
  }

  return marks
}

/**
 * The place of one pile, in a single walk over the offsets. With no room left it first gives up on
 * the sleepers, then on the workers, then on its side and on the second objects, in that order.
 */
const pileSpot = ({ home, side, solid, rooms, resting, isInside, isOnSide }) => {
  const along = start => PILE_STEPS.map(step => Math.round(start + step * side * PILE_STEP))
  const xs = along(home.x)
  const ys = along(home.y)
  const marks = blockedOffsets({ xs, ys, side },
    [[solid, BLOCKED.solid], [rooms, BLOCKED.room], [resting, BLOCKED.sleeper]])
  let onSleeper = null
  let onWorker = null
  let anywhere = null
  for (let index = 0; index < PILE_OFFSETS.length; index += 1) {
    if (index >= NEAR_OFFSETS && anywhere) break
    const [column, row] = PILE_OFFSETS[index]
    const mark = marks[(row + PILE_RINGS) * xs.length + column + PILE_RINGS]
    if (mark & BLOCKED.solid) continue
    const spot = { x: xs[column + PILE_RINGS], y: ys[row + PILE_RINGS], width: side, height: side }
    if (!isInside(spot)) continue
    anywhere ??= spot
    if (index >= NEAR_OFFSETS || !isOnSide(spot)) continue
    if (mark & BLOCKED.room) onWorker ??= spot
    else if (mark & BLOCKED.sleeper) onSleeper ??= spot
    else return spot
  }

  return onSleeper ?? onWorker ?? anywhere
}

/**
 * The box of the pile of each agent, by its key. It depends on the farm, not on where the animal is,
 * and a pile already placed stays there. A new one keeps off the `resting` boxes if there is room.
 */
export const productSpots = ({ scene, size, agents, previous = new Map(), resting = [] }) => {
  const sideOf = animalId => Math.round(CELLS[size].image * PILE_SHARE * (animalId === 'peacock' ? EASEL_GROWTH : 1))
  const things = [scene.barn, scene.silo, orchardOf(scene), scene.sign, scene.pond, troughSpot(scene), scene.house, ...stationsOf(scene)]
  const copies = copiesOf(scene, CELLS[size])
  const rooms = toolRooms(scene, CELLS[size])
  const isInside = spot => spot.x >= 0 && spot.x + spot.width <= scene.width
    && spot.y + spot.height >= scene.horizon && spot.y + spot.height <= scene.height - FRONT_FENCE / 2
  const piles = new Map()
  for (const { key, animalId } of agents) {
    const kept = previous.get(key)
    if (kept && kept.width === sideOf(animalId) && isInside(kept) && !things.some(thing => overlaps(kept, thing))) piles.set(key, kept)
  }
  for (const { key, animalId } of agents) {
    if (piles.has(key)) continue
    const side = sideOf(animalId)
    const home = pileHome(scene, animalId, side)
    const others = [...piles.values()]
    const search = { home, side, rooms, resting, isInside, isOnSide: spot => isOnWorkSide(scene, animalId, spot) }
    // Only in a farm with no other room at all may a pile stand on a second object.
    const spot = pileSpot({ ...search, solid: [...things, ...copies, ...others] })
      ?? pileSpot({ ...search, solid: [...things, ...others], rooms: [], resting: [] })
    if (spot) piles.set(key, spot)
  }

  return new Map(agents.filter(({ key }) => piles.has(key)).map(({ key }) => [key, piles.get(key)]))
}

/** Each bubble, or null when it would cover a blocked box or an earlier bubble. */
export const bubbleSpots = (wanted, blocked) => {
  const taken = [...blocked]

  return wanted.map(bubble => {
    if (!bubble || bubble.y < 0 || taken.some(other => overlaps(bubble, other))) return null
    taken.push(bubble)

    return bubble
  })
}

// The trough goes by the left fence, where no route passes. Sizes follow the stations.
// The apples, as fractions of the box of the tree: centres of the hanging ones, feet of the fallen ones.
const HANGING = [
  [0.36, 0.13], [0.62, 0.14], [0.2, 0.25], [0.48, 0.26], [0.77, 0.24],
  [0.13, 0.4], [0.34, 0.39], [0.63, 0.38], [0.86, 0.39], [0.49, 0.49],
]
const FALLEN = [
  [0.32, 1], [0.68, 1], [0.14, 1], [0.5, 1], [0.86, 1],
  [0.32, 1.14], [0.68, 1.14], [0.14, 1.14], [0.5, 1.14], [0.86, 1.14],
]
// The side of the picture of an apple over the height of the tree, and where it is held or stands.
const APPLE = { size: 0.12, x: 0.48, middle: 0.5, foot: 0.98 }
// The lowest apples lie below the box of the tree.
const ORCHARD_REACH = 1.15

/** The room of the tree with the apples that may lie under it. */
export const orchardOf = ({ tree }) => ({ ...tree, height: Math.round(tree.height * ORCHARD_REACH) })

const troughs = new Map()

const placeTrough = scene => {
  const width = troughWidth(scene)
  const height = width / TROUGH.ratio
  const base = scene.horizon + 14 + TROUGH.depth * (scene.height - scene.horizon - 22)
  const gate = gateOf(scene)

  const wanted = box(TROUGH.left, base - height, width, height)

  return clearOf(scene, wanted,
    [scene.barn, scene.silo, orchardOf(scene), scene.pond, scene.sign, scene.house, gate, ...stationsOf(scene)]) ?? wanted
}

/** Place of the water trough. It is kept even with no data, so nobody moves when the data arrives. */
export const troughSpot = scene => {
  const key = `${scene.width}x${scene.height}`
  if (!troughs.has(key)) {
    if (troughs.size >= CACHED_SCENES) troughs.clear()
    troughs.set(key, placeTrough(scene))
  }

  return troughs.get(key)
}

/** The box of each of the ten apples; the first `fallen` ones lie on the ground. */
export const applePlaces = (tree, fallen) => {
  const side = tree.height * APPLE.size

  return HANGING.map((hanging, index) => {
    const isFallen = index < fallen
    const [fx, fy] = isFallen ? FALLEN[index] : hanging

    return {
      x: tree.x + fx * tree.width - APPLE.x * side,
      y: tree.y + fy * tree.height - (isFallen ? APPLE.foot : APPLE.middle) * side,
      width: side,
      height: side,
      isFallen,
    }
  })
}

/** The sun or the moon, as far across the open sky as `share` says; with no data it stays put. */
export const astroSpot = ({ astro, silo, tree }, share) => {
  if (share === null) return astro
  const left = silo.x + silo.width
  const reach = Math.max(0, tree.x - astro.width - left)

  return { ...astro, x: Math.round(left + share * reach) }
}
