const storage = require('./storage')
const journal = require('./training-store')
const media = require('./plan-media')
const setTypes = require('./training-sets')
function meaning(ex) {
  return ex.equipment === 'assisted_machine' ? 'assistance' : ex.equipment === 'dumbbell' ? 'per_dumbbell' : ex.equipment === 'bodyweight' ? 'bodyweight_added' : 'external'
}
function daySignature(session) {
  return JSON.stringify(session.sections.filter(section => section.type === 'main').flatMap(section => section.exercises.map(ex => [
    ex.id, ex.equipment || 'unknown', Math.min(20, Number(ex.prescription.sets) || 1),
    ex.prescription.durationSeconds || null, String(ex.prescription.reps || '')
  ])))
}
function fromPlan(weekIndex, sessionIndex) {
  const plan = storage.safeGet('CURRENT_USER_PLAN', null), snapshot = storage.safeGet('PROFILE_SNAPSHOT', null)
  const week = plan && plan.weeklySchedule && plan.weeklySchedule[weekIndex], session = week && week.sessions[sessionIndex]
  if (!session) throw Error('课表已变化，请返回重新选择训练日。')
  return { title: session.name || '训练日 ' + (sessionIndex + 1),
    source: { type: 'plan', planId: plan.planId || 'legacy', weekIndex, sessionIndex, version: snapshot ? snapshot.updatedAt : 0, daySignature: daySignature(session) },
    exercises: session.sections.filter(section => section.type !== 'activation').flatMap(section => section.exercises.map(ex => {
      const teaching = media.teaching(ex.id)
      return { id: ex.id, name: ex.name, equipment: ex.equipment, weightMeaning: meaning(ex),
        sets: Math.min(20, Number(ex.prescription.sets) || 1), targetReps: ex.prescription.durationSeconds ? ex.prescription.durationSeconds + ' 秒' : String(ex.prescription.reps || '') + ' 次',
        restSeconds: section.type === 'main' ? Number(ex.prescription.restSeconds) || 90 : 30,
        kind: section.type === 'main' ? 'work' : 'cooldown',
        mediaId: teaching ? teaching.id : '', cue: ex.coachingCue || ex.guidance && ex.guidance.effortNote || '', group: '' }
    })) }
}
function inlineDoneKey(plan) {
  return 'PLAN_INLINE_DONE_' + journal.owner() + '_' + ((plan && plan.planId) || 'legacy')
}
function readInlineDone(plan) {
  const raw = plan ? storage.safeGet(inlineDoneKey(plan), []) : []
  return Array.isArray(raw) ? raw.filter(item => typeof item === 'string') : []
}
function markInlineSessionDone(plan, weekIndex, sessionIndex, done = true) {
  if (!plan || !Number.isInteger(weekIndex) || !Number.isInteger(sessionIndex)) return []
  const key = weekIndex + ':' + sessionIndex
  const next = new Set(readInlineDone(plan))
  if (done) next.add(key)
  else next.delete(key)
  const list = [...next]
  storage.safeSet(inlineDoneKey(plan), list)
  return list
}
function completedKeys(records) {
  const plan = storage.safeGet('CURRENT_USER_PLAN', null)
  const completed = new Set(readInlineDone(plan))
  if (!plan || !Array.isArray(plan.weeklySchedule)) return completed
  for (const item of records || journal.read().sessions) {
    const source = item.source
    if (item.status !== 'finished' || !source || source.type !== 'plan' || source.planId !== (plan.planId || 'legacy') ||
      !Number.isInteger(source.weekIndex) || source.weekIndex < 0 || !Number.isInteger(source.sessionIndex) || source.sessionIndex < 0) continue
    const week = plan.weeklySchedule[source.weekIndex], day = week && Array.isArray(week.sessions) && week.sessions[source.sessionIndex]
    if (!day || !Array.isArray(item.exercises)) continue
    const work = item.exercises.filter(ex => Array.isArray(ex.rows) && ex.rows.some(row => setTypes.kind(ex, row) === 'work'))
    if (!work.length || !work.every(ex => ex.rows.filter(row => setTypes.kind(ex, row) === 'work').every(setTypes.done))) continue
    if (source.daySignature) {
      if (source.daySignature !== daySignature(day)) continue
    } else {
      // Legacy snapshots have no signature. Match action identities; never infer actual weights.
      const ids = day.sections.filter(section => section.type === 'main').flatMap(section => section.exercises.map(ex => ex.id))
      if (JSON.stringify(ids) !== JSON.stringify(work.map(ex => ex.exerciseId))) continue
    }
    completed.add(source.weekIndex + ':' + source.sessionIndex)
  }
  return completed
}
function nextLocation(records) {
  const plan = storage.safeGet('CURRENT_USER_PLAN', null)
  if (!plan || !Array.isArray(plan.weeklySchedule)) return null
  const completed = completedKeys(records)
  for (let weekIndex = 0; weekIndex < plan.weeklySchedule.length; weekIndex++) {
    const week = plan.weeklySchedule[weekIndex]
    if (!week || !Array.isArray(week.sessions)) continue
    for (let sessionIndex = 0; sessionIndex < week.sessions.length; sessionIndex++) {
      if (week.sessions[sessionIndex] && !completed.has(weekIndex + ':' + sessionIndex)) return { weekIndex, sessionIndex }
    }
  }
  return null
}
function progressSummary(records) {
  const plan = storage.safeGet('CURRENT_USER_PLAN', null)
  if (!plan || !Array.isArray(plan.weeklySchedule)) return { completedCount: 0, totalCount: 0, completedKeys: [], nextLocation: null }
  const completed = completedKeys(records)
  let totalCount = 0
  let completedCount = 0
  let firstUnfinished = null
  for (let weekIndex = 0; weekIndex < plan.weeklySchedule.length; weekIndex++) {
    const week = plan.weeklySchedule[weekIndex]
    if (!week || !Array.isArray(week.sessions)) continue
    for (let sessionIndex = 0; sessionIndex < week.sessions.length; sessionIndex++) {
      if (!week.sessions[sessionIndex]) continue
      totalCount++
      const k = weekIndex + ':' + sessionIndex
      if (completed.has(k)) completedCount++
      else if (!firstUnfinished) firstUnfinished = { weekIndex, sessionIndex }
    }
  }
  return { completedCount, totalCount, completedKeys: [...completed], nextLocation: firstUnfinished }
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
    kind: ex.kind, setKinds: ex.rows.map(row => setTypes.kind(ex, row)), group: ex.group, targetReps: ex.targetReps, restSeconds: ex.restSeconds,
    ...(ex.betweenRestSeconds === undefined ? {} : { betweenRestSeconds: ex.betweenRestSeconds }), ...(ex.roundRestSeconds === undefined ? {} : { roundRestSeconds: ex.roundRestSeconds }), mediaId: ex.mediaId, cue: ex.cue })) }
}
function fromWarmup(id) {
  return require('./warmup-routines').toWorkoutSpec(id)
}
function refreshSpec(spec) {
  const source = spec.source
  const fresh = source.type === 'routine' ? fromRoutine(source.id) : source.type === 'plan' ? fromPlan(source.weekIndex, source.sessionIndex) : source.type === 'repeat' ? fromHistory(source.id) : source.type === 'warmup' ? fromWarmup(source.id) : null
  if (!fresh) throw Error('课表不可用，请重新选择。')
  return fresh
}
function isCurrent(spec) {
  try {
    const source = spec.source, fresh = refreshSpec(spec)
    // Deciding on a repeat changes feedback metadata, but not its recorded arrangement.
    return source.type === 'repeat' ? spec.title === fresh.title && JSON.stringify(spec.exercises) === JSON.stringify(fresh.exercises) : JSON.stringify(source) === JSON.stringify(fresh.source)
  } catch (_) { return false }
}
module.exports = { fromPlan, nextLocation, completedKeys, markInlineSessionDone, progressSummary, fromRoutine, fromHistory, fromWarmup, meaning, isCurrent, refreshSpec }
