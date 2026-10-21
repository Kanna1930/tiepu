var local = require('../data/equipment')
var current = null

function merge() {
  // Adjustment guidance is bundled and updated with the app. No remote sync.
  return local.listEquipment().map(function(entry) { return Object.assign({}, entry, { cloudMedia: [] }) })
}
function list() {
  if (!current) current = merge()
  return current.slice()
}
function refresh() {
  current = merge()
  return Promise.resolve({ success: true, items: list(), source: 'bundled', synced: false })
}
module.exports = { list: list, refresh: refresh, merge: merge }
