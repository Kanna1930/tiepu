const taxonomy = require('../skills/lzheng-fitness/rules/exercise-taxonomy')
const plans = require('./training-plan'), media = require('./plan-media'), journal = require('./training-store'), warmupRoutines = require('./warmup-routines')
const programmes = [
  { id: 'ppl', title: '推／拉／腿', description: '3 份课表 · 按推、拉、下肢分开安排', days: [
    ['推日', ['chest_press_machine', 'shoulder_press_machine', 'cable_triceps_pushdown']],
    ['拉日', ['lat_pulldown_machine', 'seated_row_machine', 'cable_biceps_curl']],
    ['腿日', ['leg_press_machine', 'leg_curl_machine', 'hip_thrust_machine']]
  ] },
  { id: 'upper-lower', title: '上肢／下肢', description: '2 份课表 · 适合自行安排交替顺序', days: [
    ['上肢日', ['chest_press_machine', 'seated_row_machine', 'lat_pulldown_machine', 'shoulder_press_machine']],
    ['下肢日', ['leg_press_machine', 'leg_curl_machine', 'hip_thrust_machine']]
  ] },
  { id: 'full-body', title: '全身交替', description: '2 份课表 · 每次覆盖推、拉与下肢', days: [
    ['全身一', ['goblet_squat', 'chest_press_machine', 'seated_row_machine']],
    ['全身二', ['romanian_deadlift', 'shoulder_press_machine', 'lat_pulldown_machine']]
  ] },
  { id: 'five-by-five', title: '5 × 5 结构示例', description: '2 份课表 · 仅为组次示例，不自动加重', sets: 5, reps: '5', days: [
    ['5 × 5 一', ['front_squat', 'barbell_bench_press', 'seated_row_machine']],
    ['5 × 5 二', ['goblet_squat', 'dumbbell_shoulder_press', 'lat_pulldown_machine']]
  ] },
  { id: 'phul', title: 'PHUL 上下肢力量与肌肥大', description: '4 份课表 · 上下肢力量日与肌肥大日交替', days: [
    ['PHUL 上肢力量', ['barbell_bench_press', 'seated_row_machine', 'dumbbell_shoulder_press', 'lat_pulldown_machine']],
    ['PHUL 下肢力量', ['front_squat', 'romanian_deadlift', 'leg_press_machine', 'leg_curl_machine']],
    ['PHUL 上肢肌肥大', ['incline_dumbbell_press', 'low_cable_row', 'cable_y_raise', 'cable_biceps_curl', 'cable_triceps_pushdown']],
    ['PHUL 下肢肌肥大', ['hack_squat_machine', 'bulgarian_split_squat', 'hip_thrust_machine', 'cable_leg_curl']]
  ] },
  { id: 'arnold', title: '施瓦辛格三分化', description: '3 份课表 · 胸背、肩臂与下肢经典三分化', days: [
    ['胸背日', ['barbell_bench_press', 'lat_pulldown_machine', 'incline_dumbbell_press', 'chest_supported_row_machine']],
    ['肩臂日', ['shoulder_press_machine', 'cable_y_raise', 'cable_face_pull', 'cable_biceps_curl', 'lying_triceps_extension']],
    ['下肢日', ['front_squat', 'romanian_deadlift', 'leg_press_machine', 'leg_curl_machine']]
  ] },
  { id: 'glute-lower', title: '臀腿塑形三分化', description: '3 份课表 · 髋伸、深蹲与后链重点强化', days: [
    ['臀推主导日', ['hip_thrust_machine', 'romanian_deadlift', 'cable_pull_through', 'leg_curl_machine']],
    ['蹲腿主导日', ['goblet_squat', 'hack_squat_machine', 'bulgarian_split_squat', 'leg_press_machine']],
    ['后链与平衡日', ['dumbbell_hip_thrust', 'dumbbell_romanian_deadlift', 'cable_leg_curl', 'cable_face_pull']]
  ] },
  { id: 'dumbbell-pro', title: '全哑铃三分化', description: '3 份课表 · 仅用哑铃完成推、拉与下肢训练', days: [
    ['哑铃推日', ['incline_dumbbell_press', 'dumbbell_shoulder_press', 'lying_triceps_extension']],
    ['哑铃拉日', ['dumbbell_row', 'dumbbell_pullover', 'dumbbell_reverse_fly', 'dumbbell_biceps_curl']],
    ['哑铃下肢日', ['goblet_squat', 'dumbbell_romanian_deadlift', 'bulgarian_split_squat', 'dumbbell_hip_thrust']]
  ] },
  { id: 'bands', title: '弹力带全身训练', description: '2 份课表 · 仅用弹力带完成上下肢抗阻训练', days: [
    ['弹力带上肢', ['resistance_band_chest_press', 'resistance_band_row', 'resistance_band_overhead_press', 'band_pull_apart', 'resistance_band_biceps_curl', 'resistance_band_triceps_extension']],
    ['弹力带下肢与核心', ['resistance_band_squat', 'resistance_band_deadlift', 'resistance_band_hip_thrust', 'resistance_band_pullover', 'band_external_rotation']]
  ] },
  { id: 'home-bw', title: '居家无器械徒手', description: '2 份课表 · 零器械即可在客厅完成训练', days: [
    ['居家徒手 A', ['bodyweight_squat', 'incline_push_up', 'glute_bridge', 'prone_y_raise', 'dead_bug']],
    ['居家徒手 B', ['bodyweight_split_squat', 'pike_push_up', 'single_leg_glute_bridge', 'prone_w_raise', 'close_grip_push_up', 'calf_raise']]
  ] },
  { id: 'hotel', title: '差旅／酒店快练', description: '1 份课表 · 出差空间受限 20 分钟保持节奏', days: [
    ['酒店 20 分钟全身', ['bodyweight_squat', 'incline_push_up', 'bodyweight_split_squat', 'prone_t_raise', 'glute_bridge', 'dead_bug']]
  ] },
  { id: 'desk-reset', title: '久坐办公肩背放松', description: '1 份课表 · 20 分钟缓解伏案肩背紧绷与髋前侧紧张', days: [
    ['肩背与髋部放松', ['wall_slide', 'band_pull_apart', 'doorway_chest_stretch', 'prone_w_raise', 'child_pose_lat_stretch', 'half_kneeling_hip_flexor_stretch']]
  ] },
  { id: 'body-part-split', title: '经典五分化', description: '5 份课表 · 胸、背、肩、下肢与手臂单肌群强化', days: [
    ['胸部日', ['barbell_bench_press', 'incline_dumbbell_press', 'chest_press_machine', 'incline_chest_press_machine']],
    ['背部日', ['lat_pulldown_machine', 'seated_row_machine', 'chest_supported_row_machine', 'dumbbell_row']],
    ['肩部日', ['shoulder_press_machine', 'dumbbell_shoulder_press', 'cable_y_raise', 'cable_face_pull', 'reverse_pec_deck']],
    ['下肢日', ['front_squat', 'leg_press_machine', 'romanian_deadlift', 'leg_curl_machine', 'calf_raise']],
    ['手臂日', ['cable_biceps_curl', 'dumbbell_biceps_curl', 'cable_triceps_pushdown', 'lying_triceps_extension']]
  ] },
  { id: 'ten-sets-of-ten', title: '德式容量 10 × 10', description: '3 份课表 · 高容量十组结构示例，不自动加重', sets: 10, reps: '10', days: [
    ['胸背 10×10', ['barbell_bench_press', 'seated_row_machine']],
    ['下肢 10×10', ['front_squat', 'leg_curl_machine']],
    ['肩臂 10×10', ['dumbbell_shoulder_press', 'cable_biceps_curl', 'cable_triceps_pushdown']]
  ] },
  { id: 'twice-a-week', title: '高效一周两练', description: '2 份课表 · 忙碌周也能覆盖全身核心动作', days: [
    ['一周两练 A', ['leg_press_machine', 'chest_press_machine', 'seated_row_machine', 'shoulder_press_machine', 'dead_bug']],
    ['一周两练 B', ['romanian_deadlift', 'incline_dumbbell_press', 'lat_pulldown_machine', 'hip_thrust_machine', 'cable_face_pull']]
  ] },
  { id: 'circuit-25', title: '25 分钟高效全身循环', description: '1 份课表 · 哑铃与徒手紧凑全身安排', days: [
    ['25 分钟全身循环', ['goblet_squat', 'incline_push_up', 'dumbbell_row', 'dumbbell_romanian_deadlift', 'dumbbell_shoulder_press', 'dead_bug']]
  ] },
  { id: 'linear-strength', title: '经典线性力量 A／B', description: '2 份课表 · 每场聚焦三大复合动作 3×5 结构示例', sets: 3, reps: '5', days: [
    ['线性力量 A', ['front_squat', 'barbell_bench_press', 'chest_supported_row_machine']],
    ['线性力量 B', ['front_squat', 'dumbbell_shoulder_press', 'romanian_deadlift', 'assisted_pull_up']]
  ] },
  { id: 'ppl-six-days', title: '推／拉／腿六日分化', description: '6 份课表 · 推拉腿双循环，力量日与肌肥大日搭配', days: [
    ['推 A（力量）', ['barbell_bench_press', 'shoulder_press_machine', 'incline_dumbbell_press', 'cable_triceps_pushdown']],
    ['拉 A（力量）', ['lat_pulldown_machine', 'chest_supported_row_machine', 'cable_face_pull', 'dumbbell_biceps_curl']],
    ['腿 A（力量）', ['front_squat', 'romanian_deadlift', 'leg_press_machine', 'calf_raise']],
    ['推 B（肌肥大）', ['incline_chest_press_machine', 'dumbbell_shoulder_press', 'cable_y_raise', 'lying_triceps_extension']],
    ['拉 B（肌肥大）', ['neutral_grip_lat_pulldown', 'low_cable_row', 'reverse_pec_deck', 'cable_biceps_curl']],
    ['腿 B（肌肥大）', ['hack_squat_machine', 'hip_thrust_machine', 'leg_curl_machine', 'bulgarian_split_squat']]
  ] }
]
function matchProgrammeSpecs(profile) {
  if (!profile || typeof profile !== 'object') return []
  const env = profile.training_environment || profile.trainingEnvironment || 'gym'
  const days = Number(profile.days_per_week || profile.daysPerWeek) || 3
  const mode = profile.training_mode || profile.trainingMode || 'full_body'
  const level = (profile.fitness_level || profile.fitnessLevel) === 'intermediate' ? 'intermediate' : 'beginner'
  const goal = profile.primary_goal || profile.primaryGoal || 'general_fitness'
  const activity = profile.daily_activity || profile.dailyActivity || 'mixed'
  const duration = Number(profile.duration_minutes || profile.durationMinutes) || 45
  const gender = profile.gender === 'female' ? 'female' : 'male'
  const needsDeskReset = activity === 'mostly_sitting' || goal === 'posture_correction'

  const picks = []
  const add = (id, matchReason) => {
    if (!picks.some(p => p.id === id)) picks.push({ id, matchReason })
  }

  if (env === 'home_bodyweight') {
    add('home-bw', '匹配你的居家徒手器材')
    if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
    else add('hotel', duration <= 30 ? '匹配 20–30 分钟高效快练' : '轻量全身备选方案')
    return picks
  }
  if (env === 'home_bands') {
    add('bands', '匹配你的仅弹力带环境')
    if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
    else add('home-bw', '居家无器械补充方案')
    return picks
  }
  if (env === 'home_dumbbells' || env === 'home_dumbbells_bands') {
    add('dumbbell-pro', '匹配你的家用哑铃环境')
    if (goal === 'fat_loss' || duration <= 30) add('circuit-25', '匹配减脂/短时高效循环')
    else if (env === 'home_dumbbells_bands') add('bands', '弹力带全身补充方案')
    else if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
    else add('home-bw', '居家轻量全身备选')
    return picks
  }

  // Gym environment
  if (days <= 2) {
    add('twice-a-week', '匹配每周 2 练节奏')
    if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
    else add(level === 'intermediate' ? 'upper-lower' : 'full-body', level === 'intermediate' ? '进阶上下肢交替' : '全身基础交替')
  } else if (mode === 'push_pull_legs') {
    if (level === 'intermediate') {
      add('ppl-six-days', '匹配进阶推拉腿分化')
      if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
      else add('arnold', '经典三分化力量与肌肥大')
    } else {
      add('ppl', '匹配推拉腿三分化')
      if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
      else if (gender === 'female') add('glute-lower', '强化臀腿后链塑形')
      else add('upper-lower', '上下肢分化备选')
    }
  } else if (days >= 4) {
    if (level === 'intermediate') {
      add('phul', '匹配进阶每周 4 练力量与肌肥大')
      if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
      else add('upper-lower', '经典上下肢 4 日轮换')
    } else {
      add('upper-lower', '匹配每周 4 练上下肢交替')
      if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
      else add('full-body', '全身基础交替巩固')
    }
  } else {
    // Gym + 3 days + full_body
    if (gender === 'female' && goal !== 'fat_loss') add('glute-lower', '匹配臀腿后链三分化')
    else if (goal === 'fat_loss') add('circuit-25', '匹配减脂高密度循环')
    else if (level === 'intermediate') add('linear-strength', '匹配进阶复合力量结构')
    else add('full-body', '匹配新手全身交替')

    if (needsDeskReset) add('desk-reset', '搭配久坐/体态肩背放松')
    else if (level === 'intermediate') add('five-by-five', '5×5 复合力量参考')
    else add('ppl', '经典推拉腿三分化备选')
  }
  return picks
}

