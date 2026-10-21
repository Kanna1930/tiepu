const { safeGet, safeSet } = require('./storage')
function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function storageKey(plan, date = todayKey()) {
  return `TRAINING_${safeGet('USER_OPENID', 'local')}_${plan.planId || 'legacy'}_${date}`
}
function exerciseKey(location, exercise) {
  return [location.weekIndex, location.sessionIndex, location.sectionIndex, location.exerciseIndex, exercise.id].join(':')
}
function validProgress(value) { return value && typeof value === 'object' && !Array.isArray(value) }
function loadProgress(plan) {
  const saved = plan ? safeGet(storageKey(plan), {}) : {}
  return validProgress(saved) ? saved : {}
}
function totalSets(value) {
  const total = Number(value)
  return Number.isFinite(total) && total > 0 ? Math.min(100, Math.floor(total)) || 1 : 1
}
// Legacy counts describe the first N sets. Reading never rewrites existing records.
function setState(value, total) {
  total = totalSets(total)
  const legacyCount = Number(value)
  const count = !Array.isArray(value) && Number.isFinite(legacyCount) ? Math.max(0, Math.floor(legacyCount)) : 0
  const checkedSets = Array.from({ length: total }, (_, index) => Array.isArray(value) ? value[index] === true : index < count)
  return { checkedSets, count: checkedSets.filter(Boolean).length, nextSetIndex: checkedSets.indexOf(false), total }
}
function findExercise(plan, location) {
  if (!plan || !location || !['weekIndex', 'sessionIndex', 'sectionIndex', 'exerciseIndex']
    .every(key => Number.isInteger(location[key]) && location[key] >= 0)) return null
  const week = plan.weeklySchedule && plan.weeklySchedule[location.weekIndex]
  const session = week && week.sessions && week.sessions[location.sessionIndex]
  const section = session && session.sections && session.sections[location.sectionIndex]
  return section && section.exercises && section.exercises[location.exerciseIndex] || null
}
function updateSet(plan, location, requestedIndex, toggle) {
  const exercise = findExercise(plan, location)
  if (!exercise) return { success: false }
  const savedKey = storageKey(plan)
  const progress = safeGet(savedKey, {})
  // Do not replace a malformed stored record with an empty progress object.
  if (!validProgress(progress)) return { success: false }
  const key = exerciseKey(location, exercise)
  const state = setState(progress[key], (exercise.prescription || {}).sets)
  const setIndex = toggle ? requestedIndex : state.nextSetIndex
  if (!toggle && setIndex === -1) return { success: false, complete: true }
  if (!Number.isInteger(setIndex) || setIndex < 0 || setIndex >= state.total) return { success: false }
  const checkedSets = state.checkedSets.slice()
  checkedSets[setIndex] = toggle ? !checkedSets[setIndex] : true
  const next = { ...progress, [key]: checkedSets }
  if (!safeSet(savedKey, next)) return { success: false }
  return { success: true, progress: next, exercise, count: checkedSets.filter(Boolean).length,
    total: state.total, setIndex, checked: checkedSets[setIndex] }
}
function completeSet(plan, location) { return updateSet(plan, location, null, false) }
function toggleSet(plan, location, setIndex) { return updateSet(plan, location, setIndex, true) }
function resetExercise(plan, location, exercise) {
  const progress = { ...loadProgress(plan) }
  delete progress[exerciseKey(location, exercise)]
  return safeSet(storageKey(plan), progress)
}
module.exports = { todayKey, exerciseKey, storageKey, loadProgress, completeSet, toggleSet, setState, totalSets, resetExercise }
