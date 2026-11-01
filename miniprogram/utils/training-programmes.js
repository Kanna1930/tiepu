const taxonomy = require('../skills/lzheng-fitness/rules/exercise-taxonomy')
const plans = require('./training-plan'), media = require('./plan-media'), journal = require('./training-store')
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
  ] }
]
function list() { const routines = journal.read().routines; return programmes.map(p => ({ id: p.id, title: p.title, description: p.description, installed: p.days.every((_, i) => routines.some(r => r.programmeId === p.id && r.programmeDay === i)) })) }
function install(id) {
  const p = programmes.find(p => p.id === id); if (!p) throw Error('这套模板不存在，请重新选择。')
  const drafts = p.days.map(([title, ids], index) => ({ title, programmeId: p.id, programmeDay: index, exercises: ids.map(id => {
    const ex = taxonomy.getExerciseById(id), teaching = media.teaching(id)
    if (!ex) throw Error('模板动作不可用，尚未加入课表。')
    return { id, name: ex.name, equipment: ex.equipment, weightMeaning: plans.meaning(ex), repsMeaning: /single_arm|single_leg|bulgarian/.test(id) ? 'per_side' : 'total',
      sets: p.sets || ex.prescription.sets, targetReps: p.reps || String(ex.prescription.reps || ''), kind: 'work', restSeconds: 90, group: '', mediaId: teaching ? teaching.id : '', cue: '' }
  }) }))
  return journal.addRoutines(drafts)
}
module.exports = { list, install }
