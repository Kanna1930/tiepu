var storage = require('./storage')
var deadline = require('./request-timeout')
var queue = Promise.resolve()
var recent = null

function appData() {
  var app = typeof getApp === 'function' ? getApp() : null
  return app && app.globalData ? app.globalData : {}
}

function owner() {
  return appData().authenticated ? appData().openid || '' : ''
}

function currentSnapshot() {
  return storage.safeGet('PROFILE_SNAPSHOT', null)
}

function applySnapshot(snapshot) {
  var before = {
    profile: storage.safeGet('USER_PROFILE', null),
    plan: storage.safeGet('CURRENT_USER_PLAN', null),
    snapshot: currentSnapshot()
  }
  var saved = storage.safeSet('USER_PROFILE', snapshot ? snapshot.profile : null) &&
    storage.safeSet('CURRENT_USER_PLAN', snapshot ? snapshot.activePlan : null) &&
    storage.safeSet('PROFILE_SNAPSHOT', snapshot)
  if (!saved) {
    storage.safeSet('USER_PROFILE', before.profile)
    storage.safeSet('CURRENT_USER_PLAN', before.plan)
    storage.safeSet('PROFILE_SNAPSHOT', before.snapshot)
  }
  return saved
}

function bindAccount(openid) {
  var before = currentSnapshot()
  var previous = storage.safeGet('USER_OPENID', '')
  var snapshot = currentSnapshot()
  if (!snapshot && storage.safeGet('CURRENT_USER_PLAN', null)) {
    snapshot = { owner: previous, profile: storage.safeGet('USER_PROFILE', {}),
      activePlan: storage.safeGet('CURRENT_USER_PLAN', null), updatedAt: Date.now(), pending: true }
  }
  if (previous && previous !== openid) {
    if (snapshot && !storage.safeSet('ACCOUNT_PROFILE_' + previous, snapshot)) return false
    snapshot = storage.safeGet('ACCOUNT_PROFILE_' + openid, null)
  } else if (!previous) {
    snapshot = storage.safeGet('ACCOUNT_PROFILE_' + openid, null) || (snapshot && !snapshot.owner ? snapshot : null)
  }
  if (snapshot) {
    snapshot = Object.assign({}, snapshot, { owner: openid })
    if (!applySnapshot(snapshot)) return false
  } else if (previous !== openid) {
    if (!applySnapshot(null)) return false
  }
  if (!storage.safeSet('USER_OPENID', openid)) { applySnapshot(before); return false }
  return true
}

function enterGuest() {
  var previous = storage.safeGet('USER_OPENID', '')
  var snapshot = currentSnapshot()
  if (!snapshot && storage.safeGet('CURRENT_USER_PLAN', null)) snapshot = {
    owner: previous, profile: storage.safeGet('USER_PROFILE', {}), activePlan: storage.safeGet('CURRENT_USER_PLAN', null),
    updatedAt: Date.now(), pending: true
  }
  if (!previous && !snapshot && !storage.safeGet('USER_PROFILE', null) && !storage.safeGet('GUEST_PROFILE', null)) return true
  if (snapshot) {
    var key = snapshot.owner ? 'ACCOUNT_PROFILE_' + snapshot.owner : 'GUEST_PROFILE'
    if (!storage.safeSet(key, snapshot)) return false
  }
  if (!applySnapshot(storage.safeGet('GUEST_PROFILE', null))) return false
  if (previous && !storage.safeSet('USER_OPENID', '')) { applySnapshot(snapshot); return false }
  return true
}

function saveLocal(profile, plan) {
  var previous = currentSnapshot()
  var snapshot = {
    owner: owner(), profile: profile, activePlan: plan,
    updatedAt: Math.max(Date.now(), previous ? previous.updatedAt + 1 : 0), pending: true
  }
  snapshot.revision = previous && previous.owner === snapshot.owner && Number.isSafeInteger(previous.revision) ? previous.revision : null
  if (!applySnapshot(snapshot)) return false
  if (snapshot.owner) storage.safeSet('ACCOUNT_PROFILE_' + snapshot.owner, snapshot)
  else storage.safeSet('GUEST_PROFILE', snapshot)
  return true
}

