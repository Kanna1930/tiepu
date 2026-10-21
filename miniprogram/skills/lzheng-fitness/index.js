const {
  assessPosture,
  assessProfile,
  calculateBMI
} = require('./engine/assessment')
const {
  estimateOneRepMax,
  recommendStartingLoad
} = require('./calculators/one-rep-max')
const { generatePersonalizedPlan } = require('./engine/generator')
const {
  findSubstitutions,
  substituteExercise
} = require('./engine/substitution')

const LzhengFitness = Object.freeze({
  assessPosture,
  assessProfile,
  calculateBMI,
  estimateOneRepMax,
  findSubstitutions,
  generatePersonalizedPlan,
  recommendStartingLoad,
  substituteExercise
})

module.exports = {
  LzhengFitness,
  ...LzhengFitness
}
