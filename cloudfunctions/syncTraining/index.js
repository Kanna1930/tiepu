const cloud = require('wx-server-sdk')
const crypto = require('crypto')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
let ready
const name = 'training_records_v1'
const finite = (value, max, integer = false) => value === null || Number.isFinite(value) && value >= 0 && value <= max && (!integer || Number.isInteger(value))
const text = (value, max) => typeof value === 'string' && value.length <= max
const kinds = ['work', 'warmup', 'cooldown']
function valid(type, item) {
  if (!item || !text(item.id, 100) || !/^[a-zA-Z0-9_-]+$/.test(item.id) || !text(item.title, 100) ||
    !Number.isSafeInteger(item.updatedAt) || item.updatedAt < 1 || !Array.isArray(item.exercises) || !item.exercises.length || item.exercises.length > 40 ||
    Buffer.byteLength(JSON.stringify(item)) > 600000) return false
  if (type === 'routines') return item.exercises.every(ex => text(ex.id, 100) && text(ex.name, 100) && Number.isInteger(ex.sets) && ex.sets >= 1 && ex.sets <= 20 && finite(ex.restSeconds, 600) && ex.restSeconds !== null &&
    (ex.kind === undefined || kinds.includes(ex.kind)) && (ex.setKinds === undefined || Array.isArray(ex.setKinds) && ex.setKinds.length === ex.sets && ex.setKinds.every(kind => kinds.includes(kind))))
  if (!['active', 'finished', 'abandoned'].includes(item.status) || !Number.isSafeInteger(item.startedAt) || !finite(item.finishedAt, Number.MAX_SAFE_INTEGER, true)) return false
  return item.exercises.every(ex => text(ex.id, 100) && text(ex.exerciseId, 100) && text(ex.name, 100) && ['work', 'warmup', 'cooldown'].includes(ex.kind) &&
    Array.isArray(ex.rows) && ex.rows.length > 0 && ex.rows.length <= 20 && ex.rows.every(row => text(row.id, 100) && typeof row.done === 'boolean' &&
      (row.kind === undefined || kinds.includes(row.kind)) && finite(row.weight, 2000) && finite(row.reps, 1000, true) && finite(row.seconds, 86400, true) && finite(row.rir, 10, true)))
}
function publicRecord(row) { return { type: row.type, item: row.item, revision: row.revision } }
exports.main = async (event = {}) => {
  try {
    const openid = cloud.getWXContext().OPENID
    if (!openid) return { success: false, code: 'LOGIN_REQUIRED' }
    const db = cloud.database()
    if (!ready) ready = db.createCollection(name).catch(error => {
      ready = null
      if (!/exist|already|已存在/i.test(error.message || error.errMsg || '')) throw error
    })
    await ready
    const collection = db.collection(name)
    if (event.action === 'list') {
      const offset = event.offset === undefined ? 0 : event.offset
      if (!Number.isInteger(offset) || offset < 0 || offset > 100000) return { success: false, code: 'INVALID_OFFSET' }
      const result = await collection.where({ _openid: openid }).orderBy('_id', 'asc').skip(offset).limit(20).get()
      return { success: true, items: result.data.map(publicRecord), hasMore: result.data.length === 20 }
    }
    if (event.action !== 'save' || !['sessions', 'routines'].includes(event.type) || !valid(event.type, event.item) ||
      event.baseRevision !== null && (!Number.isSafeInteger(event.baseRevision) || event.baseRevision < 1)) return { success: false, code: 'INVALID_RECORD' }
    const docId = crypto.createHash('sha256').update(openid + '/' + event.type + '/' + event.item.id).digest('hex')
    const payloadHash = crypto.createHash('sha256').update(JSON.stringify(event.item)).digest('hex')
    return await db.runTransaction(async transaction => {
      const doc = transaction.collection(name).doc(docId)
      let record
      try { const result = await doc.get({ throwOnNotFound: false }); record = Array.isArray(result.data) ? result.data[0] : result.data }
      catch (error) { if (!/not.exist|not.found|不存在/i.test(error.message || '') && !['DATABASE_DOCUMENT_NOT_EXIST', 'DOCUMENT_NOT_FOUND'].includes(error.code)) throw error }
      if (record && record._openid !== openid) throw Error('OWNER_MISMATCH')
      const revision = record ? record.revision : 0
      if (record && record.payloadHash === payloadHash && revision === (event.baseRevision || 0) + 1) return { success: true, revision }
      if (record ? event.baseRevision !== revision : event.baseRevision !== null) return { success: false, code: 'RECORD_CONFLICT', record: publicRecord(record) }
      await doc.set({ data: { _openid: openid, type: event.type, item: event.item, revision: revision + 1, payloadHash } })
      return { success: true, revision: revision + 1 }
    })
  } catch (error) {
    console.error('[syncTraining]', error.code || 'SYNC_FAILED')
    return { success: false, code: 'TRAINING_SYNC_FAILED' }
  }
}
