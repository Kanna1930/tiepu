const { assessProfile } = require('./assessment')
const { findSubstitutions } = require('./substitution')
const { recommendStartingLoad, roundToIncrement } = require('../calculators/one-rep-max')
const { getExerciseById } = require('../rules/exercise-taxonomy')
const { POSTURE_RULES, normalizePostureIssues } = require('../rules/posture-corrections')
const { SOURCES, splitLesson } = require('../rules/training-references')
const coaching = require('./coaching')
const planMedia = require('../rules/plan-media')

const WEEK_PROGRESSIONS = Object.freeze([
  { week: 1, label: '动作熟悉', setDelta: 0, loadMultiplier: 1, rpe: 6, note: '先熟悉器械调节与动作轨迹，每组保留约 4 次余力。' },
  { week: 2, label: '容量建立', setDelta: 1, loadMultiplier: 1, rpe: 6.5, note: '在动作稳定的前提下增加一组；若上一周完成质量不佳，维持原组数。' },
  { week: 3, label: '稳定进阶', setDelta: 1, loadMultiplier: 1, rpe: 7, note: '保持可控动作和目标次数；全部轻松完成后再小幅加重，不以力竭为目标。' },
  { week: 4, label: '减量巩固', setDelta: -1, loadMultiplier: 0.9, rpe: 6, note: '减少训练量并恢复；不追重量，留出充足睡眠与休息。' }
])

const DURATION_OPTIONS = Object.freeze([20, 30, 40, 45, 50, 60, 75, 90])
const TRAINING_MODES = Object.freeze({
  full_body: '全身均衡',
  push_pull_legs: '推拉腿分化'
})
const TRAINING_ENVIRONMENTS = Object.freeze({
  gym: '健身房器械',
  home_dumbbells_bands: '家用哑铃 + 弹力带',
  home_dumbbells: '仅家用哑铃',
  home_bands: '仅弹力带',
  home_bodyweight: '徒手训练'
})

