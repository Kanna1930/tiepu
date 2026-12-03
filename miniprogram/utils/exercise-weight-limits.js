// Per-exercise weight ceilings & everyday default slider ranges calibrated from
// commercial pin-loaded machine stacks (Life Fitness / Technogym), Strength Level Elite 1RM
// benchmarks (~80-90kg lifter), and raw barbell world records.
const LIMITS = {
  // Pin-loaded machines (commercial selectorized stack limits)
  chest_press_machine: { defaultMax: 60, max: 135, source: '商用插销配重上限' },
  seated_row_machine: { defaultMax: 60, max: 135, source: '商用插销配重上限' },
  lat_pulldown_machine: { defaultMax: 60, max: 135, source: '商用插销配重上限' },
  leg_curl_machine: { defaultMax: 50, max: 120, source: '商用插销配重上限' },
  shoulder_press_machine: { defaultMax: 45, max: 115, source: '商用插销配重上限' },
  reverse_pec_deck: { defaultMax: 35, max: 110, source: '商用插销配重上限' },
  single_arm_machine_row: { defaultMax: 40, max: 80, source: '单侧器械上限' },

  // Assisted machines (counterweight stack)
  assisted_pull_up: { defaultMax: 50, max: 105, source: '商用助力配重上限' },
  assisted_dip: { defaultMax: 50, max: 105, source: '商用助力配重上限' },

  // Plate-loaded machines
  incline_chest_press_machine: { defaultMax: 60, max: 150, source: '精英上限' },
  chest_supported_row_machine: { defaultMax: 60, max: 180, source: '精英上限' },
  leg_press_machine: { defaultMax: 120, max: 430, source: '精英上限' },
  hack_squat_machine: { defaultMax: 100, max: 300, source: '精英上限' },
  hip_thrust_machine: { defaultMax: 100, max: 310, source: '精英上限' },

  // Cable exercises
  low_cable_row: { defaultMax: 60, max: 140, source: '绳索精英上限' },
  neutral_grip_lat_pulldown: { defaultMax: 60, max: 140, source: '绳索精英上限' },
  wide_elbow_seated_row: { defaultMax: 50, max: 120, source: '绳索精英上限' },
  cable_pull_through: { defaultMax: 50, max: 140, source: '绳索精英上限' },
  single_arm_cable_pulldown: { defaultMax: 35, max: 80, source: '单臂绳索上限' },
  single_arm_cable_row: { defaultMax: 35, max: 85, source: '单臂绳索上限' },
  single_arm_cable_press: { defaultMax: 30, max: 70, source: '单臂绳索上限' },
  cable_triceps_pushdown: { defaultMax: 40, max: 105, source: '绳索精英上限' },
  cable_biceps_curl: { defaultMax: 35, max: 95, source: '绳索精英上限' },
  shoulder_flexion_cable_curl: { defaultMax: 25, max: 60, source: '绳索精英上限' },
  cable_face_pull: { defaultMax: 35, max: 95, source: '绳索精英上限' },
  cable_leg_curl: { defaultMax: 30, max: 65, source: '绳索精英上限' },
  cable_y_raise: { defaultMax: 20, max: 45, source: '绳索精英上限' },
  cable_external_rotation: { defaultMax: 15, max: 40, source: '肩袖孤立上限' },

  // Dumbbell exercises (per dumbbell)
  incline_dumbbell_press: { defaultMax: 25, max: 55, source: '单只哑铃精英上限' },
  dumbbell_shoulder_press: { defaultMax: 20, max: 50, source: '单只哑铃精英上限' },
  dumbbell_row: { defaultMax: 30, max: 75, source: '单只哑铃精英上限' },
  goblet_squat: { defaultMax: 30, max: 80, source: '单只哑铃精英上限' },
  bulgarian_split_squat: { defaultMax: 25, max: 70, source: '单只哑铃精英上限' },
  single_leg_deadlift: { defaultMax: 25, max: 75, source: '单只哑铃精英上限' },
  dumbbell_romanian_deadlift: { defaultMax: 30, max: 80, source: '单只哑铃精英上限' },
  dumbbell_hip_thrust: { defaultMax: 40, max: 80, source: '单只哑铃上限' },
  dumbbell_pullover: { defaultMax: 25, max: 65, source: '单只哑铃精英上限' },
  dumbbell_biceps_curl: { defaultMax: 20, max: 45, source: '单只哑铃精英上限' },
  dumbbell_triceps_extension: { defaultMax: 20, max: 45, source: '单只哑铃精英上限' },
  lying_triceps_extension: { defaultMax: 20, max: 40, source: '单只哑铃精英上限' },
  lying_overhead_triceps_extension: { defaultMax: 20, max: 40, source: '单只哑铃精英上限' },
  dumbbell_reverse_fly: { defaultMax: 15, max: 35, source: '单只哑铃精英上限' },

  // Barbell exercises (raw world records / elite)
  barbell_bench_press: { defaultMax: 100, max: 355, source: '无装备世界纪录' },
  front_squat: { defaultMax: 100, max: 320, source: '标准握法世界纪录' },
  romanian_deadlift: { defaultMax: 120, max: 350, source: '精英训练上限' },
  landmine_press: { defaultMax: 50, max: 120, source: '精英上限' },

  // Other weighted
  back_extension: { defaultMax: 30, max: 100, source: '负重上限' }
}

