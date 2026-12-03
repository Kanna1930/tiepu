const taxonomy = require('../skills/lzheng-fitness/rules/exercise-taxonomy')
const media = require('./plan-media')

const EQUIPMENT_LABELS = {
  bodyweight: '徒手',
  resistance_band: '弹力带',
  dumbbell: '哑铃',
  barbell: '杠铃',
  cable: '绳索',
  machine: '固定器械',
  pin_loaded_machine: '插销器械',
  plate_loaded_machine: '挂片器械',
  assisted_machine: '助力器械',
  stability_ball: '瑞士球'
}

const DEFAULT_CUES = {
  wall_slide: '上斜支撑位保持身体成一条直线，沉肩夹紧肩胛后再推起，唤醒前锯肌与肩胛控制。',
  band_pull_apart: '双臂伸直与肩同高，向两侧平稳拉开弹力带，感受中上背收紧。',
  glute_bridge: '屈膝平躺脚跟踩稳地面，臀部发力向上顶起至肩髋膝成直线。',
  dead_bug: '仰卧屈髋屈膝，下背轻压地面，对侧手脚缓慢伸展并保持呼吸。',
  half_kneeling_hip_flexor_stretch: '四点支撑位小幅前移拉伸髋前侧与股四头肌，配合深呼吸保持温和牵拉。'
}

const PROTOCOLS = [
  {
    id: 'chest',
    title: '练胸前专项热身',
    shortTitle: '练胸前',
    durationMinutes: 5,
    subtitle: '动态扩胸 · 激活肩袖外旋与胸大肌发力感',
    why: '卧推或推胸前先动态打开胸廓并激活肩袖内外旋肌群，再用弹力带建立胸肌收缩感，能减少肩前侧代偿。',
    exerciseIds: ['warmup_arm_circles', 'warmup_band_external_rotation', 'warmup_band_internal_rotation', 'warmup_band_chest_fly']
  },
  {
    id: 'back',
    title: '练背前专项热身',
    shortTitle: '练背前',
    durationMinutes: 5,
    subtitle: '舒展胸椎 · 唤醒中下斜方与背阔肌',
    why: '久坐容易胸椎僵硬、耸肩代偿。先充分伸展胸椎与背阔肌，再用弹力带反向飞鸟与下拉预激活背部，划船时更容易沉肩发力。',
    exerciseIds: ['warmup_cat_cow', 'band_pull_apart', 'warmup_band_straight_arm_pulldown', 'wall_slide']
  },
  {
    id: 'legs',
    title: '练腿／臀前专项热身',
    shortTitle: '练腿臀前',
    durationMinutes: 6,
    subtitle: '改善踝背屈 · 充分开髋并唤醒臀大肌',
    why: '深蹲、腿举和硬拉前打开踝关节与髋屈伸幅度，先激活臀肌与下肢稳定，蹲得更稳、腰背更轻松。',
    exerciseIds: ['warmup_ankle_circles', 'warmup_side_lunge', 'warmup_frog_squat', 'glute_bridge']
  },
  {
    id: 'shoulders',
    title: '练肩前专项热身',
    shortTitle: '练肩前',
    durationMinutes: 5,
    subtitle: '稳定肩袖 · 建立肩胛上回旋控制',
    why: '推举与侧平举前优先激活肩外旋与肩胛控制肌群，减少肩峰挤压，动作轨迹更顺畅。',
    exerciseIds: ['warmup_arm_circles', 'warmup_band_external_rotation', 'warmup_band_internal_rotation', 'wall_slide']
  },
  {
    id: 'arms',
    title: '练手臂前专项热身',
    shortTitle: '练手臂前',
    durationMinutes: 4,
    subtitle: '松动腕肘关节 · 减少核心晃动借力',
    why: '弯举与臂屈伸前先放松腕屈肌、活动肩肘并激活核心稳定，避免手臂训练时手腕发紧或借力摆动。',
    exerciseIds: ['warmup_wrist_mobility', 'warmup_arm_circles', 'warmup_bird_dog']
  },
  {
    id: 'fullbody',
    title: '全身动态升温热身',
    shortTitle: '全身动态',
    durationMinutes: 6,
    subtitle: '提升心率与体温 · 覆盖全身大关节',
    why: '适合全身分化或状态偏紧的日子，从心率升温到胸椎、髋踝依次打开，快速进入训练节奏。',
    exerciseIds: ['warmup_jumping_jack', 'warmup_torso_twist', 'warmup_mountain_lunge', 'warmup_overhead_squat', 'dead_bug']
  },
  {
    id: 'desk',
    title: '新手／久坐肩背唤醒',
    shortTitle: '久坐唤醒',
    durationMinutes: 5,
    subtitle: '释放久坐紧绷 · 适合新手或办公后开练',
    why: '针对长时间看电脑后的胸前紧、上背僵与髋前侧紧张，先恢复身体自然中立位再上器械。',
    exerciseIds: ['warmup_cat_cow', 'wall_slide', 'band_pull_apart', 'warmup_torso_twist', 'half_kneeling_hip_flexor_stretch']
  }
]

function weightMeaningFor(ex) {
  if (ex.equipment === 'assisted_machine') return 'assistance'
  if (ex.equipment === 'dumbbell') return 'per_dumbbell'
  if (ex.equipment === 'bodyweight') return 'bodyweight_added'
  return 'external'
}

function targetRepsText(ex) {
  if (ex.prescription && ex.prescription.durationSeconds) return ex.prescription.durationSeconds + ' 秒'
  return String((ex.prescription && ex.prescription.reps) || '10')
}

