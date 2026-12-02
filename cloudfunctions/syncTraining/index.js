const cloud = require('wx-server-sdk')
const crypto = require('crypto')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
let ready
const name = 'training_records_v1'
const finite = (value, max, integer = false) => value === null || Number.isFinite(value) && value >= 0 && value <= max && (!integer || Number.isInteger(value))
const text = (value, max) => typeof value === 'string' && value.length <= max
const kinds = ['work', 'warmup', 'cooldown']
const PROTOCOL_VERSION = 2
const rateWindow = new Map()
function envPositiveInt(name, fallback) {
  const raw = typeof process !== 'undefined' && process && process.env ? process.env[name] : undefined
  if (raw === undefined || String(raw).trim() === '') return fallback
  const value = Number(raw)
  return Number.isSafeInteger(value) && value >= 1 ? value : fallback
}
function maxUserRecords() { return envPositiveInt('SYNC_TRAINING_MAX_RECORDS', 5000) }
function maxCallsPerMinute() { return envPositiveInt('SYNC_TRAINING_RATE_LIMIT', 120) }
function allowRequest(openid, now = Date.now()) {
  const limit = maxCallsPerMinute()
  const recent = (rateWindow.get(openid) || []).filter(ts => ts > now - 60000)
  if (recent.length >= limit) {
    rateWindow.delete(openid); rateWindow.set(openid, recent)
    return false
  }
  recent.push(now)
  rateWindow.delete(openid); rateWindow.set(openid, recent)
  if (rateWindow.size > 500) rateWindow.delete(rateWindow.keys().next().value)
  return true
}
async function userAtRecordLimit(collection, openid, limit) {
  if (limit <= 0) return true
  const query = collection.where({ _openid: openid })
  if (typeof query.count === 'function') {
    const res = await query.count()
    return Number.isFinite(res && res.total) && res.total >= limit
  }
  const probe = await query.orderBy('_id', 'asc').skip(limit - 1).limit(1).get()
  return Array.isArray(probe && probe.data) && probe.data.length > 0
}
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  return JSON.stringify(value)
}
function requiresV2(item) {
  return !!(item.restState || item.appliedAdjustment || item.adjustmentHistory || item.feedbackHistory || item.recoveryHistory || item.consumedEvidenceKey ||
    item.adjustment && item.adjustment.ruleVersion || item.exercises.some(ex => ex.setKinds !== undefined || ex.betweenRestSeconds !== undefined || ex.roundRestSeconds !== undefined ||
      ex.rows && ex.rows.some(row => row.kind !== undefined || row.skipped !== undefined)))
}
const validRestConfig = ex => ['betweenRestSeconds', 'roundRestSeconds'].every(field => ex[field] === undefined || Number.isInteger(ex[field]) && ex[field] >= 0 && ex[field] <= 600)
function validRestState(item) {
  if (item.restState === undefined) return true
  const state = item.restState, r = state && state.active
  if (!state || state.schemaVersion !== 1) return false
  if (r === null) return true
  if (!r || item.status !== 'active' || !text(r.id, 100) || !text(r.entryId, 100) || !text(r.rowId, 100) || !text(r.label, 200) || !['ordinary', 'between', 'round', 'legacy'].includes(r.phase) ||
    !Number.isSafeInteger(r.deadline) || r.deadline < 0 || !Number.isInteger(r.totalSeconds) || r.totalSeconds < 1 || r.totalSeconds > 600) return false
  const ex = item.exercises.find(ex => ex.id === r.entryId), index = ex && ex.rows.findIndex(row => row.id === r.rowId), row = ex && ex.rows[index]
  if (!row) return false
  if (r.phase !== 'round') return row.done && row.skipped !== true
  if (!ex.group) return false
  const round = item.exercises.filter(part => part.group === ex.group).flatMap(part => part.rows[index] ? [part.rows[index]] : [])
  return round.every(row => row.done || row.skipped === true) && round.some(row => row.done && row.skipped !== true)
}
function valid(type, item) {
  if (!item || !text(item.id, 100) || !/^[a-zA-Z0-9_-]+$/.test(item.id) || !text(item.title, 100) ||
    !Number.isSafeInteger(item.updatedAt) || item.updatedAt < 1 || !Array.isArray(item.exercises) || !item.exercises.length || item.exercises.length > 40 ||
    Buffer.byteLength(JSON.stringify(item)) > 600000) return false
  if (type === 'routines') return item.exercises.every(ex => text(ex.id, 100) && text(ex.name, 100) && Number.isInteger(ex.sets) && ex.sets >= 1 && ex.sets <= 20 && finite(ex.restSeconds, 600) && ex.restSeconds !== null &&
    validRestConfig(ex) && (ex.kind === undefined || kinds.includes(ex.kind)) && (ex.setKinds === undefined || Array.isArray(ex.setKinds) && ex.setKinds.length === ex.sets && ex.setKinds.every(kind => kinds.includes(kind))))
  if (!['active', 'finished', 'abandoned'].includes(item.status) || !Number.isSafeInteger(item.startedAt) || !finite(item.finishedAt, Number.MAX_SAFE_INTEGER, true)) return false
  return item.exercises.every(ex => validRestConfig(ex) && text(ex.id, 100) && text(ex.exerciseId, 100) && text(ex.name, 100) && ['work', 'warmup', 'cooldown'].includes(ex.kind) &&
    Array.isArray(ex.rows) && ex.rows.length > 0 && ex.rows.length <= 20 && ex.rows.every(row => text(row.id, 100) && typeof row.done === 'boolean' &&
      (row.skipped === undefined || typeof row.skipped === 'boolean' && !(row.skipped && row.done)) && (row.kind === undefined || kinds.includes(row.kind)) && finite(row.weight, 2000) && finite(row.reps, 1000, true) && finite(row.seconds, 86400, true) && finite(row.rir, 10, true))) && validRestState(item)
}
function publicRecord(row) { return { type: row.type, item: row.item, revision: row.revision } }
async function main(event = {}) {
  try {
    const openid = cloud.getWXContext().OPENID
    if (!openid) return { success: false, code: 'LOGIN_REQUIRED' }
    const protocol = event.protocolVersion === undefined ? 1 : event.protocolVersion
    if (![1, PROTOCOL_VERSION].includes(protocol)) return { success: false, code: 'CLIENT_PROTOCOL_UNSUPPORTED' }
    if (!allowRequest(openid)) return { success: false, code: 'RATE_LIMITED' }
    const db = cloud.database()
    if (!ready) ready = db.createCollection(name).catch(error => {
      ready = null
      if (!/exist|already|已存在/i.test(error.message || error.errMsg || '')) throw error
    })
    await ready
    const collection = db.collection(name)
    if (event.action === 'list') {
      const offset = event.offset === undefined ? 0 : event.offset
      const limit = maxUserRecords()
      if (!Number.isInteger(offset) || offset < 0 || offset > limit) return { success: false, code: 'INVALID_OFFSET' }
      const result = await collection.where({ _openid: openid }).orderBy('_id', 'asc').skip(offset).limit(20).get()
      if (protocol < PROTOCOL_VERSION && result.data.some(row => requiresV2(row.item))) return { success: false, code: 'CLIENT_UPDATE_REQUIRED' }
      return { success: true, items: result.data.map(publicRecord), hasMore: result.data.length === 20 }
    }
    if (event.action !== 'save' || !['sessions', 'routines'].includes(event.type) || !valid(event.type, event.item) ||
      event.baseRevision !== null && (!Number.isSafeInteger(event.baseRevision) || event.baseRevision < 1)) return { success: false, code: 'INVALID_RECORD' }
    if (protocol < PROTOCOL_VERSION && requiresV2(event.item)) return { success: false, code: 'CLIENT_UPDATE_REQUIRED' }
    const docId = crypto.createHash('sha256').update(openid + '/' + event.type + '/' + event.item.id).digest('hex')
    const payloadHash = crypto.createHash('sha256').update(canonical(event.item)).digest('hex')
    return await db.runTransaction(async transaction => {
      const doc = transaction.collection(name).doc(docId)
      let record
      try { const result = await doc.get({ throwOnNotFound: false }); record = Array.isArray(result.data) ? result.data[0] : result.data }
      catch (error) { if (!/not.exist|not.found|不存在/i.test(error.message || '') && !['DATABASE_DOCUMENT_NOT_EXIST', 'DOCUMENT_NOT_FOUND'].includes(error.code)) throw error }
      if (record && record._openid !== openid) throw Error('OWNER_MISMATCH')
      // A legacy client must not strip newer fields by submitting a basic-looking replacement.
      if (protocol < PROTOCOL_VERSION && record && requiresV2(record.item)) return { success: false, code: 'CLIENT_UPDATE_REQUIRED' }
      const revision = record ? record.revision : 0
      if (record && revision === (event.baseRevision || 0) + 1 && (record.payloadHash === payloadHash || canonical(record.item) === canonical(event.item))) return { success: true, revision }
      if (record ? event.baseRevision !== revision : event.baseRevision !== null) return { success: false, code: 'RECORD_CONFLICT', record: publicRecord(record) }
      if (!record && await userAtRecordLimit(collection, openid, maxUserRecords())) return { success: false, code: 'RECORD_LIMIT_EXCEEDED' }
      await doc.set({ data: { _openid: openid, type: event.type, item: event.item, revision: revision + 1, payloadHash } })
      return { success: true, revision: revision + 1 }
    })
  } catch (error) {
    console.error('[syncTraining]', error.code || 'SYNC_FAILED')
    return { success: false, code: 'TRAINING_SYNC_FAILED' }
  }
}
exports.main = async event => ({ ...await main(event), protocolVersion: PROTOCOL_VERSION })
