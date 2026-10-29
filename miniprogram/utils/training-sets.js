const values = ['work', 'warmup', 'cooldown']
const labels = ['正式组', '热身组', '整理活动']
function kind(ex, row) {
  const value = row && row.kind !== undefined ? row.kind : ex.kind
  return values.includes(value) ? value : 'unknown'
}
function label(value) { return labels[values.indexOf(value)] || '类型未注明' }
function planned(ex) { return Array.from({ length: ex.sets }, (_, index) => kind(ex, ex.setKinds === undefined ? null : { kind: ex.setKinds[index] || 'unknown' })) }
function done(row) { return row.done === true && row.skipped !== true }
function settled(row) { return done(row) || row.skipped === true }
function workRows(ex) { return ex.rows.filter(row => done(row) && kind(ex, row) === 'work') }
function summary(item) {
  const result = { total: 0, done: 0, skipped: 0, work: 0, warmup: 0, cooldown: 0, unknown: 0 }
  for (const ex of item.exercises) for (const row of ex.rows) { result.total++; if (row.skipped === true) result.skipped++; else if (done(row)) { result.done++; result[kind(ex, row)]++ } }
  return result
}
module.exports = { values, labels, kind, label, planned, done, settled, workRows, summary }
