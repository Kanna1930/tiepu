// Independently adapted from Healthy Fitness Coach programming/exercise-coaching/
// review-adjustment references (MIT notice: ../LICENSE-healthy-fitness-coach.txt).
const ISOLATION = new Set(['elbow_flexion', 'elbow_extension', 'shoulder_abduction', 'external_rotation', 'knee_flexion', 'scapular_control'])
const UNILATERAL = new Set(['single_arm_cable_pulldown', 'single_arm_machine_row', 'single_arm_cable_row', 'single_arm_cable_press', 'single_leg_deadlift', 'bulgarian_split_squat', 'bodyweight_split_squat', 'single_leg_glute_bridge', 'dumbbell_row'])

function checkSafety(profile) {
  const flags = [profile.redFlags, profile.red_flags, profile.safety && profile.safety.redFlags, profile.safety && profile.safety.red_flags]
    .flat().filter(value => value !== undefined && value !== null && value !== false && value !== '' && value !== 0)
  const age = profile.age === undefined ? null : Number(profile.age)
  if (flags.length || profile.acuteInjury || profile.recentSurgery || profile.medicalRestriction || profile.pregnant || profile.postpartum || (age !== null && (!Number.isFinite(age) || age < 18 || age > 55))) {
    const error = new Error('当前情况不适合直接套用普通成人课表，请先获得了解你情况的专业评估。')
    error.code = 'TRAINING_SAFETY_REVIEW_REQUIRED'
    throw error
  }
}
function exerciseGuidance(exercise, rpe) {
  const unilateral = UNILATERAL.has(exercise.id)
  return {
    restSeconds: ISOLATION.has(exercise.movementPattern) ? 90 : 120,
    progressionNote: ['bodyweight', 'resistance_band', 'assisted_machine'].includes(exercise.equipment) ? '先在目标余力内增加次数；全部正式组达到上限、动作稳定且恢复良好时，再小幅增加阻力、调整难度或减少助力。每次只改一个变量，不追求力竭。' : '先在目标余力内增加次数；全部正式组达到区间上限、动作稳定且恢复良好时，再小幅加重。加重后回到区间下部，每次只改一个变量。',
    effortNote: `每组保留约 ${Math.max(2, Math.round(10 - rpe))} 次余力；动作变形或呼吸无法恢复时减重或延长休息，不追求力竭。`,
    sideNote: unilateral ? '次数按每侧计算；左右分别完成，两侧合计计为一组。' : '',
    loadNote: '首次负荷只是粗略起步参考，不能由体重确定真实力量；先用轻重量热身验证，以动作质量和余力校准。'
  }
}
function estimatedSeconds(exercise) {
  const prescription = exercise.prescription
  const counts = String(prescription.reps || '').match(/\d+/g) || [8]
  const reps = Math.max(...counts.map(Number))
  const work = prescription.durationSeconds || reps * 3 * (UNILATERAL.has(exercise.id) ? 2 : 1)
  return prescription.sets * work + Math.max(0, prescription.sets - 1) * prescription.restSeconds + 45
}
function fitSession(exercises, availableMinutes) {
  const budget = availableMinutes * 60
  const estimate = () => exercises.reduce((sum, exercise) => sum + estimatedSeconds(exercise), 0)
  // Reduce work, not recovery time. Keep the first two priority movements.
  while (estimate() > budget) {
    let candidate = -1
    for (let index = exercises.length - 1; index >= 0; index--) {
      if (exercises[index].prescription.sets > 1 && (candidate < 0 || exercises[index].prescription.sets > exercises[candidate].prescription.sets)) candidate = index
    }
    if (candidate >= 0) exercises[candidate].prescription.sets--
    else if (exercises.length > 2) exercises.pop()
    else break
  }
  return { estimatedMainMinutes: Math.ceil(estimate() / 60), workSets: exercises.reduce((sum, exercise) => sum + exercise.prescription.sets, 0), estimateOnly: true }
}
function minimumVersion(exercises) {
  return {
    exerciseIds: exercises.slice(0, 2).map(exercise => exercise.id),
    setsPerExercise: 1,
    note: `时间或精力不足时，热身后只做${exercises.slice(0, 2).map(exercise => exercise.name).join('、')}，各 1 组，保留余力；不补偿漏训。有疼痛、急性外伤或红旗症状时停止，不能改做最低任务。`
  }
}
function recoveryGuide(goal) {
  return {
    scope: '所引入的健康训练流程面向 18–55 岁普通成人，不用于专项康复、妊娠产后或重大疾病处方。未填写健康信息不代表已通过医学筛查；有医生的活动限制时不要直接套用。',
    warmup: '先轻松活动，再做当天关键动作的轻负荷准备组；热身不练到疲劳，准备组不计入正式组打卡。',
    cardio: goal === 'fat_loss' ? '可在非训练日从 10–20 分钟可交谈强度的步行或骑行开始，按耐受逐步增加；不靠惩罚性有氧补偿饮食。' : '在非训练日安排舒适的步行、骑行等活动；从能坚持的时长开始，逐步建立心肺活动习惯。',
    review: '每周核对实际完成的训练日与组数、同负荷下的次数和主观余力、睡眠及不适。没有真实重量或次数记录时，不能仅凭打卡断言力量提升或需要加重。',
    regression: '恢复差时优先减少组数或降低强度其中一项；中断后保守恢复，不补做漏训。持续恶化、麻木或异常气短应停止并寻求评估。'
  }
}
module.exports = { checkSafety, exerciseGuidance, estimatedSeconds, fitSession, minimumVersion, recoveryGuide }
