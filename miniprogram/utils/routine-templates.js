const taxonomy = require('../skills/lzheng-fitness/rules/exercise-taxonomy')
const plans = require('./training-plan')
const media = require('./plan-media')

// Editable examples reuse the existing catalog defaults; they never prescribe a load.
const templates = [
  { id: 'upper-machines', title: '上肢器械示例', ids: ['chest_press_machine', 'seated_row_machine', 'lat_pulldown_machine'] },
  { id: 'lower-machines', title: '下肢器械示例', ids: ['leg_press_machine', 'leg_curl_machine', 'hip_thrust_machine'] }
]
function list() { return templates.map(item => ({ id: item.id, title: item.title })) }
function create(id) {
  const template = templates.find(item => item.id === id)
  if (!template) throw Error('模板不存在，请返回重新选择。')
  return { title: template.title, exercises: template.ids.map(id => {
    const ex = taxonomy.getExerciseById(id), teaching = media.teaching(id), weightMeaning = plans.meaning(ex)
    return { id, name: ex.name, equipment: ex.equipment, weightMeaning, sets: ex.prescription.sets,
      targetReps: String(ex.prescription.reps || ''), restSeconds: 90, kind: 'work', group: '',
      mediaId: teaching ? teaching.id : '', cue: '',
      meaningIndex: ['external', 'per_dumbbell', 'bodyweight_added', 'assistance'].indexOf(weightMeaning), kindIndex: 0 }
  }) }
}
module.exports = { list, create }
