const journal = require('./training-store')
const storage = require('./storage')
const deadline = require('./request-timeout')
const PROTOCOL_VERSION = 2
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  return JSON.stringify(value)
}
let running = null
function consentKey() { return 'TRAINING_BACKUP_CONSENT_V1_' + journal.owner() }
function consented() { return journal.owner() !== 'guest' && storage.safeGet(consentKey(), false) === true }
function setConsent(value) { return storage.safeSet(consentKey(), value === true) }
function status() {
  const state = journal.read()
  return { pending: [...state.sessions, ...state.routines].filter(item => item.pending).length,
    conflicts: Object.keys(state.conflicts || {}).length, consent: consented(), lastSync: state.lastSync || null }
}
function sameOwner(expected, version) { const app = getApp(); return expected === journal.owner() && app.globalData.authenticated && app.getSessionVersion() === version }
async function call(data) {
  const response = await deadline.run(() => wx.cloud.callFunction({ name: 'syncTraining', data: { ...data, protocolVersion: PROTOCOL_VERSION } }), 13000, 'TRAINING_TIMEOUT')
  const result = response && response.result
  if (!result || !result.success && result.code !== 'RECORD_CONFLICT') throw Error(result && result.code || 'TRAINING_CLOUD_UNAVAILABLE')
  if (result.protocolVersion !== PROTOCOL_VERSION) throw Error('TRAINING_PROTOCOL_REQUIRED')
  return result
}
function syncNow() {
  if (running) return running
  const task = run().catch(error => ({ success: false, reason: error.message || 'TRAINING_SYNC_FAILED' }))
  running = task.finally(() => { running = null })
  return running
}
async function run() {
  const app = typeof getApp === 'function' ? getApp() : null
  if (!app || !app.globalData.authenticated || !consented()) return { success: false, reason: 'CONSENT_REQUIRED' }
  const expected = journal.owner(), version = app.getSessionVersion()
  let offset = 0, more = true
  // Pull before pushing. Conflicting versions are kept until the user chooses.
  while (more) {
    const result = await call({ action: 'list', offset })
    if (!sameOwner(expected, version) || !consented()) return { success: false, reason: 'ACCOUNT_CHANGED' }
    const state = journal.read()
    if (!Array.isArray(result.items)) throw Error('INVALID_CLOUD_RESPONSE')
    for (const remote of result.items) {
      if (!['sessions', 'routines'].includes(remote.type) || !remote.item || !remote.item.id) throw Error('INVALID_CLOUD_RESPONSE')
      const items = state[remote.type], index = items.findIndex(row => row.id === remote.item.id), local = items[index]
      if (local && local.pending && local.revision !== remote.revision) {
        const { revision, pending, ...payload } = local
        if (canonical(payload) === canonical(remote.item)) {
          local.revision = remote.revision; local.pending = false
        } else state.conflicts[remote.item.id] = remote
      } else if (!local || !local.pending && local.revision !== remote.revision) {
        const record = { ...remote.item, revision: remote.revision, pending: false }
        if (index < 0) items.push(record); else items[index] = record
      }
    }
    journal.write(state)
    more = result.hasMore === true; offset += result.items.length
    if (more && !result.items.length) throw Error('INVALID_CLOUD_PAGINATION')
  }
  const initial = journal.read()
  for (const type of ['sessions', 'routines']) {
    for (const saved of initial[type].filter(item => item.pending && !initial.conflicts[item.id])) {
      if (!sameOwner(expected, version) || !consented()) return { success: false, reason: 'ACCOUNT_CHANGED' }
      const { revision, pending, ...payload } = saved
      const result = await call({ action: 'save', type, item: payload, baseRevision: revision })
      if (!sameOwner(expected, version)) return { success: false, reason: 'ACCOUNT_CHANGED' }
      const state = journal.read(), current = state[type].find(item => item.id === saved.id)
      if (result.code === 'RECORD_CONFLICT') state.conflicts[saved.id] = result.record
      else if (!Number.isSafeInteger(result.revision)) throw Error('CLOUD_VERSION_REQUIRED')
      else if (current) {
        current.revision = result.revision
        if (current.updatedAt === saved.updatedAt) current.pending = false
      }
      journal.write(state)
    }
  }
  const state = journal.read(); state.lastSync = Date.now(); journal.write(state)
  const current = status()
  return { success: current.pending === 0 && current.conflicts === 0, ...current }
}
function resolve(id, choice) {
  const state = journal.read(), remote = state.conflicts[id]
  if (!remote || !['cloud', 'local'].includes(choice)) throw Error('冲突记录不存在。')
  const list = state[remote.type], index = list.findIndex(item => item.id === id)
  if (index < 0) throw Error('本机记录不存在。')
  if (!storage.safeSet('TRAINING_CONFLICT_BACKUP_' + journal.owner() + '_' + id, { local: list[index], remote })) throw Error('备份失败，尚未切换版本。')
  if (choice === 'cloud') list[index] = { ...remote.item, revision: remote.revision, pending: false }
  else { list[index].revision = remote.revision; list[index].pending = true }
  delete state.conflicts[id]; journal.write(state)
}
module.exports = { syncNow, status, consented, setConsent, resolve }