const ENVIRONMENT_SUBSTITUTIONS = Object.freeze({
  home_dumbbells_bands: Object.freeze({
    leg_press_machine: 'goblet_squat', hack_squat_machine: 'goblet_squat',
    chest_press_machine: 'incline_dumbbell_press', incline_chest_press_machine: 'incline_dumbbell_press',
    seated_row_machine: 'resistance_band_row', chest_supported_row_machine: 'dumbbell_row',
    low_cable_row: 'resistance_band_row', single_arm_cable_row: 'dumbbell_row',
    lat_pulldown_machine: 'resistance_band_row', neutral_grip_lat_pulldown: 'resistance_band_row',
    single_arm_cable_pulldown: 'resistance_band_row', assisted_pull_up: 'resistance_band_row',
    leg_curl_machine: 'dumbbell_romanian_deadlift', cable_leg_curl: 'dumbbell_romanian_deadlift',
    shoulder_press_machine: 'dumbbell_shoulder_press', landmine_press: 'dumbbell_shoulder_press',
    cable_face_pull: 'band_pull_apart', reverse_pec_deck: 'band_pull_apart',
    cable_external_rotation: 'band_external_rotation', hip_thrust_machine: 'dumbbell_hip_thrust',
    cable_pull_through: 'dumbbell_romanian_deadlift', barbell_bench_press: 'incline_dumbbell_press',
    front_squat: 'goblet_squat', romanian_deadlift: 'dumbbell_romanian_deadlift',
    back_extension: 'dumbbell_romanian_deadlift', assisted_dip: 'incline_push_up',
    wide_elbow_seated_row: 'resistance_band_row', single_arm_cable_press: 'dumbbell_shoulder_press',
    cable_y_raise: 'dumbbell_reverse_fly', cable_biceps_curl: 'dumbbell_biceps_curl',
    cable_triceps_pushdown: 'dumbbell_triceps_extension'
  }),
  home_bodyweight: Object.freeze({
    leg_press_machine: 'bodyweight_split_squat', hack_squat_machine: 'bodyweight_split_squat',
    goblet_squat: 'bodyweight_split_squat', front_squat: 'bodyweight_split_squat',
    chest_press_machine: 'incline_push_up', incline_chest_press_machine: 'incline_push_up',
    incline_dumbbell_press: 'incline_push_up', barbell_bench_press: 'incline_push_up',
    seated_row_machine: 'prone_y_raise', chest_supported_row_machine: 'prone_y_raise',
    low_cable_row: 'prone_y_raise', single_arm_cable_row: 'prone_y_raise',
    lat_pulldown_machine: 'prone_y_raise', neutral_grip_lat_pulldown: 'prone_y_raise',
    single_arm_cable_pulldown: 'prone_y_raise', assisted_pull_up: 'prone_y_raise',
    leg_curl_machine: 'single_leg_glute_bridge', cable_leg_curl: 'single_leg_glute_bridge',
    shoulder_press_machine: 'pike_push_up', dumbbell_shoulder_press: 'pike_push_up', landmine_press: 'pike_push_up',
    cable_face_pull: 'prone_y_raise', reverse_pec_deck: 'prone_y_raise',
    wide_elbow_seated_row: 'prone_y_raise', single_arm_cable_press: 'incline_push_up', assisted_dip: 'incline_push_up',
    cable_external_rotation: 'prone_y_raise', band_external_rotation: 'wall_slide',
    dumbbell_row: 'prone_y_raise', resistance_band_row: 'prone_y_raise',
    hip_thrust_machine: 'single_leg_glute_bridge', dumbbell_hip_thrust: 'single_leg_glute_bridge',
    cable_pull_through: 'single_leg_glute_bridge', dumbbell_romanian_deadlift: 'single_leg_glute_bridge',
    romanian_deadlift: 'single_leg_glute_bridge', back_extension: 'single_leg_glute_bridge',
    single_leg_deadlift: 'bodyweight_split_squat', bulgarian_split_squat: 'bodyweight_split_squat',
    lying_triceps_extension: 'incline_push_up', cable_biceps_curl: 'prone_y_raise',
    cable_y_raise: 'wall_slide', cable_triceps_pushdown: 'incline_push_up',
    band_pull_apart: 'wall_slide', dumbbell_biceps_curl: 'prone_y_raise',
    dumbbell_reverse_fly: 'prone_y_raise', dumbbell_triceps_extension: 'incline_push_up'
  })
})
const BODYWEIGHT_PPL_ADDITIONS = Object.freeze({
  PUSH: Object.freeze(['close_grip_push_up']),
  PULL: Object.freeze(['prone_w_raise', 'prone_t_raise']),
  LEGS: Object.freeze(['bodyweight_squat', 'calf_raise'])
})

const SESSION_TEMPLATES = Object.freeze([
  {
    code: 'A',
    name: '全身基础 A',
    focus: '下肢推、胸部推、水平拉与腿后侧',
    activation: ['bodyweight_squat', 'wall_slide', 'band_pull_apart'],
    main: ['leg_press_machine', 'chest_press_machine', 'seated_row_machine', 'leg_curl_machine', 'cable_face_pull', 'hip_thrust_machine'],
    stretch: ['doorway_chest_stretch', 'hamstring_stretch', 'child_pose_lat_stretch']
  },
  {
    code: 'B',
    name: '全身基础 B',
    focus: '蹲、垂直拉、推肩与髋伸展',
    activation: ['dead_bug', 'glute_bridge', 'wall_slide'],
    main: ['hack_squat_machine', 'lat_pulldown_machine', 'shoulder_press_machine', 'hip_thrust_machine', 'cable_external_rotation', 'cable_pull_through'],
    stretch: ['half_kneeling_hip_flexor_stretch', 'child_pose_lat_stretch', 'doorway_chest_stretch']
  },
  {
    code: 'C',
    name: '全身基础 C',
    focus: '腿部、上斜推、划船与肩后侧控制',
    activation: ['bodyweight_squat', 'band_pull_apart', 'dead_bug'],
    main: ['leg_press_machine', 'incline_chest_press_machine', 'chest_supported_row_machine', 'leg_curl_machine', 'reverse_pec_deck', 'cable_pull_through'],
    stretch: ['doorway_chest_stretch', 'hamstring_stretch', 'half_kneeling_hip_flexor_stretch']
  },
  {
    code: 'D',
    name: '全身基础 D',
    focus: '自重/哑铃蹲、垂直拉、推胸与臀部',
    activation: ['glute_bridge', 'wall_slide', 'dead_bug'],
    main: ['goblet_squat', 'assisted_pull_up', 'chest_press_machine', 'hip_thrust_machine', 'cable_face_pull', 'leg_curl_machine'],
    stretch: ['child_pose_lat_stretch', 'doorway_chest_stretch', 'half_kneeling_hip_flexor_stretch']
  }
])

