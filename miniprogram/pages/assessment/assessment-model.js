const DEFAULT_FORM = Object.freeze({
  gender: 'male',
  height: '175',
  weight: '70',
  fitnessLevel: 'beginner',
  primaryGoal: 'posture_correction',
  durationMinutes: 45,
  daysPerWeek: 3,
  trainingMode: 'full_body',
  trainingEnvironment: 'gym',
  dailyActivity: 'mixed',
  postureIssues: []
})

const POSTURE_OPTIONS = Object.freeze([
  { value: 'hunchback', label: '驼背 / 圆肩' },
  { value: 'forward_head', label: '头前伸 / 颈肩紧张' },
  { value: 'anterior_pelvic_tilt', label: '骨盆前倾' },
  { value: 'hip_stiffness', label: '久坐后腰髋僵硬' },
  { value: 'knee_control', label: '下蹲时膝盖容易内扣' },
  { value: 'ankle_stability', label: '足踝稳定 / 足弓支撑' },
  { value: 'asymmetry', label: '左右发力或活动不太对称' }
])

function buildPostureOptions(selectedIssues) {
  const selected = Array.isArray(selectedIssues) ? selectedIssues : []
  return POSTURE_OPTIONS.map((option) => ({
    ...option,
    checked: selected.includes(option.value)
  }))
}

function normalizeSavedForm(profile) {
  if (!profile || typeof profile !== 'object') return { ...DEFAULT_FORM }

  const savedTrainingMode = profile.training_mode ?? profile.trainingMode
  const trainingMode = ['full_body', 'push_pull_legs'].includes(savedTrainingMode)
    ? savedTrainingMode
    : DEFAULT_FORM.trainingMode
  return {
    gender: profile.gender || DEFAULT_FORM.gender,
    height: String(profile.height ?? profile.heightCm ?? DEFAULT_FORM.height),
    weight: String(profile.weight ?? profile.weightKg ?? DEFAULT_FORM.weight),
    fitnessLevel: profile.fitness_level ?? profile.fitnessLevel ?? DEFAULT_FORM.fitnessLevel,
    primaryGoal: profile.primary_goal ?? profile.primaryGoal ?? DEFAULT_FORM.primaryGoal,
    durationMinutes: Number(profile.duration_minutes ?? profile.durationMinutes) || DEFAULT_FORM.durationMinutes,
    daysPerWeek: trainingMode === 'push_pull_legs' ? 3 : Number(profile.days_per_week ?? profile.daysPerWeek) || DEFAULT_FORM.daysPerWeek,
    trainingMode,
    trainingEnvironment: ['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight'].includes(profile.training_environment ?? profile.trainingEnvironment)
      ? (profile.training_environment ?? profile.trainingEnvironment)
      : DEFAULT_FORM.trainingEnvironment,
    dailyActivity: ['mostly_sitting', 'mixed', 'active'].includes(profile.daily_activity ?? profile.dailyActivity)
      ? (profile.daily_activity ?? profile.dailyActivity)
      : DEFAULT_FORM.dailyActivity,
    postureIssues: Array.isArray(profile.posture_issues ?? profile.postureIssues)
      ? (profile.posture_issues ?? profile.postureIssues).slice()
      : []
  }
}

function buildProfile(form) {
  return {
    gender: form.gender || DEFAULT_FORM.gender,
    height: Number(form.height),
    weight: Number(form.weight),
    fitness_level: form.fitnessLevel,
    primary_goal: form.primaryGoal,
    duration_minutes: Number(form.durationMinutes),
    days_per_week: Number(form.daysPerWeek),
    training_mode: form.trainingMode || DEFAULT_FORM.trainingMode,
    training_environment: form.trainingEnvironment || form.training_environment || DEFAULT_FORM.trainingEnvironment,
    daily_activity: form.dailyActivity || form.daily_activity || DEFAULT_FORM.dailyActivity,
    posture_issues: Array.isArray(form.postureIssues) ? form.postureIssues.slice() : []
  }
}

function validateAssessmentForm(form) {
  const rawEnvironment = form.trainingEnvironment ?? form.training_environment
  const rawActivity = form.dailyActivity ?? form.daily_activity
  if ((rawEnvironment !== undefined && !['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight'].includes(rawEnvironment)) ||
      (rawActivity !== undefined && !['mostly_sitting', 'mixed', 'active'].includes(rawActivity))) {
    return { valid: false, message: '请检查训练场景与日常活动选项后重试' }
  }
  const profile = buildProfile({ ...normalizeSavedForm(form), ...form })
  if (!Number.isFinite(profile.height) || profile.height < 100 || profile.height > 250) {
    return { valid: false, message: '请输入 100–250cm 的有效身高' }
  }
  if (!Number.isFinite(profile.weight) || profile.weight < 30 || profile.weight > 350) {
    return { valid: false, message: '请输入 30–350kg 的有效体重' }
  }
  if (!['male', 'female'].includes(profile.gender) ||
      !['beginner', 'intermediate'].includes(profile.fitness_level) ||
      !['posture_correction', 'fat_loss', 'general_fitness'].includes(profile.primary_goal) ||
      ![20, 30, 40, 45, 50, 60, 75, 90].includes(profile.duration_minutes) || ![2, 3, 4].includes(profile.days_per_week) ||
      !['full_body', 'push_pull_legs'].includes(profile.training_mode) ||
      !['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight'].includes(profile.training_environment) ||
      !['mostly_sitting', 'mixed', 'active'].includes(profile.daily_activity) ||
      (profile.training_mode === 'push_pull_legs' && profile.days_per_week !== 3) ||
      profile.posture_issues.some(x => !POSTURE_OPTIONS.some(option => option.value === x))) {
    return { valid: false, message: '请检查训练选项后重试' }
  }
  return { valid: true, profile }
}

module.exports = {
  DEFAULT_FORM,
  buildPostureOptions,
  buildProfile,
  normalizeSavedForm,
  validateAssessmentForm
}
