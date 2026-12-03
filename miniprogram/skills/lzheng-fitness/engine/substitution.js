const { EXERCISES, getExerciseById } = require('../rules/exercise-taxonomy')
const { normalizePostureIssues } = require('../rules/posture-corrections')
const { recommendStartingLoad } = require('../calculators/one-rep-max')
const { exerciseGuidance, getCoachingCue } = require('./coaching')
const planMedia = require('../rules/plan-media')

function normalizeExercise(exercise) {
  if (typeof exercise === 'string') {
    const found = getExerciseById(exercise)
    if (!found) throw new RangeError(`未找到动作：${exercise}`)
    return found
  }
  if (!exercise || typeof exercise !== 'object') {
    throw new TypeError('exercise 必须是动作 ID 或动作对象')
  }

  const catalogExercise = exercise.id ? getExerciseById(exercise.id) : null
  return catalogExercise || exercise
}

function countMuscleOverlap(source, candidate) {
  const sourceMuscles = new Set(source.targetMuscles || [])
  return (candidate.targetMuscles || []).filter((muscle) => sourceMuscles.has(muscle)).length
}

function scoreCandidate(source, candidate, postureIssues) {
  if (candidate.id === source.id || candidate.phase !== source.phase) return -Infinity
  if (candidate.movementPattern !== source.movementPattern) return -Infinity

  let score = 0
  if (candidate.movementPattern === source.movementPattern) score += 12
  score += countMuscleOverlap(source, candidate) * 4
  if (candidate.equipment !== source.equipment) score += 2

  postureIssues.forEach((issue) => {
    if ((candidate.postureBenefits || []).includes(issue)) score += 3
  })

  return score
}

function buildMatchReason(source, candidate) {
  const reasons = []
  if (candidate.movementPattern === source.movementPattern) reasons.push('同运动轨迹')
  if (countMuscleOverlap(source, candidate) > 0) reasons.push('同目标肌群')
  if (candidate.equipment !== source.equipment) reasons.push('不同器械来源')
  return reasons.join('、') || '相近动作模式'
}

function findSubstitutions(exercise, options = {}) {
  const source = normalizeExercise(exercise)
  const postureIssues = normalizePostureIssues(options.postureIssues || options.posture_issues)
  const limit = Math.max(1, Math.min(Number(options.limit) || 2, 10))

  return EXERCISES
    .map((candidate) => ({
      candidate,
      score: scoreCandidate(source, candidate, postureIssues)
    }))
    .filter((match) => Number.isFinite(match.score) && match.score > 0 && planMedia.allowedEquipment(options.trainingEnvironment || options.training_environment, match.candidate.equipment))
    .sort((left, right) => (options.preferMedia ? Number(planMedia.hasMedia(right.candidate.id)) - Number(planMedia.hasMedia(left.candidate.id)) : 0) || right.score - left.score || left.candidate.id.localeCompare(right.candidate.id))
    .slice(0, limit)
    .map(({ candidate, score }) => ({
      id: candidate.id,
      name: candidate.name,
      targetMuscles: candidate.targetMuscles.slice(),
      movementPattern: candidate.movementPattern,
      equipment: candidate.equipment,
      score,
      reason: buildMatchReason(source, candidate),
      replaces: source.id
    }))
}

function substituteExercise(exercise, replacementId, options = {}) {
  const source = normalizeExercise(exercise)
  const allowed = findSubstitutions(source, { ...options, limit: 10 })
  const match = allowed.find((candidate) => candidate.id === replacementId)
  if (!match) {
    throw new RangeError(`${replacementId} 不是 ${source.id} 的有效平替动作`)
  }

  const replacement = getExerciseById(replacementId)
  const result = {
    ...replacement,
    targetMuscles: replacement.targetMuscles.slice(),
    postureBenefits: replacement.postureBenefits.slice(),
    prescription: exercise.prescription
      ? { ...exercise.prescription }
      : { ...replacement.prescription },
    substitution: {
      replaces: source.id,
      reason: match.reason
    }
  }
  result.guidance = exerciseGuidance(replacement, result.prescription.rpe || 6)
  result.coachingCue = getCoachingCue(replacement.id)
  result.prescription.restSeconds = result.guidance.restSeconds
  // A substitute must not inherit the original variant's lesson or kilograms.
  delete result.prescription.startingLoad
  delete result.prescription.durationSeconds
  // A different movement uses its own repetitions; sets/RPE remain the user's
  // selected workload, not the previous variant's special rep prescription.
  if (replacement.prescription.reps) result.prescription.reps = replacement.prescription.reps
  else if (replacement.prescription.durationSeconds) { result.prescription.durationSeconds = replacement.prescription.durationSeconds; delete result.prescription.reps }

  const bodyWeightKg = options.bodyWeightKg ?? options.weightKg ?? options.weight
  const primaryGoal = options.primaryGoal ?? options.primary_goal
  const goalMultiplier = primaryGoal === 'fat_loss' ? 0.9 : primaryGoal === 'posture_correction' ? 0.95 : 1
  if (bodyWeightKg && !['bodyweight', 'resistance_band', 'assisted_machine'].includes(replacement.equipment)) {
    result.prescription.startingLoad = recommendStartingLoad({
      bodyWeightKg,
      fitnessLevel: options.fitnessLevel ?? options.fitness_level,
      gender: options.gender,
      goalMultiplier,
      exerciseId: replacement.id,
      movementPattern: replacement.movementPattern
    })
  }

  return result
}

module.exports = {
  findSubstitutions,
  substituteExercise
}