// 独立整理的三日推、拉、腿安排：动作均从本项目自己的动作库选取。
const PUSH_PULL_LEGS_TEMPLATES = Object.freeze([
  {
    code: 'PUSH', name: '推 · 胸肩', focus: '胸部与肩部推举，保持肩胛稳定',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['chest_press_machine', 'incline_chest_press_machine', 'shoulder_press_machine', 'landmine_press', 'incline_push_up'],
    stretch: ['doorway_chest_stretch', 'child_pose_lat_stretch']
  },
  {
    code: 'PULL', name: '拉 · 背部', focus: '垂直拉、水平拉与肩后侧控制',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['lat_pulldown_machine', 'seated_row_machine', 'chest_supported_row_machine', 'cable_face_pull', 'reverse_pec_deck'],
    stretch: ['child_pose_lat_stretch', 'doorway_chest_stretch']
  },
  {
    code: 'LEGS', name: '腿 · 下肢', focus: '膝主导、髋伸展与腿后侧训练',
    activation: ['bodyweight_squat', 'glute_bridge', 'dead_bug'],
    main: ['leg_press_machine', 'goblet_squat', 'leg_curl_machine', 'hip_thrust_machine', 'cable_pull_through'],
    stretch: ['hamstring_stretch', 'half_kneeling_hip_flexor_stretch']
  }
])

// Intermediate users can select the source-aligned exercise variations from the authorized reference.
const PUSH_PULL_LEGS_INTERMEDIATE_TEMPLATES = Object.freeze([
  {
    code: 'PUSH', name: '推 · 胸肩三头', focus: '卧推、上斜推、胸肩辅助与三头训练',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['barbell_bench_press', 'incline_dumbbell_press', 'assisted_dip', 'lying_overhead_triceps_extension', 'cable_y_raise'],
    stretch: ['doorway_chest_stretch', 'child_pose_lat_stretch']
  },
  {
    code: 'PULL', name: '拉 · 背部二头', focus: '单侧下拉、对握下拉、划船与二头训练',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['single_arm_cable_pulldown', 'neutral_grip_lat_pulldown', 'single_arm_machine_row', 'wide_elbow_seated_row', 'shoulder_flexion_cable_curl'],
    stretch: ['child_pose_lat_stretch', 'doorway_chest_stretch']
  },
  {
    code: 'LEGS', name: '腿 · 臀腿后侧', focus: '单腿稳定、蹲类与髋铰链训练',
    activation: ['bodyweight_squat', 'glute_bridge', 'dead_bug'],
    main: ['single_leg_deadlift', 'bulgarian_split_squat', 'front_squat', 'romanian_deadlift', 'back_extension'],
    stretch: ['hamstring_stretch', 'half_kneeling_hip_flexor_stretch']
  }
])

const DURATION_LIMITS = Object.freeze({
  20: { activation: 1, main: 2, stretch: 1, mainSets: 2, restSeconds: 45 },
  30: { activation: 2, main: 3, stretch: 1, mainSets: 2, restSeconds: 60 },
  40: { activation: 2, main: 4, stretch: 1, mainSets: 3, restSeconds: 60 },
  45: { activation: 2, main: 4, stretch: 2, mainSets: 3, restSeconds: 75 },
  50: { activation: 2, main: 4, stretch: 2, mainSets: 3, restSeconds: 75 },
  60: { activation: 3, main: 5, stretch: 3, mainSets: 4, restSeconds: 90 },
  75: { activation: 3, main: 5, stretch: 3, mainSets: 4, restSeconds: 90 },
  90: { activation: 3, main: 6, stretch: 3, mainSets: 4, restSeconds: 120 }
})

