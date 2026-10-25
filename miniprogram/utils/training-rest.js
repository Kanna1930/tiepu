const storage = require('./storage')
function key() { return 'TRAINING_REST_V1_' + (storage.safeGet('USER_OPENID', '') || 'guest') }
function clear(sessionId) {
  const previous = storage.safeGet(key(), null)
  if (!previous || previous.sessionId !== sessionId) return
  if (!storage.safeSet(key(), null)) throw Error('休息状态未能保存，请勿依赖退出后的计时恢复。')
}
function read(sessionId, now = Date.now()) {
  const saved = storage.safeGet(key(), null)
  if (!saved || saved.sessionId !== sessionId) return null
  if (!Number.isSafeInteger(saved.deadline) || !Number.isInteger(saved.totalSeconds) || saved.totalSeconds < 1 || saved.totalSeconds > 600 ||
    typeof saved.rowId !== 'string' || typeof saved.label !== 'string') throw Error('休息状态异常，请重新确认休息安排。')
  if (saved.deadline <= now) { clear(sessionId); return null }
  // Clock changes must not turn a short rest into an unbounded wait.
  return { ...saved, remaining: Math.min(saved.totalSeconds, Math.ceil((saved.deadline - now) / 1000)) }
}
function save(sessionId, detail, rowId) {
  if (!detail.running) { clear(sessionId); return }
  const next = { sessionId, rowId, deadline: detail.deadline, totalSeconds: detail.totalSeconds, label: detail.label || '' }
  if (!Number.isSafeInteger(next.deadline) || !Number.isInteger(next.totalSeconds) || next.totalSeconds < 1 || next.totalSeconds > 600 || typeof rowId !== 'string') throw Error('休息状态无效，未能保存。')
  // A tick changes only remaining time. Store the deadline once, not every second.
  if (JSON.stringify(storage.safeGet(key(), null)) === JSON.stringify(next)) return
  if (!storage.safeSet(key(), next)) throw Error('休息状态未能保存，请勿依赖退出后的计时恢复。')
}
module.exports = { read, save, clear }
