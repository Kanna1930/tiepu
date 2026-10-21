// Visual progress only: these regions are not physiological measurements.
const REGIONS = [
  ['chest', '胸部'], ['shoulders', '肩部'], ['arms', '手臂'], ['back', '背部'],
  ['core', '核心'], ['hips', '髋臀'], ['thighs', '大腿'], ['calves', '小腿']
]
const REGION_BY_MUSCLE = Object.freeze({
  chest: 'chest', triceps: 'arms', biceps: 'arms',
  shoulders: 'shoulders', front_deltoid: 'shoulders', rear_deltoid: 'shoulders',
  side_deltoid: 'shoulders', external_rotators: 'shoulders', front_shoulder: 'shoulders',
  upper_back: 'back', lower_back: 'back', lats: 'back', core: 'core',
  glutes: 'hips', hip_flexors: 'hips', quadriceps: 'thighs', hamstrings: 'thighs',
  calves: 'calves', ankle_stabilizers: 'calves'
})
function regionsFor(muscles) {
  return Array.from(new Set((muscles || []).map(muscle => REGION_BY_MUSCLE[muscle]).filter(Boolean)))
}
function count(value) {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0
}
function buildFeedback(session, latestMuscles = []) {
  const totals = {}, completed = {}, recent = regionsFor(latestMuscles)
  let totalSets = 0, completedSets = 0
  for (const section of session && session.sections || []) {
    for (const exercise of section.exercises || []) {
      const total = count(exercise.totalSets), done = Math.min(total, count(exercise.completedSets))
      totalSets += total; completedSets += done
      for (const region of regionsFor(exercise.targetMuscles)) {
        totals[region] = (totals[region] || 0) + total
        completed[region] = (completed[region] || 0) + done
      }
    }
  }
  const percent = totalSets ? Math.round(completedSets / totalSets * 100) : 0
  return {
    totalSets, completedSets, percent,
    regions: REGIONS.map(([id, label]) => {
      const total = totals[id] || 0, done = completed[id] || 0
      const progress = total ? Math.round(done / total * 100) : 0
      return { id, label, total, completed: done, percent: progress, recent: recent.includes(id),
        opacity: done ? 0.35 + 0.65 * progress / 100 : 0,
        image: '/images/workout/' + id + '.svg' }
    })
  }
}
module.exports = { regionsFor, buildFeedback }