const PPL_REP_RANGES = Object.freeze({
  barbell_bench_press: ['10-12', '8-10', '8-10', '10-12'],
  incline_dumbbell_press: ['10-12', '10-12', '10-12', '10-12'],
  assisted_dip: ['8-10', '8-10', '8-10', '8-10'],
  lying_triceps_extension: ['12-15', '10-12', '10-12', '12-15'],
  cable_y_raise: ['12-15', '12-15', '12-15', '12-15'],
  single_arm_cable_pulldown: ['12-15', '10-12', '8-10', '10-12'],
  neutral_grip_lat_pulldown: ['10-12', '8-12', '8-10', '10-12'],
  single_arm_cable_row: ['10-12', '10-12', '8-10', '10-12'],
  wide_elbow_seated_row: ['12-15', '12-15', '10-12', '12-15'],
  cable_biceps_curl: ['12', '10-12', '10-12', '12'],
  single_leg_deadlift: ['8-10', '8-10', '8-10', '8-10'],
  bulgarian_split_squat: ['8-10', '8-10', '8-10', '8-10'],
  front_squat: ['10-12', '8-10', '8-10', '10-12'],
  romanian_deadlift: ['10-12', '8-10', '8-10', '10-12'],
  back_extension: ['10-12', '10-12', '10-12', '10-12']
})

function normalizeDuration(value) {
  const duration = Number(value) || 45
  return DURATION_OPTIONS.reduce((closest, option) => (
    Math.abs(option - duration) < Math.abs(closest - duration) ? option : closest
  ), 45)
}

function normalizeTrainingMode(value) {
  return Object.prototype.hasOwnProperty.call(TRAINING_MODES, value) ? value : 'full_body'
}

function normalizeDaysPerWeek(value) {
  const days = Math.round(Number(value) || 3)
  return Math.max(2, Math.min(days, 4))
}

function uniqueWithPriority(preferred, fallback) {
  return Array.from(new Set([...(preferred || []), ...(fallback || [])]))
}

function getPosturePriorities(postureIssues, key) {
  return postureIssues.flatMap((issue) => {
    const rule = POSTURE_RULES[issue]
    return rule ? rule[key] || [] : []
  })
}

function adaptExerciseIds(ids, trainingEnvironment) {
  const baseEnvironment = ['home_dumbbells', 'home_bands'].includes(trainingEnvironment)
    ? 'home_dumbbells_bands'
    : trainingEnvironment
  const substitutions = Object.assign({}, ENVIRONMENT_SUBSTITUTIONS[baseEnvironment] || {})
  if (trainingEnvironment !== 'gym') {
    Object.assign(substitutions, {
      single_arm_machine_row: 'dumbbell_row',
      lying_overhead_triceps_extension: 'dumbbell_triceps_extension',
      shoulder_flexion_cable_curl: 'dumbbell_biceps_curl'
    })
  }
  if (trainingEnvironment === 'home_dumbbells') {
    Object.assign(substitutions, {
      resistance_band_row: 'dumbbell_row',
      lat_pulldown_machine: 'dumbbell_pullover',
      neutral_grip_lat_pulldown: 'dumbbell_pullover',
      single_arm_cable_pulldown: 'dumbbell_pullover',
      assisted_pull_up: 'dumbbell_pullover',
      wide_elbow_seated_row: 'dumbbell_reverse_fly',
      band_pull_apart: 'dumbbell_reverse_fly',
      band_external_rotation: 'dumbbell_reverse_fly'
    })
  }
  if (trainingEnvironment === 'home_bands') {
    Object.assign(substitutions, {
      incline_dumbbell_press: 'resistance_band_chest_press',
      dumbbell_shoulder_press: 'resistance_band_overhead_press',
      dumbbell_romanian_deadlift: 'resistance_band_deadlift',
      dumbbell_hip_thrust: 'resistance_band_hip_thrust',
      dumbbell_row: 'resistance_band_row',
      dumbbell_biceps_curl: 'resistance_band_biceps_curl',
      dumbbell_triceps_extension: 'resistance_band_triceps_extension',
      lying_triceps_extension: 'resistance_band_triceps_extension',
      dumbbell_reverse_fly: 'band_pull_apart',
      goblet_squat: 'resistance_band_squat',
      single_leg_deadlift: 'resistance_band_deadlift',
      bulgarian_split_squat: 'bodyweight_split_squat',
      lat_pulldown_machine: 'resistance_band_pullover',
      neutral_grip_lat_pulldown: 'resistance_band_pullover',
      single_arm_cable_pulldown: 'resistance_band_pullover',
      assisted_pull_up: 'resistance_band_pullover',
      wide_elbow_seated_row: 'band_pull_apart'
    })
  }
  return ids.map((id) => {
    const replacement = substitutions[id] || id
    return substitutions[replacement] || replacement
  })
}

