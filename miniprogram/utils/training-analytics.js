// Derived entirely from corrected history. No recovery, medical or load-progression inference.
const types = require('./training-sets'), units = require('./training-units'), insights = require('./training-insights'), dates = require('./training-schedule')
const taxonomy = require('../skills/lzheng-fitness/rules/exercise-taxonomy')
const equipment = { machine: '固定器械', pin_loaded_machine: '插销器械', plate_loaded_machine: '挂片器械', assisted_machine: '助力器械', barbell: '杠铃', dumbbell: '哑铃', cable: '绳索', bodyweight: '徒手', resistance_band: '弹力带', stability_ball: '瑞士球' }
const meanings = { external: '显示／总重量', per_dumbbell: '每只哑铃', bodyweight_added: '额外负重', assistance: '助力重量' }
const muscles = { chest: '胸部', triceps: '肱三头肌', biceps: '肱二头肌', front_deltoid: '肩前侧', rear_deltoid: '肩后侧', side_deltoid: '肩中侧', shoulders: '肩部', upper_back: '上背', lats: '背阔肌', quadriceps: '股四头肌', glutes: '臀部', hamstrings: '腿后侧', lower_back: '下背', core: '核心', external_rotators: '肩外旋肌群' }
function scope(ex) { return JSON.stringify([ex.exerciseId, ex.equipment, ex.weightMeaning, units.repsMeaning(ex)]) }
function validSessions(sessions, now) { return sessions.filter(s => s.status === 'finished' && Number.isFinite(s.startedAt) && s.startedAt <= now) }
function overview(sessions, now = Date.now()) {
  const finished = validSessions(sessions, now), monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7)
  const current = finished.filter(s => s.startedAt >= monday.getTime()), groups = new Map(), scopes = new Map()
  for (const s of finished) for (const ex of s.exercises) {
    const rows = types.workRows(ex); if (!rows.length) continue
    const key = scope(ex)
    if (!scopes.has(key)) scopes.set(key, { id: key, exerciseId: ex.exerciseId, name: ex.name, label: ex.name + ' · ' + (equipment[ex.equipment] || '未注明器械') + ' · ' + (meanings[ex.weightMeaning] || '未注明重量') + ' · ' + units.repsLabel(ex), count: 0 })
    scopes.get(key).count++
    if (s.startedAt >= monday.getTime()) {
      const catalog = taxonomy.getExerciseById(ex.exerciseId)
      for (const muscle of new Set(catalog && catalog.targetMuscles || [])) groups.set(muscle, (groups.get(muscle) || 0) + rows.length)
    }
  }
  const cells = [], start = new Date(monday); start.setDate(start.getDate() - 77)
  const daily = new Map()
  for (const s of finished) { const key = dates.dayKey(s.startedAt); daily.set(key, (daily.get(key) || 0) + 1) }
  for (let i = 0; i < 84; i++) { const d = new Date(start); d.setDate(start.getDate() + i); const key = dates.dayKey(d), future = key > dates.dayKey(now), count = future ? 0 : daily.get(key) || 0
    cells.push({ key, count, future, level: Math.min(count, 3), label: key + (future ? ' · 尚未到来' : ' · ' + count + ' 场已结束训练') }) }
  return { weeklySessions: current.length, weeklyDays: new Set(current.map(s => dates.dayKey(s.startedAt))).size,
    weeklySets: current.reduce((sum, s) => sum + types.summary(s).work, 0), totalSessions: finished.length,
    heatmap: Array.from({ length: 12 }, (_, i) => ({ id: i, days: cells.slice(i * 7, i * 7 + 7) })),
    muscleGroups: [...groups].map(([id, count]) => ({ id, name: muscles[id] || id, count })).sort((a, b) => b.count - a.count),
    choices: [...scopes.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) }
}
function trend(sessions, scopeId, metric = 'weight', now = Date.now()) {
  if (!['weight', 'volume', 'reps', 'seconds'].includes(metric)) throw Error('请选择有效趋势指标。')
  const items = validSessions(sessions, now).sort((a, b) => a.startedAt - b.startedAt), points = []
  let selected
  for (const s of items) {
    const matching = s.exercises.filter(ex => scope(ex) === scopeId)
    if (!matching.length) continue
    selected = matching[0]; const rows = matching.flatMap(types.workRows)
    let value = null
    if (metric === 'volume') { const stats = matching.map(insights.loadStats).filter(r => r.volume !== null); if (stats.length) value = stats.reduce((sum, r) => sum + r.volume, 0) }
    else {
      const field = { weight: 'weight', reps: 'reps', seconds: 'seconds' }[metric], numbers = rows.map(r => r[field]).filter(n => Number.isFinite(n) && n >= 0)
      if (numbers.length) value = metric === 'weight' && selected.weightMeaning === 'assistance' ? Math.min(...numbers) : Math.max(...numbers)
    }
    if (value !== null) points.push({ id: s.id, title: s.title, date: dates.dayKey(s.startedAt), value: Math.round(value * 100) / 100 })
  }
  const visible = points.slice(-12), max = Math.max(1, ...visible.map(p => p.value)), unit = { weight: 'kg', volume: 'kg·次', reps: '次', seconds: '秒' }[metric]
  const exerciseId = selected && selected.exerciseId
  const scoped = items.map(s => ({ ...s, exercises: s.exercises.filter(ex => scope(ex) === scopeId) }))
  const records = exerciseId ? insights.exerciseRecords(scoped, exerciseId).slice(0, 8).map(r => ({ ...r, date: dates.dayKey(r.date) })) : []
  const last = points.at(-1), previous = points.at(-2), change = last && previous ? Math.round((last.value - previous.value) * 100) / 100 : null
  return { metric, unit, points: visible.map(p => ({ ...p, percent: p.value === 0 ? 0 : Math.max(2, p.value / max * 100) })), count: points.length, records,
    changeText: change === null ? '再记录一次，才能比较最近两次变化' : '较上一次 ' + (change > 0 ? '+' : '') + change + ' ' + unit,
    directionText: metric === 'weight' && selected && selected.weightMeaning === 'assistance' ? '助力越小，器械提供的帮助越少。' : '仅描述记录变化，不自动建议增加负荷。' }
}
module.exports = { scope, overview, trend }
