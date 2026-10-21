var catalog = require('../data/recognition-catalog')
var library = require('./exercise-library')
var VERSION = catalog.version
function find(id) { return catalog.filter(function (item) { return item.id === id })[0] || null }
function actions(id) {
  var item = find(id)
  return item ? item.exerciseIds.map(function (key) { return library.find(key) }).filter(Boolean) : []
}
function getEquipmentById(id) {
  var item = find(id)
  if (!item) return null
  var exercises = actions(id), muscles = []
  exercises.forEach(function (row) { row.targetMuscles.forEach(function (muscle) { if (muscles.indexOf(muscle) < 0) muscles.push(muscle) }) })
  var guide = require('../data/equipment').getEquipmentById(id)
  var labels = { free_barbell: '杠铃训练架', guided_barbell: '导轨杠铃器械', fixed_machine: '固定器械', cable: '绳索器械', cardio: '有氧器械' }
  return Object.assign({}, item, { category: guide ? guide.category : labels[item.resistancePath] || '其他器械',
    hasAdjustmentGuide: !!guide, difficulty: exercises.length + ' 个关联动作', targetMuscles: muscles })
}
module.exports = { VERSION: VERSION, find: find, actions: actions, getEquipmentById: getEquipmentById,
  listEquipment: function () { return catalog.slice() } }
