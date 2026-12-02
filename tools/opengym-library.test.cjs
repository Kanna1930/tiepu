const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const catalog = require('../cloudfunctions/getOpenGymLibrary/opengym-catalog.json')
const manifest = require('../cloudfunctions/getOpenGymLibrary/opengym-assets.json')
const previous = require('../cloudfunctions/getPurchasedMedia/manifest.json')
const sampleVideo = catalog.rows.find(row => row[7] === 1)[0]
const sampleStill = catalog.rows.find(row => row[7] === 0)[0]

function evaluate(relative, overrides = {}, globals = {}) {
  const file = path.join(root, relative), local = createRequire(file), module = { exports: {} }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module, exports: module.exports, require: name => Object.hasOwn(overrides, name) ? overrides[name] : local(name), ...globals }, { filename: file })
  return module.exports
}
function server(cloud) { return evaluate('cloudfunctions/getOpenGymLibrary/index.js', { 'wx-server-sdk': { init() {}, ...cloud } }) }

test('the supplemental index has unique source IDs, correct media kinds and no retained atlas ID overlap', () => {
  const existing = new Set(previous.animations.map(row => row.atlasId))
  assert.equal(catalog.rows.length, 4308)
  assert.equal(new Set(catalog.rows.map(row => row[0])).size, 4308)
  assert.equal(catalog.rows.filter(row => row[7]).length, 4214)
  assert.ok(Buffer.byteLength(JSON.stringify(catalog.rows)) < 850000)
  for (const [id, name, , , , , targets, animated] of catalog.rows) {
    assert.equal(existing.has(id.slice(3)), false)
    assert.ok(name && catalog.details[id].instructions.length)
    assert.equal(targets.every(m => /[\u4e00-\u9fff]/.test(m)), true)
    assert.equal((catalog.details[id].secondaryMuscles || []).every(m => /[\u4e00-\u9fff]/.test(m)), true)
    assert.equal(catalog.details[id].instructions.every(step => /[\u4e00-\u9fff]/.test(step)), true)
    const asset = manifest.assets[id]
    assert.match(asset.poster[0], /^still\/[a-f0-9]{64}\.webp$/)
    assert.equal(!!asset.clip, !!animated)
    if (asset.clip) assert.match(asset.clip[0], /^clip\/[a-f0-9]{64}\.mp4$/)
  }
})

test('cloud media resolves only registered IDs and returns a static fallback for a still-only entry', async () => {
  const calls = []
  const api = server({ getWXContext: () => ({ OPENID: 'local-fixture' }), async getTempFileURL({ fileList }) {
    calls.push(fileList[0]); return { fileList: [{ status: 0, tempFileURL: 'https://example.invalid/media' }] }
  } })
  assert.equal((await api.main({ action: 'media', id: 'og_9999999', variant: 'media', fileID: 'private-file' })).success, false)
  assert.equal(calls.length, 0)
  assert.equal((await api.main({ action: 'media', id: sampleVideo, variant: 'media' })).mime, 'video/mp4')
  assert.equal((await api.main({ action: 'media', id: sampleStill, variant: 'media' })).mime, 'image/webp')
  assert.equal((await api.main({ action: 'media', id: sampleVideo, variant: 'poster' })).mime, 'image/webp')
  assert.ok(calls.every(file => file.includes('/library/opengym-8fb98b16/')))
  const guest = server({ getWXContext: () => ({}) })
  assert.equal((await guest.main({ action: 'index' })).code, 'CONTEXT_REQUIRED')
})

test('an unavailable supplement leaves the bundled atlas usable and a later retry loads media', async () => {
  const api = server({ getWXContext: () => ({ OPENID: 'local-fixture' }), getTempFileURL: async () => ({ fileList: [{ status: 0, tempFileURL: 'https://example.invalid/media' }] }) })
  let offline = true
  const supplement = evaluate('miniprogram/utils/opengym-library.js', { './request-timeout': { run: operation => Promise.resolve().then(operation) } }, { wx: { cloud: { init() {}, async callFunction({ data }) { if (offline) throw Error('offline'); return { result: await api.main(data) } } } } })
  const library = evaluate('miniprogram/utils/exercise-library.js', { './opengym-library': supplement })
  assert.equal(await supplement.load(), false)
  assert.equal(library.list().length, 1324)
  offline = false
  assert.equal(await supplement.load(), true)
  assert.equal(library.list().length, 5632)
  assert.equal((await library.detail(sampleVideo)).success, true)
  assert.match(await supplement.resolve(supplement.asset(sampleVideo)), /^https:\/\//)
  assert.equal(await supplement.resolve({ id: sampleVideo, mime: 'image/webp', source: 'opengym' }), '')
})

test('supplement accepts variable catalog counts (non-4308), rejects empty catalogs, and caches or deduplicates detail() calls', async () => {
  const revision = catalog.revision
  const sampleRows = catalog.rows.slice(0, 2)
  const sampleId = sampleRows[0][0]
  let detailCalls = 0
  let releaseDetail
  const mockCloud = {
    init() {},
    async callFunction({ data }) {
      if (data.action === 'index') return { result: { success: true, revision, rows: sampleRows } }
      if (data.action === 'detail') {
        detailCalls++
        if (detailCalls === 1) await new Promise(resolve => { releaseDetail = resolve })
        return { result: { success: true, revision, id: data.id, detail: catalog.details[data.id] } }
      }
      return { result: { success: false } }
    }
  }
  const supplement = evaluate('miniprogram/utils/opengym-library.js', { './request-timeout': { run: operation => Promise.resolve().then(operation) } }, { wx: { cloud: mockCloud } })
  assert.equal(await supplement.load(), true)
  assert.equal(supplement.list().length, 2)

  // Concurrent calls share one in-flight request; subsequent call hits cache.
  const p1 = supplement.detail(sampleId)
  const p2 = supplement.detail(sampleId)
  await new Promise(resolve => setTimeout(resolve, 0))
  assert.equal(detailCalls, 1)
  releaseDetail()
  const [r1, r2] = await Promise.all([p1, p2])
  assert.equal(r1.success, true)
  assert.equal(r2.success, true)
  assert.equal(r1.item.id, sampleId)
  const r3 = await supplement.detail(sampleId)
  assert.equal(r3.success, true)
  assert.equal(detailCalls, 1)

  // Empty catalog is still rejected.
  const emptySupplement = evaluate('miniprogram/utils/opengym-library.js', { './request-timeout': { run: operation => Promise.resolve().then(operation) } }, { wx: { cloud: { init() {}, async callFunction() { return { result: { success: true, revision, rows: [] } } } } } })
  assert.equal(await emptySupplement.load(), false)
})
