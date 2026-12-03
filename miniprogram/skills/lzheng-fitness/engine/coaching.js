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
function exerciseGuidance(exercise, rpe, options = {}) {
  const unilateral = UNILATERAL.has(exercise.id)
  const requestedRest = Number(options && options.restSeconds)
  const restSeconds = Number.isFinite(requestedRest) && requestedRest > 0
    ? Math.round(requestedRest)
    : (ISOLATION.has(exercise.movementPattern) ? 90 : 120)
  return {
    restSeconds,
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
const COACHING_CUES = Object.freeze({
  chest_press_machine: '肩背贴稳靠垫，推起时呼气，回程放慢；不必把肘关节顶死。',
  incline_chest_press_machine: '保持背部贴靠，推起时呼气，回程控制在舒适范围。',
  incline_push_up: '身体保持一条直线，胸部靠近支撑面；动作变形就提高支撑面。',
  seated_row_machine: '先稳定躯干，再将肘部向后带；回程控制，不耸肩借力。',
  chest_supported_row_machine: '胸部贴垫，肩膀远离耳朵，拉到舒适位置后慢慢回程。',
  low_cable_row: '躯干保持稳定，肘部沿身体两侧后拉，避免后仰借力。',
  lat_pulldown_machine: '先让肩胛下沉，再把手柄拉向上胸；避免大幅后仰。',
  assisted_pull_up: '先稳定肩胛再拉起，保持可控回程；助力选择应能维持动作质量。',
  single_arm_cable_pulldown: '身体保持稳定，肘部向髋部方向下拉，左右使用相同控制节奏。',
  leg_press_machine: '脚掌踩稳，膝盖方向跟随脚尖；只做到骨盆不卷起的舒适幅度。',
  hack_squat_machine: '背部贴靠，膝盖跟随脚尖方向；用能控制的幅度，不追求疼痛或极限深度。',
  goblet_squat: '脚掌三点踩稳，膝盖跟随脚尖方向；下蹲深度以躯干稳定为准。',
  leg_curl_machine: '骨盆贴稳垫面，屈膝后慢慢还原，不用惯性甩动。',
  cable_leg_curl: '扶稳支撑，骨盆朝前，屈膝后缓慢还原并保持平衡。',
  stability_ball_leg_curl: '臀部轻抬且躯干稳定，脚跟拉近身体后慢慢伸直。',
  shoulder_press_machine: '背部贴靠，推举时不耸肩硬顶；出现夹痛立即停止。',
  landmine_press: '躯干保持稳定，斜向上推至舒适位置，不用腰部后仰借力。',
  single_arm_cable_press: '站姿稳定，推程中控制躯干旋转，左右两侧保持相同节奏。',
  cable_face_pull: '轻重量控制，绳索拉向脸部两侧，避免腰部后仰和手腕折叠。',
  resistance_band_row: '弹力带固定牢靠，躯干保持稳定，肘部向后拉并慢慢还原。',
  resistance_band_pullover: '只使用牢固固定点，先以轻阻力检查稳定；手臂向下拉至舒适位置，缓慢回程。',
  resistance_band_chest_press: '弹力带固定在身后且确认牢靠，站姿稳定，向前推至舒适位置后慢慢回程。',
  resistance_band_overhead_press: '弹力带踩稳后向上推，避免腰部后仰；肩部不适时改为较低角度。',
  resistance_band_deadlift: '踩稳弹力带，髋部向后折叠再站起，背部保持自然，不用腰部猛拉。',
  resistance_band_hip_thrust: '弹力带位置稳固，顶端收紧臀部但不塌腰，控制回程。',
  resistance_band_biceps_curl: '弹力带踩稳，肘部靠近身体，缓慢弯举和还原。',
  resistance_band_triceps_extension: '固定点和弹力带先检查牢靠，肘部稳定地伸直和回程。',
  resistance_band_squat: '弹力带固定稳妥，脚掌踩稳、膝盖大致跟随脚尖，按可控幅度下蹲。',
  dumbbell_row: '一手扶稳支撑，背部保持自然，哑铃朝髋部方向拉，左右两侧控制一致。',
  dumbbell_pullover: '轻重量仰卧完成，肋骨保持稳定，手臂只移动到肩部舒适范围，不要过度后伸。',
  dumbbell_shoulder_press: '坐稳并保持肋骨不过度外翻，哑铃推至舒适高度，不耸肩硬顶。',
  dumbbell_romanian_deadlift: '哑铃贴近大腿，髋部向后折叠；背部保持自然，到腿后侧有张力即回程。',
  dumbbell_hip_thrust: '上背靠稳，顶端收紧臀部但不塌腰，控制下放。',
  dumbbell_biceps_curl: '上臂靠近身体，缓慢弯举和还原，不用躯干摆动借力。',
  dumbbell_triceps_extension: '选择轻重量，肘部保持舒适位置并缓慢伸屈；出现不适时停止。',
  dumbbell_reverse_fly: '轻重量俯身打开手臂，肩膀远离耳朵，避免借力甩动。',
  bodyweight_split_squat: '靠近稳固支撑物，先用小幅度练习；前脚踩稳，膝盖大致跟随脚尖。',
  single_leg_glute_bridge: '骨盆保持平稳，缓慢抬起臀部；先从双腿臀桥开始也可以。',
  pike_push_up: '只在肩部舒适且能稳定控制时练习；幅度从小开始，不憋气。',
  prone_y_raise: '俯卧轻轻抬臂成 Y 字，不耸肩、不追求抬高；以无痛控制为准。',
  prone_w_raise: '俯卧屈肘成 W 字，轻轻收肩胛；颈部放松，不追求抬高。',
  prone_t_raise: '俯卧向两侧轻抬手臂，动作小而稳，不耸肩或憋气。',
  close_grip_push_up: '双手略窄于肩，在高支撑面完成；肘部沿舒适轨迹弯曲，变形就提高支撑面。',
  single_leg_balance: '站在稳固支撑物旁，轻扶保持平衡，左右都做且不追求摇晃挑战。',
  calf_raise: '扶稳后缓慢踮起和下降，脚踝保持正向；不要借弹跳完成。',
  band_external_rotation: '弹力带轻阻力，肘部靠近身体，缓慢向外旋转，不扭动躯干。',
  reverse_pec_deck: '胸部贴靠，手臂打开至舒适幅度，避免甩动和耸肩。',
  cable_external_rotation: '肘部靠近身体，使用轻阻力缓慢旋转，避免躯干代偿。',
  hip_thrust_machine: '顶端收紧臀部但不塌腰，回程保持控制。',
  cable_pull_through: '髋部向后折叠再站起，脊柱保持自然稳定，不用腰部过度后仰。',
  barbell_bench_press: '双脚踩稳、肩背有支撑；下降到舒适深度，始终保持杠铃可控，使用保护架或同伴保护。',
  incline_dumbbell_press: '凳面保持轻度上斜，双脚踩稳；哑铃沿舒适轨迹下降，不强求触肩。',
  assisted_dip: '使用足够助力，肩部保持舒适；只下降到无痛且能稳定控制的位置。',
  lying_triceps_extension: '选择轻重量，肘部保持稳定；若肘或肩不适，改做绳索下压或跳过。',
  cable_y_raise: '用轻重量沿肩胛平面抬起，避免耸肩和借力。',
  neutral_grip_lat_pulldown: '躯干保持稳定，先下沉肩胛，再把手柄拉向上胸。',
  single_arm_cable_row: '单侧拉动时避免躯干旋转，肩胛和肘部平顺后拉。',
  wide_elbow_seated_row: '轻重量开肘划船，肩部不耸起；出现夹痛时缩小幅度或停止。',
  cable_biceps_curl: '上臂尽量稳定，缓慢弯举和还原，不用身体后仰借力。',
  single_leg_deadlift: '先徒手或轻哑铃练平衡，髋部向后折叠，骨盆保持朝前。',
  bulgarian_split_squat: '初次可扶稳支撑并徒手完成；前脚踩稳，按舒适幅度下蹲。',
  front_squat: '先用空杆或轻重量练习；保持躯干稳定、膝盖跟随脚尖，必要时请教练确认技术。',
  romanian_deadlift: '从站立开始髋部后移，脊柱保持自然；到腿后侧有张力即回程，不追求触地。',
  back_extension: '髋部支点稳定，抬起至身体成一直线即可，不要过度挺腰。',
  cable_triceps_pushdown: '上臂靠近身体，肘部伸直但不锁死，控制回程。',
  calf_stretch: '脚跟轻放地面，感到小腿轻微牵拉即可，不要压到疼痛。'
})
function getCoachingCue(exerciseId) {
  return COACHING_CUES[exerciseId] || '保持呼吸顺畅并控制动作全程；若出现疼痛或麻木，立即停止。'
}
module.exports = { ISOLATION, UNILATERAL, checkSafety, exerciseGuidance, estimatedSeconds, fitSession, minimumVersion, recoveryGuide, getCoachingCue }
