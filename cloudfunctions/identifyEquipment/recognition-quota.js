// Server-only, transactional attempt caps. No model call, secret or raw OPENID
// is stored here. Counters reserve worst-case attempts, not exact currency.
const crypto = require('crypto')
const COLLECTION = 'recognition_usage'
const DEFAULTS = { userDaily: 20, globalDaily: 200, userMinute: 3, prepareMinute: 5 }
function limits(env = process.env) {
  const keys = { userDaily: 'RECOGNITION_USER_DAILY_LIMIT', globalDaily: 'RECOGNITION_GLOBAL_DAILY_LIMIT', userMinute: 'RECOGNITION_USER_MINUTE_LIMIT', prepareMinute: 'RECOGNITION_PREPARE_MINUTE_LIMIT' }
  const result = {}
  for (const [key, name] of Object.entries(keys)) {
    const raw = env[name]
    const value = raw === undefined || String(raw).trim() === '' ? DEFAULTS[key] : Number(raw)
    if (!Number.isSafeInteger(value) || value < 0 || value > 10000) throw Object.assign(new Error('QUOTA_UNAVAILABLE'), { code: 'QUOTA_UNAVAILABLE' })
    result[key] = value
  }
  // Explicit zero is an intentional kill switch, never an empty env value.
  if (Object.values(result).some(value => value === 0)) console.warn('[recognition-quota] QUOTA_DISABLED')
  return result
}
function denied(code) { throw Object.assign(new Error(code), { code }) }
async function read(doc) {
  try { const result = await doc.get({ throwOnNotFound: false }); return Array.isArray(result.data) ? result.data[0] || null : result.data || null }
  catch (error) {
    // SDK variants expose a fixed not-found code. Never treat network/permission
    // failures as an empty counter: doing so would reopen the paid gate.
    if (['DATABASE_DOCUMENT_NOT_EXIST', 'DOCUMENT_NOT_FOUND'].includes(error.code || error.errCode) || /document\b.*\b(?:does not exist|not exist|not found)|文档不存在/i.test(error.message || '')) return null
    throw error
  }
}
async function reserve(db, openid, kind, now = Date.now(), config = limits()) {
  if (typeof openid !== 'string' || !openid || !['prepare', 'identify'].includes(kind) || !db || typeof db.runTransaction !== 'function') denied('QUOTA_UNAVAILABLE')
  const day = new Date(now + 8 * 3600000).toISOString().slice(0, 10)
  const user = crypto.createHash('sha256').update(openid).digest('hex')
  try {
    return await db.runTransaction(async transaction => {
      const userDoc = transaction.collection(COLLECTION).doc(`u_${day}_${user}`)
      const globalDoc = transaction.collection(COLLECTION).doc(`g_${day}`)
      const previous = await read(userDoc) || { count: 0, calls: [] }
      if (!Number.isSafeInteger(previous.count) || previous.count < 0 || !Array.isArray(previous.calls) ||
          previous.calls.some(call => !call || !['prepare', 'identify'].includes(call.kind) || !Number.isFinite(call.at))) denied('QUOTA_UNAVAILABLE')
      const calls = previous.calls.filter(call => call.at > now - 60000)
      const maximum = kind === 'prepare' ? config.prepareMinute : config.userMinute
      if (calls.filter(call => call.kind === kind).length >= maximum) denied('RATE_LIMITED')
      let global
      if (kind === 'identify') {
        if (previous.count >= config.userDaily) denied('USER_QUOTA_EXCEEDED')
        global = await read(globalDoc) || { count: 0 }
        if (!Number.isSafeInteger(global.count) || global.count < 0) denied('QUOTA_UNAVAILABLE')
        if (global.count >= config.globalDaily) denied('GLOBAL_QUOTA_EXCEEDED')
      }
      await userDoc.set({ data: { count: previous.count + (kind === 'identify' ? 1 : 0), calls: calls.concat({ kind, at: now }), updatedAt: now } })
      if (global) await globalDoc.set({ data: { count: global.count + 1, updatedAt: now } })
      return { allowed: true }
    })
  } catch (error) {
    if (['RATE_LIMITED', 'USER_QUOTA_EXCEEDED', 'GLOBAL_QUOTA_EXCEEDED'].includes(error.code)) throw error
    denied('QUOTA_UNAVAILABLE')
  }
}
module.exports = { COLLECTION, DEFAULTS, limits, reserve }
