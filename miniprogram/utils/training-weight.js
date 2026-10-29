// Input conveniences only: no load prescription, progression rule or strength inference.
const storage = require('./storage')
const units = require('./training-units')
const setTypes = require('./training-sets')
const meanings = ['external', 'per_dumbbell', 'bodyweight_added', 'assistance']
const kinds = ['work', 'warmup', 'cooldown']
const steps = [0.5, 1, 1.25, 2.5, 5, 10]
function key() { return 'TRAINING_INPUT_PREFS_V1_' + (storage.safeGet('USER_OPENID', '') || 'guest') }
function scope(ex) {
  const exerciseId = ex && (ex.exerciseId || ex.id)
  if (!exerciseId || !ex.equipment || ex.equipment === 'unknown' || !meanings.includes(ex.weightMeaning) || !kinds.includes(ex.kind)) return null
  return [exerciseId, ex.equipment, ex.weightMeaning, units.repsMeaning(ex), ex.kind]
}
function comparable(a, b) { const left = scope(a), right = scope(b); return !!left && !!right && JSON.stringify(left) === JSON.stringify(right) }
function amount(value, minimum = 0, maximum = 2000) {
  if (value === null || value === undefined || typeof value === 'boolean' || String(value).trim() === '') throw Error('请先填写重量，空白不代表 0。')
  const n = Number(value), cents = Math.round(n * 100)
  if (!Number.isFinite(n) || n < minimum || n > maximum || Math.abs(n * 100 - cents) > 0.000001) throw Error('重量需为 ' + minimum + '–' + maximum + ' kg，最多两位小数。')
  return cents / 100
}
function read() {
  const saved = storage.safeGet(key(), null)
  if (saved === null) return { schemaVersion: 1, entries: [] }
  if (saved.schemaVersion !== 1 || !Array.isArray(saved.entries)) throw Error('本机重量偏好格式异常，原数据已保留；仍可直接填写重量。')
  return saved
}
function preferences(ex) {
  const identity = scope(ex)
  if (!identity) throw Error('这条记录的重量口径或组类型未注明，请直接填写重量；以后训练可先在课表中明确口径。')
  const saved = read().entries.find(entry => JSON.stringify(entry.scope) === JSON.stringify(identity))
  if (saved && (!Array.isArray(saved.common) || saved.common.length > 8)) throw Error('本机常用重量格式异常，原数据已保留；仍可直接填写重量。')
  return { step: saved ? amount(saved.step, 0.01, 100) : 2.5, common: saved ? saved.common.map(value => amount(value)).slice(0, 8) : [] }
}
function savePreferences(ex, next) {
  const identity = scope(ex)
  if (!identity) throw Error('记录口径不完整，无法保存快捷录入偏好。')
  const step = amount(next.step, 0.01, 100)
  if (!Array.isArray(next.common) || next.common.length > 8) throw Error('每个动作和口径最多保存 8 个常用重量，请先移除一个。')
  const common = [...new Set(next.common.map(value => amount(value)))].sort((a, b) => a - b), state = read()
  const index = state.entries.findIndex(entry => JSON.stringify(entry.scope) === JSON.stringify(identity))
  if (index < 0 && state.entries.length >= 200) throw Error('本机已保存 200 种重量录入口径，仍可直接填写重量。')
  const entry = { scope: identity, step, common }
  if (index < 0) state.entries.push(entry); else state.entries[index] = entry
  if (!storage.safeSet(key(), state)) throw Error('本机重量偏好保存失败，请检查存储空间后重试。')
  return { step, common }
}
function stepped(value, step, direction) {
  if (![1, -1].includes(direction)) throw Error('重量步进操作无效。')
  const n = amount(value), increment = amount(step, 0.01, 100), cents = Math.round(n * 100) + direction * Math.round(increment * 100)
  if (cents < 0 || cents > 200000) throw Error('操作后的重量超出 0–2000 kg，请直接填写合适的值。')
  return cents / 100
}
function reference(sessions, ex, excludeId) {
  // Warmup, work and cooldown never share prefills; unknown legacy meanings stay unknown.
  const history = sessions.filter(item => item.status === 'finished' && item.id !== excludeId).slice().sort((a, b) => b.finishedAt - a.finishedAt)
  for (const past of history) {
    const match = past.exercises.find(entry => comparable({ ...entry, kind: ex.kind }, ex) && entry.rows.some(row => setTypes.done(row) && setTypes.kind(entry, row) === ex.kind))
    if (!match) continue
    return { sessionId: past.id, title: past.title, at: past.finishedAt, entry: match,
      rows: match.rows.map((row, index) => ({ ...row, number: index + 1 })).filter(row => setTypes.done(row) && setTypes.kind(match, row) === ex.kind) }
  }
  return null
}
function directionText(ex) {
  return { assistance: '助力越大越省力；加减只改变助力数字，不代表加重或进阶。',
    bodyweight_added: '只填额外负重，纯徒手填 0；不包含体重。', per_dumbbell: '填每只哑铃的重量，不自动翻倍。',
    external: '按当前约定填写器械显示重量或杠铃总重。' }[ex.weightMeaning] || '重量口径未记录。'
}
module.exports = { key, scope, comparable, amount, preferences, savePreferences, stepped, reference, directionText, steps }
