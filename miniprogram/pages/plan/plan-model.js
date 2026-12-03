const equipmentStore = require('../../data/equipment')
const { buildFeedback } = require('../../utils/workout-feedback')
const training = require('../../utils/training-progress')
const planMedia = require('../../utils/plan-media')
// Only exact variants: fixed-path row is not low cable-row teaching.
const TEACHING_IDS = Object.freeze({ chest_press_machine: 'eq_chest_press', lat_pulldown_machine: 'eq_lat_pulldown',
  leg_press_machine: 'eq_leg_press', leg_curl_machine: 'eq_seated_leg_curl' })
const MUSCLE_LABELS = Object.freeze({
  chest: '胸肌', triceps: '肱三头肌', front_deltoid: '肩前侧', shoulders: '肩部',
  upper_back: '上背部', lats: '背阔肌', biceps: '肱二头肌', quadriceps: '大腿前侧',
  glutes: '臀肌', hamstrings: '大腿后侧', rear_deltoid: '肩后侧', core: '核心',
  lower_back: '下背部', external_rotators: '肩部外旋肌', hip_flexors: '髋前侧',
  front_shoulder: '肩前侧', side_deltoid: '肩外侧', calves: '小腿', ankle_stabilizers: '脚踝稳定肌群'
})
function plainText(value) { return String(value || '').replace(/RPE\s*/gi, '吃力程度参考 ') }
function formatExercise(exercise) {
  const prescription = exercise.prescription || {}, detailParts = []
  const atlasTeaching = planMedia.teaching(exercise.id)
  const guide = equipmentStore.getEquipmentById(TEACHING_IDS[exercise.id])
  if (prescription.sets) detailParts.push(prescription.sets + ' 组')
  if (prescription.reps) detailParts.push(prescription.reps + ' 次')
  if (prescription.durationSeconds) detailParts.push(prescription.durationSeconds + ' 秒')
  if (prescription.rpe) detailParts.push('吃力参考 ' + prescription.rpe + '/10')
  if (exercise.phase === 'main' && prescription.restSeconds) detailParts.push('组间休息 ' + prescription.restSeconds + ' 秒')
  const load = prescription.startingLoad
  return {
    ...exercise,
    targetText: (exercise.targetMuscles || []).map(muscle => MUSCLE_LABELS[muscle] || muscle).join(' · '),
    prescriptionText: detailParts.join(' · '),
    loadText: exercise.equipment === 'assisted_machine' ? '先用足够助力，确保动作可控；助力重量不等于训练负重' : load && load.recommendedKg ? '粗略起步参考 ' + load.recommendedKg + 'kg · 轻重量热身后校准' : '自重 / 轻阻力',
    substitutionText: exercise.substitution ? '已替换 ' + exercise.substitution.replaces : '',
    // Bridge only the text this panel actually renders, not the whole guide.
    teaching: guide ? { id: guide.id, compareCards: (guide.compareCards || []).slice(0, 1).map(card => ({
      mnemonic: card.mnemonic, wrongText: card.wrongText, consequence: card.consequence
    })) } : null,
    atlasTeaching,
    mediaId: atlasTeaching ? atlasTeaching.id : '',
    mediaSelectionText: exercise.mediaSelection ? '素材适配：原动作“' + exercise.mediaSelection.originalName + '”改为“' + exercise.name + '”，使用新动作的要点与处方。' : '',
    vectorTeaching: null
  }
}
function shortSessionName(name, day) {
  const raw = String(name || '').replace(/^(?:第\s*\d+\s*天|训练日\s*\d+)\s*[·:：\-\s]*/, '').trim()
  if (!raw) return '第 ' + day + ' 练'
  return raw.length > 8 ? raw.slice(0, 8) : raw
}
function buildPlanView(plan, weekIndex = 0, progress = {}, sessionIndex = 0, latestMuscles = [], completedKeyList = []) {
  if (!plan || !Array.isArray(plan.weeklySchedule) || !plan.weeklySchedule.length) {
    return { hasPlan: false, weekTabs: [], activeWeek: null, activeWeekIndex: 0,
      activeSessionIndex: 0, muscleFeedback: buildFeedback(null), approachText: '' }
  }
  const safeIndex = Math.max(0, Math.min(Math.floor(Number(weekIndex) || 0), plan.weeklySchedule.length - 1))
  const completedSet = new Set(Array.isArray(completedKeyList) ? completedKeyList : [])
  const sourceWeek = plan.weeklySchedule[safeIndex]
  const sessions = sourceWeek.sessions.map((session, i) => {
    const sections = session.sections.map((section, j) => ({
      ...section,
      exercises: section.exercises.map((exercise, k) => {
        const key = [safeIndex, i, j, k, exercise.id].join(':')
        const state = training.setState(progress[key], (exercise.prescription || {}).sets)
        const formatted = { ...formatExercise(exercise), teachingKey: key, totalSets: state.total,
          checkedSets: state.checkedSets, completedSets: state.count, completed: state.nextSetIndex === -1,
          setDescription: exercise.prescription && (exercise.prescription.reps ? exercise.prescription.reps + ' 次' :
            exercise.prescription.durationSeconds ? exercise.prescription.durationSeconds + ' 秒' : '') || '' }
        return { ...formatted, muscleFeedback: buildFeedback({ sections: [{ exercises: [formatted] }] }, exercise.targetMuscles) }
      })
    }))
    const formalSections = sections.filter(s => s.type !== 'activation')
    const formalDone = formalSections.length > 0 && formalSections.every(s => s.exercises.every(ex => ex.completed))
    return {
      ...session,
      shortName: shortSessionName(session.name, session.day),
      completed: completedSet.has(safeIndex + ':' + i) || formalDone,
      formalSections,
      sections
    }
  })
  const activeSessionIndex = Math.max(0, Math.min(Math.floor(Number(sessionIndex) || 0), Math.max(0, sessions.length - 1)))
  const current = sessions[activeSessionIndex]
  return {
    hasPlan: true, activeWeekIndex: safeIndex, activeSessionIndex,
    approachText: plainText(plan.approachNote),
    weekTabs: plan.weeklySchedule.map((week, wIdx) => {
      const list = Array.isArray(week.sessions) ? week.sessions : []
      const doneCount = list.filter((s, sIdx) => {
        if (completedSet.has(wIdx + ':' + sIdx)) return true
        return wIdx === safeIndex && sessions[sIdx] && sessions[sIdx].completed
      }).length
      return { week: week.week, label: '第 ' + week.week + ' 周', focus: week.focus, doneCount, totalCount: list.length, allDone: list.length > 0 && doneCount >= list.length }
    }),
    activeWeek: { ...sourceWeek, sessions: sessions.map(({ formalSections, ...rest }) => rest) },
    muscleFeedback: buildFeedback(current ? { sections: current.formalSections } : null, latestMuscles)
  }
}
function findExerciseAt(plan, location) {
  if (!plan || !location || !['weekIndex', 'sessionIndex', 'sectionIndex', 'exerciseIndex']
    .every(key => Number.isInteger(location[key]) && location[key] >= 0)) return null
  const week = plan.weeklySchedule && plan.weeklySchedule[location.weekIndex]
  const session = week && week.sessions[location.sessionIndex]
  const section = session && session.sections[location.sectionIndex]
  return section && section.exercises[location.exerciseIndex] || null
}
function replaceExerciseAt(plan, location, replacement) {
  const nextPlan = JSON.parse(JSON.stringify(plan))
  nextPlan.weeklySchedule[location.weekIndex].sessions[location.sessionIndex]
    .sections[location.sectionIndex].exercises.splice(location.exerciseIndex, 1, replacement)
  const session = nextPlan.weeklySchedule[location.weekIndex].sessions[location.sessionIndex]
  if (session.minimumVersion) {
    const main = session.sections.find(section => section.type === 'main')
    session.minimumVersion = require('../../skills/lzheng-fitness/engine/coaching').minimumVersion(main.exercises)
  }
  return nextPlan
}
module.exports = { buildPlanView, formatExercise, replaceExerciseAt, findExerciseAt }
