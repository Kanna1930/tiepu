// Independently authored damped spring. Geometry only, no Flutter code/runtime.
const DURATION = 480, DECAY = 14, FREQUENCY = 21
function basis(seconds) {
  const decay = Math.exp(-DECAY * seconds), sin = Math.sin(FREQUENCY * seconds), cos = Math.cos(FREQUENCY * seconds)
  return { f: decay * (cos + DECAY / FREQUENCY * sin), g: decay * sin / FREQUENCY,
    df: -decay * (FREQUENCY + DECAY * DECAY / FREQUENCY) * sin,
    dg: decay * (cos - DECAY / FREQUENCY * sin) }
}
function state(motion, now = Date.now()) {
  if (!motion) return { position: 0, velocity: 0, width: 1, height: 1 }
  const elapsed = Math.max(0, now - motion.startedAt)
  if (elapsed >= DURATION) return { position: motion.to, velocity: 0, width: 1, height: 1 }
  const t = elapsed / 1000, b = basis(t)
  const position = motion.to + (motion.from - motion.to) * b.f + motion.velocity * b.g
  const velocity = (motion.from - motion.to) * b.df + motion.velocity * b.dg
  const pulse = Math.exp(-10 * t) * Math.sin(Math.PI * Math.min(1, t / .3))
  const width = 1 + (motion.width - 1) * Math.exp(-18 * t) + motion.stretch * pulse
  const height = 1 + (motion.height - 1) * Math.exp(-18 * t) - motion.stretch * pulse * .35
  return { position, velocity, width, height }
}
function begin(previous, selected, to, now = Date.now()) {
  const current = previous ? state(previous, now) : { position: selected, velocity: 0, width: 1, height: 1 }
  return { from: current.position, to, velocity: Math.max(-48, Math.min(48, current.velocity)),
    width: current.width, height: current.height, startedAt: now,
    stretch: Math.min(.38, Math.abs(to - current.position) * .13 + Math.abs(current.velocity) * .015) }
}
function style(motion, tabWidth, barWidth, barHeight) {
  const px = value => (Math.round(value * 10000) / 10000) + 'px'
  return '--dock-x:' + px(motion.from * tabWidth) + ';--dock-delta:' + px((motion.to - motion.from) * tabWidth) +
    ';--dock-velocity:' + px(motion.velocity * tabWidth) + ';--dock-stretch:' + motion.stretch +
    ';--dock-width-start:' + (motion.width - 1) + ';--dock-height-start:' + (motion.height - 1) +
    ';--dock-half:' + px(tabWidth / 2) + ';--dock-tab:' + px(tabWidth) + ';--dock-bar:' + px(barWidth) +
    ';--dock-height:' + px(barHeight) + ';--dock-target:' + px(motion.to * tabWidth) +
    ';--dock-target-right:' + px((3 - motion.to) * tabWidth) + ';--dock-duration:' + DURATION + 'ms;'
}
module.exports = { DURATION, basis, state, begin, style }
