const { assessProfile } = require('./assessment')
const { findSubstitutions } = require('./substitution')
const { recommendStartingLoad, roundToIncrement } = require('../calculators/one-rep-max')
const { getExerciseById } = require('../rules/exercise-taxonomy')
const { POSTURE_RULES, normalizePostureIssues } = require('../rules/posture-corrections')
const { SOURCES, splitLesson } = require('../rules/training-references')
const coaching = require('./coaching')
const { getCoachingCue, ISOLATION } = coaching
const planMedia = require('../rules/plan-media')

const WEEK_PROGRESSIONS = Object.freeze([
  { week: 1, label: '动作熟悉', setDelta: 0, loadMultiplier: 1, rpe: 6, note: '先熟悉器械调节与动作轨迹，每组保留约 4 次余力。' },
  { week: 2, label: '容量建立', setDelta: 1, loadMultiplier: 1, rpe: 6.5, note: '在动作稳定的前提下增加一组；若上一周完成质量不佳，维持原组数。' },
  { week: 3, label: '稳定进阶', setDelta: 1, loadMultiplier: 1, rpe: 7, note: '保持可控动作和目标次数；全部轻松完成后再小幅加重，不以力竭为目标。' },
  { week: 4, label: '减量巩固', setDelta: -1, loadMultiplier: 0.9, rpe: 6, note: '减少训练量并恢复；不追重量，留出充足睡眠与休息。' }
])

const WEEK_PROGRESSIONS_INTERMEDIATE = Object.freeze([
  { week: 1, label: '基准建立', setDelta: 0, loadMultiplier: 1, rpe: 6.5, note: '以稳定轨迹完成自由重量与复合动作，每组保留约 3–4 次余力。' },
  { week: 2, label: '容量强化', setDelta: 1, loadMultiplier: 1.025, rpe: 7, note: '在动作质量稳定前提下增加一组并微调负荷；恢复不佳时维持原负荷。' },
  { week: 3, label: '强度推进', setDelta: 1, loadMultiplier: 1.05, rpe: 7.5, note: '主项保持可控节奏与目标次数，保留 2–3 次余力，不练到力竭。' },
  { week: 4, label: '减量恢复', setDelta: -1, loadMultiplier: 0.9, rpe: 6, note: '主动减量巩固动作质量与神经恢复，为下一周期留出余量。' }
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

const GOAL_PROFILES = Object.freeze({
  posture_correction: Object.freeze({
    label: '体态改善',
    tag: '体态优先 · 后链控制',
    compoundReps: '10-12',
    isolationReps: '12-15',
    restOffset: 0,
    loadMultiplier: 0.95,
    coachingNote: '以沉肩、脊柱中立与后链控制为先；每组保留约 3 次余力，宁可放慢速度也不借力。'
  }),
  fat_loss: Object.freeze({
    label: '减脂体能',
    tag: '减脂高密度 · 12-15次',
    compoundReps: '12-15',
    isolationReps: '15',
    restOffset: -15,
    loadMultiplier: 0.9,
    coachingNote: '以大肌群复合动作为核心，保持紧凑组间休息与平稳呼吸；保留 2–3 次余力，不靠力竭透支。'
  }),
  general_fitness: Object.freeze({
    label: '综合提升',
    tag: '力量均衡 · 稳步进阶',
    compoundReps: '8-12',
    intermediateCompoundReps: '8-10',
    isolationReps: '10-12',
    restOffset: 15,
    loadMultiplier: 1,
    coachingNote: '以动作稳定、呼吸顺畅为先；多数训练组保留约 2–4 次余力，先达次数上限再小幅加重。'
  })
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
    cable_face_pull: 'prone_y_raise', reverse_pec_deck: 'prone_w_raise',
    wide_elbow_seated_row: 'prone_t_raise', single_arm_cable_press: 'incline_push_up', assisted_dip: 'incline_push_up',
    cable_external_rotation: 'prone_w_raise', band_external_rotation: 'wall_slide',
    dumbbell_row: 'prone_y_raise', resistance_band_row: 'prone_y_raise',
    hip_thrust_machine: 'single_leg_glute_bridge', dumbbell_hip_thrust: 'single_leg_glute_bridge',
    cable_pull_through: 'single_leg_glute_bridge', dumbbell_romanian_deadlift: 'single_leg_glute_bridge',
    romanian_deadlift: 'single_leg_glute_bridge', back_extension: 'single_leg_glute_bridge',
    single_leg_deadlift: 'bodyweight_split_squat', bulgarian_split_squat: 'bodyweight_split_squat',
    lying_triceps_extension: 'close_grip_push_up', cable_biceps_curl: 'prone_w_raise',
    cable_y_raise: 'prone_y_raise', cable_triceps_pushdown: 'close_grip_push_up',
    band_pull_apart: 'prone_t_raise', dumbbell_biceps_curl: 'prone_w_raise',
    dumbbell_reverse_fly: 'prone_t_raise', dumbbell_triceps_extension: 'close_grip_push_up'
  })
})

const BODYWEIGHT_PPL_ADDITIONS = Object.freeze({
  PUSH: Object.freeze(['close_grip_push_up', 'pike_push_up']),
  PULL: Object.freeze(['prone_w_raise', 'prone_t_raise']),
  LEGS: Object.freeze(['bodyweight_squat', 'calf_raise'])
})