function syncNow() {
  queue = queue.catch(function () {}).then(async function () {
    if (!appData().authenticated) return { success: false, reason: 'LOGIN_REQUIRED', offline: true }
    var session = appData().loginPromise
    if (session) {
      var identity = await session
      if (!identity || !identity.success) return { success: false, offline: true }
    }
    var openid = owner()
    var app = typeof getApp === 'function' ? getApp() : null
    var sessionVersion = app && app.getSessionVersion()
    if (!openid || typeof wx === 'undefined' || !wx.cloud) return { success: false, offline: true }
    var local = currentSnapshot()
    if (local && local.owner !== openid) return { success: false, reason: 'ACCOUNT_CHANGED' }
    var saving = !!(local && local.pending)
    var stamp = openid + '/' + sessionVersion
    if (!saving && recent && recent.stamp === stamp && Date.now() - recent.at < 30000) return recent.result
    var response = await deadline.run(function () {
      return wx.cloud.callFunction({
        name: 'syncProfile',
        data: saving ? { action: 'save', profile: local.profile, activePlan: local.activePlan, updatedAt: local.updatedAt, baseRevision: local.revision } : { action: 'load' }
      })
    }, 13000, 'PROFILE_TIMEOUT')
    var result = response && response.result
    if (owner() !== openid || sessionVersion !== (app && app.getSessionVersion())) return { success: false, reason: 'ACCOUNT_CHANGED' }
    if (result && result.code === 'PROFILE_CONFLICT') {
      storage.safeSet('PROFILE_CONFLICT_' + openid, result.snapshot)
      return { success: false, reason: 'PROFILE_CONFLICT', conflict: true }
    }
    if (!result || !result.success) {
      return { success: false, reason: result && result.code || 'CLOUD_UNAVAILABLE', offline: true }
    }
    if (saving && !Number.isSafeInteger(result.revision)) return { success: false, reason: 'CLOUD_VERSION_REQUIRED' }
    var latest = currentSnapshot()
    if (saving) {
      if (latest && latest.updatedAt === local.updatedAt) {
        latest = Object.assign({}, latest, { pending: false, revision: result.revision })
        if (!applySnapshot(latest)) return { success: false, reason: 'LOCAL_SAVE_FAILED' }
        storage.safeSet('ACCOUNT_PROFILE_' + openid, latest)
      } else if (latest && latest.pending && latest.revision === local.revision) {
        // A local edit made during upload is based on the revision just saved.
        latest = Object.assign({}, latest, { revision: result.revision })
        if (!applySnapshot(latest)) return { success: false, reason: 'LOCAL_SAVE_FAILED' }
        storage.safeSet('ACCOUNT_PROFILE_' + openid, latest)
      }
    } else if (result.snapshot && (!latest || (!latest.pending &&
        (result.snapshot.revision !== latest.revision || latest.updatedAt <= result.snapshot.updatedAt)))) {
      var restored = { owner: openid, profile: result.snapshot.profile, activePlan: result.snapshot.activePlan,
        updatedAt: result.snapshot.updatedAt, revision: result.snapshot.revision, pending: false }
      if (!applySnapshot(restored)) return { success: false, reason: 'LOCAL_SAVE_FAILED' }
      storage.safeSet('ACCOUNT_PROFILE_' + openid, restored)
    }
    recent = { stamp: stamp, at: Date.now(), result: result }
    return Object.assign({}, result, { hasPlan: !!currentSnapshot() })
  }).catch(function (error) {
    console.warn('[profile-sync] 已保留本地计划，稍后重试', error && error.message)
    var reason = error && (error.errCode || error.code || error.message) || 'CLOUD_CALL_FAILED'
    return { success: false, offline: true, reason: String(reason) }
  })
  return queue
}

