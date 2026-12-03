const EXERCISE_RATIOS = Object.freeze({
  chest_press_machine: 0.3,
  incline_chest_press_machine: 0.25,
  seated_row_machine: 0.3,
  chest_supported_row_machine: 0.3,
  low_cable_row: 0.28,
  lat_pulldown_machine: 0.3,
  leg_press_machine: 0.6,
  hack_squat_machine: 0.45,
  leg_curl_machine: 0.2,
  shoulder_press_machine: 0.15,
  cable_face_pull: 0.1,
  reverse_pec_deck: 0.1,
  cable_external_rotation: 0.05,
  hip_thrust_machine: 0.4,
  barbell_bench_press: 0.3,
  incline_dumbbell_press: 0.2,
  assisted_dip: 0.08,
  cable_y_raise: 0.05,
  single_leg_deadlift: 0.1,
  bulgarian_split_squat: 0.12,
  front_squat: 0.25,
  romanian_deadlift: 0.25,
  back_extension: 0.1,
  lying_triceps_extension: 0.08,
  cable_biceps_curl: 0.08,
  cable_triceps_pushdown: 0.08,
  goblet_squat: 0.22,
  dumbbell_row: 0.16,
  dumbbell_romanian_deadlift: 0.22,
  dumbbell_hip_thrust: 0.25,
  dumbbell_shoulder_press: 0.12,
  dumbbell_pullover: 0.16,
  dumbbell_biceps_curl: 0.08,
  dumbbell_triceps_extension: 0.08,
  dumbbell_reverse_fly: 0.06,
  single_arm_cable_row: 0.18,
  single_arm_machine_row: 0.18,
  single_arm_cable_pulldown: 0.18,
  single_arm_cable_press: 0.1,
  neutral_grip_lat_pulldown: 0.3,
  wide_elbow_seated_row: 0.22,
  cable_pull_through: 0.22,
  landmine_press: 0.16,
  cable_leg_curl: 0.15
})

const LOWER_BODY_PATTERNS = new Set([
  'knee_dominant',
  'hip_extension',
  'hip_hinge',
  'knee_flexion'
])

const MOVEMENT_RATIOS = Object.freeze({
  horizontal_push: 0.3,
  horizontal_pull: 0.3,
  vertical_pull: 0.3,
  vertical_push: 0.15,
  knee_dominant: 0.5,
  knee_flexion: 0.2,
  hip_extension: 0.35,
  external_rotation: 0.1,
  elbow_extension: 0.08,
  elbow_flexion: 0.08,
  shoulder_abduction: 0.05,
  hip_hinge: 0.2
})

const LEVEL_MULTIPLIERS = Object.freeze({
  beginner: 1,
  intermediate: 1.15,
  advanced: 1.3
})

function assertPositiveNumber(value, fieldName) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) {
    throw new RangeError(`${fieldName} 必须是大于 0 的数字`)
  }
  return number
}

function roundToIncrement(value, increment = 2.5, mode = 'nearest') {
  const amount = assertPositiveNumber(value, 'value')
  const step = assertPositiveNumber(increment, 'increment')
  const method = mode === 'down' ? Math.floor : mode === 'up' ? Math.ceil : Math.round
  return Number((method(amount / step) * step).toFixed(2))
}

function estimateOneRepMax(loadKg, reps) {
  const load = assertPositiveNumber(loadKg, 'loadKg')
  const repetitions = assertPositiveNumber(reps, 'reps')
  if (repetitions > 15) {
    throw new RangeError('reps 应在 1 至 15 次之间')
  }

  return Number((load * (1 + repetitions / 30)).toFixed(1))
}

function recommendStartingLoad(options = {}) {
  const bodyWeightKg = assertPositiveNumber(
    options.bodyWeightKg ?? options.weightKg ?? options.weight,
    'bodyWeightKg'
  )
  if (bodyWeightKg < 30 || bodyWeightKg > 350) {
    throw new RangeError('bodyWeightKg 应在 30 至 350 千克之间')
  }

  const fitnessLevel = options.fitnessLevel ?? options.fitness_level ?? 'beginner'
  const levelMultiplier = LEVEL_MULTIPLIERS[fitnessLevel] || LEVEL_MULTIPLIERS.beginner
  const gender = options.gender === 'female' ? 'female' : 'male'
  const isLower = LOWER_BODY_PATTERNS.has(options.movementPattern)
  const genderMultiplier = gender === 'female' ? (isLower ? 0.88 : 0.72) : 1
  const requestedGoalMultiplier = Number(options.goalMultiplier)
  const goalMultiplier = Number.isFinite(requestedGoalMultiplier) && requestedGoalMultiplier > 0
    ? requestedGoalMultiplier
    : 1
  const ratio = EXERCISE_RATIOS[options.exerciseId]
    || MOVEMENT_RATIOS[options.movementPattern]
    || 0.2
  const incrementKg = options.incrementKg || 2.5
  const rawLoad = bodyWeightKg * ratio * levelMultiplier * genderMultiplier * goalMultiplier
  const recommendedKg = Math.max(incrementKg, roundToIncrement(rawLoad, incrementKg))
  const minKg = Math.max(incrementKg, roundToIncrement(recommendedKg * 0.875, incrementKg, 'down'))
  const maxKg = roundToIncrement(recommendedKg * 1.125, incrementKg, 'up')

  return {
    exerciseId: options.exerciseId || null,
    movementPattern: options.movementPattern || null,
    fitnessLevel,
    recommendedKg,
    rangeKg: { min: minKg, max: maxKg },
    incrementKg,
    method: 'bodyweight_ratio',
    guidance: `先用 ${recommendedKg}kg 完成动作测试；若动作稳定且保留 3 次以上余力，再逐级增加。`,
    nextStep: {
      condition: '连续两次训练完成目标次数，且动作稳定、无疼痛',
      increaseKg: incrementKg
    }
  }
}

module.exports = {
  EXERCISE_RATIOS,
  MOVEMENT_RATIOS,
  estimateOneRepMax,
  recommendStartingLoad,
  roundToIncrement
}
