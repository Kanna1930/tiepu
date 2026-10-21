const POSTURE_RULES = Object.freeze({
  hunchback: Object.freeze({
    id: 'hunchback',
    label: '驼背 / 圆肩风险',
    aliases: Object.freeze(['rounded_shoulders', 'round_shoulders', 'rounded_shoulders_hunchback']),
    strengthen: Object.freeze(['upper_back', 'rear_deltoid', 'external_rotators']),
    stretch: Object.freeze(['chest', 'front_shoulder']),
    activationExerciseIds: Object.freeze(['wall_slide', 'band_pull_apart']),
    stretchExerciseIds: Object.freeze(['doorway_chest_stretch']),
    preferredMovementPatterns: Object.freeze(['horizontal_pull', 'external_rotation']),
    preferredMainExerciseIds: Object.freeze(['seated_row_machine', 'dumbbell_row', 'resistance_band_row']),
    cautions: Object.freeze([
      '肩胛控制不足时避免大重量推胸',
      '推类动作保持沉肩，不追求力竭'
    ]),
    pullToPushRatio: 2,
    maxPushRpe: 7
  }),
  anterior_pelvic_tilt: Object.freeze({
    id: 'anterior_pelvic_tilt',
    label: '骨盆前倾风险',
    aliases: Object.freeze(['pelvic_tilt', 'apt']),
    strengthen: Object.freeze(['glutes', 'core']),
    stretch: Object.freeze(['hip_flexors', 'lower_back']),
    activationExerciseIds: Object.freeze(['dead_bug', 'glute_bridge']),
    stretchExerciseIds: Object.freeze(['half_kneeling_hip_flexor_stretch']),
    preferredMovementPatterns: Object.freeze(['core_stability', 'hip_extension']),
    preferredMainExerciseIds: Object.freeze(['hip_thrust_machine', 'dumbbell_hip_thrust', 'dumbbell_romanian_deadlift']),
    cautions: Object.freeze([
      '主训前先完成核心与臀肌激活',
      '动作中避免腰椎过度伸展'
    ])
  }),
  forward_head: Object.freeze({
    id: 'forward_head',
    label: '头前伸 / 颈肩紧张自述',
    aliases: Object.freeze(['forward_head_posture', 'neck_shoulder_tension']),
    strengthen: Object.freeze(['upper_back', 'rear_deltoid', 'deep_neck_flexors']),
    stretch: Object.freeze(['chest', 'front_shoulder']),
    activationExerciseIds: Object.freeze(['wall_slide', 'band_pull_apart']),
    stretchExerciseIds: Object.freeze(['doorway_chest_stretch']),
    preferredMovementPatterns: Object.freeze(['horizontal_pull', 'scapular_control']),
    preferredMainExerciseIds: Object.freeze(['seated_row_machine', 'dumbbell_row', 'resistance_band_row']),
    cautions: Object.freeze(['保持颈部自然，不用力低头或仰头；出现疼痛、麻木时停止'])
  }),
  hip_stiffness: Object.freeze({
    id: 'hip_stiffness',
    label: '久坐后腰髋僵硬自述',
    aliases: Object.freeze(['hip_tightness', 'sitting_hip_stiffness']),
    strengthen: Object.freeze(['glutes', 'core']),
    stretch: Object.freeze(['hip_flexors', 'hamstrings']),
    activationExerciseIds: Object.freeze(['glute_bridge', 'dead_bug']),
    stretchExerciseIds: Object.freeze(['half_kneeling_hip_flexor_stretch', 'hamstring_stretch']),
    preferredMovementPatterns: Object.freeze(['hip_extension', 'hip_hinge']),
    preferredMainExerciseIds: Object.freeze(['hip_thrust_machine', 'dumbbell_hip_thrust', 'dumbbell_romanian_deadlift']),
    cautions: Object.freeze(['活动以舒适范围为准，不要强压腰髋或追求疼痛感'])
  }),
  knee_control: Object.freeze({
    id: 'knee_control',
    label: '下蹲时膝盖容易内扣自述',
    aliases: Object.freeze(['knee_valgus', 'knee_tracking']),
    strengthen: Object.freeze(['glutes', 'quadriceps']),
    stretch: Object.freeze([]),
    activationExerciseIds: Object.freeze(['bodyweight_squat', 'glute_bridge']),
    stretchExerciseIds: Object.freeze([]),
    preferredMovementPatterns: Object.freeze(['knee_dominant', 'hip_extension']),
    preferredMainExerciseIds: Object.freeze(['goblet_squat', 'bodyweight_split_squat', 'leg_press_machine']),
    cautions: Object.freeze(['下蹲时膝盖大致朝脚尖方向；先减轻负荷并缩小到可控幅度'])
  }),
  ankle_stability: Object.freeze({
    id: 'ankle_stability',
    label: '足踝稳定 / 足弓支撑关注',
    aliases: Object.freeze(['ankle_instability', 'foot_arch_support']),
    strengthen: Object.freeze(['calves', 'ankle_stabilizers']),
    stretch: Object.freeze(['calves']),
    activationExerciseIds: Object.freeze(['single_leg_balance', 'calf_raise']),
    stretchExerciseIds: Object.freeze(['calf_stretch']),
    preferredMovementPatterns: Object.freeze(['balance', 'ankle_plantar_flexion']),
    preferredMainExerciseIds: Object.freeze(['goblet_squat', 'bodyweight_split_squat']),
    cautions: Object.freeze(['平衡练习靠近稳固支撑物进行；若有持续疼痛或反复扭伤，先咨询专业人员'])
  }),
  asymmetry: Object.freeze({
    id: 'asymmetry',
    label: '左右发力或活动不对称自述',
    aliases: Object.freeze(['left_right_asymmetry', 'movement_asymmetry']),
    strengthen: Object.freeze(['glutes', 'upper_back', 'core']),
    stretch: Object.freeze([]),
    activationExerciseIds: Object.freeze(['single_leg_balance', 'dead_bug']),
    stretchExerciseIds: Object.freeze([]),
    preferredMovementPatterns: Object.freeze(['unilateral', 'horizontal_pull']),
    preferredMainExerciseIds: Object.freeze(['single_arm_cable_row', 'dumbbell_row', 'bodyweight_split_squat']),
    cautions: Object.freeze(['左右使用相同动作范围和节奏，从较轻负荷开始；明显差异或疼痛时寻求专业评估'])
  })
})

function normalizePostureIssues(issues) {
  const values = Array.isArray(issues) ? issues : issues ? [issues] : []
  const normalized = new Set()

  values.forEach((value) => {
    const issue = String(value).trim().toLowerCase()
    if (!issue) return

    const canonical = Object.values(POSTURE_RULES).find(
      (rule) => rule.id === issue || rule.aliases.includes(issue)
    )
    normalized.add(canonical ? canonical.id : issue)
  })

  return Array.from(normalized)
}

function getPostureRule(issue) {
  const normalized = normalizePostureIssues(issue)
  return normalized.length ? POSTURE_RULES[normalized[0]] || null : null
}

module.exports = {
  POSTURE_RULES,
  getPostureRule,
  normalizePostureIssues
}