const ENVIRONMENT_FALLBACK_MAIN = Object.freeze({
  gym: Object.freeze(['leg_press_machine', 'chest_press_machine', 'seated_row_machine', 'hip_thrust_machine', 'lat_pulldown_machine', 'cable_face_pull', 'leg_curl_machine', 'shoulder_press_machine']),
  home_dumbbells_bands: Object.freeze(['goblet_squat', 'incline_dumbbell_press', 'dumbbell_row', 'dumbbell_romanian_deadlift', 'dumbbell_shoulder_press', 'dumbbell_hip_thrust', 'resistance_band_row', 'dumbbell_reverse_fly']),
  home_dumbbells: Object.freeze(['goblet_squat', 'incline_dumbbell_press', 'dumbbell_row', 'dumbbell_romanian_deadlift', 'dumbbell_shoulder_press', 'dumbbell_hip_thrust', 'dumbbell_reverse_fly', 'dumbbell_pullover']),
  home_bands: Object.freeze(['resistance_band_squat', 'resistance_band_chest_press', 'resistance_band_row', 'resistance_band_deadlift', 'resistance_band_overhead_press', 'resistance_band_hip_thrust', 'resistance_band_pullover']),
  home_bodyweight: Object.freeze(['bodyweight_split_squat', 'incline_push_up', 'prone_y_raise', 'single_leg_glute_bridge', 'pike_push_up', 'prone_w_raise', 'close_grip_push_up', 'prone_t_raise'])
})

const PPL_FALLBACK_MAIN = Object.freeze({
  PUSH: Object.freeze({
    gym: ['chest_press_machine', 'incline_chest_press_machine', 'shoulder_press_machine', 'landmine_press', 'cable_triceps_pushdown', 'incline_push_up'],
    home_dumbbells_bands: ['incline_dumbbell_press', 'dumbbell_shoulder_press', 'dumbbell_triceps_extension', 'incline_push_up', 'close_grip_push_up', 'resistance_band_chest_press'],
    home_dumbbells: ['incline_dumbbell_press', 'dumbbell_shoulder_press', 'dumbbell_triceps_extension', 'lying_triceps_extension', 'incline_push_up', 'close_grip_push_up'],
    home_bands: ['resistance_band_chest_press', 'resistance_band_overhead_press', 'resistance_band_triceps_extension', 'incline_push_up', 'close_grip_push_up', 'pike_push_up'],
    home_bodyweight: ['incline_push_up', 'close_grip_push_up', 'pike_push_up']
  }),
  PULL: Object.freeze({
    gym: ['lat_pulldown_machine', 'seated_row_machine', 'chest_supported_row_machine', 'cable_face_pull', 'reverse_pec_deck', 'cable_biceps_curl'],
    home_dumbbells_bands: ['dumbbell_row', 'resistance_band_row', 'dumbbell_reverse_fly', 'dumbbell_biceps_curl', 'dumbbell_pullover', 'band_pull_apart'],
    home_dumbbells: ['dumbbell_row', 'dumbbell_pullover', 'dumbbell_reverse_fly', 'dumbbell_biceps_curl', 'prone_y_raise', 'prone_w_raise'],
    home_bands: ['resistance_band_row', 'resistance_band_pullover', 'resistance_band_biceps_curl', 'band_pull_apart', 'prone_y_raise', 'prone_w_raise'],
    home_bodyweight: ['prone_y_raise', 'prone_w_raise', 'prone_t_raise']
  }),
  LEGS: Object.freeze({
    gym: ['leg_press_machine', 'goblet_squat', 'leg_curl_machine', 'hip_thrust_machine', 'cable_pull_through', 'hack_squat_machine'],
    home_dumbbells_bands: ['goblet_squat', 'dumbbell_romanian_deadlift', 'dumbbell_hip_thrust', 'bulgarian_split_squat', 'single_leg_deadlift', 'bodyweight_split_squat'],
    home_dumbbells: ['goblet_squat', 'dumbbell_romanian_deadlift', 'dumbbell_hip_thrust', 'bulgarian_split_squat', 'single_leg_deadlift', 'bodyweight_split_squat'],
    home_bands: ['resistance_band_squat', 'resistance_band_deadlift', 'resistance_band_hip_thrust', 'bodyweight_split_squat', 'single_leg_glute_bridge'],
    home_bodyweight: ['bodyweight_split_squat', 'single_leg_glute_bridge', 'bodyweight_squat', 'calf_raise']
  })
})

