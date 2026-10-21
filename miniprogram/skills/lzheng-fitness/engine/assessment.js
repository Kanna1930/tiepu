const {
  POSTURE_RULES,
  normalizePostureIssues
} = require('../rules/posture-corrections')

const BMI_CATEGORIES = Object.freeze([
  { maxExclusive: 18.5, id: 'underweight', label: '偏低' },
  { maxExclusive: 24, id: 'normal', label: '正常' },
  { maxExclusive: 28, id: 'overweight', label: '偏高' },
  { maxExclusive: Infinity, id: 'high', label: '较高' }
])

function toFiniteNumber(value, fieldName) {
  const number = Number(value)
  if (!Number.isFinite(number)) {
    throw new TypeError(`${fieldName} 必须是有效数字`)
  }
  return number
}

function calculateBMI(heightCm, weightKg) {
  const height = toFiniteNumber(heightCm, 'heightCm')
  const weight = toFiniteNumber(weightKg, 'weightKg')

  if (height < 100 || height > 250) {
    throw new RangeError('heightCm 应在 100 至 250 厘米之间')
  }
  if (weight < 30 || weight > 350) {
    throw new RangeError('weightKg 应在 30 至 350 千克之间')
  }

  const value = Number((weight / ((height / 100) ** 2)).toFixed(1))
  const category = BMI_CATEGORIES.find((item) => value < item.maxExclusive)

  return {
    value,
    category: category.id,
    categoryLabel: category.label,
    unit: 'kg/m²'
  }
}

function assessPosture(postureIssues) {
  const issues = normalizePostureIssues(postureIssues)
  const recognizedIssues = issues.filter((issue) => POSTURE_RULES[issue])
  const recommendations = recognizedIssues.map((issue) => {
    const rule = POSTURE_RULES[issue]
    return {
      issue: rule.id,
      label: rule.label,
      strengthen: rule.strengthen.slice(),
      stretch: rule.stretch.slice(),
      activationExerciseIds: rule.activationExerciseIds.slice(),
      stretchExerciseIds: rule.stretchExerciseIds.slice(),
      preferredMovementPatterns: rule.preferredMovementPatterns.slice(),
      cautions: rule.cautions.slice(),
      pullToPushRatio: rule.pullToPushRatio || null,
      maxPushRpe: rule.maxPushRpe || null
    }
  })

  return {
    status: recognizedIssues.length ? 'attention' : 'clear',
    issues,
    recognizedIssues,
    flags: {
      hunchback: recognizedIssues.includes('hunchback'),
      anteriorPelvicTilt: recognizedIssues.includes('anterior_pelvic_tilt'),
      forwardHead: recognizedIssues.includes('forward_head'),
      hipStiffness: recognizedIssues.includes('hip_stiffness'),
      kneeControl: recognizedIssues.includes('knee_control'),
      ankleStability: recognizedIssues.includes('ankle_stability'),
      asymmetry: recognizedIssues.includes('asymmetry')
    },
    recommendations,
    disclaimer: '本结果用于训练编排筛查，不构成医疗诊断。疼痛或功能受限时请停止训练并寻求专业评估。'
  }
}

function assessProfile(profile = {}) {
  const heightCm = profile.heightCm ?? profile.height
  const weightKg = profile.weightKg ?? profile.weight
  const postureIssues = profile.postureIssues ?? profile.posture_issues ?? []

  return {
    schemaVersion: '1.0',
    offline: true,
    bmi: calculateBMI(heightCm, weightKg),
    posture: assessPosture(postureIssues)
  }
}

module.exports = {
  BMI_CATEGORIES,
  assessPosture,
  assessProfile,
  calculateBMI
}