function resolveExercise(id) {
  const ex = taxonomy.getExerciseById(id)
  if (!ex) throw Error('热身动作不可用：' + id)
  const teaching = media.teaching(id)
  const targetReps = targetRepsText(ex)
  const isTimed = !!(ex.prescription && ex.prescription.durationSeconds)
  return {
    id: ex.id,
    name: ex.name,
    equipment: ex.equipment,
    equipmentLabel: EQUIPMENT_LABELS[ex.equipment] || ex.equipment,
    weightMeaning: weightMeaningFor(ex),
    repsMeaning: /single_arm|single_leg|bulgarian/.test(ex.id) ? 'per_side' : 'total',
    sets: (ex.prescription && ex.prescription.sets) || 2,
    targetReps,
    guideSeconds: isTimed ? Math.max(20, Math.min(60, Number(ex.prescription.durationSeconds))) : 35,
    targetLabel: ((ex.prescription && ex.prescription.sets) || 2) + ' 组 × ' + targetReps + (isTimed ? '' : ' 次'),
    cue: ex.cue || DEFAULT_CUES[ex.id] || '',
    mediaId: teaching ? teaching.id : ''
  }
}

function formatProtocol(protocol) {
  const exercises = protocol.exerciseIds.map(resolveExercise)
  return {
    id: protocol.id,
    title: protocol.title,
    shortTitle: protocol.shortTitle,
    durationMinutes: protocol.durationMinutes,
    subtitle: protocol.subtitle,
    why: protocol.why,
    exerciseCount: exercises.length,
    exercises
  }
}

function list() {
  return PROTOCOLS.map(formatProtocol)
}

function getById(id) {
  const found = PROTOCOLS.find(item => item.id === id)
  return found ? formatProtocol(found) : null
}

function toWorkoutSpec(id) {
  const protocol = getById(id)
  if (!protocol) throw Error('热身方案不存在，请重新选择。')
  return {
    title: protocol.title,
    source: { type: 'warmup', id: protocol.id },
    exercises: protocol.exercises.map(ex => ({
      id: ex.id,
      name: ex.name,
      equipment: ex.equipment,
      weightMeaning: ex.weightMeaning,
      repsMeaning: ex.repsMeaning,
      sets: ex.sets,
      targetReps: ex.targetReps,
      kind: 'warmup',
      restSeconds: 20,
      group: '',
      mediaId: ex.mediaId,
      cue: ex.cue
    }))
  }
}

function recommendedFocusFor(exerciseIds) {
  const counts = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0 }
  for (const id of (exerciseIds || [])) {
    const ex = taxonomy.getExerciseById(id)
    if (!ex) continue
    for (const m of (ex.targetMuscles || [])) {
      if (m === 'chest') counts.chest += 2
      else if (m === 'lats' || m === 'upper_back') counts.back += 2
      else if (m === 'quadriceps' || m === 'glutes' || m === 'hamstrings') counts.legs += 2
      else if (m === 'shoulders' || m === 'front_deltoid' || m === 'side_deltoid' || m === 'rear_deltoid') counts.shoulders += 1
      else if (m === 'biceps' || m === 'triceps') counts.arms += 1
    }
  }
  const activeBuckets = ['chest', 'back', 'legs'].filter(k => counts[k] >= 2)
  if (activeBuckets.length >= 2) return 'fullbody'
  if (counts.chest >= counts.back && counts.chest >= counts.legs && counts.chest > 0) return 'chest'
  if (counts.back >= counts.chest && counts.back >= counts.legs && counts.back > 0) return 'back'
  if (counts.legs > 0) return 'legs'
  if (counts.shoulders > 0) return 'shoulders'
  if (counts.arms > 0) return 'arms'
  return 'fullbody'
}

function buildPreWorkoutUrl({ workoutUrl, exerciseIds, title } = {}) {
  const focus = recommendedFocusFor(exerciseIds)
  let url = '/pkg-training/pages/warmup/warmup?focus=' + encodeURIComponent(focus)
  if (workoutUrl) url += '&next=' + encodeURIComponent(workoutUrl)
  if (title) url += '&title=' + encodeURIComponent(title)
  return url
}

function recommendedWarmupsFor(exerciseIds) {
  const counts = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0 }
  for (const id of (exerciseIds || [])) {
    const ex = taxonomy.getExerciseById(id)
    if (!ex) continue
    for (const m of (ex.targetMuscles || [])) {
      if (m === 'chest') counts.chest += 2
      else if (m === 'lats' || m === 'upper_back') counts.back += 2
      else if (m === 'quadriceps' || m === 'glutes' || m === 'hamstrings') counts.legs += 2
      else if (m === 'shoulders' || m === 'front_deltoid' || m === 'side_deltoid' || m === 'rear_deltoid') counts.shoulders += 1
      else if (m === 'biceps' || m === 'triceps') counts.arms += 1
    }
  }
  const activeBuckets = ['chest', 'back', 'legs'].filter(k => counts[k] >= 2)
  if (activeBuckets.length >= 2) return ['warmup_torso_twist', 'warmup_overhead_squat']
  if (counts.chest >= counts.back && counts.chest >= counts.legs && counts.chest > 0) {
    return ['warmup_arm_circles', 'warmup_band_external_rotation']
  }
  if (counts.back >= counts.chest && counts.back >= counts.legs && counts.back > 0) {
    return ['warmup_cat_cow', 'warmup_band_straight_arm_pulldown']
  }
  if (counts.legs > 0) {
    return ['warmup_side_lunge', 'warmup_frog_squat']
  }
  if (counts.shoulders > 0 || counts.arms > 0) {
    return ['warmup_arm_circles', 'warmup_wrist_mobility']
  }
  return ['warmup_torso_twist', 'warmup_overhead_squat']
}

module.exports = { list, getById, toWorkoutSpec, recommendedWarmupsFor, recommendedFocusFor, buildPreWorkoutUrl }