function adjustTemplate(template, postureIssues, limits, trainingMode, trainingEnvironment) {
  const activation = uniqueWithPriority(
    adaptExerciseIds(getPosturePriorities(postureIssues, 'activationExerciseIds'), trainingEnvironment),
    adaptExerciseIds(template.activation, trainingEnvironment)
  ).slice(0, limits.activation)
  const stretch = uniqueWithPriority(
    getPosturePriorities(postureIssues, 'stretchExerciseIds'),
    template.stretch
  ).slice(0, limits.stretch)

  let templateMain = adaptExerciseIds(template.main, trainingEnvironment)
  if (trainingEnvironment === 'home_bodyweight' && trainingMode === 'push_pull_legs') {
    templateMain = templateMain.concat(BODYWEIGHT_PPL_ADDITIONS[template.code] || [])
  }
  let main = uniqueWithPriority([], templateMain)
  if (trainingMode === 'full_body') {
    const postureMain = adaptExerciseIds(getPosturePriorities(postureIssues, 'preferredMainExerciseIds'), trainingEnvironment)
    main = uniqueWithPriority(postureMain, main)
  }

  return {
    activation,
    main: main.slice(0, limits.main),
    stretch
  }
}

function createExercise(exerciseId, phase, context) {
  const original = getExerciseById(exerciseId)
  if (!original) throw new RangeError(`课表引用了未知动作：${exerciseId}`)
  const preferred = getExerciseById(planMedia.preferredId(exerciseId))
  const exercise = preferred && preferred.phase === original.phase && preferred.equipment === original.equipment &&
    preferred.movementPattern === original.movementPattern && original.targetMuscles.every(muscle => preferred.targetMuscles.includes(muscle)) &&
    original.postureBenefits.every(issue => preferred.postureBenefits.includes(issue)) ? preferred : original

  const baseSets = exercise.prescription.sets || 1
  const maxMainSets = context.fitnessLevel === 'beginner'
    ? Math.min(context.limits.mainSets, 3)
    : context.limits.mainSets
  const sets = phase === 'main'
    ? Math.max(2, Math.min(maxMainSets, baseSets + context.progression.setDelta))
    : baseSets
  const isPush = ['horizontal_push', 'vertical_push'].includes(exercise.movementPattern)
  const rpe = isPush && context.postureIssues.includes('hunchback')
    ? Math.min(context.progression.rpe, POSTURE_RULES.hunchback.maxPushRpe)
    : context.progression.rpe
  const guidance = phase === 'main' ? coaching.exerciseGuidance(exercise, rpe) : null
  const prescription = {
    ...exercise.prescription,
    sets,
    restSeconds: guidance ? guidance.restSeconds : 30
  }

  const weekRepRanges = PPL_REP_RANGES[exercise.id]
  if (context.trainingMode === 'push_pull_legs' && weekRepRanges) {
    prescription.reps = weekRepRanges[context.progression.week - 1]
  }

  if (phase === 'main') {
    prescription.rpe = rpe
    if (!['bodyweight', 'resistance_band', 'assisted_machine'].includes(exercise.equipment)) {
      const startingLoad = recommendStartingLoad({
        bodyWeightKg: context.bodyWeightKg,
        fitnessLevel: context.fitnessLevel,
        exerciseId: exercise.id,
        movementPattern: exercise.movementPattern
      })
      prescription.startingLoad = {
        ...startingLoad,
        recommendedKg: roundToIncrement(
          Math.max(startingLoad.incrementKg, startingLoad.recommendedKg * context.progression.loadMultiplier),
          startingLoad.incrementKg
        )
      }
    }
  }

  return {
    id: exercise.id,
    name: exercise.name,
    phase,
    targetMuscles: exercise.targetMuscles.slice(),
    movementPattern: exercise.movementPattern,
    equipment: exercise.equipment,
    postureBenefits: exercise.postureBenefits.slice(),
    coachingCue: getCoachingCue(exercise.id),
    ...(exercise.id !== original.id ? { mediaSelection: { originalId: original.id, originalName: original.name, reason: '采用已核对、有教学素材的同器材动作；并非原变式完全等同。' } } : {}),
    sourceLesson: exercise.id !== original.id && context.trainingMode === 'push_pull_legs'
      ? '原课表为“' + original.name + '”，本计划采用有素材的“' + exercise.name + '”；不是同一变式，按当前动作要点练习。'
      : splitLesson(exercise.id, context.trainingMode),
    guidance,
    prescription,
    alternatives: phase === 'main'
      ? findSubstitutions(exercise, {
        postureIssues: context.postureIssues,
        trainingEnvironment: context.trainingEnvironment,
        preferMedia: true,
        limit: 10
      }).slice(0, 2)
      : []
  }
}