function resolveConflict(choice) {
  var openid = owner(), local = currentSnapshot()
  var remote = storage.safeGet('PROFILE_CONFLICT_' + openid, null)
  if (!openid || !local || local.owner !== openid || !remote || !['cloud', 'local'].includes(choice)) return Promise.resolve({ success: false })
  // Preserve both versions before the user switches or explicitly overwrites.
  if (!storage.safeSet('PROFILE_CONFLICT_BACKUP_' + openid, { local: local, remote: remote })) return Promise.resolve({ success: false })
  var next = choice === 'cloud' ? Object.assign({}, remote, { owner: openid, pending: false }) :
    Object.assign({}, local, { revision: remote.revision, updatedAt: Math.max(Date.now(), local.updatedAt + 1, remote.updatedAt + 1), pending: true })
  if (!applySnapshot(next)) return Promise.resolve({ success: false })
  storage.safeSet('ACCOUNT_PROFILE_' + openid, next)
  recent = null
  if (choice === 'cloud') {
    storage.safeSet('PROFILE_CONFLICT_' + openid, null)
    return Promise.resolve({ success: true })
  }
  return syncNow().then(function (result) {
    if (result.success && owner() === openid) storage.safeSet('PROFILE_CONFLICT_' + openid, null)
    return result
  })
}

function backupStatus() {
  var openid = owner(), local = currentSnapshot()
  var proof = openid && storage.safeGet('BACKUP_PROOF_' + openid, null)
  var verified = !!(local && !local.pending && proof && proof.revision === local.revision && proof.updatedAt === local.updatedAt)
  return { hasPlan: !!(local && local.activePlan), pending: !!(local && local.pending), verified: verified,
    verifiedAt: verified ? proof.checkedAt : null, revision: local && local.revision }
}

// A save acknowledgement is not a restore check. Read back without the 30-second load cache.
async function verifyBackup() {
  var openid = owner(), app = typeof getApp === 'function' ? getApp() : null
  var version = app && app.getSessionVersion()
  if (!openid) return { success: false, reason: 'LOGIN_REQUIRED' }
  var synced = await syncNow()
  if (!synced.success) return synced
  var local = currentSnapshot()
  if (!local || !local.activePlan) return { success: false, reason: 'NO_PLAN' }
  if (local.pending) return { success: false, reason: 'LOCAL_CHANGED' }
  try {
    var response = await deadline.run(function () { return wx.cloud.callFunction({ name: 'syncProfile', data: { action: 'load' } }) }, 13000, 'PROFILE_TIMEOUT')
    if (openid !== owner() || version !== app.getSessionVersion()) return { success: false, reason: 'ACCOUNT_CHANGED' }
    var remote = response && response.result && response.result.success && response.result.snapshot
    var latest = currentSnapshot()
    if (!latest || latest.pending || latest.updatedAt !== local.updatedAt) return { success: false, reason: 'LOCAL_CHANGED' }
    if (!remote || remote.revision !== local.revision || remote.updatedAt !== local.updatedAt ||
      canonical(remote.profile) !== canonical(local.profile) || canonical(remote.activePlan) !== canonical(local.activePlan)) {
      return { success: false, reason: 'READBACK_MISMATCH' }
    }
    var proof = { revision: remote.revision, updatedAt: remote.updatedAt, checkedAt: Date.now() }
    if (!storage.safeSet('BACKUP_PROOF_' + openid, proof)) return { success: false, reason: 'LOCAL_SAVE_FAILED' }
    return { success: true, verified: true, revision: remote.revision, checkedAt: proof.checkedAt }
  } catch (error) {
    var reason = error && (error.errCode || error.code || error.message) || 'READBACK_FAILED'
    return { success: false, reason: String(reason) }
  }
}

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  return JSON.stringify(value)
}

module.exports = { bindAccount: bindAccount, enterGuest: enterGuest, saveLocal: saveLocal, syncNow: syncNow, currentSnapshot: currentSnapshot, resolveConflict: resolveConflict, backupStatus: backupStatus, verifyBackup: verifyBackup }
