const storage = require('./storage')

function owner() {
  return storage.safeGet('USER_OPENID', '') || 'guest'
}

function key() {
  return 'TRAINING_READY_ACK_V1_' + owner()
}

function isAcknowledged() {
  const saved = storage.safeGet(key(), null)
  return Boolean(saved && saved.acknowledged === true)
}

function acknowledge() {
  return storage.safeSet(key(), { schemaVersion: 1, acknowledged: true, at: Date.now() })
}

function clear() {
  return storage.safeSet(key(), { schemaVersion: 1, acknowledged: false, at: Date.now() })
}

module.exports = { owner, key, isAcknowledged, acknowledge, clear }