function getCoachingCue(exerciseId) {
  const cues = {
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
  }
  return cues[exerciseId] || '保持呼吸顺畅并控制动作全程；若出现疼痛或麻木，立即停止。'
}

function createSection(type, title, ids, context) {
  return {
    type,
    title,
    exercises: ids.map((id) => createExercise(id, type, context))
  }
}

function createSession(template, day, context) {
  const adjusted = adjustTemplate(template, context.postureIssues, context.limits, context.trainingMode, context.trainingEnvironment)
  const warmupMinutes = Math.max(5, Math.round(context.durationMinutes * 0.15)) + (context.dailyActivity === 'mostly_sitting' ? 2 : 0)
  const cooldownMinutes = Math.max(3, Math.round(context.durationMinutes * 0.12))
  const mainMinutes = context.durationMinutes - warmupMinutes - cooldownMinutes
  const sections = [
    createSection('activation', '激活', adjusted.activation, context),
    createSection('main', '主训', adjusted.main, context),
    createSection('stretch', '拉伸', adjusted.stretch, context)
  ]
  const timeBudget = coaching.fitSession(sections[1].exercises, mainMinutes)
  const minimumVersion = coaching.minimumVersion(sections[1].exercises)
  return {
    id: `w${context.progression.week}d${day}`,
    day,
    name: template.name,
    focus: template.focus,
    durationMinutes: context.durationMinutes,
    timeBreakdown: {
      warmupMinutes,
      mainMinutes,
      cooldownMinutes
    },
    coachingNote: '以动作稳定、呼吸顺畅为先；多数训练组保留约 2–4 次余力，不需要练到力竭。',
    recoveryNote: '训练日之间尽量安排至少 1 天休息；可根据疲劳、睡眠和疼痛情况延后训练。',
    timeBudget,
    minimumVersion,
    sections
  }
}

