const crypto = require('crypto')
const vision = require('./vision')
const catalog = require('./catalog')
const config = require('./hardware-evaluation-config')
const MODELS = ['glm-4.6v', 'glm-4.6v-flashx']
const SAMPLES = Object.freeze({
  bench: { hash: 'a8e70df9a39ff7b0b0c2fb939070d41bf2f80372e18669e6b681d68ef646760c', expected: 'mc_bench_rack' },
  lat: { hash: '0b193fd4ab33d5a0deafb5db455caaf8a5d61fd77f0fb464a9d550e3d781819d', expected: 'eq_lat_pulldown' }
})
const hash = value => crypto.createHash('sha256').update(value).digest('hex')
const fail = code => ({ success: false, code })
// Two models per selected sample, each trial with at most two requests.
// Previous rounds reserve their worst-case cost before opening a new gate.
// Worst published tier is
// 2 CNY/M input and 6 CNY/M output, 128K context, 240+650 output tokens.
const selectedSamples = config.samples || ['bench', 'lat']
const MAX_COST_CNY = selectedSamples.length * 2 * ((2 * 128000 * 2 + 890 * 6) / 1000000)

function summary(row) {
  return { success: row.status === 'completed', code: row.code, status: row.status,
    model: row.model, sample: row.sample, promptVersion: row.promptVersion,
    result: row.result, correct: row.correct, exerciseIds: row.exerciseIds,
    elapsedMs: row.elapsedMs, requests: row.requests, usage: row.usage,
    estimatedCostCny: row.estimatedCostCny, diagnostics: row.diagnostics, evidence: row.evidence }
}
function cost(model, usage) {
  if (usage.some(item => !item)) return null
  return usage.reduce((sum, item) => {
    const long = item.inputTokens >= 32000
    const input = model === 'glm-4.6v' ? (long ? 2 : 1) : (long ? 0.3 : 0.15)
    const output = model === 'glm-4.6v' ? (long ? 6 : 3) : (long ? 3 : 1.5)
    return sum + (item.inputTokens * input + item.outputTokens * output) / 1000000
  }, 0)
}
function diagnostics(error) {
  const result = {}
  if (['observation', 'classification'].includes(error.modelStage)) result.stage = error.modelStage
  if (['json', 'schema', 'truncated', 'envelope', 'content_size', 'response_size'].includes(error.formatIssue)) result.issue = error.formatIssue
  if (Number.isInteger(error.httpStatus)) result.httpStatus = error.httpStatus
  if (/^\d{4}$/.test(error.providerCode || '')) result.providerCode = error.providerCode
  if (['object', 'apparatus', 'resistance_path', 'is_clear', 'subject_count', 'features_count', 'features_value', 'features_duplicate',
    'is_matched', 'confidence', 'reason', 'equipment_id', 'candidates_count', 'candidate_id', 'candidate_duplicate', 'candidate_confidence'].includes(error.schemaField)) result.field = error.schemaField
  return result
}

async function run(event, openid, cloud) {
  if (!config.enabled || Date.now() >= config.expiresAt || !openid ||
      typeof event.nonce !== 'string' || !/^[a-f0-9]{64}$/.test(event.nonce) ||
      hash(event.nonce) !== config.gateHash || MAX_COST_CNY + (config.reservedCostCny || 0) > config.budgetCny) return fail('EVALUATION_DISABLED')
  if (!MODELS.includes(event.model) || !selectedSamples.includes(event.sample) || !Object.prototype.hasOwnProperty.call(SAMPLES, event.sample) ||
      !['prepare', 'run', 'status'].includes(event.mode)) return fail('EVALUATION_INVALID')
  if (!process.env.ZHIPU_API_KEY) return fail('NOT_CONFIGURED')
  const sample = SAMPLES[event.sample], db = cloud.database(), records = db.collection('recognition_requests')
  // One globally unique slot per model/photo; prepare cannot reset spent slots.
  const id = hash(config.gateHash + ':' + event.model + ':' + event.sample).slice(0, 32)
  const filter = { _id: id, _openid: openid, evaluation: true }
  const read = async () => (await records.where(filter).limit(1).get()).data[0]
  if (event.mode === 'prepare') {
    let row = await read()
    if (!row) {
      const uploadPath = 'recognition_evaluation/' + hash(openid).slice(0, 24) + '/' + id + '.jpg'
      try { await records.add({ data: { _id: id, _openid: openid, evaluation: true,
        model: event.model, sample: event.sample, uploadPath, status: 'pending',
        expiresAt: config.expiresAt, promptVersion: vision.PROMPT_VERSION, createdAt: db.serverDate() } }) }
      catch (_) { if (!await read()) return fail('EVALUATION_SLOT_UNAVAILABLE') }
      row = await read()
    }
      return { success: true, ticketId: id, uploadPath: row.uploadPath, status: row.status, maxCostCny: MAX_COST_CNY + (config.reservedCostCny || 0) }
  }
  const row = await read()
  if (!row) return fail('EVALUATION_NOT_PREPARED')
  if (event.mode === 'status' || row.status !== 'pending') return summary(row)
  if (typeof event.fileID !== 'string' || !/^cloud:\/\/[^/]+\//.test(event.fileID) ||
      event.fileID.split('/').slice(3).join('/') !== row.uploadPath) return fail('INVALID_FILE')
  const image = (await cloud.downloadFile({ fileID: event.fileID })).fileContent
  if (!Buffer.isBuffer(image) || image.length > 512 * 1024 || hash(image) !== sample.hash) return fail('EVALUATION_IMAGE_INVALID')
  const claim = await records.where({ ...filter, status: 'pending' }).update({ data: { status: 'processing', startedAt: Date.now() } })
  if (!claim.stats.updated) return fail('PROCESSING')
  const started = Date.now()
  let output
  try {
    const evaluation = await vision.evaluate('data:image/jpeg;base64,' + image.toString('base64'), process.env.ZHIPU_API_KEY, row.model)
    const entry = catalog.find(item => item.id === evaluation.result.equipment_id)
    output = { status: 'completed', code: 'OK', result: evaluation.result,
      correct: evaluation.result.is_matched && evaluation.result.equipment_id === sample.expected,
      exerciseIds: entry ? entry.exerciseIds : [], requests: evaluation.requests,
      usage: evaluation.usage, estimatedCostCny: cost(row.model, evaluation.usage), evidence: evaluation.evidence }
  } catch (error) {
    const ledger = error.evaluationLedger || { requests: 0, usage: [] }
    output = { status: 'failed', code: /^MODEL_/.test(error.message || '') ? error.message : 'EVALUATION_FAILED',
      diagnostics: diagnostics(error), requests: ledger.requests, usage: ledger.usage,
      estimatedCostCny: ledger.usage.length === ledger.requests ? cost(row.model, ledger.usage) : null,
      evidence: ledger.evidence || null }
  }
  // A failed or timed-out slot is never reset or automatically retried.
  output.elapsedMs = Date.now() - started
  await records.where({ ...filter, status: 'processing' }).update({ data: output })
  return summary({ ...row, ...output })
}

module.exports = { run, cost, MAX_COST_CNY }
