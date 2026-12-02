const storage = require('./storage')
const dates = require('./training-schedule')

const GOALS = {
  cut: '减脂',
  maintain: '维持',
  bulk: '增肌'
}

const copy = value => JSON.parse(JSON.stringify(value))
const round1 = value => Math.round(value * 10) / 10

function owner() {
  return storage.safeGet('USER_OPENID', '') || 'guest'
}

function key() {
  return 'BODY_WEIGHT_V1_' + owner()
}

function defaultState() {
  return { schemaVersion: 1, goal: 'maintain', targetKg: null, entries: [] }
}

function normalizeEntries(entries) {
  if (!Array.isArray(entries)) return []
  const byDate = new Map()
  for (const item of entries) {
    if (!item || typeof item !== 'object') continue
    const kg = Number(item.kg)
    const at = Number(item.at)
    const date = typeof item.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date)
      ? item.date
      : (Number.isFinite(at) ? dates.dayKey(at) : '')
    if (!date || !Number.isFinite(kg) || kg < 25 || kg > 250) continue
    const prev = byDate.get(date)
    const normalizedAt = Number.isFinite(at) ? at : Date.parse(date + 'T12:00:00')
    if (!prev || normalizedAt >= prev.at) {
      byDate.set(date, { date, kg: round1(kg), at: normalizedAt })
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
}

function read() {
  const raw = storage.safeGet(key(), null)
  if (!raw || typeof raw !== 'object') return defaultState()
  const goal = Object.prototype.hasOwnProperty.call(GOALS, raw.goal) ? raw.goal : 'maintain'
  const target = Number(raw.targetKg)
  const targetKg = raw.targetKg !== null && raw.targetKg !== '' && Number.isFinite(target) && target >= 25 && target <= 250
    ? round1(target)
    : null
  return {
    schemaVersion: 1,
    goal,
    targetKg,
    entries: normalizeEntries(copy(raw.entries || []))
  }
}

function save(state) {
  if (!storage.safeSet(key(), state)) {
    throw Error('未能保存体重记录，请检查本机存储空间。')
  }
  return read()
}

function log(kg, now = Date.now()) {
  const numeric = Number(kg)
  if (!Number.isFinite(numeric) || numeric < 25 || numeric > 250) {
    throw Error('请输入 25 至 250 kg 之间的有效体重。')
  }
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const current = read()
  const date = dates.dayKey(ts)
  const nextEntries = current.entries.filter(item => item.date !== date)
  nextEntries.push({ date, kg: round1(numeric), at: ts })
  nextEntries.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at)
  return save({ ...current, entries: nextEntries })
}

function setGoal(goal, targetKg = null) {
  if (!Object.prototype.hasOwnProperty.call(GOALS, goal)) {
    throw Error('请选择有效的体重目标（减脂 / 维持 / 增肌）。')
  }
  let normalizedTarget = null
  if (targetKg !== null && targetKg !== undefined && targetKg !== '') {
    const numeric = Number(targetKg)
    if (!Number.isFinite(numeric) || numeric < 25 || numeric > 250) {
      throw Error('目标体重需在 25 至 250 kg 之间，或留空。')
    }
    normalizedTarget = round1(numeric)
  }
  const current = read()
  return save({ ...current, goal, targetKg: normalizedTarget })
}

function summary(now = Date.now()) {
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now()
  const current = read()
  const entries = current.entries
  const latest = entries.length ? entries[entries.length - 1] : null
  let weeklyDelta = null
  if (latest) {
    const cutoff = (latest.at || ts) - 6 * 86400000
    const baseline = [...entries].reverse().find(item => item.date < latest.date && item.at <= cutoff)
    if (baseline) {
      weeklyDelta = round1(latest.kg - baseline.kg)
    }
  }
  const visible = entries.slice(-10)
  const values = visible.map(item => item.kg)
  const min = values.length ? Math.min(...values) : 0
  const max = values.length ? Math.max(...values) : 0
  const span = max - min
  const points = visible.map(item => ({
    date: item.date,
    shortDate: item.date.slice(5),
    kg: item.kg,
    percent: span < 0.05 ? 60 : Math.round(25 + (item.kg - min) / span * 75)
  }))
  return {
    goal: current.goal,
    goalLabel: GOALS[current.goal],
    targetKg: current.targetKg,
    latest,
    weeklyDelta,
    weeklyDeltaText: weeklyDelta === null
      ? '连续记录满 7 天后显示周变化'
      : '近 7 天 ' + (weeklyDelta > 0 ? '+' : '') + weeklyDelta + ' kg',
    count: entries.length,
    points,
    entries: [...entries].reverse().slice(0, 10)
  }
}

module.exports = { GOALS, owner, key, read, log, setGoal, summary }
