// What a farmer does: works its plot while its session works, and when the turn ends it harvests,
// takes the crop to the barn and goes to bed. Pure: the caller keeps the state between drawings.

/** Actions of the turn from which the crop sprouts, has leaves and is ripe: until then, seeds. */
export const STAGES = [5, 15, 30]
export const HARVEST_MS = 2400
/** A ripe crop is watered and cared for by turns. */
const CARE_MS = 8000
const ACTIONS = [null, 'sow', 'water', 'work']
// Ids remembered, of the crop growing and of the last one harvested.
const MAX_SEEN = 500

/** How the crop of a plot looks: 0 is bare soil, 1 seeds, 4 ripe. It grows with each action of
 * the session, not with time. */
export const stageOf = ({ worked, seen }) =>
  (worked > 0 || seen.length > 0 ? 1 + STAGES.filter(from => seen.length >= from).length : 0)

const actionOf = state => {
  const stage = Math.max(1, stageOf(state))

  return ACTIONS[stage] ?? (Math.floor(state.worked / CARE_MS) % 2 === 0 ? 'work' : 'water')
}

// A turn may be harvested more than once (it asks, sleeps and goes on): all of it stays spent.
const spentWith = (spent, seen) => [...spent, ...seen].slice(-MAX_SEEN)

// The same actions come in every reading; the ones already harvested do not grow another crop.
const grown = ({ seen, spent }, actionIds) => {
  const known = new Set([...seen, ...spent])
  const fresh = actionIds.filter(id => !known.has(id))

  return fresh.length > 0 ? [...seen, ...fresh].slice(-MAX_SEEN) : seen
}

/**
 * The farmer after `dt` ms. `walked` is how far it is from its plot along the only way it has:
 * `toBarn` px to the door of the barn and `toBed` more to its bed. A delivery once begun is
 * finished even if the work starts again. `actionIds` are the actions of the turn in sight.
 */
export const stepFarmer = (state, { dt, isAsleep, toBarn, toBed, speed, actionIds = [] }) => {
  let { walked, worked, harvested, isCarrying, seen } = state
  const { spent } = state
  const isDelivering = isCarrying || harvested > 0
  if (!isAsleep && !isDelivering) {
    if (walked > 0) walked = Math.max(0, walked - dt * speed / 1000)
    else {
      worked += dt
      seen = grown(state, actionIds)
    }
  } else if (walked === 0 && worked > 0) {
    harvested += dt
    if (harvested >= HARVEST_MS) return { walked: 0, worked: 0, harvested: 0, isCarrying: true, seen: [], spent: spentWith(spent, seen) }
  } else {
    const end = isAsleep ? toBarn + toBed : toBarn
    walked = Math.min(end, walked + dt * speed / 1000)
    if (walked >= toBarn) isCarrying = false
  }

  return { walked, worked, harvested, isCarrying, seen, spent }
}

/** A farmer first seen, or moved to a farm of another size: already where it was heading. */
export const settled = ({ isAsleep, toBarn, toBed, worked = 0, seen = [], spent = [] }) => ({
  walked: isAsleep ? toBarn + toBed : 0, worked: isAsleep ? 0 : worked, harvested: 0, isCarrying: false,
  seen: isAsleep ? [] : seen, spent: isAsleep ? spentWith(spent, seen) : spent,
})

/** What a farmer is doing in a state: `bed`, `walk`, `carry` or the motion of its work. */
export const doingOf = (state, { isAsleep, toBarn, toBed }) => {
  const { walked, harvested, isCarrying } = state
  if (harvested > 0) return 'harvest'
  if (isAsleep && walked >= toBarn + toBed) return 'bed'
  if (walked === 0 && !isAsleep && !isCarrying) return actionOf(state)

  return isCarrying ? 'carry' : 'walk'
}
