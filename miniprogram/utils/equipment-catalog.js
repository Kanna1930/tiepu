var local = require('../data/equipment')
var storage = require('./storage')
var deadline = require('./request-timeout')
var KEY = 'ATLAS_ADJUSTMENT_CATALOG_V2'
var current = null
var running = null

function merge(items) {
  // Labels and assets are authoritative bundled atlas metadata; discard all legacy DB/cache media.
  return local.listEquipment().map(function(entry) { return Object.assign({}, entry, { cloudMedia: [] }) })
}
function list() {
  if (!current) current = merge(storage.safeGet(KEY, []))
  return current.slice()
}
function refresh() {
  var app = typeof getApp === 'function' ? getApp() : null
  if (!app || !app.globalData.authenticated) return Promise.resolve({ success: false, items: list(), reason: 'LOGIN_REQUIRED' })
  if (running) return running
  if (typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) return Promise.resolve({ success: false, items: list() })
  running = deadline.run(function () {
    return wx.cloud.callFunction({ name: 'getEquipmentCatalog', data: { action: 'list' } })
  }, 8000, 'CATALOG_TIMEOUT').then(function (response) {
    var result = response.result
    if (!result || !result.success || !Array.isArray(result.items)) throw new Error('CATALOG_UNAVAILABLE')
    var items = merge(result.items)
    current = items
    storage.safeSet(KEY, result.items)
    return { success: true, items: items, cloudCount: result.count }
  }).catch(function (error) { return { success: false, items: list(), reason: error.code || 'CATALOG_UNAVAILABLE' } }).then(function (result) { running = null; return result })
  return running
}
module.exports = { list: list, refresh: refresh, merge: merge }