function limitFor(ex) {
  const id = ex && (ex.exerciseId || ex.id)
  if (id && LIMITS[id]) return LIMITS[id]
  const eq = ex && ex.equipment
  const meaning = ex && ex.weightMeaning
  if (meaning === 'assistance' || eq === 'assisted_machine') return { defaultMax: 50, max: 105, source: '助力配重上限' }
  if (meaning === 'per_dumbbell' || eq === 'dumbbell') return { defaultMax: 25, max: 60, source: '单只哑铃上限' }
  if (meaning === 'bodyweight_added' || eq === 'bodyweight') return { defaultMax: 20, max: 60, source: '附加负重上限' }
  if (eq === 'resistance_band' || eq === 'stability_ball') return { defaultMax: 20, max: 40, source: '阻力参考上限' }
  if (eq === 'barbell') return { defaultMax: 100, max: 350, source: '杠铃上限' }
  return { defaultMax: 60, max: 140, source: '器械上限' }
}

const LADDER = [15, 20, 25, 30, 35, 40, 45, 50, 60, 80, 100, 120, 140, 160, 200, 240, 300]

function rangeChoices(limit) {
  const max = Number(limit && limit.max) || 140
  const def = Math.min(max, Number(limit && limit.defaultMax) || 60)
  const out = new Set([def, max])
  const stepsBelow = LADDER.filter(v => v >= Math.max(15, Math.round(def * 0.65)) && v < def)
  if (stepsBelow.length) out.add(stepsBelow[0])
  let lastAdded = def
  for (const v of LADDER) {
    if (v > def && v < max && v >= lastAdded * 1.35) {
      out.add(v)
      lastAdded = v
    }
  }
  const sorted = [...out].sort((a, b) => a - b)
  if (sorted.length > 5) {
    const trimmed = [sorted[0], def, sorted[Math.floor(sorted.length / 2)], sorted[sorted.length - 2], max]
    return [...new Set(trimmed)].sort((a, b) => a - b)
  }
  return sorted
}

function quickWeightsFor(rangeMax) {
  const r = Number(rangeMax) || 60
  if (r <= 20) return [2.5, 5, 10, 15]
  if (r <= 40) return [5, 10, 15, 20, 25, 30]
  if (r <= 60) return [10, 20, 30, 40, 50]
  if (r <= 100) return [20, 30, 40, 50, 60, 80]
  return [40, 60, 80, 100, 120]
}

function repsRangeFor(targetReps, currentReps) {
  const nums = String(targetReps || '').match(/\d+/g)
  const targetHigh = nums ? Math.min(30, Math.max(1, Number(nums[nums.length - 1]))) : 12
  const baseMax = targetHigh <= 6 ? 10 : targetHigh <= 12 ? 15 : targetHigh <= 15 ? 20 : Math.min(30, Math.ceil((targetHigh + 5) / 5) * 5)
  const ceiling = 30
  const cur = Number.isFinite(currentReps) ? currentReps : 0
  return { sliderMax: Math.min(ceiling, Math.max(baseMax, cur)), ceiling }
}

function secondsRangeFor(targetReps, currentSeconds) {
  const nums = String(targetReps || '').match(/\d+/g)
  const targetSec = nums ? Math.min(180, Math.max(5, Number(nums[nums.length - 1]))) : 30
  const baseMax = targetSec <= 30 ? 45 : targetSec <= 60 ? 60 : Math.min(180, Math.ceil(targetSec / 30) * 30)
  const ceiling = 180
  const cur = Number.isFinite(currentSeconds) ? currentSeconds : 0
  return { sliderMax: Math.min(ceiling, Math.max(baseMax, cur)), ceiling }
}

module.exports = { LIMITS, limitFor, rangeChoices, quickWeightsFor, repsRangeFor, secondsRangeFor }
