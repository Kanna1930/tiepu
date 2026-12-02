const sets = require('./training-sets')
function groupRest(exercises, group) {
  const pair = exercises.filter(ex => ex.group === group), first = pair[0] || {}, last = pair[pair.length - 1] || {}
  return { between: first.betweenRestSeconds === undefined ? 0 : first.betweenRestSeconds,
    round: first.roundRestSeconds === undefined ? last.restSeconds || 0 : first.roundRestSeconds }
}
function nextRow(item) {
  const visited = new Set()
  for (const ex of item.exercises) {
    if (ex.group) {
      if (visited.has(ex.group)) continue
      visited.add(ex.group)
      const pair = item.exercises.filter(part => part.group === ex.group)
      for (let i = 0; i < Math.max(...pair.map(part => part.rows.length)); i++) for (const part of pair) {
        if (part.rows[i] && !sets.settled(part.rows[i])) return { entryId: part.id, rowId: part.rows[i].id, round: i + 1, group: ex.group }
      }
    } else {
      const row = ex.rows.find(row => !sets.settled(row))
      if (row) return { entryId: ex.id, rowId: row.id }
    }
  }
  return null
}
function restAfter(item, entryId, rowId) {
  const ex = item.exercises.find(ex => ex.id === entryId), index = ex && ex.rows.findIndex(row => row.id === rowId), row = ex && ex.rows[index]
  if (!row || !sets.settled(row)) return null
  if (!ex.group) return sets.done(row) && ex.restSeconds > 0 ? { totalSeconds: Math.ceil(ex.restSeconds), phase: 'ordinary', entryId, rowId, label: ex.name + ' · 组间休息' } : null
  const pair = item.exercises.filter(part => part.group === ex.group), round = pair.flatMap(part => part.rows[index] ? [part.rows[index]] : []), config = groupRest(item.exercises, ex.group)
  const complete = round.every(sets.settled), phase = complete ? 'round' : 'between'
  const totalSeconds = complete ? round.some(sets.done) ? config.round : 0 : sets.done(row) ? config.between : 0
  return totalSeconds > 0 ? { totalSeconds: Math.ceil(totalSeconds), phase, entryId, rowId, group: ex.group, roundIndex: index,
    label: '超级组 · 第 ' + (index + 1) + ' 轮 · ' + (complete ? '轮间休息' : '动作间休息') } : null
}
function validRest(item, saved) {
  if (!saved || item.status !== 'active' || !Number.isSafeInteger(saved.deadline) || !Number.isInteger(saved.totalSeconds) || saved.totalSeconds < 1 || saved.totalSeconds > 600 || typeof saved.id !== 'string' || typeof saved.label !== 'string') return false
  const ex = item.exercises.find(ex => ex.id === saved.entryId), row = ex && ex.rows.find(row => row.id === saved.rowId)
  if (!row || !sets.settled(row)) return false
  if (saved.phase === 'legacy') return sets.done(row)
  const actual = restAfter(item, ex.id, row.id)
  return !!actual && actual.phase === saved.phase
}
function transition(item, entryId, rowId, makeId, now = Date.now()) {
  const next = restAfter(item, entryId, rowId)
  const ex = item.exercises.find(ex => ex.id === entryId), row = ex && ex.rows.find(row => row.id === rowId)
  if (next) item.restState = { schemaVersion: 1, active: { ...next, id: makeId(), deadline: now + next.totalSeconds * 1000 } }
  else if (item.restState && item.restState.active && ((row && sets.done(row)) || !validRest(item, item.restState.active))) item.restState.active = null
}
function groups(item) {
  const ids = [...new Set(item.exercises.filter(ex => ex.group).map(ex => ex.group))]
  return ids.map(id => {
    const pair = item.exercises.filter(ex => ex.group === id), total = Math.max(...pair.map(ex => ex.rows.length)), rounds = Array.from({ length: total }, (_, index) => {
      const rows = pair.flatMap(ex => ex.rows[index] ? [ex.rows[index]] : []), done = rows.filter(sets.done).length, skipped = rows.filter(row => row.skipped === true).length
      return { index, done, skipped, total: rows.length, settled: rows.every(sets.settled) }
    }), config = groupRest(item.exercises, id)
    return { id, names: pair.map(ex => ex.name).join(' ＋ '), rounds, total, complete: rounds.filter(round => round.done === round.total).length,
      skipped: rounds.reduce((sum, round) => sum + round.skipped, 0), settled: rounds.filter(round => round.settled).length, between: config.between, roundRest: config.round }
  })
}
module.exports = { groupRest, nextRow, restAfter, validRest, transition, groups }
