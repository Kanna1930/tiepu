// Temporary, owner-pinned translation importer. Uses only fixed public source text.
const https = require('https')
const crypto = require('crypto')
const control = require('./translation-control.json')
const seed = require('./translation-seed.json')
const MODEL = 'glm-4-flash-250414'
function parts(row) {
  const result = []; let current = [], length = 0
  for (const step of row.instructions) {
    if (current.length && length + step.length > 1100) { result.push(current); current = []; length = 0 }
    current.push(step); length += step.length
  }
  if (current.length || !result.length) result.push(current)
  return result
}
function decode(content) {
  const raw = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
  try { return JSON.parse(raw) } catch (error) {
    // The free model occasionally omits only the final instructions-array bracket.
    // Accept a repair only if the resulting JSON and the full source checks both pass.
    if (!/"\s*}\s*]\s*}\s*$/.test(raw)) throw error
    return JSON.parse(raw.replace(/"\s*}\s*]\s*}\s*$/, '"]}]}'))
  }
}
function providerFailure(statusCode, payload) {
  const code = String(payload && payload.error && payload.error.code || '')
  const busy = statusCode === 429 || ['1302', '1303', '1305'].includes(code)
  const error = Error(busy ? 'TRANSLATION_BUSY' : 'TRANSLATION_SERVICE')
  if (/^\d{4}$/.test(code)) error.providerCode = code
  return error
}
function parse(content, source) {
  if (typeof content !== 'string' || content.length > 40000) throw Error('TRANSLATION_FORMAT')
  const parsed = decode(content)
  if (!parsed || !Array.isArray(parsed.items) || parsed.items.length !== source.length) throw Error('TRANSLATION_FORMAT')
  // In a one-row request the source identity is unambiguous; restore it if the model
  // alters punctuation in the identifier. Multi-row replies still require exact IDs.
  if (source.length === 1 && parsed.items.length === 1) parsed.items[0].id = source[0].id
  return source.map(row => {
    const value = parsed.items.find(item => item.id === row.id)
    if (!value || typeof value.name !== 'string' || value.name.length > 150 || !/[\u4e00-\u9fff]/.test(value.name) ||
        !Array.isArray(value.instructions) || value.instructions.length !== row.instructions.length ||
        value.instructions.some((step, i) => typeof step !== 'string' || step.length > 4000 ||
          (row.instructions[i].trim() ? !/[\u4e00-\u9fff]/.test(step) : step.trim() !== ''))) throw Error('TRANSLATION_FORMAT')
    // Preserve every original numeral in its corresponding step; do not silently change angles/counts.
    row.instructions.forEach((step, i) => {
      const numbers = step.match(/\d+(?:\.\d+)?/g) || []
      const translatedNumbers = value.instructions[i].match(/\d+(?:\.\d+)?/g) || []
      if (numbers.some(number => !translatedNumbers.includes(number))) throw Error('TRANSLATION_NUMBERS')
      const inhale = /\b(?:inhale|inhaling|breathe in|breathing in)\b/i.test(step)
      const exhale = /\b(?:exhale|exhaling|breathe out|breathing out)\b/i.test(step)
      const translatedInhale = /吸气|吸入/.test(value.instructions[i])
      const translatedExhale = /呼气|呼出|吐气/.test(value.instructions[i])
      if ((inhale && !translatedInhale) || (exhale && !translatedExhale)) throw Error('TRANSLATION_BREATHING')
    })
    return { id: row.id, name: value.name.trim(), instructions: value.instructions.map(step => step.trim()), model: MODEL }
  })
}
function request(rows, apiKey, namesOnly = false) {
  const body = JSON.stringify({ model: MODEL, stream: false, temperature: 0.1, max_tokens: namesOnly ? 1200 : 4000,
    messages: [{ role: 'system', content: namesOnly ? '把英文健身动作名准确翻译为简体中文；保留数字/专名，但必须含中文动作词。id原样保留。只输出JSON：{"items":[{"id":"原id","name":"中文动作名","instructions":[]}]}。' : '将公开英文健身动作名和步骤译为简体中文。按ID和每一步逐项对应，不增删；保持动作、器械、方向、次数、角度、单位及警告。数字原样保留。inhale/breathe in译为吸气，exhale/breathe out译为呼气，不能漏译或反向。lower作动词译下放/降低，不译下蹲。动作名必须含中文动作词。只输出JSON：{"items":[{"id":"原id","name":"中文动作名","instructions":["中文步骤"]}]}。' },
      { role: 'user', content: JSON.stringify(rows) }] })
  return new Promise((resolve, reject) => {
    let request, settled = false
    const finish = (error, value) => { if (settled) return; settled = true; clearTimeout(timer); if (error) reject(error); else resolve(value) }
    const timer = setTimeout(() => { finish(Error('TRANSLATION_TIMEOUT')); if (request) request.destroy() }, 15000)
    request = https.request('https://open.bigmodel.cn/api/paas/v4/chat/completions', { method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, response => {
      const chunks = []; let size = 0
      response.on('data', chunk => { size += chunk.length; if (size > 100000) { finish(Error('TRANSLATION_FORMAT')); request.destroy() } else chunks.push(chunk) })
      response.on('error', () => finish(Error('TRANSLATION_NETWORK')))
      response.on('end', async () => {
        if (settled) return
        if (response.statusCode !== 200) {
          let payload
          try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (_) {}
          return finish(providerFailure(response.statusCode, payload))
        }
        let content
        try {
          const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          content = payload.choices[0].message.content
          if (!namesOnly && typeof content === 'string') {
            const draft = decode(content)
            if (draft && Array.isArray(draft.items) && draft.items.length === rows.length) {
              const missing = rows.filter(row => { const item = draft.items.find(value => value.id === row.id); return item && typeof item.name === 'string' && !/[\u4e00-\u9fff]/.test(item.name) })
              if (missing.length) {
                const repaired = await request(missing.map(row => ({ id: row.id, name: row.name, instructions: [] })), apiKey, true)
                for (const item of repaired.items) draft.items.find(value => value.id === item.id).name = item.name
                content = JSON.stringify(draft)
              }
            }
          }
          finish(null, { items: parse(content, rows), usage: payload.usage })
        } catch (cause) {
          const error = Error(/^TRANSLATION_/.test(cause.message || '') ? cause.message : 'TRANSLATION_FORMAT')
          // Public teaching completion only, never raw HTTP responses, headers or credentials.
          error.publicCompletion = typeof content === 'string' ? content.slice(0, 20000) : ''
          finish(error)
        }
      })
    })
    request.on('error', () => finish(Error('TRANSLATION_NETWORK'))); request.end(body)
  })
}
async function run(event, openid, cloud) {
  try {
    const ownerHash = crypto.createHash('sha256').update(openid).digest('hex')
    if (!control.ownerHash || control.ownerHash !== ownerHash || Date.now() > control.expiresAt) return { success: false, code: 'IMPORT_DISABLED' }
    if (!Array.isArray(event.ids) || !event.ids.length || event.ids.length > 3 || new Set(event.ids).size !== event.ids.length) return { success: false, code: 'INVALID_REQUEST' }
    const rows = event.ids.map(id => seed.find(row => row.id === id))
    if (rows.some(row => !row)) return { success: false, code: 'INVALID_EXERCISE' }
    if (!process.env.ZHIPU_API_KEY) return { success: false, code: 'NOT_CONFIGURED' }
    const db = cloud.database()
    if (event.part !== undefined) {
      if (rows.length !== 1 || !Number.isInteger(event.part)) return { success: false, code: 'INVALID_REQUEST' }
      const row = rows[0], split = parts(row), number = event.part
      if (number < 0 || number >= split.length) return { success: false, code: 'INVALID_REQUEST' }
      await db.createCollection('library_translation_parts').catch(error => { if (!/exist|already|已存在/i.test(error.message || error.errMsg || '')) throw error })
      const collection = db.collection('library_translation_parts')
      const sourceHash = crypto.createHash('sha256').update('parts-v2:' + JSON.stringify(row)).digest('hex')
      const partId = row.id + '__part_' + number
      const saved = await collection.where({ _id: partId, sourceHash }).limit(1).get()
      if (saved.data.length) {
        const item = parse(JSON.stringify({ items: [saved.data[0]] }), [{ ...row, instructions: split[number] }])[0]
        return { success: true, items: [item], part: number, partCount: split.length, usage: { total_tokens: 0 } }
      }
      const result = await request([{ ...row, instructions: split[number] }], process.env.ZHIPU_API_KEY)
      await collection.doc(partId).set({ data: { ...result.items[0], sourceHash, updatedAt: db.serverDate() } })
      return { success: true, ...result, part: number, partCount: split.length }
    }
    await db.createCollection('library_translations').catch(error => { if (!/exist|already|已存在/i.test(error.message || error.errMsg || '')) throw error })
    const collection = db.collection('library_translations'), existing = [], pending = []
    for (const row of rows) {
      const sourceHash = crypto.createHash('sha256').update(JSON.stringify(row)).digest('hex')
      const saved = await collection.where({ _id: row.id, sourceHash }).limit(1).get()
      if (saved.data.length) {
        try { existing.push(parse(JSON.stringify({ items: [saved.data[0]] }), [row])[0]) }
        catch (_) { pending.push(row) }
      } else pending.push(row)
    }
    const result = pending.length ? await request(pending, process.env.ZHIPU_API_KEY) : { items: [], usage: { total_tokens: 0 } }
    for (const item of result.items) {
      const sourceHash = crypto.createHash('sha256').update(JSON.stringify(rows.find(row => row.id === item.id))).digest('hex')
      await collection.doc(item.id).set({ data: { ...item, sourceHash, machineTranslated: true, updatedAt: db.serverDate() } })
    }
    return { success: true, items: rows.map(row => existing.concat(result.items).find(item => item.id === row.id)), usage: result.usage }
  } catch (error) { return { success: false, code: /^TRANSLATION_/.test(error.message || '') ? error.message : 'TRANSLATION_UNAVAILABLE', providerCode: error.providerCode || '', publicCompletion: error.publicCompletion || '' } }
}
module.exports = { run, parse, request, parts, providerFailure, MODEL }
