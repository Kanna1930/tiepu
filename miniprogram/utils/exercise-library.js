var aliases = require('../data/atlas-aliases')
var revisions = require('../data/atlas-content-revisions')
var storage = require('./storage')
var deadline = require('./request-timeout')
var env = require('../config/env').cloudEnvId
var purchased = require('./purchased-media')
var supplement = require('./opengym-library')
var index = null, byId = null
function prepareIndex() {
  if (index) return
  index = require('../data/atlas-index').map(function (row) { return { id: row[0], name: row[1], nameEn: row[2], categoryId: row[3],
    equipmentType: row[4], equipmentLabel: row[5], targetMuscles: row[6], difficulty: row[7], sourceBodyPart: row[8], sourceCategory: row[9], guideCategory: row[10] } })
  byId = Object.create(null)
  index.forEach(function (item) { byId[item.id] = item })
}
var details = null, running = {}, KEY = 'PUBLIC_ATLAS_DETAILS_ZH_V3'
function canonical(id) {
  if (typeof id !== 'string') return ''
  prepareIndex()
  if (Object.prototype.hasOwnProperty.call(byId, id) || supplement.find(id)) return id
  var alias = Object.prototype.hasOwnProperty.call(aliases, id) ? aliases[id] : ''
  return typeof alias === 'string' && Object.prototype.hasOwnProperty.call(byId, alias) ? alias : ''
}
function list() { prepareIndex(); return index.concat(supplement.list()) }
function find(id) { var key = canonical(id); return key ? byId[key] || supplement.find(key) : null }
function cache() { if (!details) details = storage.safeGet(KEY, {}); if (!details || typeof details !== 'object' || Array.isArray(details)) details = {}; return details }
function valid(record, id) {
  var base = find(id)
  if (!base || !record || record.id !== base.id || record.sourceVersion !== 'purchased-atlas-only-zh-v3' ||
      !Array.isArray(record.instructions) || !record.instructions.length || record.instructions.length > 30 ||
      record.instructions.some(function (text) { return typeof text !== 'string' || text.length > 4000 })) return null
  if (Object.prototype.hasOwnProperty.call(revisions, base.id) && record.contentRevision !== revisions[base.id]) return null
  return Object.assign({}, base, { targetMusclesText: base.targetMuscles.join('、'), instructions: record.instructions,
    description: typeof record.description === 'string' && record.description.length <= 1000 && !/[a-z]/i.test(record.description) ? record.description : '',
    secondaryMuscles: Array.isArray(record.secondaryMuscles) ? record.secondaryMuscles.filter(function (text) { return typeof text === 'string' && text.length < 100 }).slice(0, 20) : [],
    exerciseType: typeof record.exerciseType === 'string' ? record.exerciseType.slice(0, 50) : '',
    translationStatus: 'package_chinese_steps', sourceVersion: record.sourceVersion,
    contentRevision: Object.prototype.hasOwnProperty.call(revisions, base.id) ? revisions[base.id] : undefined, images: [], videos: [],
    safetyTips: Array.isArray(record.safetyTips) ? record.safetyTips.filter(function (text) { return typeof text === 'string' && text.length < 1000 }).slice(0, 10) : [] })
}
function cached(id) { var key = canonical(id); return key ? valid(cache()[key], key) : null }
function detail(id) {
  if (supplement.idPattern.test(id)) return supplement.detail(id)
  var key = canonical(id)
  if (!key) return Promise.resolve({ success: false, reason: 'REMOVED_EXERCISE' })
  var previous = cached(key)
  if (running[key]) return running[key]
  running[key] = deadline.run(function () {
    if (typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) return false
    if (!wx.getNetworkType) return true
    return new Promise(function (resolve) { wx.getNetworkType({ success: function (r) { resolve(r.networkType !== 'none') }, fail: function () { resolve(false) } }) })
  }, 1500, 'NETWORK_TIMEOUT').then(function (connected) {
    if (!connected) throw Error('OFFLINE')
    return deadline.run(function () { wx.cloud.init({ env: env, traceUser: false }); return wx.cloud.callFunction({ name: 'getExerciseLibrary', data: { action: 'detail', id: key } }) }, 18000, 'LIBRARY_TIMEOUT')
  }).then(function (response) {
    var item = response.result && response.result.success && valid(response.result.item, key)
    if (!item) throw Error('LIBRARY_UNAVAILABLE')
    delete cache()[key]; cache()[key] = item
    var keys = Object.keys(details); while (keys.length > 60) delete details[keys.shift()]
    storage.safeSet(KEY, details)
    return { success: true, item: item }
  }).catch(function (error) { return { success: !!previous, item: previous, cached: !!previous, reason: error.code || error.message || 'LIBRARY_UNAVAILABLE' } })
    .then(function (result) { delete running[key]; return result })
  return running[key]
}
function thumbnails(ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 24 || ids.some(function (id) { return !find(id) })) return Promise.resolve({ success: false, reason: 'INVALID_EXERCISE' })
  return Promise.resolve({ success: true, items: ids.map(function (id) { var item = purchased.animation(canonical(id)); return { id: id, thumbnail: item && item.poster || null } }) })
}
module.exports = { list: list, find: find, detail: detail, thumbnails: thumbnails, cached: cached, valid: valid, canonical: canonical }
