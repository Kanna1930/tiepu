const { SPLIT_LESSONS } = require('../skills/lzheng-fitness/rules/training-references')
const { getExerciseById } = require('../skills/lzheng-fitness/rules/exercise-taxonomy')
const library = require('./exercise-library')
const coaching = require('../skills/lzheng-fitness/engine/coaching')
// Fixed IDs, checked against the purchased atlas and local image contact sheet.
// Variants are explicitly labelled, never passed off as the source movement.
const MEDIA = {
  barbell_bench_press: { id: 'ax_0025' }, incline_dumbbell_press: { id: 'ax_0314' }, assisted_dip: { id: 'ax_0009' },
  lying_overhead_triceps_extension: { id: 'ax_0351', variant: true, note: '原课表为仰卧过顶臂屈伸，本节用仰卧哑铃臂屈伸示范；肩屈角度不完全相同。', teaching: '仰卧靠稳，轻哑铃缓慢向头侧下放并伸肘还原，上臂保持稳定；肩肘不适时停止，不强求过顶幅度。' },
  cable_y_raise: { id: 'ax_3541', variant: true, note: '原课表为绳索 Y 字侧平举，本节改用哑铃上斜 Y 字平举作为可选变式，不混用器械名称。', teaching: '胸部靠稳上斜凳，使用轻哑铃沿斜上方抬臂成 Y 字，再缓慢还原；避免耸肩、甩动或强求抬高。' },
  single_arm_cable_pulldown: { id: 'ax_3563' }, neutral_grip_lat_pulldown: { id: 'ax_0818' },
  single_arm_machine_row: { id: 'ax_1313' }, wide_elbow_seated_row: { id: 'ax_0218' },
  shoulder_flexion_cable_curl: { id: 'ax_1636', variant: true, note: '原课表为肩屈位绳索弯举，本节用高位双臂绳索弯举示范；抬臂方向不同，不能视为相同变式。', teaching: '高位绳索双臂弯举时固定上臂，肘部在舒适范围内缓慢屈伸；不扭动躯干或用肩部摆动拉动握把。' },
  single_leg_deadlift: { id: 'ax_1757' }, bulgarian_split_squat: { id: 'ax_0410' },
  front_squat: { id: 'ax_0042' }, romanian_deadlift: { id: 'ax_0085' }, back_extension: { id: 'ax_0489' }
}
const DAYS = [
  { id: 'push', title: '推日', focus: '胸部、肩部与肱三头肌', ids: ['barbell_bench_press', 'incline_dumbbell_press', 'assisted_dip', 'lying_overhead_triceps_extension', 'cable_y_raise'] },
  { id: 'pull', title: '拉日', focus: '背部、肩后侧与肱二头肌', ids: ['single_arm_cable_pulldown', 'neutral_grip_lat_pulldown', 'single_arm_machine_row', 'wide_elbow_seated_row', 'shoulder_flexion_cable_curl'] },
  { id: 'legs', title: '腿日', focus: '单腿稳定、蹲类与髋铰链', ids: ['single_leg_deadlift', 'bulgarian_split_squat', 'front_squat', 'romanian_deadlift', 'back_extension'] }
]
function lessons(dayId) {
  const day = DAYS.find(item => item.id === dayId)
  return day ? day.ids.map((id, index) => {
    const exercise = getExerciseById(id)
    const media = MEDIA[id], item = media && library.find(media.id)
    return { id, number: index + 1, title: exercise.name, teaching: media && media.teaching || SPLIT_LESSONS[id],
      mediaId: item ? item.id : '', mediaTitle: item ? item.name : '', mediaVariant: !!(media && media.variant), mediaNote: media && media.note || '' }
  }) : []
}
function days() { return DAYS.map(day => ({ id: day.id, title: day.title, focus: day.focus, count: day.ids.length })) }
// Separate template identity: never save this over CURRENT_USER_PLAN or profile snapshots.
// Bump this version if the exercise order or prescriptions change after shipping.
function trainingPlan() {
  return { planId: 'tanchengyi-course-training-v1', weeklySchedule: [{ week: 1, sessions: DAYS.map(day => ({
    id: day.id, name: day.title, sections: [{ type: 'main', exercises: lessons(day.id).map(lesson => {
      const source = getExerciseById(lesson.id), guidance = coaching.exerciseGuidance(source, 6)
      return { id: lesson.mediaVariant ? lesson.id + '__' + lesson.mediaId : lesson.id,
        sourceLessonId: lesson.id, name: lesson.mediaVariant ? lesson.mediaTitle : lesson.title,
        targetMuscles: source.targetMuscles.slice(), phase: 'main',
        prescription: { ...source.prescription, restSeconds: guidance.restSeconds, rpe: 6 },
        guidance }
    }) }] })) }] }
}
module.exports = { days, lessons, trainingPlan }
