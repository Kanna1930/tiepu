// Scheduling lives on ordinary routines so it uses the existing account backup/conflict path.
const journal = require('./training-store')
const sets = require('./training-sets')
const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
function dayKey(value) { const d = new Date(value); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') }
function complete(item) {
  if (item.status !== 'finished') return false
  const rows = item.exercises.flatMap(ex => ex.rows.filter(row => sets.kind(ex, row) === 'work'))
  return rows.length > 0 && rows.every(sets.done)
}
function read(routines, sessions, now = Date.now()) {
  const configured = routines.filter(r => r.schedule)
  if (configured.some(r => { const s = r.schedule; return s.schemaVersion !== 1 || !['manual', 'weekly', 'rotation'].includes(s.mode) || typeof s.enabled !== 'boolean' || !Number.isSafeInteger(s.configuredAt) || s.configuredAt < 1 || !Number.isInteger(s.order) || s.order < 0 || !Array.isArray(s.weekdays) || s.weekdays.some(d => !Number.isInteger(d) || d < 1 || d > 7) })) throw Error('排课格式暂不可用，原课表与记录已保留，请同步核对或重新设置排课。')
  const latest = configured.slice().sort((a, b) => b.schedule.configuredAt - a.schedule.configuredAt)[0]
  const mode = latest ? latest.schedule.mode : 'manual', configuredAt = latest ? latest.schedule.configuredAt : 0
  const ordered = routines.filter(r => r.schedule && r.schedule.enabled && r.schedule.mode === mode && r.schedule.configuredAt === configuredAt).sort((a, b) => a.schedule.order - b.schedule.order)
  const incomplete = configured.some(r => r.schedule.configuredAt !== configuredAt)
  const done = sessions.filter(s => complete(s) && s.finishedAt <= now), today = dayKey(now)
  const date = new Date(now); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() - (date.getDay() + 6) % 7)
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(date); d.setDate(d.getDate() + i); const key = dayKey(d)
    const items = mode === 'weekly' ? ordered.filter(r => r.schedule.weekdays.includes(i + 1)).map(r => ({ id: r.id, title: r.title,
      complete: done.some(s => s.source && s.source.type === 'routine' && s.source.id === r.id && dayKey(s.startedAt) === key) })) : []
    return { key, label: weekdays[i], day: d.getDate(), today: key === today, count: sessions.filter(s => s.status === 'finished' && dayKey(s.startedAt) === key).length, items }
  })
  let next = null, nextLabel = '', rotation = ordered.map(r => ({ id: r.id, title: r.title }))
  if (mode === 'rotation' && ordered.length) {
    const last = done.filter(s => s.startedAt >= configuredAt && s.source && s.source.type === 'routine' && ordered.some(r => r.id === s.source.id)).sort((a, b) => b.finishedAt - a.finishedAt)[0]
    const position = last ? (ordered.findIndex(r => r.id === last.source.id) + 1) % ordered.length : 0
    next = rotation[position]; nextLabel = '轮换 · 第 ' + (position + 1) + ' / ' + ordered.length + ' 份课表'
  } else if (mode === 'weekly') {
    for (let offset = 0; offset < 8 && !next; offset++) {
      const d = new Date(now); d.setDate(d.getDate() + offset); const key = dayKey(d), weekday = (d.getDay() + 6) % 7 + 1
      const candidate = ordered.find(r => r.schedule.weekdays.includes(weekday) && !done.some(s => s.source && s.source.type === 'routine' && s.source.id === r.id && dayKey(s.startedAt) === key))
      if (candidate) { next = { id: candidate.id, title: candidate.title }; nextLabel = offset === 0 ? '今天的安排' : (offset === 1 ? '明天' : weekdays[weekday - 1]) + '的安排' }
    }
  }
  return { mode, next, nextLabel, week, rotation, configuredAt, today, incomplete }
}
function configure(mode, entries) {
  if (!['weekly', 'rotation', 'manual'].includes(mode)) throw Error('请选择按周排课、依次轮换或自由训练。')
  const state = journal.read(), ids = new Set(entries.map(e => e.id))
  if (entries.length !== state.routines.length || ids.size !== entries.length || state.routines.some(r => !ids.has(r.id))) throw Error('课表已变化，请重新打开排课。')
  if (entries.some(e => typeof e.enabled !== 'boolean' || !Array.isArray(e.weekdays) || new Set(e.weekdays).size !== e.weekdays.length || e.weekdays.some(d => !Number.isInteger(d) || d < 1 || d > 7))) throw Error('排课内容无效，请重新选择。')
  if (mode !== 'manual' && !entries.some(e => e.enabled && (mode === 'rotation' || e.weekdays.length))) throw Error('请至少选择一份课表，并为按周排课选择训练日。')
  const at = Math.max(Date.now(), ...state.routines.map(r => (r.schedule && r.schedule.configuredAt || 0) + 1))
  state.routines.forEach(r => {
    const order = entries.findIndex(e => e.id === r.id), entry = entries[order]
    r.schedule = { schemaVersion: 1, mode, enabled: entry.enabled, weekdays: entry.weekdays.slice(), order, configuredAt: at }
    r.updatedAt = Math.max(Date.now(), (r.updatedAt || 0) + 1); r.pending = true
  })
  journal.write(state)
  return read(state.routines, state.sessions)
}
module.exports = { weekdays, dayKey, complete, read, configure }