function generatePersonalizedPlan(profile = {}) {
  coaching.checkSafety(profile)
  const assessment = assessProfile(profile)
  const bodyWeightKg = Number(profile.weightKg ?? profile.weight)
  const fitnessLevel = profile.fitnessLevel ?? profile.fitness_level ?? 'beginner'
  const postureIssues = normalizePostureIssues(profile.postureIssues ?? profile.posture_issues)
  const primaryGoal = profile.primaryGoal ?? profile.primary_goal ?? 'general_fitness'
  const durationMinutes = normalizeDuration(profile.durationMinutes ?? profile.duration_minutes)
  const trainingMode = normalizeTrainingMode(profile.trainingMode ?? profile.training_mode)
  const requestedEnvironment = profile.trainingEnvironment ?? profile.training_environment
  const trainingEnvironment = Object.prototype.hasOwnProperty.call(TRAINING_ENVIRONMENTS, requestedEnvironment)
    ? requestedEnvironment
    : 'gym'
  const dailyActivity = ['mostly_sitting', 'mixed', 'active'].includes(profile.dailyActivity ?? profile.daily_activity)
    ? (profile.dailyActivity ?? profile.daily_activity)
    : 'mixed'
  const daysPerWeek = trainingMode === 'push_pull_legs' ? 3 : normalizeDaysPerWeek(profile.daysPerWeek ?? profile.days_per_week)
  const limits = DURATION_LIMITS[durationMinutes]
  const templates = trainingMode === 'push_pull_legs'
    ? (fitnessLevel === 'intermediate' ? PUSH_PULL_LEGS_INTERMEDIATE_TEMPLATES : PUSH_PULL_LEGS_TEMPLATES)
    : SESSION_TEMPLATES

  const weeklySchedule = WEEK_PROGRESSIONS.map((progression) => ({
    week: progression.week,
    focus: progression.label,
    progressionNote: progression.note,
    progression: {
      rpe: progression.rpe,
      loadMultiplier: progression.loadMultiplier,
      setDelta: progression.setDelta
    },
    sessions: Array.from({ length: daysPerWeek }, (_, index) => {
      const templateIndex = trainingMode === 'full_body' && daysPerWeek === 3
        ? (index + progression.week - 1) % 2 : index % templates.length
      const template = templates[templateIndex]
      return createSession(template, index + 1, {
        assessment,
        bodyWeightKg,
        durationMinutes,
        trainingMode,
        trainingEnvironment,
        dailyActivity,
        fitnessLevel,
        limits,
        postureIssues,
        progression
      })
    })
  }))

  const postureLabels = postureIssues.map((issue) => POSTURE_RULES[issue] && POSTURE_RULES[issue].label).filter(Boolean)
  const personalizationNotes = [
    `器材安排：${TRAINING_ENVIRONMENTS[trainingEnvironment]}。`,
    '所选时长是本次训练的上限；按动作质量和恢复安排，不为了用满时间追加疲劳组。',
    dailyActivity === 'mostly_sitting' ? '日常久坐较多：训练前先轻松活动几分钟，动作以舒适范围为准。' : '',
    postureLabels.length ? `你选择的关注项：${postureLabels.join('、')}；计划仅据此调整动作和提示，不作诊断。` : '未选择体态关注项，按均衡训练安排。',
    trainingEnvironment === 'home_bodyweight' ? '徒手训练的上肢拉力有限，背部训练采用低负荷肩胛控制动作；如有条件可添置弹力带。' : ''
  ].filter(Boolean)

  return {
    schemaVersion: '1.3',
    engine: 'lzheng-fitness-offline',
    offline: true,
    planName: `${primaryGoal === 'fat_loss' ? '减脂体能' : primaryGoal === 'posture_correction' ? '体态改善' : '全身基础'} 4 周计划`,
    trainingMode,
    trainingModeLabel: TRAINING_MODES[trainingMode],
    trainingEnvironment,
    trainingEnvironmentLabel: TRAINING_ENVIRONMENTS[trainingEnvironment],
    personalizationNotes,
    approachNote: '整合授权的谭成义知识库、凯圣王 × 谭成义三分化实操手册与健康健身教练训练规则。按器材、经验和时长适配，正式组保留余力，先增加次数再小幅加重；不套用原课表的力竭追加组或固定加重。目标强度为 RPE 6–7，周计划是上限参考，恢复不好时维持或降级。',
    sourceAttribution: '授权引用：Brave-Maker/tanchengyi-fitness、凯圣王 × 谭成义三分化；MIT 适配：健康健身教练训练规则。非原作者对本小程序的背书。',
    sourceUrl: 'https://github.com/Brave-Maker/tanchengyi-fitness',
    sources: SOURCES.map(source => ({ ...source })),
    trainingGuidance: coaching.recoveryGuide(primaryGoal),
    schedulingNote: trainingMode === 'push_pull_legs' ? '推、拉、腿每周各一次；与每周每个部位两次并不等同。想更频繁覆盖主要肌群，可选择全身均衡，不要求连续训练三天。' : (daysPerWeek === 3 ? '全身 A/B 交替安排，下一周交换顺序；训练日之间尽量安排恢复日。' : '保留你选择的全身均衡安排，不因引用外部课表而强制改变分化。'),
    durationWeeks: 4,
    daysPerWeek,
    sessionDurationMinutes: durationMinutes,
    profile: {
      heightCm: Number(profile.heightCm ?? profile.height),
      weightKg: bodyWeightKg,
      fitnessLevel,
      primaryGoal,
      trainingMode,
      postureIssues,
      trainingEnvironment,
      dailyActivity
    },
    assessment,
    weeklySchedule,
    safetyNote: '训练中出现锐痛、麻木、胸部不适、晕厥或异常气短时立即停止，并寻求专业评估。'
  }
}

module.exports = {
  DURATION_LIMITS,
  DURATION_OPTIONS,
  SESSION_TEMPLATES,
  PUSH_PULL_LEGS_TEMPLATES,
  PUSH_PULL_LEGS_INTERMEDIATE_TEMPLATES,
  TRAINING_MODES,
  WEEK_PROGRESSIONS,
  getCoachingCue,
  generatePersonalizedPlan
}
