const deadline = require('./request-timeout')
const { cloudEnvId } = require('../config/env')
const revision = '8fb98b16861a2728652302a7e6e30c50548493a0'
const items = new Map()
const assets = new Map()
const urls = new Map()
const requests = new Map()
const details = new Map()
const detailRequests = new Map()
const idPattern = /^og_\d{4,7}$/
let loading = null
let loaded = false

function call(data) {
  return deadline.run(() => {
    if (typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) throw Error('OFFLINE')
    wx.cloud.init({ env: cloudEnvId, traceUser: false })
    return wx.cloud.callFunction({ name: 'getOpenGymLibrary', data })
  }, 18000, 'OPENGYM_TIMEOUT').then(response => {
    const result = response && response.result
    if (!result || result.success !== true || result.revision !== revision) throw Error('OPENGYM_UNAVAILABLE')
    return result
  })
}
function load() {
  if (loaded) return Promise.resolve(true)
  if (loading) return loading
  loading = call({ action: 'index' }).then(result => {
    const rows = result.rows
    if (!Array.isArray(rows) || rows.length < 1 || rows.length > 20000 || new Set(rows.map(r => r && r[0])).size !== rows.length) throw Error('INVALID_CATALOG')
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 8 || !idPattern.test(row[0]) || row.slice(1, 6).some(value => typeof value !== 'string' || !value || value.length > 200) || !Array.isArray(row[6]) || row[6].length !== 1 || typeof row[6][0] !== 'string' || ![0, 1].includes(row[7])) throw Error('INVALID_ENTRY')
    }
    for (const [id, name, nameEn, categoryId, equipmentType, equipmentLabel, targetMuscles, animated] of rows) {
      items.set(id, { id, name, nameEn, categoryId, equipmentType, equipmentLabel, targetMuscles, source: 'opengym' })
      assets.set(id, { id, mime: animated ? 'video/mp4' : 'image/webp', width: 180, height: 180, source: 'opengym' })
    }
    loaded = true
    return true
  }).catch(() => false).finally(() => { loading = null })
  return loading
}
function list() { return Array.from(items.values()) }
function find(id) { return items.get(id) || null }
function asset(id) { return assets.get(id) || null }
function known(value) { const current = value && asset(value.id); return !!(current && current.mime === value.mime && value.source === 'opengym') }
function detail(id) {
  const item = find(id)
  if (!item) return Promise.resolve({ success: false })
  if (details.has(id)) {
    const cached = details.get(id)
    details.delete(id)
    details.set(id, cached)
    return Promise.resolve({ success: true, item: { ...cached } })
  }
  if (detailRequests.has(id)) return detailRequests.get(id)
  const task = call({ action: 'detail', id }).then(result => {
    const data = result.detail
    if (result.id !== id || !data || !Array.isArray(data.instructions) || data.instructions.length > 30 || data.instructions.some(step => typeof step !== 'string' || step.length > 4000)) throw Error('INVALID_DETAIL')
    const entry = { ...item, instructions: data.instructions, secondaryMuscles: data.secondaryMuscles || [], exerciseType: data.exerciseType, safetyTips: [] }
    if (details.size >= 60) details.delete(details.keys().next().value)
    details.set(id, entry)
    return { success: true, item: { ...entry } }
  }).catch(() => ({ success: false })).finally(() => detailRequests.delete(id))
  detailRequests.set(id, task)
  return task
}
function resolve(value, variant = 'media') {
  if (!known(value)) return Promise.resolve('')
  const key = value.id + ':' + variant, previous = urls.get(key)
  if (previous && previous.expires > Date.now()) return Promise.resolve(previous.url)
  if (requests.has(key)) return requests.get(key)
  const task = call({ action: 'media', id: value.id, variant }).then(result => {
    const mime = variant === 'poster' ? 'image/webp' : value.mime
    if (result.id !== value.id || result.mime !== mime || !/^[a-f0-9]{64}$/.test(result.hash) || !Number.isSafeInteger(result.bytes) || result.bytes < 1 || result.bytes > 20 * 1024 * 1024 || typeof result.url !== 'string' || result.url.length > 4096 || !/^https:\/\/[^/]+\//.test(result.url)) return ''
    if (urls.size >= 160) urls.delete(urls.keys().next().value)
    urls.set(key, { url: result.url, expires: Date.now() + 30 * 60 * 1000 })
    return result.url
  }).catch(() => '').finally(() => requests.delete(key))
  requests.set(key, task)
  return task
}
function invalidate(value) { if (known(value)) for (const kind of ['poster', 'media']) urls.delete(value.id + ':' + kind) }
module.exports = { idPattern, load, list, find, asset, known, detail, resolve, invalidate }
