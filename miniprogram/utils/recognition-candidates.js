// A model score orders suggestions; it is never presented as an accuracy promise.
function rankedCandidates(result, store) {
  var scores = Object.create(null)
  var proposed = Array.isArray(result.candidates) ? result.candidates.slice() : []
  if (result.is_matched && result.equipment_id) proposed.push({ equipment_id: result.equipment_id, confidence: result.confidence })
  proposed.forEach(function (row) {
    if (!row || typeof row.confidence !== 'number' || !Number.isFinite(row.confidence) || row.confidence <= 0 || row.confidence > 1) return
    var entry = store.getEquipmentById(row.equipment_id)
    if (!entry) return
    if (!scores[entry.id] || row.confidence > scores[entry.id].score) scores[entry.id] = { entry: entry, score: row.confidence }
  })
  if (result.reason === 'multiple' || result.reason === 'unsupported') return []
  return Object.keys(scores).map(function (id) { return scores[id] })
    .sort(function (a, b) { return b.score - a.score }).slice(0, 4)
    .map(function (item, index) { return Object.assign({}, item.entry, {
      rank: index + 1, confidenceText: Math.round(item.score * 100) + '%'
    }) })
}
module.exports = { rankedCandidates: rankedCandidates }
