// Runtime-only navigation motion. Never persist UI state or touch user records.
const DURATION = 280
const POINTS = [
  [0, 0, 0, 1], [70, .62, .48, .975], [160, 1.008, .94, .994],
  [220, 1.003, 1.005, 1.003], [280, 1, 1, 1]
]
let selected = null, active = null, pending = null, sequence = 0
let navigation = null, queuedNavigation = null
let contentHold = null, holdSequence = 0

function geometry(motion, point) {
  const [, lead, trail, height] = point
  const start = motion.start, target = motion.to
  const leftProgress = motion.direction > 0 ? trail : lead
  const rightProgress = motion.direction > 0 ? lead : trail
  const left = start.left + (target - start.left) * leftProgress
  const right = start.left + start.width + (target + 1 - start.left - start.width) * rightProgress
  return { left, width: Math.max(.65, right - left), height: height + (start.height - 1) * (1 - trail) }
}

function sample(motion, elapsed) {
  const time = Math.max(0, Math.min(DURATION, elapsed))
  let after = POINTS.findIndex(point => point[0] >= time)
  if (after <= 0) return geometry(motion, POINTS[0])
  const a = POINTS[after - 1], b = POINTS[after], progress = (time - a[0]) / (b[0] - a[0])
  return geometry(motion, a.map((value, index) => value + (b[index] - value) * progress))
}

function begin(from, to, now = Date.now()) {
  if (!Number.isInteger(to) || to < 0 || to > 3 || from === to) return null
  const start = active && timeLeft(active, now) ? sample(active, DURATION - timeLeft(active, now)) : { left: from, width: 1, height: 1 }
  const motion = { id: ++sequence, from, to, direction: to > from ? 1 : -1, startedAt: now, start }
  active = pending = motion
  return motion
}

function activate(index, now = Date.now()) {
  if (!Number.isInteger(index) || index < 0 || index > 3) return null
  // An earlier switch may arrive while a newer tap is queued. Do not replace
  // the latest gesture with a synthetic transition to the intermediate page.
  if (pending && pending.to !== index) { selected = index; return null }
  let motion = pending && pending.to === index ? pending : null
  if (!motion && selected !== null && selected !== index) motion = begin(selected, index, now)
  selected = index
  if (motion === pending) pending = null
  return motion && timeLeft(motion, now) ? motion : null
}

function navigate(request) {
  if (navigation) { queuedNavigation = request; return }
  navigation = request
  let finished = false
  const finish = () => {
    if (finished) return
    finished = true
    navigation = null
    const next = queuedNavigation
    queuedNavigation = null
    if (next) navigate(next)
  }
  try {
    request.switchTab({ url: request.url, success: finish, fail: error => {
      try { request.fail(error) } finally { finish() }
    } })
  } catch (error) { try { request.fail(error) } finally { finish() } }
}

function cancel(id) {
  if (!active || active.id !== id) return false
  selected = active.from
  active = pending = null
  return true
}

function frames(motion, now = Date.now()) {
  const elapsed = DURATION - timeLeft(motion, now)
  return [{ duration: 0, ...sample(motion, elapsed) }, ...POINTS.filter(point => point[0] > elapsed).map((point, index, rest) => ({
    duration: point[0] - (index ? rest[index - 1][0] : elapsed), ...geometry(motion, point)
  }))]
}
function timeLeft(transition, now = Date.now()) {
  return transition ? Math.max(0, Math.min(DURATION, (transition.renderedUntil ?? transition.startedAt + DURATION) - now)) : 0
}
function markRendered(id, duration, now = Date.now()) {
  if (!active || active.id !== id) return false
  // setData completion is the closest available submission boundary, not proof
  // of a device frame. Do not remove the node on an earlier tap-based deadline.
  active.renderedUntil = now + Math.max(0, Math.min(DURATION, duration))
  return true
}
function holdContent(duration, now = Date.now()) {
  contentHold = { id: ++holdSequence, until: now + Math.max(0, Math.min(1500, duration)) }
  return contentHold.id
}
function releaseContent(id) { if (contentHold && contentHold.id === id) contentHold = null }
function remaining(now = Date.now()) { return Math.max(timeLeft(active, now), contentHold ? Math.max(0, contentHold.until - now) : 0) }

function playContent(page, motion, reduced) {
  if (!page || !motion || reduced || typeof wx.createAnimation !== 'function') return
  const remaining = timeLeft(motion)
  if (remaining <= 0) return
  const animation = wx.createAnimation({ timingFunction: 'ease-out' })
  animation.translateX(motion.direction * 8).opacity(.94).step({ duration: 0 })
  animation.translateX(0).opacity(1).step({ duration: remaining })
  page.setData({ tabContentAnimation: animation.export() })
}

module.exports = { DURATION, POINTS, begin, activate, cancel, navigate, sample, frames, playContent, remaining, timeLeft, markRendered, holdContent, releaseContent }
