const EXERCISES = Object.freeze([
  {
    id: 'wall_slide',
    name: '靠墙滑臂',
    phase: 'activation',
    targetMuscles: ['upper_back', 'rear_deltoid'],
    movementPattern: 'scapular_control',
    equipment: 'bodyweight',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: 10 }
  },
  {
    id: 'band_pull_apart',
    name: '弹力带拉开',
    phase: 'activation',
    targetMuscles: ['upper_back', 'rear_deltoid', 'external_rotators'],
    movementPattern: 'horizontal_pull',
    equipment: 'resistance_band',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: 12 }
  },
  {
    id: 'dead_bug',
    name: '死虫式',
    phase: 'activation',
    targetMuscles: ['core'],
    movementPattern: 'core_stability',
    equipment: 'bodyweight',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 2, reps: 8 }
  },
  {
    id: 'glute_bridge',
    name: '臀桥',
    phase: 'activation',
    targetMuscles: ['glutes', 'hamstrings'],
    movementPattern: 'hip_extension',
    equipment: 'bodyweight',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 2, reps: 12 }
  },
  {
    id: 'bodyweight_squat',
    name: '徒手深蹲',
    phase: 'activation',
    targetMuscles: ['quadriceps', 'glutes'],
    movementPattern: 'knee_dominant',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, reps: 10 }
  },
  {
    id: 'chest_press_machine',
    name: '坐姿推胸机',
    phase: 'main',
    targetMuscles: ['chest', 'triceps', 'front_deltoid'],
    movementPattern: 'horizontal_push',
    equipment: 'pin_loaded_machine',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'incline_chest_press_machine',
    name: '上斜推胸机',
    phase: 'main',
    targetMuscles: ['chest', 'triceps', 'front_deltoid'],
    movementPattern: 'horizontal_push',
    equipment: 'plate_loaded_machine',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'incline_push_up',
    name: '上斜俯卧撑',
    phase: 'main',
    targetMuscles: ['chest', 'triceps', 'front_deltoid'],
    movementPattern: 'horizontal_push',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'seated_row_machine',
    name: '坐姿划船机',
    phase: 'main',
    targetMuscles: ['upper_back', 'lats', 'biceps'],
    movementPattern: 'horizontal_pull',
    equipment: 'pin_loaded_machine',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'chest_supported_row_machine',
    name: '对握胸托划船机',
    phase: 'main',
    targetMuscles: ['upper_back', 'lats', 'biceps'],
    movementPattern: 'horizontal_pull',
    equipment: 'plate_loaded_machine',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'low_cable_row',
    name: '双头绳低位绳索划船',
    phase: 'main',
    targetMuscles: ['upper_back', 'lats', 'biceps'],
    movementPattern: 'horizontal_pull',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'lat_pulldown_machine',
    name: '高位下拉机',
    phase: 'main',
    targetMuscles: ['lats', 'upper_back', 'biceps'],
    movementPattern: 'vertical_pull',
    equipment: 'pin_loaded_machine',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'assisted_pull_up',
    name: '助力引体向上',
    phase: 'main',
    targetMuscles: ['lats', 'upper_back', 'biceps'],
    movementPattern: 'vertical_pull',
    equipment: 'assisted_machine',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '8-10' }
  },
  {
    id: 'single_arm_cable_pulldown',
    name: '单臂绳索下拉',
    phase: 'main',
    targetMuscles: ['lats', 'upper_back', 'biceps'],
    movementPattern: 'vertical_pull',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'leg_press_machine',
    name: '腿举机',
    phase: 'main',
    targetMuscles: ['quadriceps', 'glutes'],
    movementPattern: 'knee_dominant',
    equipment: 'plate_loaded_machine',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'hack_squat_machine',
    name: '哈克深蹲机',
    phase: 'main',
    targetMuscles: ['quadriceps', 'glutes'],
    movementPattern: 'knee_dominant',
    equipment: 'plate_loaded_machine',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'goblet_squat',
    name: '高脚杯深蹲',
    phase: 'main',
    targetMuscles: ['quadriceps', 'glutes'],
    movementPattern: 'knee_dominant',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'leg_curl_machine',
    name: '腿弯举机',
    phase: 'main',
    targetMuscles: ['hamstrings'],
    movementPattern: 'knee_flexion',
    equipment: 'pin_loaded_machine',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'cable_leg_curl',
    name: '绳索腿弯举',
    phase: 'main',
    targetMuscles: ['hamstrings'],
    movementPattern: 'knee_flexion',
    equipment: 'cable',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'stability_ball_leg_curl',
    name: '瑞士球腿弯举',
    phase: 'main',
    targetMuscles: ['hamstrings', 'glutes'],
    movementPattern: 'knee_flexion',
    equipment: 'stability_ball',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'shoulder_press_machine',
    name: '坐姿推肩机',
    phase: 'main',
    targetMuscles: ['shoulders', 'triceps'],
    movementPattern: 'vertical_push',
    equipment: 'pin_loaded_machine',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'landmine_press',
    name: '地雷管推举',
    phase: 'main',
    targetMuscles: ['shoulders', 'triceps'],
    movementPattern: 'vertical_push',
    equipment: 'barbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'single_arm_cable_press',
    name: '单臂绳索推举',
    phase: 'main',
    targetMuscles: ['shoulders', 'triceps'],
    movementPattern: 'vertical_push',
    equipment: 'cable',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'cable_face_pull',
    name: '绳索面拉',
    phase: 'main',
    targetMuscles: ['upper_back', 'rear_deltoid', 'external_rotators'],
    movementPattern: 'external_rotation',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '12-15' }
  },
  {
    id: 'reverse_pec_deck',
    name: '反向蝴蝶机',
    phase: 'main',
    targetMuscles: ['upper_back', 'rear_deltoid'],
    movementPattern: 'external_rotation',
    equipment: 'pin_loaded_machine',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '12-15' }
  },
  {
    id: 'cable_external_rotation',
    name: '绳索肩外旋',
    phase: 'main',
    targetMuscles: ['external_rotators', 'rear_deltoid'],
    movementPattern: 'external_rotation',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: '12-15' }
  },
  {
    id: 'hip_thrust_machine',
    name: '臀推机',
    phase: 'main',
    targetMuscles: ['glutes', 'hamstrings'],
    movementPattern: 'hip_extension',
    equipment: 'plate_loaded_machine',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'cable_pull_through',
    name: '绳索髋铰链',
    phase: 'main',
    targetMuscles: ['glutes', 'hamstrings'],
    movementPattern: 'hip_extension',
    equipment: 'cable',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'barbell_bench_press',
    name: '杠铃卧推',
    phase: 'main',
    targetMuscles: ['chest', 'triceps', 'front_deltoid'],
    movementPattern: 'horizontal_push',
    equipment: 'barbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'incline_dumbbell_press',
    name: '上斜哑铃卧推',
    phase: 'main',
    targetMuscles: ['chest', 'triceps', 'front_deltoid'],
    movementPattern: 'horizontal_push',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'assisted_dip',
    name: '助力双杠臂屈伸',
    phase: 'main',
    targetMuscles: ['chest', 'triceps', 'front_deltoid'],
    movementPattern: 'horizontal_push',
    equipment: 'assisted_machine',
    postureBenefits: [],
    prescription: { sets: 2, reps: '8-10' }
  },
  {
    id: 'lying_triceps_extension',
    name: '仰卧臂屈伸',
    phase: 'main',
    targetMuscles: ['triceps'],
    movementPattern: 'elbow_extension',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'cable_y_raise',
    name: '绳索 Y 字侧平举',
    phase: 'main',
    targetMuscles: ['shoulders', 'upper_back'],
    movementPattern: 'shoulder_abduction',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: '12-15' }
  },
  {
    id: 'neutral_grip_lat_pulldown',
    name: '对握高位下拉',
    phase: 'main',
    targetMuscles: ['lats', 'upper_back', 'biceps'],
    movementPattern: 'vertical_pull',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'single_arm_cable_row',
    name: '单臂绳索划船',
    phase: 'main',
    targetMuscles: ['upper_back', 'lats', 'biceps'],
    movementPattern: 'horizontal_pull',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'wide_elbow_seated_row',
    name: '坐姿开肘划船',
    phase: 'main',
    targetMuscles: ['upper_back', 'rear_deltoid', 'biceps'],
    movementPattern: 'horizontal_pull',
    equipment: 'cable',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: '12-15' }
  },
  {
    id: 'cable_biceps_curl',
    name: '绳索弯举',
    phase: 'main',
    targetMuscles: ['biceps'],
    movementPattern: 'elbow_flexion',
    equipment: 'cable',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'single_leg_deadlift',
    name: '单腿硬拉',
    phase: 'main',
    targetMuscles: ['glutes', 'hamstrings', 'core'],
    movementPattern: 'hip_hinge',
    equipment: 'dumbbell',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 2, reps: '8-10' }
  },
  {
    id: 'bulgarian_split_squat',
    name: '保加利亚分腿蹲',
    phase: 'main',
    targetMuscles: ['quadriceps', 'glutes'],
    movementPattern: 'knee_dominant',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-10' }
  },
  {
    id: 'front_squat',
    name: '杠铃前蹲',
    phase: 'main',
    targetMuscles: ['quadriceps', 'glutes', 'core'],
    movementPattern: 'knee_dominant',
    equipment: 'barbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-10' }
  },
  {
    id: 'romanian_deadlift',
    name: '罗马尼亚硬拉',
    phase: 'main',
    targetMuscles: ['hamstrings', 'glutes', 'lower_back'],
    movementPattern: 'hip_hinge',
    equipment: 'barbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-10' }
  },
  {
    id: 'back_extension',
    name: '背伸',
    phase: 'main',
    targetMuscles: ['glutes', 'hamstrings', 'lower_back'],
    movementPattern: 'hip_extension',
    equipment: 'other',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'cable_triceps_pushdown',
    name: '绳索三头肌下压',
    phase: 'main',
    targetMuscles: ['triceps'],
    movementPattern: 'elbow_extension',
    equipment: 'cable',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'dumbbell_row',
    name: '单臂哑铃划船',
    phase: 'main',
    targetMuscles: ['upper_back', 'lats', 'biceps'],
    movementPattern: 'horizontal_pull',
    equipment: 'dumbbell',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'resistance_band_row',
    name: '弹力带划船',
    phase: 'main',
    targetMuscles: ['upper_back', 'lats', 'biceps'],
    movementPattern: 'horizontal_pull',
    equipment: 'resistance_band',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '12-15' }
  },
  {
    id: 'resistance_band_pullover',
    name: '弹力带下拉',
    phase: 'main',
    targetMuscles: ['lats', 'upper_back', 'biceps'],
    movementPattern: 'vertical_pull',
    equipment: 'resistance_band',
    postureBenefits: ['hunchback'],
    prescription: { sets: 3, reps: '10-15' }
  },
  {
    id: 'resistance_band_chest_press',
    name: '弹力带站姿推胸',
    phase: 'main',
    targetMuscles: ['chest', 'triceps', 'front_deltoid'],
    movementPattern: 'horizontal_push',
    equipment: 'resistance_band',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-15' }
  },
  {
    id: 'dumbbell_pullover',
    name: '哑铃仰卧上拉',
    phase: 'main',
    targetMuscles: ['lats', 'chest', 'triceps'],
    movementPattern: 'vertical_pull',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'resistance_band_overhead_press',
    name: '弹力带推举',
    phase: 'main',
    targetMuscles: ['front_deltoid', 'side_deltoid', 'triceps'],
    movementPattern: 'vertical_push',
    equipment: 'resistance_band',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'resistance_band_deadlift',
    name: '弹力带髋铰链硬拉',
    phase: 'main',
    targetMuscles: ['hamstrings', 'glutes', 'lower_back'],
    movementPattern: 'hip_hinge',
    equipment: 'resistance_band',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'resistance_band_hip_thrust',
    name: '弹力带臀桥',
    phase: 'main',
    targetMuscles: ['glutes', 'hamstrings'],
    movementPattern: 'hip_extension',
    equipment: 'resistance_band',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '12-15' }
  },
  {
    id: 'resistance_band_biceps_curl',
    name: '弹力带弯举',
    phase: 'main',
    targetMuscles: ['biceps'],
    movementPattern: 'elbow_flexion',
    equipment: 'resistance_band',
    postureBenefits: [],
    prescription: { sets: 2, reps: '12-15' }
  },
  {
    id: 'resistance_band_triceps_extension',
    name: '弹力带臂屈伸',
    phase: 'main',
    targetMuscles: ['triceps'],
    movementPattern: 'elbow_extension',
    equipment: 'resistance_band',
    postureBenefits: [],
    prescription: { sets: 2, reps: '12-15' }
  },
  {
    id: 'resistance_band_squat',
    name: '弹力带深蹲',
    phase: 'main',
    targetMuscles: ['quadriceps', 'glutes'],
    movementPattern: 'knee_dominant',
    equipment: 'resistance_band',
    postureBenefits: [],
    prescription: { sets: 3, reps: '10-15' }
  },
  {
    id: 'dumbbell_shoulder_press',
    name: '坐姿哑铃推举',
    phase: 'main',
    targetMuscles: ['front_deltoid', 'side_deltoid', 'triceps'],
    movementPattern: 'vertical_push',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'dumbbell_biceps_curl',
    name: '哑铃弯举',
    phase: 'main',
    targetMuscles: ['biceps'],
    movementPattern: 'elbow_flexion',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'dumbbell_triceps_extension',
    name: '哑铃臂屈伸',
    phase: 'main',
    targetMuscles: ['triceps'],
    movementPattern: 'elbow_extension',
    equipment: 'dumbbell',
    postureBenefits: [],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'dumbbell_reverse_fly',
    name: '俯身哑铃反向飞鸟',
    phase: 'main',
    targetMuscles: ['rear_deltoid', 'upper_back'],
    movementPattern: 'horizontal_abduction',
    equipment: 'dumbbell',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: '12-15' }
  },
  {
    id: 'dumbbell_romanian_deadlift',
    name: '哑铃罗马尼亚硬拉',
    phase: 'main',
    targetMuscles: ['hamstrings', 'glutes', 'lower_back'],
    movementPattern: 'hip_hinge',
    equipment: 'dumbbell',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '8-12' }
  },
  {
    id: 'dumbbell_hip_thrust',
    name: '哑铃臀推',
    phase: 'main',
    targetMuscles: ['glutes', 'hamstrings'],
    movementPattern: 'hip_extension',
    equipment: 'dumbbell',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'bodyweight_split_squat',
    name: '扶稳徒手分腿蹲',
    phase: 'main',
    targetMuscles: ['quadriceps', 'glutes'],
    movementPattern: 'knee_dominant',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, reps: '8-10 / 侧' }
  },
  {
    id: 'single_leg_glute_bridge',
    name: '单腿臀桥',
    phase: 'main',
    targetMuscles: ['glutes', 'hamstrings', 'core'],
    movementPattern: 'hip_extension',
    equipment: 'bodyweight',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 2, reps: '8-10 / 侧' }
  },
  {
    id: 'pike_push_up',
    name: '屈髋俯卧撑',
    phase: 'main',
    targetMuscles: ['front_deltoid', 'triceps'],
    movementPattern: 'vertical_push',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, reps: '6-10' }
  },
  {
    id: 'prone_y_raise',
    name: '俯卧 Y 字抬臂',
    phase: 'main',
    targetMuscles: ['upper_back', 'rear_deltoid'],
    movementPattern: 'scapular_control',
    equipment: 'bodyweight',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'prone_w_raise',
    name: '俯卧 W 字收肩胛',
    phase: 'main',
    targetMuscles: ['upper_back', 'rear_deltoid'],
    movementPattern: 'scapular_control',
    equipment: 'bodyweight',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'prone_t_raise',
    name: '俯卧 T 字抬臂',
    phase: 'main',
    targetMuscles: ['upper_back', 'rear_deltoid'],
    movementPattern: 'horizontal_abduction',
    equipment: 'bodyweight',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'close_grip_push_up',
    name: '窄距上斜俯卧撑',
    phase: 'main',
    targetMuscles: ['chest', 'triceps'],
    movementPattern: 'horizontal_push',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, reps: '8-12' }
  },
  {
    id: 'single_leg_balance',
    name: '单腿站立平衡',
    phase: 'activation',
    targetMuscles: ['glutes', 'ankle_stabilizers'],
    movementPattern: 'balance',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, durationSeconds: 20 }
  },
  {
    id: 'calf_raise',
    name: '扶稳提踵',
    phase: 'activation',
    targetMuscles: ['calves', 'ankle_stabilizers'],
    movementPattern: 'ankle_plantar_flexion',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, reps: 12 }
  },
  {
    id: 'band_external_rotation',
    name: '弹力带肩外旋',
    phase: 'activation',
    targetMuscles: ['external_rotators'],
    movementPattern: 'external_rotation',
    equipment: 'resistance_band',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, reps: 12 }
  },
  {
    id: 'doorway_chest_stretch',
    name: '门框胸肌拉伸',
    phase: 'stretch',
    targetMuscles: ['chest', 'front_shoulder'],
    movementPattern: 'static_stretch',
    equipment: 'bodyweight',
    postureBenefits: ['hunchback'],
    prescription: { sets: 2, durationSeconds: 30 }
  },
  {
    id: 'half_kneeling_hip_flexor_stretch',
    name: '半跪髋屈肌拉伸',
    phase: 'stretch',
    targetMuscles: ['hip_flexors'],
    movementPattern: 'static_stretch',
    equipment: 'bodyweight',
    postureBenefits: ['anterior_pelvic_tilt'],
    prescription: { sets: 2, durationSeconds: 30 }
  },
  {
    id: 'child_pose_lat_stretch',
    name: '婴儿式背阔肌拉伸',
    phase: 'stretch',
    targetMuscles: ['lats', 'lower_back'],
    movementPattern: 'static_stretch',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, durationSeconds: 30 }
  },
  {
    id: 'hamstring_stretch',
    name: '腘绳肌拉伸',
    phase: 'stretch',
    targetMuscles: ['hamstrings'],
    movementPattern: 'static_stretch',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, durationSeconds: 30 }
  },
  {
    id: 'calf_stretch',
    name: '小腿靠墙拉伸',
    phase: 'stretch',
    targetMuscles: ['calves'],
    movementPattern: 'static_stretch',
    equipment: 'bodyweight',
    postureBenefits: [],
    prescription: { sets: 2, durationSeconds: 30 }
  },
  {
    id: 'single_arm_machine_row', name: '单臂固定器械划船', phase: 'main',
    targetMuscles: ['upper_back', 'lats', 'biceps'], movementPattern: 'horizontal_pull',
    equipment: 'machine', postureBenefits: ['hunchback'], prescription: { sets: 3, reps: '10-12' }
  },
  {
    id: 'lying_overhead_triceps_extension', name: '仰卧过顶臂屈伸', phase: 'main',
    targetMuscles: ['triceps'], movementPattern: 'elbow_extension',
    equipment: 'dumbbell', postureBenefits: [], prescription: { sets: 2, reps: '12-15' }
  },
  {
    id: 'shoulder_flexion_cable_curl', name: '肩屈位绳索弯举', phase: 'main',
    targetMuscles: ['biceps'], movementPattern: 'elbow_flexion',
    equipment: 'cable', postureBenefits: [], prescription: { sets: 2, reps: '10-12' }
  },
  {
    id: 'warmup_arm_circles', name: '动态扩胸热身', phase: 'activation',
    targetMuscles: ['shoulders', 'chest'], movementPattern: 'shoulder_mobility',
    equipment: 'bodyweight', postureBenefits: ['hunchback'], prescription: { sets: 2, reps: 12 },
    cue: '沉肩放松，双臂有控制地向两侧后方打开胸廓，温和激活肩前侧与胸肌。'
  },
  {
    id: 'warmup_band_external_rotation', name: '站姿肩外旋激活', phase: 'activation',
    targetMuscles: ['external_rotators', 'shoulders'], movementPattern: 'shoulder_rotation',
    equipment: 'cable', postureBenefits: ['hunchback'], prescription: { sets: 2, reps: 12 },
    cue: '大臂贴紧肋侧屈肘 90°，使用弹力带或轻绳索向外水平旋转，激活肩袖肌群。'
  },
  {
    id: 'warmup_band_internal_rotation', name: '坐姿肩内旋激活', phase: 'activation',
    targetMuscles: ['shoulders', 'chest'], movementPattern: 'shoulder_rotation',
    equipment: 'cable', postureBenefits: [], prescription: { sets: 2, reps: 12 },
    cue: '大臂贴身屈肘 90°，轻阻力缓慢向腹前内旋并控制回程，稳定肩前侧。'
  },
  {
    id: 'warmup_band_chest_fly', name: '弹力带旋转推胸激活', phase: 'activation',
    targetMuscles: ['chest', 'front_deltoid'], movementPattern: 'horizontal_push',
    equipment: 'resistance_band', postureBenefits: [], prescription: { sets: 2, reps: 12 },
    cue: '挺胸沉肩，单臂配合轻微转体向胸前弧线推拢，提前建立胸大肌发力感。'
  },
  {
    id: 'warmup_cat_cow', name: '跪姿背阔与胸椎伸展', phase: 'activation',
    targetMuscles: ['upper_back', 'lats'], movementPattern: 'thoracic_mobility',
    equipment: 'bodyweight', postureBenefits: ['hunchback'], prescription: { sets: 2, reps: 10 },
    cue: '跪姿双臂前伸配合呼吸，下压胸口打开胸椎并充分舒展背阔肌。'
  },
  {
    id: 'warmup_band_straight_arm_pulldown', name: '弹力带窄距下拉激活', phase: 'activation',
    targetMuscles: ['lats', 'upper_back'], movementPattern: 'vertical_pull',
    equipment: 'resistance_band', postureBenefits: ['hunchback'], prescription: { sets: 2, reps: 12 },
    cue: '沉肩收核心，用背阔肌带动弹力带沿身体前侧下拉至胸口上方停顿 1 秒。'
  },
  {
    id: 'warmup_bird_dog', name: '背部伸展与核心激活', phase: 'activation',
    targetMuscles: ['core', 'lower_back', 'glutes'], movementPattern: 'core_stability',
    equipment: 'bodyweight', postureBenefits: ['anterior_pelvic_tilt'], prescription: { sets: 2, reps: 10 },
    cue: '保持核心收紧与脊柱中立，温和伸展背部后链，避免腰椎过度反弓。'
  },
  {
    id: 'warmup_ankle_circles', name: '踝绕环活动度热身', phase: 'activation',
    targetMuscles: ['quadriceps', 'hamstrings'], movementPattern: 'ankle_mobility',
    equipment: 'bodyweight', postureBenefits: [], prescription: { sets: 1, durationSeconds: 30 },
    cue: '脚尖顺逆时针大幅缓慢绕环，提前改善下蹲所需的踝背屈幅度。'
  },
  {
    id: 'warmup_side_lunge', name: '行进高抬膝弓步开髋', phase: 'activation',
    targetMuscles: ['glutes', 'quadriceps', 'hamstrings'], movementPattern: 'hip_mobility',
    equipment: 'bodyweight', postureBenefits: [], prescription: { sets: 2, reps: 10 },
    cue: '先高抬膝激活屈髋肌，再平稳迈出成弓步沉髋，打开髋关节前后侧。'
  },
  {
    id: 'warmup_frog_squat', name: '弹力带深蹲热身激活', phase: 'activation',
    targetMuscles: ['quadriceps', 'glutes'], movementPattern: 'squat',
    equipment: 'resistance_band', postureBenefits: [], prescription: { sets: 2, reps: 10 },
    cue: '踩稳弹力带保持膝盖微向外对准脚尖，匀速下蹲唤醒股四头肌与臀腿。'
  },
  {
    id: 'warmup_wrist_mobility', name: '弹力带反向腕部热身', phase: 'activation',
    targetMuscles: ['biceps', 'triceps'], movementPattern: 'wrist_mobility',
    equipment: 'resistance_band', postureBenefits: [], prescription: { sets: 1, durationSeconds: 30 },
    cue: '小臂固定采用轻弹力带缓慢伸展屈曲腕关节，缓解举重前腕肘紧绷。'
  },
  {
    id: 'warmup_torso_twist', name: '屈膝仰卧胸腰转体', phase: 'activation',
    targetMuscles: ['core', 'upper_back', 'glutes'], movementPattern: 'thoracic_mobility',
    equipment: 'bodyweight', postureBenefits: ['hunchback'], prescription: { sets: 2, reps: 10 },
    cue: '仰卧屈膝双肩贴地，骨盆带膝缓慢左右旋转，安全松动胸腰椎。'
  },
  {
    id: 'warmup_jumping_jack', name: '开合跳跃全身升温', phase: 'activation',
    targetMuscles: ['quadriceps', 'shoulders', 'core'], movementPattern: 'cardio_warmup',
    equipment: 'bodyweight', postureBenefits: [], prescription: { sets: 2, durationSeconds: 30 },
    cue: '前脚掌轻落地并保持平稳呼吸，快速提升心率与全身温度。'
  },
  {
    id: 'warmup_mountain_lunge', name: '登山跑动态热身', phase: 'activation',
    targetMuscles: ['glutes', 'hamstrings', 'core'], movementPattern: 'hip_mobility',
    equipment: 'bodyweight', postureBenefits: ['anterior_pelvic_tilt'], prescription: { sets: 2, reps: 10 },
    cue: '平板支撑位收紧核心，交替提膝向胸口靠拢，快速唤醒腹肌与髋屈肌。'
  },
  {
    id: 'warmup_overhead_squat', name: '尺蠖爬行动态全身热身', phase: 'activation',
    targetMuscles: ['quadriceps', 'glutes', 'upper_back'], movementPattern: 'hinge',
    equipment: 'bodyweight', postureBenefits: ['hunchback'], prescription: { sets: 2, reps: 8 },
    cue: '双手触地缓慢前爬至平板支撑再走脚跟进，一站串联腘绳肌、核心与肩稳定。'
  }
].map((exercise) => Object.freeze({
  ...exercise,
  targetMuscles: Object.freeze(exercise.targetMuscles.slice()),
  postureBenefits: Object.freeze(exercise.postureBenefits.slice()),
  prescription: Object.freeze({ ...exercise.prescription })
})))

const EXERCISE_BY_ID = Object.freeze(
  EXERCISES.reduce((map, exercise) => {
    map[exercise.id] = exercise
    return map
  }, {})
)

function getExerciseById(id) {
  return EXERCISE_BY_ID[id] || null
}

module.exports = {
  EXERCISES,
  EXERCISE_BY_ID,
  getExerciseById
}
