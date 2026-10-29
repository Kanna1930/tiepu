// Display metrics use recorded facts only; no physiological recovery or strength inference.
const units = require('./training-units')
const setTypes = require('./training-sets')
const weightInput = require('./training-weight')
const workRows = setTypes.workRows
const knownWeight = row => Number.isFinite(row.weight) && row.weight >= 0 && row.weight <= 2000
const knownReps = row => Number.isInteger(row.reps) && row.reps > 0 && row.reps <= 1000
function loadStats(ex) {
  const rows = workRows(ex), complete = rows.filter(row => knownWeight(row) && knownReps(row))
  const meaning = { external: '记录重量 × 记录次数', per_dumbbell: '每只哑铃记录量', bodyweight_added: '额外负重记录量' }[ex.weightMeaning]
  const scopeKnown = ex.equipment && ex.equipment !== 'unknown' && units.repsMeaning(ex) !== 'unspecified'
  if (!meaning || !scopeKnown || !complete.length) return { volume: null, included: 0, total: rows.length,
    text: ex.weightMeaning === 'assistance' ? '助力只记录助力数值，不按外加负重计算训练量。' : !meaning || !scopeKnown ? '口径未完整注明，不计算训练量。' : '尚无同时填写有效重量与正次数的已完成正式组。' }
  const volume = Math.round(complete.reduce((sum, row) => sum + row.weight * row.reps, 0) * 1000000) / 1000000
  return { volume, included: complete.length, total: rows.length,
    text: meaning + '：' + volume + ' kg·次；纳入 ' + complete.length + ' / ' + rows.length + ' 个已完成正式组。' +
      (units.repsMeaning(ex) === 'per_side' ? '按每侧所填次数，不自动翻倍。' : '') + (ex.weightMeaning === 'bodyweight_added' ? '不含体重。' : '') }
}
function exerciseRecords(sessions, exerciseId) {
  const records = new Map()
  for (const item of sessions.filter(item => item.status === 'finished')) for (const ex of item.exercises) {
    if (ex.exerciseId !== exerciseId || !weightInput.scope({ ...ex, kind: 'work' }) || units.repsMeaning(ex) === 'unspecified') continue
    for (const row of workRows(ex).filter(row => knownWeight(row) && knownReps(row))) {
      // Compare only matching equipment, load/repetition conventions AND the same recorded repetitions.
      const key = JSON.stringify([ex.exerciseId, ex.equipment, ex.weightMeaning, units.repsMeaning(ex), row.reps]), old = records.get(key)
      const better = !old || (ex.weightMeaning === 'assistance' ? row.weight < old.weight : row.weight > old.weight)
      if (better) records.set(key, { id: key, sessionId: item.id, rowId: row.id, name: ex.name, equipment: ex.equipment, weightMeaning: ex.weightMeaning,
        repsLabel: units.repsLabel(ex), weight: row.weight, reps: row.reps, date: item.finishedAt,
        label: ex.weightMeaning === 'assistance' ? '同次数最小记录助力' : '同次数最大记录重量' })
    }
  }
  return [...records.values()].sort((a, b) => b.date - a.date || a.reps - b.reps)
}
function exerciseHistory(sessions, exerciseId) {
  return sessions.filter(item => item.status === 'finished').sort((a, b) => b.finishedAt - a.finishedAt).flatMap(item =>
    item.exercises.filter(ex => ex.exerciseId === exerciseId && workRows(ex).length).map(ex => {
      const rows = workRows(ex), weights = rows.filter(knownWeight).map(row => row.weight)
      return { id: item.id + '_' + ex.id, sessionId: item.id, name: ex.name, date: item.finishedAt, equipment: ex.equipment, weightMeaning: ex.weightMeaning, repsMeaning: units.repsMeaning(ex), repsLabel: units.repsLabel(ex),
        bestWeight: weights.length ? ex.weightMeaning === 'assistance' ? Math.min(...weights) : Math.max(...weights) : null,
        sets: rows.length, loadText: loadStats(ex).text, detail: rows.map(row => [row.weight === null ? '重量未记' : row.weight + 'kg', row.reps === null ? '' : row.reps + '次', row.seconds === null ? '' : row.seconds + '秒'].filter(Boolean).join(' × ')).join('；') }
    }))
}
function workoutText(item) {
  const lines = [item.title, new Date(item.startedAt).toLocaleString()]
  for (const ex of item.exercises) {
    const rows = ex.rows.filter(setTypes.settled)
    if (!rows.length) continue
    const meaning = { per_dumbbell: '每只哑铃重量', assistance: '助力重量，越大助力越多', bodyweight_added: '额外负重', external: '器械显示重量／杠铃总重' }[ex.weightMeaning] || '重量口径未记录'
    lines.push('', ex.name + (ex.group ? ' · 超级组' : ''), meaning + ' · ' + units.repsLabel(ex))
    ex.rows.forEach((row, index) => { if (setTypes.settled(row)) lines.push((index + 1) + '. ' + setTypes.label(setTypes.kind(ex, row)) + (row.skipped ? ' · 已跳过（填写值不计为完成）' : '') + ' · ' + [row.weight === null ? '重量未记录' : row.weight + 'kg', row.reps === null ? '' : row.reps + '次', row.seconds === null ? '' : row.seconds + '秒', row.rir === null ? '' : '余力 ' + row.rir + '次'].filter(Boolean).join(' · ')) })
  }
  return lines.join('\n')
}
function plateMath(totalWeight, barWeight, inventory) {
  const total = Number(totalWeight), bar = Number(barWeight)
  const validDecimal = value => Math.abs(value * 100 - Math.round(value * 100)) < .000001
  if (String(totalWeight).trim() === '' || String(barWeight).trim() === '' || !Number.isFinite(total) || !Number.isFinite(bar) || total < bar || total > 1000 || bar < 0 || !validDecimal(total) || !validDecimal(bar)) throw Error('请填写有效总重量与杆重；总重量需不小于杆重，最多 1000kg，最多两位小数。')
  const target = Math.floor((total - bar) / 2 * 100 + .000001)
  let states = new Map([[0, []]])
  const plates = inventory.map(item => ({ weight: Number(item.weight), pairs: Number(item.pairs) }))
  if (plates.some(item => !Number.isFinite(item.weight) || item.weight < .01 || !validDecimal(item.weight) || !Number.isInteger(item.pairs) || item.pairs < 0 || item.pairs > 20)) throw Error('配重片重量需有效，数量需要是 0–20 对。')
  for (const plate of plates) {
    const next = new Map(states), units = Math.round(plate.weight * 100)
    for (const [sum, list] of states) for (let count = 1; count <= plate.pairs && sum + count * units <= target; count++) {
      const value = sum + count * units, candidate = list.concat(Array(count).fill(plate.weight)), existing = next.get(value)
      if (!existing || candidate.length < existing.length) next.set(value, candidate)
    }
    states = next
  }
  const closest = Math.max(...states.keys()), perSide = states.get(closest).sort((a, b) => b - a)
  return { exact: Math.abs(closest * 2 / 100 + bar - total) < .000001, perSide,
    total: Math.round((closest * 2 / 100 + bar) * 100) / 100, target: total,
    text: perSide.length ? perSide.map(weight => weight + 'kg').join(' + ') : '只使用杆／器械自重' }
}
module.exports = { exerciseHistory, exerciseRecords, loadStats, workoutText, plateMath }