function list(profile) {
  const routines = journal.read().routines
  const matchedMap = new Map(matchProgrammeSpecs(profile).map(item => [item.id, item.matchReason]))
  return programmes.map(p => ({
    id: p.id,
    title: p.title,
    description: p.description,
    dayCount: p.days.length,
    recommended: matchedMap.has(p.id),
    matchReason: matchedMap.get(p.id) || '',
    installed: p.days.every((_, i) => routines.some(r => r.programmeId === p.id && r.programmeDay === i)),
    previewDays: p.days.map(([dayTitle, ids]) => ({
      title: dayTitle,
      exercises: ids.map(id => (taxonomy.getExerciseById(id) || {}).name || id).join('、')
    }))
  }))
}

function recommendForProfile(profile, limit = 2) {
  const specs = matchProgrammeSpecs(profile)
  if (!specs.length) return []
  const all = list(profile)
  return specs
    .map(spec => all.find(item => item.id === spec.id))
    .filter(Boolean)
    .slice(0, Math.max(1, limit))
}
function buildEntry(id, options = {}) {
  const ex = taxonomy.getExerciseById(id), teaching = media.teaching(id)
  if (!ex) throw Error('模板动作不可用，尚未加入课表。')
  const kind = options.kind || 'work'
  const defaultReps = ex.prescription.durationSeconds ? ex.prescription.durationSeconds + ' 秒' : String(ex.prescription.reps || '')
  return {
    id,
    name: ex.name,
    equipment: ex.equipment,
    weightMeaning: plans.meaning(ex),
    repsMeaning: /single_arm|single_leg|bulgarian/.test(id) ? 'per_side' : 'total',
    sets: options.sets || ex.prescription.sets,
    targetReps: options.reps || defaultReps,
    kind,
    restSeconds: kind === 'warmup' ? 30 : 90,
    group: '',
    mediaId: teaching ? teaching.id : '',
    cue: ex.cue || ''
  }
}
function install(id) {
  const p = programmes.find(p => p.id === id); if (!p) throw Error('这套模板不存在，请重新选择。')
  const drafts = p.days.map(([title, ids], index) => {
    const works = ids.map(wId => buildEntry(wId, { kind: p.id === 'desk-reset' ? 'warmup' : 'work', sets: p.sets, reps: p.reps }))
    return { title, programmeId: p.id, programmeDay: index, exercises: works }
  })
  return journal.addRoutines(drafts)
}
module.exports = { list, install, recommendForProfile }
