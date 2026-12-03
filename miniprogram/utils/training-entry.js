const storage = require('./storage')
const journal = require('./training-store')
const plans = require('./training-plan')
const warmupRoutines = require('./warmup-routines')
function read() {
  const state = journal.read(), active = state.sessions.find(item => item.status === 'active')
  const result = { activeWorkout: active ? { id: active.id, title: active.title } : null, nextLocation: null, nextTitle: '', planComplete: false,
    routines: state.routines, recent: state.sessions.filter(item => item.status === 'finished').sort((a, b) => b.finishedAt - a.finishedAt)
      .slice(0, 3).map(item => ({ id: item.id, title: item.title, ...journal.summary(item) })), errorText: '' }
  try {
    const plan = storage.safeGet('CURRENT_USER_PLAN', null), hasDays = plan && Array.isArray(plan.weeklySchedule) && plan.weeklySchedule.some(week => week && Array.isArray(week.sessions) && week.sessions.some(Boolean))
    result.nextLocation = plans.nextLocation(state.sessions)
    if (result.nextLocation) result.nextTitle = plans.fromPlan(result.nextLocation.weekIndex, result.nextLocation.sessionIndex).title
    result.planComplete = !!hasDays && !result.nextLocation
  } catch (error) { result.nextLocation = null; result.nextTitle = ''; result.errorText = '计划暂不可用，请到计划页重新选择；已有课表和训练记录仍保留。' }
  return result
}
function openCurrent() {
  // Re-read at the moment of the tap, so a restored account or newly edited plan is respected.
  const entry = read()
  if (entry.activeWorkout) return wx.navigateTo({ url: '/pkg-training/pages/workout/workout?id=' + entry.activeWorkout.id })
  if (entry.nextLocation) {
    const spec = plans.fromPlan(entry.nextLocation.weekIndex, entry.nextLocation.sessionIndex)
    const workoutUrl = '/pkg-training/pages/workout/workout?week=' + entry.nextLocation.weekIndex + '&session=' + entry.nextLocation.sessionIndex
    return wx.navigateTo({ url: warmupRoutines.buildPreWorkoutUrl({ workoutUrl, exerciseIds: spec.exercises.map(ex => ex.id), title: spec.title }) })
  }
  return require('./tab-router').open(1, wx)
}
module.exports = { read, openCurrent }