const HIGH_BMI_SUBSTITUTIONS = Object.freeze({
  front_squat: 'leg_press_machine',
  hack_squat_machine: 'leg_press_machine',
  bulgarian_split_squat: 'leg_press_machine',
  single_leg_deadlift: 'hip_thrust_machine',
  assisted_dip: 'chest_press_machine',
  pike_push_up: 'incline_push_up'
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

const SESSION_TEMPLATES_INTERMEDIATE = Object.freeze([
  {
    code: 'A',
    name: '全身进阶 A',
    focus: '前蹲、杠铃卧推、单臂划船与髋铰链',
    activation: ['bodyweight_squat', 'wall_slide', 'band_pull_apart'],
    main: ['front_squat', 'barbell_bench_press', 'single_arm_cable_row', 'romanian_deadlift', 'cable_y_raise', 'hip_thrust_machine'],
    stretch: ['doorway_chest_stretch', 'hamstring_stretch', 'child_pose_lat_stretch']
  },
  {
    code: 'B',
    name: '全身进阶 B',
    focus: '单腿蹲、对握下拉、上斜推与单腿硬拉',
    activation: ['dead_bug', 'glute_bridge', 'wall_slide'],
    main: ['bulgarian_split_squat', 'neutral_grip_lat_pulldown', 'incline_dumbbell_press', 'single_leg_deadlift', 'wide_elbow_seated_row', 'cable_face_pull'],
    stretch: ['half_kneeling_hip_flexor_stretch', 'child_pose_lat_stretch', 'doorway_chest_stretch']
  },
  {
    code: 'C',
    name: '全身进阶 C',
    focus: '罗马尼亚硬拉、臂屈伸、单臂下拉与深蹲',
    activation: ['bodyweight_squat', 'band_pull_apart', 'dead_bug'],
    main: ['romanian_deadlift', 'assisted_dip', 'single_arm_cable_pulldown', 'goblet_squat', 'cable_biceps_curl', 'reverse_pec_deck'],
    stretch: ['doorway_chest_stretch', 'hamstring_stretch', 'half_kneeling_hip_flexor_stretch']
  },
  {
    code: 'D',
    name: '全身进阶 D',
    focus: '前蹲、上斜推、单臂器械划船与后链强化',
    activation: ['glute_bridge', 'wall_slide', 'dead_bug'],
    main: ['front_squat', 'incline_dumbbell_press', 'single_arm_machine_row', 'back_extension', 'cable_triceps_pushdown', 'cable_face_pull'],
    stretch: ['child_pose_lat_stretch', 'doorway_chest_stretch', 'half_kneeling_hip_flexor_stretch']
  }
])

// 独立整理的三日推、拉、腿安排：动作均从本项目自己的动作库选取。
const PUSH_PULL_LEGS_TEMPLATES = Object.freeze([
  {
    code: 'PUSH', name: '推 · 胸肩', focus: '胸部与肩部推举，保持肩胛稳定',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['chest_press_machine', 'incline_chest_press_machine', 'shoulder_press_machine', 'landmine_press', 'incline_push_up', 'cable_triceps_pushdown'],
    stretch: ['doorway_chest_stretch', 'child_pose_lat_stretch', 'half_kneeling_hip_flexor_stretch']
  },
  {
    code: 'PULL', name: '拉 · 背部', focus: '垂直拉、水平拉与肩后侧控制',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['lat_pulldown_machine', 'seated_row_machine', 'chest_supported_row_machine', 'cable_face_pull', 'reverse_pec_deck', 'cable_biceps_curl'],
    stretch: ['child_pose_lat_stretch', 'doorway_chest_stretch', 'hamstring_stretch']
  },
  {
    code: 'LEGS', name: '腿 · 下肢', focus: '膝主导、髋伸展与腿后侧训练',
    activation: ['bodyweight_squat', 'glute_bridge', 'dead_bug'],
    main: ['leg_press_machine', 'goblet_squat', 'leg_curl_machine', 'hip_thrust_machine', 'cable_pull_through', 'hack_squat_machine'],
    stretch: ['hamstring_stretch', 'half_kneeling_hip_flexor_stretch', 'calf_stretch']
  }
])

// Intermediate users can select the source-aligned exercise variations from the authorized reference.
const PUSH_PULL_LEGS_INTERMEDIATE_TEMPLATES = Object.freeze([
  {
    code: 'PUSH', name: '推 · 胸肩三头', focus: '卧推、上斜推、胸肩辅助与三头训练',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['barbell_bench_press', 'incline_dumbbell_press', 'assisted_dip', 'lying_overhead_triceps_extension', 'cable_y_raise', 'cable_triceps_pushdown'],
    stretch: ['doorway_chest_stretch', 'child_pose_lat_stretch', 'half_kneeling_hip_flexor_stretch']
  },
  {
    code: 'PULL', name: '拉 · 背部二头', focus: '单侧下拉、对握下拉、划船与二头训练',
    activation: ['band_pull_apart', 'wall_slide'],
    main: ['single_arm_cable_pulldown', 'neutral_grip_lat_pulldown', 'single_arm_machine_row', 'wide_elbow_seated_row', 'shoulder_flexion_cable_curl', 'cable_face_pull'],
    stretch: ['child_pose_lat_stretch', 'doorway_chest_stretch', 'hamstring_stretch']
  },
  {
    code: 'LEGS', name: '腿 · 臀腿后侧', focus: '单腿稳定、蹲类与髋铰链训练',
    activation: ['bodyweight_squat', 'glute_bridge', 'dead_bug'],
    main: ['single_leg_deadlift', 'bulgarian_split_squat', 'front_squat', 'romanian_deadlift', 'back_extension', 'leg_curl_machine'],
    stretch: ['hamstring_stretch', 'half_kneeling_hip_flexor_stretch', 'calf_stretch']
  }
])

const DURATION_LIMITS = Object.freeze({
  20: { activation: 1, main: 2, stretch: 1, mainSets: 2, restSeconds: 60 },
  30: { activation: 2, main: 3, stretch: 1, mainSets: 2, restSeconds: 60 },
  40: { activation: 2, main: 4, stretch: 1, mainSets: 3, restSeconds: 60 },
  45: { activation: 2, main: 4, stretch: 2, mainSets: 3, restSeconds: 75 },
  50: { activation: 2, main: 5, stretch: 2, mainSets: 3, restSeconds: 75 },
  60: { activation: 3, main: 5, stretch: 2, mainSets: 4, restSeconds: 90 },
  75: { activation: 3, main: 6, stretch: 3, mainSets: 4, restSeconds: 105 },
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

function replaceFirst(list, targets, replacement) {
  const next = list.slice()
  const idx = next.findIndex((id) => targets.includes(id))
  if (idx === -1) return next
  if (next.includes(replacement)) {
    next.splice(idx, 1)
    return next
  }
  next[idx] = replacement
  return next
}

function ensureInTopSlots(list, exerciseId, topCount, replaceCandidates = []) {
  const next = list.slice()
  const existingIdx = next.indexOf(exerciseId)
  if (existingIdx >= 0 && existingIdx < topCount) return next
  if (existingIdx >= topCount) next.splice(existingIdx, 1)
  const replaceIdx = next.findIndex((id, idx) => idx < topCount && replaceCandidates.includes(id))
  if (replaceIdx >= 0) {
    const displaced = next[replaceIdx]
    next[replaceIdx] = exerciseId
    next.push(displaced)
  } else {
    const insertAt = Math.min(Math.max(0, topCount - 1), next.length)
    next.splice(insertAt, 0, exerciseId)
  }
  return Array.from(new Set(next))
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

function applyGoalAdjustments(main, template, context) {
  let list = main.slice()
  const top = context.limits.main
  if (context.primaryGoal === 'posture_correction') {
    if (context.trainingMode === 'full_body') {
      if (template.code === 'A' || template.code === 'C') {
        list = ensureInTopSlots(list, 'cable_face_pull', top, ['leg_curl_machine', 'cable_biceps_curl', 'incline_chest_press_machine', 'assisted_dip'])
      } else {
        list = ensureInTopSlots(list, 'reverse_pec_deck', top, ['shoulder_press_machine', 'cable_triceps_pushdown', 'cable_external_rotation'])
      }
    } else if (template.code === 'PUSH') {
      list = ensureInTopSlots(list, 'cable_face_pull', top, ['landmine_press', 'incline_push_up', 'lying_overhead_triceps_extension', 'cable_triceps_pushdown'])
    } else if (template.code === 'PULL') {
      list = ensureInTopSlots(list, 'reverse_pec_deck', top, ['cable_biceps_curl', 'shoulder_flexion_cable_curl', 'wide_elbow_seated_row'])
    } else if (template.code === 'LEGS') {
      list = ensureInTopSlots(list, 'hip_thrust_machine', top, ['leg_curl_machine', 'back_extension'])
    }
  } else if (context.primaryGoal === 'fat_loss') {
    if (context.trainingMode === 'full_body') {
      if (template.code === 'A' || template.code === 'C') {
        list = ensureInTopSlots(list, 'goblet_squat', top, ['leg_curl_machine', 'cable_biceps_curl', 'cable_y_raise'])
      } else {
        list = ensureInTopSlots(list, 'hip_thrust_machine', top, ['cable_external_rotation', 'cable_triceps_pushdown', 'wide_elbow_seated_row'])
      }
    } else if (template.code === 'PUSH') {
      list = ensureInTopSlots(list, 'incline_push_up', top, ['cable_triceps_pushdown', 'lying_overhead_triceps_extension', 'cable_y_raise'])
    } else if (template.code === 'PULL') {
      list = ensureInTopSlots(list, 'low_cable_row', top, ['cable_biceps_curl', 'shoulder_flexion_cable_curl', 'reverse_pec_deck'])
    } else if (template.code === 'LEGS') {
      list = ensureInTopSlots(list, 'goblet_squat', top, ['leg_curl_machine', 'back_extension'])
    }
  }
  return list
}

function applyGenderAndBodyAdjustments(main, template, context) {
  let list = main.slice()
  const top = context.limits.main
  if (context.gender === 'female') {
    if (context.trainingMode === 'full_body') {
      if (template.code === 'A' || template.code === 'C') {
        list = ensureInTopSlots(list, 'hip_thrust_machine', top, ['leg_curl_machine', 'cable_biceps_curl', 'incline_chest_press_machine'])
      } else if (template.code === 'B' || template.code === 'D') {
        list = ensureInTopSlots(list, 'cable_pull_through', top, ['shoulder_press_machine', 'cable_triceps_pushdown', 'back_extension'])
      }
    } else if (template.code === 'LEGS') {
      list = ensureInTopSlots(list, 'hip_thrust_machine', Math.min(2, top), ['leg_press_machine', 'front_squat'])
    }
  }
  if (context.assessment && context.assessment.bmi && context.assessment.bmi.category === 'high') {
    list = list.map((id) => HIGH_BMI_SUBSTITUTIONS[id] || id)
    if (context.trainingMode === 'full_body' || template.code === 'LEGS') {
      list = ensureInTopSlots(list, 'leg_press_machine', top, ['hack_squat_machine', 'front_squat', 'bulgarian_split_squat'])
    }
  }
  return Array.from(new Set(list))
}

function applyActivityAdjustments(main, stretch, template, context) {
  let nextMain = main.slice()
  let nextStretch = stretch.slice()
  const top = context.limits.main
  if (context.dailyActivity === 'mostly_sitting') {
    if (context.trainingMode === 'full_body') {
      const antiSit = (template.code === 'A' || template.code === 'C') ? 'cable_face_pull' : 'hip_thrust_machine'
      nextMain = ensureInTopSlots(nextMain, antiSit, top, ['leg_curl_machine', 'cable_biceps_curl', 'cable_triceps_pushdown', 'cable_external_rotation'])
    } else if (template.code === 'PULL') {
      nextMain = ensureInTopSlots(nextMain, 'cable_face_pull', top, ['cable_biceps_curl', 'shoulder_flexion_cable_curl'])
    } else if (template.code === 'LEGS') {
      nextMain = ensureInTopSlots(nextMain, 'hip_thrust_machine', top, ['leg_curl_machine', 'hack_squat_machine'])
    }
    nextStretch = uniqueWithPriority(['half_kneeling_hip_flexor_stretch', 'doorway_chest_stretch'], nextStretch)
  } else if (context.dailyActivity === 'active') {
    nextStretch = uniqueWithPriority(['hamstring_stretch', 'calf_stretch'], nextStretch)
  }
  return { main: nextMain, stretch: nextStretch }
}

function applyPostureAdjustments(main, stretch, template, context) {
  let nextMain = main.slice()
  let nextStretch = stretch.slice()
  const issues = context.postureIssues || []
  if (!issues.length) return { main: nextMain, stretch: nextStretch }
  const top = context.limits.main
  const isFullBody = context.trainingMode === 'full_body'
  const isDayAC = template.code === 'A' || template.code === 'C'

  for (const issue of issues) {
    if (issue === 'hunchback') {
      if (isFullBody) {
        const pick = isDayAC ? 'cable_face_pull' : 'reverse_pec_deck'
        nextMain = ensureInTopSlots(nextMain, pick, top, ['leg_curl_machine', 'shoulder_press_machine', 'cable_triceps_pushdown', 'cable_biceps_curl', 'cable_external_rotation'])
      } else if (template.code === 'PUSH') {
        nextMain = ensureInTopSlots(nextMain, 'cable_face_pull', top, ['incline_push_up', 'landmine_press', 'cable_triceps_pushdown', 'lying_overhead_triceps_extension'])
      } else if (template.code === 'PULL') {
        nextMain = ensureInTopSlots(nextMain, 'reverse_pec_deck', top, ['cable_biceps_curl', 'shoulder_flexion_cable_curl'])
      }
      nextStretch = uniqueWithPriority(['doorway_chest_stretch'], nextStretch)
    } else if (issue === 'forward_head') {
      nextMain = replaceFirst(nextMain, ['shoulder_press_machine', 'landmine_press'], 'cable_y_raise')
      if (isFullBody) {
        const pick = isDayAC ? 'wide_elbow_seated_row' : 'cable_y_raise'
        nextMain = ensureInTopSlots(nextMain, pick, top, ['leg_curl_machine', 'cable_biceps_curl', 'cable_triceps_pushdown', 'cable_external_rotation'])
      } else if (template.code === 'PUSH') {
        nextMain = ensureInTopSlots(nextMain, 'cable_y_raise', top, ['shoulder_press_machine', 'landmine_press', 'incline_push_up'])
      } else if (template.code === 'PULL') {
        nextMain = ensureInTopSlots(nextMain, 'wide_elbow_seated_row', top, ['cable_biceps_curl', 'shoulder_flexion_cable_curl'])
      }
      nextStretch = uniqueWithPriority(['doorway_chest_stretch'], nextStretch)
    } else if (issue === 'anterior_pelvic_tilt') {
      if (isFullBody) {
        const pick = isDayAC ? 'hip_thrust_machine' : 'cable_pull_through'
        nextMain = ensureInTopSlots(nextMain, pick, top, ['leg_curl_machine', 'cable_biceps_curl', 'cable_triceps_pushdown', 'shoulder_press_machine'])
      } else if (template.code === 'LEGS') {
        nextMain = ensureInTopSlots(nextMain, 'hip_thrust_machine', Math.min(2, top), ['leg_press_machine', 'front_squat', 'back_extension'])
      }
      nextStretch = uniqueWithPriority(['half_kneeling_hip_flexor_stretch'], nextStretch)
    } else if (issue === 'hip_stiffness') {
      nextMain = replaceFirst(nextMain, ['hack_squat_machine', 'front_squat'], 'dumbbell_romanian_deadlift')
      if (isFullBody) {
        const pick = isDayAC ? 'cable_pull_through' : 'dumbbell_romanian_deadlift'
        nextMain = ensureInTopSlots(nextMain, pick, top, ['leg_curl_machine', 'hack_squat_machine', 'front_squat', 'cable_external_rotation'])
      } else if (template.code === 'LEGS') {
        nextMain = ensureInTopSlots(nextMain, 'cable_pull_through', top, ['hack_squat_machine', 'front_squat', 'back_extension'])
      }
      nextStretch = uniqueWithPriority(['half_kneeling_hip_flexor_stretch', 'hamstring_stretch'], nextStretch)
    } else if (issue === 'knee_control') {
      nextMain = replaceFirst(nextMain, ['hack_squat_machine', 'front_squat'], 'goblet_squat')
      if (isFullBody) {
        const pick = isDayAC ? 'goblet_squat' : 'hip_thrust_machine'
        nextMain = ensureInTopSlots(nextMain, pick, top, ['leg_press_machine', 'hack_squat_machine', 'front_squat', 'cable_external_rotation'])
      } else if (template.code === 'LEGS') {
        nextMain = ensureInTopSlots(nextMain, 'goblet_squat', 1, ['leg_press_machine', 'hack_squat_machine', 'front_squat'])
        nextMain = ensureInTopSlots(nextMain, 'hip_thrust_machine', Math.min(3, top), ['leg_press_machine', 'leg_curl_machine'])
      }
    } else if (issue === 'ankle_stability') {
      nextMain = replaceFirst(nextMain, ['hack_squat_machine', 'front_squat'], 'bodyweight_split_squat')
      if (isFullBody) {
        const pick = isDayAC ? 'bodyweight_split_squat' : 'single_leg_deadlift'
        nextMain = ensureInTopSlots(nextMain, pick, top, ['leg_press_machine', 'hack_squat_machine', 'front_squat', 'leg_curl_machine'])
      } else if (template.code === 'LEGS') {
        nextMain = ensureInTopSlots(nextMain, 'bodyweight_split_squat', top, ['hack_squat_machine', 'front_squat', 'leg_press_machine'])
      }
      nextStretch = uniqueWithPriority(['calf_stretch'], nextStretch)
    } else if (issue === 'asymmetry') {
      const splitLeg = context.fitnessLevel === 'intermediate' ? 'bulgarian_split_squat' : 'bodyweight_split_squat'
      const unilateralMap = {
        seated_row_machine: 'single_arm_cable_row',
        chest_supported_row_machine: 'single_arm_machine_row',
        lat_pulldown_machine: 'single_arm_cable_pulldown',
        neutral_grip_lat_pulldown: 'single_arm_cable_pulldown',
        shoulder_press_machine: 'single_arm_cable_press',
        leg_press_machine: splitLeg,
        hack_squat_machine: splitLeg,
        hip_thrust_machine: 'single_leg_deadlift'
      }
      nextMain = Array.from(new Set(nextMain.map((id) => unilateralMap[id] || id)))
    }
  }

  return { main: Array.from(new Set(nextMain)), stretch: nextStretch }
}

function adjustTemplate(template, context) {
  const { postureIssues, limits, trainingMode, trainingEnvironment, primaryGoal } = context
  const stretchLimit = primaryGoal === 'posture_correction' && context.durationMinutes >= 30
    ? Math.max(limits.stretch, 2)
    : limits.stretch

  const activation = uniqueWithPriority(
    adaptExerciseIds(getPosturePriorities(postureIssues, 'activationExerciseIds'), trainingEnvironment),
    adaptExerciseIds(template.activation, trainingEnvironment)
  ).slice(0, limits.activation)

  let main = template.main.slice()
  let stretch = uniqueWithPriority(
    getPosturePriorities(postureIssues, 'stretchExerciseIds'),
    template.stretch
  )

  main = applyGoalAdjustments(main, template, context)
  main = applyGenderAndBodyAdjustments(main, template, context)
  const activityAdjusted = applyActivityAdjustments(main, stretch, template, context)
  main = activityAdjusted.main
  stretch = activityAdjusted.stretch
  const postureAdjusted = applyPostureAdjustments(main, stretch, template, context)
  main = postureAdjusted.main
  stretch = postureAdjusted.stretch

  // Adapt to target equipment AFTER all personalization rules so every environment stays 100% legal.
  let adaptedMain = adaptExerciseIds(main, trainingEnvironment)
  if (trainingEnvironment === 'home_bodyweight' && trainingMode === 'push_pull_legs') {
    adaptedMain = adaptedMain.concat(BODYWEIGHT_PPL_ADDITIONS[template.code] || [])
  }

  const fallbackPool = trainingMode === 'push_pull_legs'
    ? ((PPL_FALLBACK_MAIN[template.code] && PPL_FALLBACK_MAIN[template.code][trainingEnvironment]) || [])
    : (ENVIRONMENT_FALLBACK_MAIN[trainingEnvironment] || [])

  adaptedMain = uniqueWithPriority(adaptedMain, fallbackPool).filter((id) => {
    const ex = getExerciseById(id)
    return ex && planMedia.allowedEquipment(trainingEnvironment, ex.equipment)
  })

  return {
    activation,
    main: adaptedMain.slice(0, limits.main),
    stretch: stretch.slice(0, stretchLimit)
  }
}

function computeRestSeconds(exercise, context) {
  const isIso = ISOLATION.has(exercise.movementPattern)
  const goal = GOAL_PROFILES[context.primaryGoal] || GOAL_PROFILES.general_fitness
  let rest = context.limits.restSeconds + goal.restOffset - (isIso ? 15 : 0)
  if (context.assessment && context.assessment.bmi && context.assessment.bmi.category === 'underweight' && !isIso) {
    rest += 15
  }
  const floor = isIso ? 45 : 60
  return Math.max(floor, Math.min(120, Math.round(rest / 5) * 5))
}

function computeReps(exercise, context) {
  const weekRepRanges = PPL_REP_RANGES[exercise.id]
  if (context.trainingMode === 'push_pull_legs' && context.primaryGoal === 'general_fitness' && weekRepRanges) {
    return weekRepRanges[context.progression.week - 1]
  }
  const goal = GOAL_PROFILES[context.primaryGoal] || GOAL_PROFILES.general_fitness
  const isIso = ISOLATION.has(exercise.movementPattern)
  const perSide = /\/\s*侧/.test(String(exercise.prescription && exercise.prescription.reps || ''))
  let reps
  if (context.primaryGoal === 'fat_loss') {
    reps = isIso ? goal.isolationReps : goal.compoundReps
  } else if (context.primaryGoal === 'posture_correction') {
    reps = isIso ? goal.isolationReps : goal.compoundReps
  } else {
    const lowBmi = context.assessment && context.assessment.bmi && context.assessment.bmi.category === 'underweight'
    if (isIso) reps = goal.isolationReps
    else if (context.fitnessLevel === 'intermediate' || lowBmi) reps = goal.intermediateCompoundReps
    else reps = goal.compoundReps
  }
  return perSide ? `${reps} / 侧` : reps
}

function createExercise(exerciseId, phase, context, indexInSection = 0) {
  const original = getExerciseById(exerciseId)
  if (!original) throw new RangeError(`课表引用了未知动作：${exerciseId}`)
  const preferred = getExerciseById(planMedia.preferredId(exerciseId))
  const exercise = preferred && preferred.phase === original.phase && preferred.equipment === original.equipment &&
    preferred.movementPattern === original.movementPattern && original.targetMuscles.every(muscle => preferred.targetMuscles.includes(muscle)) &&
    original.postureBenefits.every(issue => preferred.postureBenefits.includes(issue)) ? preferred : original

  const baseSets = exercise.prescription.sets || 1
  const activeBonus = phase === 'main' && context.dailyActivity === 'active' && indexInSection === 0 ? 1 : 0
  const maxMainSets = context.fitnessLevel === 'beginner'
    ? Math.min(context.limits.mainSets + (activeBonus ? 1 : 0), activeBonus ? 4 : 3)
    : context.limits.mainSets
  const sets = phase === 'main'
    ? Math.max(2, Math.min(maxMainSets, baseSets + context.progression.setDelta + activeBonus))
    : baseSets
  const isPush = ['horizontal_push', 'vertical_push'].includes(exercise.movementPattern)
  const hasUpperPosture = context.postureIssues.includes('hunchback') || context.postureIssues.includes('forward_head')
  const pushCap = context.primaryGoal === 'posture_correction' ? 6.5 : POSTURE_RULES.hunchback.maxPushRpe
  const rpe = isPush && hasUpperPosture
    ? Math.min(context.progression.rpe, pushCap)
    : context.progression.rpe
  const restSeconds = phase === 'main' ? computeRestSeconds(exercise, context) : 30
  const guidance = phase === 'main' ? coaching.exerciseGuidance(exercise, rpe, { restSeconds }) : null
  const prescription = {
    ...exercise.prescription,
    sets,
    restSeconds: guidance ? guidance.restSeconds : 30
  }

  if (phase === 'main' && !prescription.durationSeconds) {
    prescription.reps = computeReps(exercise, context)
  }

  if (phase === 'main') {
    prescription.rpe = rpe
    if (!['bodyweight', 'resistance_band', 'assisted_machine'].includes(exercise.equipment)) {
      const goal = GOAL_PROFILES[context.primaryGoal] || GOAL_PROFILES.general_fitness
      const startingLoad = recommendStartingLoad({
        bodyWeightKg: context.effectiveBodyWeightKg,
        fitnessLevel: context.fitnessLevel,
        gender: context.gender,
        goalMultiplier: goal.loadMultiplier,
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

function createSection(type, title, ids, context) {
  return {
    type,
    title,
    exercises: ids.map((id, index) => createExercise(id, type, context, index))
  }
}

function createSession(template, day, context) {
  const adjusted = adjustTemplate(template, context)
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
  const goal = GOAL_PROFILES[context.primaryGoal] || GOAL_PROFILES.general_fitness
  const sittingHint = context.dailyActivity === 'mostly_sitting'
    ? '（久坐人群优先打开髋前侧与上背发力，动作以舒适范围为准）'
    : ''
  return {
    id: `w${context.progression.week}d${day}`,
    day,
    name: template.name,
    focus: `${template.focus} · ${goal.label}`,
    durationMinutes: context.durationMinutes,
    timeBreakdown: {
      warmupMinutes,
      mainMinutes,
      cooldownMinutes
    },
    coachingNote: `${goal.coachingNote}${sittingHint}`,
    recoveryNote: '训练日之间尽量安排至少 1 天休息；可根据疲劳、睡眠和疼痛情况延后训练。',
    timeBudget,
    minimumVersion,
    sections
  }
}

function buildCustomizationTags({ fitnessLevel, primaryGoal, dailyActivity, postureIssues, assessment, trainingEnvironment }) {
  const tags = []
  tags.push(fitnessLevel === 'intermediate' ? '有基础进阶' : '新手友好')
  const goal = GOAL_PROFILES[primaryGoal] || GOAL_PROFILES.general_fitness
  tags.push(goal.tag)
  if (dailyActivity === 'mostly_sitting') tags.push('久坐背臀强化')
  else if (dailyActivity === 'active') tags.push('高活动量耐受')
  if (assessment && assessment.bmi && assessment.bmi.category === 'high') tags.push('BMI 关节友好')
  else if (assessment && assessment.bmi && assessment.bmi.category === 'underweight') tags.push('复合力量优先')
  if (postureIssues.length === 1 && POSTURE_RULES[postureIssues[0]]) {
    tags.push(`关注：${POSTURE_RULES[postureIssues[0]].label.split(' / ')[0].replace(/风险|自述|关注/g, '')}`)
  } else if (postureIssues.length > 1) {
    tags.push(`含 ${postureIssues.length} 项体态定制`)
  }
  if (trainingEnvironment !== 'gym') tags.push(TRAINING_ENVIRONMENTS[trainingEnvironment])
  return tags.slice(0, 5)
}

function generatePersonalizedPlan(profile = {}) {
  coaching.checkSafety(profile)
  const assessment = assessProfile(profile)
  const heightCm = Number(profile.heightCm ?? profile.height)
  const bodyWeightKg = Number(profile.weightKg ?? profile.weight)
  const gender = profile.gender === 'female' ? 'female' : 'male'
  const fitnessLevel = (profile.fitnessLevel ?? profile.fitness_level) === 'intermediate' ? 'intermediate' : 'beginner'
  const postureIssues = normalizePostureIssues(profile.postureIssues ?? profile.posture_issues)
  const requestedGoal = profile.primaryGoal ?? profile.primary_goal
  const primaryGoal = Object.prototype.hasOwnProperty.call(GOAL_PROFILES, requestedGoal) ? requestedGoal : 'general_fitness'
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
  const effectiveBodyWeightKg = assessment.bmi.category === 'high'
    ? Math.min(bodyWeightKg, Math.max(30, Math.round(26 * ((heightCm / 100) ** 2))))
    : bodyWeightKg

  const templates = trainingMode === 'push_pull_legs'
    ? (fitnessLevel === 'intermediate' ? PUSH_PULL_LEGS_INTERMEDIATE_TEMPLATES : PUSH_PULL_LEGS_TEMPLATES)
    : (fitnessLevel === 'intermediate' ? SESSION_TEMPLATES_INTERMEDIATE : SESSION_TEMPLATES)
  const progressions = fitnessLevel === 'intermediate' ? WEEK_PROGRESSIONS_INTERMEDIATE : WEEK_PROGRESSIONS

  const weeklySchedule = progressions.map((progression) => ({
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
        effectiveBodyWeightKg,
        gender,
        primaryGoal,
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

  const goalProfile = GOAL_PROFILES[primaryGoal]
  const postureLabels = postureIssues.map((issue) => POSTURE_RULES[issue] && POSTURE_RULES[issue].label).filter(Boolean)
  const customizationTags = buildCustomizationTags({
    fitnessLevel,
    primaryGoal,
    dailyActivity,
    postureIssues,
    assessment,
    trainingEnvironment
  })

  const personalizationNotes = [
    `目标与节奏：${goalProfile.label}（主项 ${fitnessLevel === 'intermediate' && goalProfile.intermediateCompoundReps ? goalProfile.intermediateCompoundReps : goalProfile.compoundReps} 次，结合 ${durationMinutes} 分钟自动校准组间休息）。`,
    `训练基础：${fitnessLevel === 'intermediate' ? '有训练基础，采用自由重量/单侧复合变式与逐周负荷递进。' : '新手起步，优先固定器械与稳定轨迹，循序渐进建立动作质量。'}`,
    `负荷校准：已结合${gender === 'female' ? '女性' : '男性'}上/下肢相对比例与体重（${bodyWeightKg}kg）给出起步参考重量。`,
    assessment.bmi.category === 'high'
      ? `BMI 关节友好（BMI ${assessment.bmi.value}）：已将高膝腰压力动作替换为支撑类器械，并按有效负荷体重保守校准起步重量。`
      : assessment.bmi.category === 'underweight'
        ? `体重偏轻（BMI ${assessment.bmi.value}）：优先基础复合力量动作与充分组间休息，避免过度消耗。`
        : '',
    `器材安排：${TRAINING_ENVIRONMENTS[trainingEnvironment]}。`,
    dailyActivity === 'mostly_sitting'
      ? '日常久坐较多：已前置抗久坐上背/臀部动作与髋屈肌、胸肌拉伸。'
      : dailyActivity === 'active'
        ? '日常走动较多：主导复合动作容量适度上调，并前置腿后侧与小腿拉伸。'
        : '',
    postureLabels.length
      ? `你选择的体态关注项：${postureLabels.join('、')}；已按训练日定点替换为对应强化与拉伸动作（不作医疗诊断）。`
      : '未选择体态关注项，按均衡训练安排。',
    trainingEnvironment === 'home_bodyweight' ? '徒手训练的上肢拉力有限，背部训练采用低负荷肩胛控制动作；如有条件可添置弹力带。' : ''
  ].filter(Boolean)

  return {
    schemaVersion: '1.3',
    engine: 'lzheng-fitness-offline',
    offline: true,
    planName: `${fitnessLevel === 'intermediate' ? '进阶' : '新手'} · ${goalProfile.label} 4 周计划`,
    customizationTags,
    trainingMode,
    trainingModeLabel: TRAINING_MODES[trainingMode],
    trainingEnvironment,
    trainingEnvironmentLabel: TRAINING_ENVIRONMENTS[trainingEnvironment],
    personalizationNotes,
    approachNote: '整合授权的谭成义知识库、凯圣王 × 谭成义三分化实操手册与健康健身教练训练规则。按目标、基础、性别、BMI、活动量、体态、器材与时长动态编排，正式组保留余力，先增加次数再小幅加重；目标强度为 RPE 6–7.5，恢复不好时维持或降级。',
    sourceAttribution: '授权引用：Brave-Maker/tanchengyi-fitness、凯圣王 × 谭成义三分化；MIT 适配：健康健身教练训练规则。非原作者对本小程序的背书。',
    sourceUrl: 'https://github.com/Brave-Maker/tanchengyi-fitness',
    sources: SOURCES.map(source => ({ ...source })),
    trainingGuidance: coaching.recoveryGuide(primaryGoal),
    schedulingNote: trainingMode === 'push_pull_legs' ? '推、拉、腿每周各一次；与每周每个部位两次并不等同。想更频繁覆盖主要肌群，可选择全身均衡，不要求连续训练三天。' : (daysPerWeek === 3 ? '全身 A/B 交替安排，下一周交换顺序；训练日之间尽量安排恢复日。' : '保留你选择的全身均衡安排，不因引用外部课表而强制改变分化。'),
    durationWeeks: 4,
    daysPerWeek,
    sessionDurationMinutes: durationMinutes,
    profile: {
      gender,
      heightCm,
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
  GOAL_PROFILES,
  SESSION_TEMPLATES,
  SESSION_TEMPLATES_INTERMEDIATE,
  PUSH_PULL_LEGS_TEMPLATES,
  PUSH_PULL_LEGS_INTERMEDIATE_TEMPLATES,
  TRAINING_MODES,
  WEEK_PROGRESSIONS,
  WEEK_PROGRESSIONS_INTERMEDIATE,
  getCoachingCue,
  generatePersonalizedPlan
}
