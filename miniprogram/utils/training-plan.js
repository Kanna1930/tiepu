const storage = require('./storage')
const journal = require('./training-store')
const media = require('./plan-media')
function meaning(ex) {
  return ex.equipment === 'assisted_machine' ? 'assistance' : ex.equipment === 'dumbbell' ? 'per_dumbbell' : ex.equipment === 'bodyweight' ? 'bodyweight_added' : 'external'
}
function fromPlan(weekIndex, sessionIndex) {
  const plan = storage.safeGet('CURRENT_USER_PLAN', null), snapshot = storage.safeGet('PROFILE_SNAPSHOT', null)
  const week = plan && plan.weeklySchedule && plan.weeklySchedule[weekIndex], session = week && week.sessions[sessionIndex]
  if (!session) throw Error('课表已变化，请返回重新选择训练日。')
  return { title: session.name || '训练日 ' + (sessionIndex + 1),
    source: { type: 'plan', planId: plan.planId || 'legacy', weekIndex, sessionIndex, version: snapshot ? snapshot.updatedAt : 0 },
    exercises: session.sections.flatMap(section => section.exercises.map(ex => {
      const teaching = media.teaching(ex.id)
      return { id: ex.id, name: ex.name, equipment: ex.equipment, weightMeaning: meaning(ex),
        sets: Math.min(20, Number(ex.prescription.sets) || 1), targetReps: ex.prescription.durationSeconds ? ex.prescription.durationSeconds + ' 秒' : String(ex.prescription.reps || '') + ' 次',
        restSeconds: section.type === 'main' ? Number(ex.prescription.restSeconds) || 90 : 30,
        kind: section.type === 'main' ? 'work' : section.type === 'activation' ? 'warmup' : 'cooldown',
        mediaId: teaching ? teaching.id : '', cue: ex.coachingCue || ex.guidance && ex.guidance.effortNote || '', group: '' }
    })) }
}
function nextLocation() {
  const plan = storage.safeGet('CURRENT_USER_PLAN', null)
  if (!plan || !Array.isArray(plan.weeklySchedule)) return null
  const last = journal.finished().find(row => row.source && row.source.type === 'plan' && row.source.planId === (plan.planId || 'legacy'))
  if (!last) return { weekIndex: 0, sessionIndex: 0 }
  let { weekIndex, sessionIndex } = last.source
  if (last.exercises.filter(ex => ex.kind === 'work').every(ex => ex.rows.every(row => row.done))) {
    sessionIndex++
    if (sessionIndex >= plan.weeklySchedule[weekIndex].sessions.length) { sessionIndex = 0; weekIndex++ }
  }
  return weekIndex < plan.weeklySchedule.length ? { weekIndex, sessionIndex } : null
}
function fromRoutine(id) {
  const routine = journal.read().routines.find(row => row.id === id)
  if (!routine) throw Error('课表不存在，请返回重新选择。')
  return { title: routine.title, source: { type: 'routine', id, version: routine.updatedAt }, exercises: routine.exercises }
}
function fromHistory(id) {
  const item = journal.session(id)
  if (!item || item.status !== 'finished') throw Error('请选择已结束的训练记录。')
  return { title: item.title, source: { type: 'repeat', id, version: item.updatedAt }, exercises: item.exercises.map(ex => ({
    id: ex.exerciseId, name: ex.name, equipment: ex.equipment, weightMeaning: ex.weightMeaning, repsMeaning: require('./training-units').repsMeaning(ex), sets: ex.rows.length,
    kind: ex.kind, group: ex.group, targetReps: ex.targetReps, restSeconds: ex.restSeconds, mediaId: ex.mediaId, cue: ex.cue })) }
}
module.exports = { fromPlan, nextLocation, fromRoutine, fromHistory, meaning }
