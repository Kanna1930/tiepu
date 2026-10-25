// Display metrics use recorded facts only; no physiological recovery or strength inference.
const units = require('./training-units')
function workRows(entry) { return entry.kind === 'work' ? entry.rows.filter(row => row.done) : [] }
function exerciseHistory(sessions, exerciseId) {
  return sessions.filter(item => item.status === 'finished').sort((a, b) => b.finishedAt - a.finishedAt).flatMap(item =>
    item.exercises.filter(ex => ex.exerciseId === exerciseId && workRows(ex).length).map(ex => {
      const rows = workRows(ex), weights = rows.map(row => row.weight).filter(value => value !== null)
      return { id: item.id + '_' + ex.id, sessionId: item.id, name: ex.name, date: item.finishedAt, equipment: ex.equipment, weightMeaning: ex.weightMeaning, repsMeaning: units.repsMeaning(ex), repsLabel: units.repsLabel(ex),
        bestWeight: weights.length ? ex.weightMeaning === 'assistance' ? Math.min(...weights) : Math.max(...weights) : null,
        sets: rows.length, detail: rows.map(row => [row.weight === null ? '重量未记' : row.weight + 'kg', row.reps === null ? '' : row.reps + '次', row.seconds === null ? '' : row.seconds + '秒'].filter(Boolean).join(' × ')).join('；') }
    }))
}
function workoutText(item) {
  const lines = [item.title, new Date(item.startedAt).toLocaleString()]
  for (const ex of item.exercises) {
    const rows = ex.rows.filter(row => row.done)
    if (!rows.length) continue
    const meaning = { per_dumbbell: '每只哑铃重量', assistance: '助力重量，越大助力越多', bodyweight_added: '额外负重', external: '器械显示重量／杠铃总重' }[ex.weightMeaning] || '重量口径未记录'
    lines.push('', ex.name + (ex.kind !== 'work' ? '（' + (ex.kind === 'warmup' ? '准备组' : '整理活动') + '）' : '') + (ex.group ? ' · 超级组' : ''), meaning + ' · ' + units.repsLabel(ex))
    rows.forEach((row, index) => lines.push((index + 1) + '. ' + [row.weight === null ? '重量未记录' : row.weight + 'kg', row.reps === null ? '' : row.reps + '次', row.seconds === null ? '' : row.seconds + '秒', row.rir === null ? '' : '余力 ' + row.rir + '次'].filter(Boolean).join(' · ')))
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
module.exports = { exerciseHistory, workoutText, plateMath }
