const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const { execFileSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value))
const profile = days => ({ height: 175, weight: 70, gender: 'male', fitness_level: 'beginner', primary_goal: 'general_fitness',
  duration_minutes: 45, days_per_week: days, training_mode: 'full_body', training_environment: 'gym', daily_activity: 'mostly_sitting', posture_issues: [] })
const generator = require('../miniprogram/skills/lzheng-fitness').generatePersonalizedPlan
function evaluate(relative, overrides = {}, globals = {}, base = root) {
  const filename = path.join(base, relative), exports = {}
  const localRequire = createRequire(path.join(root, relative))
  const context = { module: { exports }, exports, require: name => Object.hasOwn(overrides, name) ? overrides[name] : localRequire(name),
    console, Buffer, setTimeout, clearTimeout, process, ...globals }
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename })
  return context.module.exports
}
function cloudHarness() {
  const records = new Map(); let queue = Promise.resolve(), openid = 'user-a', readError = null
  const collection = () => ({
    where: query => ({ limit: () => ({ get: async () => ({ data: [...records.entries()].filter(([id, row]) => id === query._id && row._openid === query._openid).map(([, row]) => clone(row)) }) }) }),
    doc: id => ({ get: async () => { if (readError) throw readError; return { data: clone(records.get(id)) || null } }, set: async ({ data }) => records.set(id, clone(data)) })
  })
  const db = { createCollection: async () => {}, collection, serverDate: () => 1234,
    runTransaction: callback => { const result = queue.then(() => callback({ collection })); queue = result.catch(() => {}); return result } }
  const cloud = { init() {}, DYNAMIC_CURRENT_ENV: 'test', getWXContext: () => ({ OPENID: openid }), database: () => db }
  const api = evaluate('cloudfunctions/syncProfile/index.js', { 'wx-server-sdk': cloud }, { console: { error() {} } })
  return { api, records, setOwner(value) { openid = value }, failRead(value) { readError = value } }
}
function saveEvent(days = 3, updatedAt = 100, baseRevision = null) {
  return { action: 'save', profile: profile(days), activePlan: generator(profile(days)), updatedAt, baseRevision }
}
test('sync accepts real four-week plans with 2, 3 and 4 training days', async () => {
  for (const days of [2, 3, 4]) {
    const { api } = cloudHarness(), event = saveEvent(days)
    assert.equal(event.activePlan.weeklySchedule.length, 4)
    assert.equal((await api.main(event)).success, true)
  }
})
test('transaction rejects concurrent stale writes and legacy clients, isolates owners', async () => {
  const { api, records, setOwner } = cloudHarness()
  assert.equal((await api.main(saveEvent())).revision, 1)
  const results = await Promise.all([api.main(saveEvent(3, 101, 1)), api.main(saveEvent(3, 102, 1))])
  assert.equal(results.filter(result => result.success).length, 1)
  assert.equal(results.filter(result => result.code === 'PROFILE_CONFLICT').length, 1)
  assert.equal((await api.main(saveEvent(3, 99999))).code, 'PROFILE_CONFLICT')
  setOwner('user-b')
  assert.equal((await api.main({ action: 'load' })).snapshot, null)
  assert.equal(records.size, 1)
})
test('retrying a save after a lost response is idempotent', async () => {
  const { api, records } = cloudHarness(), first = saveEvent()
  assert.equal((await api.main(first)).revision, 1)
  assert.equal((await api.main(first)).revision, 1)
  assert.equal([...records.values()][0].revision, 1)
  const changed = clone(first); changed.profile.weight = 71
  assert.equal((await api.main(changed)).code, 'PROFILE_CONFLICT')
})
test('profile whitelist, size bounds and failed reads do not corrupt stored data', async () => {
  const { api, records, failRead } = cloudHarness(), event = saveEvent()
  event.profile.extra = 'discard me'; event.profile.posture_issues = ['hunchback', 'hunchback']
  assert.equal((await api.main(event)).success, true)
  const record = [...records.values()][0]
  assert.equal(record.profile.extra, undefined)
  assert.deepEqual(record.profile.posture_issues, ['hunchback'])
  const large = saveEvent(); large.profile.extra = 'x'.repeat(5000)
  assert.equal((await api.main(large)).code, 'INVALID_PROFILE')
  const many = saveEvent(); many.profile.posture_issues = Array(8).fill('hunchback')
  assert.equal((await api.main(many)).code, 'INVALID_PROFILE')
  failRead(new Error('network failed'))
  assert.equal((await api.main(saveEvent(3, 200, 1))).success, false)
  assert.equal([...records.values()][0].revision, 1)
})
function memoryStorage() {
  const values = new Map()
  return { values, safeGet: (key, fallback) => values.has(key) ? clone(values.get(key)) : fallback,
    safeSet(key, value) { values.set(key, clone(value)); return true } }
}
function clientHarness(call) {
  const storage = memoryStorage(), app = { globalData: { authenticated: true, openid: 'user-a' }, _sessionVersion: 1 }
  app.getSessionVersion = function () { return this._sessionVersion }
  const wx = { cloud: { callFunction: call } }
  const api = evaluate('miniprogram/utils/profile-sync.js', { './storage': storage, './request-timeout': { run: fn => Promise.resolve().then(fn) } },
    { wx, getApp: () => app, console: { warn() {} } })
  return { api, storage, app }
}
test('client retains both versions on conflict and can select the cloud version', async () => {
  const remote = { profile: profile(2), activePlan: generator(profile(2)), updatedAt: 1000, revision: 8 }
  const { api, storage } = clientHarness(async () => ({ result: { success: false, code: 'PROFILE_CONFLICT', snapshot: remote } }))
  api.saveLocal(profile(3), generator(profile(3)))
  const local = api.currentSnapshot()
  assert.equal((await api.syncNow()).reason, 'PROFILE_CONFLICT')
  assert.equal(api.currentSnapshot().updatedAt, local.updatedAt)
  assert.equal(api.currentSnapshot().pending, true)
  assert.equal((await api.resolveConflict('cloud')).success, true)
  assert.equal(api.currentSnapshot().revision, 8)
  assert.equal(api.currentSnapshot().pending, false)
  assert.equal(storage.safeGet('PROFILE_CONFLICT_BACKUP_user-a').local.updatedAt, local.updatedAt)
})
test('client edit during upload retains pending changes and adopts saved revision', async () => {
  let finish, called
  const started = new Promise(resolve => { called = resolve })
  const { api } = clientHarness(() => { called(); return new Promise(resolve => { finish = resolve }) })
  api.saveLocal(profile(3), generator(profile(3)))
  const sync = api.syncNow(); await started
  api.saveLocal(profile(2), generator(profile(2)))
  finish({ result: { success: true, revision: 1 } }); await sync
  assert.equal(api.currentSnapshot().pending, true)
  assert.equal(api.currentSnapshot().profile.days_per_week, 2)
  assert.equal(api.currentSnapshot().revision, 1)
})
test('client rejects a response after the signed-in account changes', async () => {
  let finish, called
  const started = new Promise(resolve => { called = resolve })
  const { api, app } = clientHarness(() => { called(); return new Promise(resolve => { finish = resolve }) })
  api.saveLocal(profile(3), generator(profile(3)))
  const sync = api.syncNow(); await started
  app.globalData.openid = 'user-b'; app._sessionVersion++
  finish({ result: { success: true, revision: 1 } })
  assert.equal((await sync).reason, 'ACCOUNT_CHANGED')
  assert.equal(api.currentSnapshot().pending, true)
})
function mount(definition) {
  const page = { ...definition, data: clone(definition.data), writes: [] }
  page.setData = function (patch, done) {
    this.writes.push(clone(patch))
    for (const [key, value] of Object.entries(patch)) {
      const keys = key.replace(/\[(\d+)\]/g, '.$1').split('.')
      let target = this.data
      for (const part of keys.slice(0, -1)) { if (!target[part]) target[part] = {}; target = target[part] }
      target[keys.at(-1)] = value
    }
    if (done) done()
  }
  return page
}
function pageDefinition(file, overrides = {}, base = root) {
  let definition
  evaluate(file, { '../../utils/tab-panel-definition': { register: (_, __, value) => { definition = value } }, ...overrides },
    { Page: value => { definition = value }, wx: { showToast() {}, showActionSheet(options) { options.success({ tapIndex: 0 }) } }, getApp: () => ({ globalData: {}, getSessionVersion: () => 0 }) }, base)
  return definition
}
test('exercise poster completion uses scalar patches; returning keeps loaded rows', async () => {
  let requests = 0, pending = 0, maximum = 0
  const actions = Array.from({ length: 24 }, (_, i) => ({ id: 'ax_' + i, name: '动作' + i, targetMuscles: [] }))
  const definition = pageDefinition('miniprogram/pkg-learn/pages/exercises/exercises.js', {
    '../../../utils/recognition-catalog': { getEquipmentById: () => ({ id: 'family' }), actions: () => actions },
    '../../../utils/purchased-media': { animation: id => id, invalidate() {}, resolvePoster: async id => {
      requests++; maximum = Math.max(maximum, ++pending); await Promise.resolve(); pending--; return 'https://test/' + id
    } }
  })
  const page = mount(definition)
  await page.onLoad({ equipmentId: 'family' })
  assert.equal(page.writes.filter(patch => Object.hasOwn(patch, 'items')).length, 1)
  assert.equal(requests, 24); assert.ok(maximum <= 4)
  const before = JSON.stringify(page.data.items)
  page.onHide(); await page.onShow()
  assert.equal(JSON.stringify(page.data.items), before)
  assert.equal(requests, 24)
})
test('follow missing data and detail rejected requests expose recoverable states', async () => {
  const follow = mount(pageDefinition('miniprogram/pkg-learn/pages/follow/follow.js'))
  follow._plan = { weeklySchedule: [] }
  assert.doesNotThrow(() => follow.refreshTraining())
  assert.match(follow.data.courseError, /暂不可用/)
  assert.equal(follow.data.activeLesson, null)
  const detail = mount(pageDefinition('miniprogram/pkg-learn/pages/detail/detail.js', {
    '../../../data/equipment': { getEquipmentById: () => ({ id: 'eq_test', name: '测试', atlasExerciseId: 'missing', setupSteps: [] }) },
    '../../../utils/purchased-media': { animation: () => null },
    '../../../utils/exercise-library': { find: () => null, detail: () => Promise.reject(Error('unavailable')) },
    '../../../utils/screen': { enableKeepScreenOn: async () => {} }
  }))
  await detail.onLoad({ id: 'eq_test' }); await new Promise(resolve => setImmediate(resolve))
  assert.match(detail.data.actionError, /暂不可用/)
})
test('detail can show instructions when its index entry is missing', async () => {
  const detail = mount(pageDefinition('miniprogram/pkg-learn/pages/detail/detail.js', {
    '../../../data/equipment': { getEquipmentById: () => ({ name: '测试器械', atlasExerciseId: 'missing', setupSteps: [] }) },
    '../../../utils/purchased-media': { animation: () => null },
    '../../../utils/exercise-library': { find: () => null, detail: async () => ({ success: true, item: { instructions: ['步骤一'] } }) },
    '../../../utils/screen': { enableKeepScreenOn: async () => {} }
  }))
  await detail.onLoad({ id: 'eq_test' })
  assert.equal(detail.data.actionName, '测试器械')
  assert.equal(detail.data.actionSteps.length, 1)
})
test('explicit local conflict resolution sends the current cloud revision and keeps a backup on failure', async () => {
  let requested
  const { api, storage } = clientHarness(async event => { requested = event; throw Error('offline') })
  api.saveLocal(profile(3), generator(profile(3)))
  storage.safeSet('PROFILE_CONFLICT_user-a', { profile: profile(2), activePlan: generator(profile(2)), updatedAt: 1000, revision: 8 })
  assert.equal((await api.resolveConflict('local')).success, false)
  assert.equal(requested.data.baseRevision, 8)
  assert.equal(api.currentSnapshot().pending, true)
  assert.equal(storage.safeGet('PROFILE_CONFLICT_user-a').revision, 8)
  assert.equal(storage.safeGet('PROFILE_CONFLICT_BACKUP_user-a').remote.revision, 8)
})
test('recognition limits, catalog copies, media identity and model parser stay valid', () => {
  const quota = require('../cloudfunctions/identifyEquipment/recognition-quota')
  assert.equal(quota.limits({ RECOGNITION_USER_DAILY_LIMIT: '' }).userDaily, 20)
  assert.throws(() => quota.limits({ RECOGNITION_USER_DAILY_LIMIT: 'abc' }))
  const client = require('../miniprogram/data/recognition-catalog'), server = require('../cloudfunctions/identifyEquipment/catalog')
  assert.deepEqual(client, server); assert.equal(client.version, 'hardware-atlas-20261203-v3')
  assert.equal(client.length, 69)
  const equipment = require('../miniprogram/data/equipment')
  for (const item of equipment.listEquipment()) assert.equal(item.name, client.find(row => row.id === item.id).name)
  const media = require('../miniprogram/data/purchased-media')
  for (const asset of [...media.animations, ...media.videos]) assert.ok(asset.fileID.endsWith('/' + asset.sha256 + (asset.mime === 'video/mp4' ? '.mp4' : '.gif')))
  const vision = require('../cloudfunctions/identifyEquipment/vision')
  assert.equal(vision.MODEL, 'glm-4.6v')
  assert.throws(() => vision.parseResult('{"is_matched":true}'))
})
test('importing helpers defers the two large catalogs until first use', () => {
  const result = execFileSync(process.execPath, ['-e', `
    const library = require(process.cwd() + '/miniprogram/utils/exercise-library');
    require(process.cwd() + '/miniprogram/utils/purchased-media');
    const before = Object.keys(require.cache).filter(file => /[\\\\/]data[\\\\/](atlas-index|purchased-media)\\.js$/.test(file)).length;
    const count = library.list().length;
    console.log(JSON.stringify({ before, count, found: !!library.find(library.list()[0].id) }));
  `], { cwd: root, encoding: 'utf8' })
  const data = JSON.parse(result)
  assert.equal(data.before, 0); assert.equal(data.count, 1324); assert.equal(data.found, true)
})
test('media server requires identity and rejects non-whitelisted assets', async () => {
  let openid = '', downloads = 0
  const api = evaluate('cloudfunctions/getPurchasedMedia/index.js', { 'wx-server-sdk': {
    init() {}, getWXContext: () => ({ OPENID: openid }), getTempFileURL: async () => { downloads++; return { fileList: [{ status: 0, tempFileURL: 'https://test/media' }] } }
  } })
  const asset = require('../cloudfunctions/getPurchasedMedia/manifest.json').animations[0]
  assert.equal((await api.main({ id: asset.id })).code, 'CONTEXT_REQUIRED')
  openid = 'user-a'
  assert.equal((await api.main({ id: 'cloud://arbitrary/file' })).code, 'INVALID_MEDIA')
  assert.equal((await api.main({ id: asset.id, variant: 'other' })).code, 'INVALID_MEDIA')
  assert.equal(downloads, 0)
  assert.equal((await api.main({ id: asset.id })).success, true)
  assert.equal((await api.main({ id: asset.id, variant: 'poster' })).success, true)
  assert.equal(downloads, 2)
})
test('real plan and category bridge payloads shrink against the supplied baseline', t => {
  const baseline = process.env.TIEPU_REVIEW_BASELINE
  if (!baseline) { t.skip('Set TIEPU_REVIEW_BASELINE for before/after measurement'); return }
  const plan = generator(profile(3)), storage = memoryStorage()
  storage.safeSet('CURRENT_USER_PLAN', plan); storage.safeSet('USER_OPENID', 'user-a')
  global.wx = { getStorageSync: key => storage.safeGet(key, ''), setStorageSync: (key, value) => storage.safeSet(key, value) }
  let snapshotVersion = 100
  const planOverrides = { '../../utils/storage': storage, '../../utils/profile-sync': { currentSnapshot: () => ({ updatedAt: snapshotVersion }),
    saveLocal(profile, nextPlan) { snapshotVersion++; storage.safeSet('CURRENT_USER_PLAN', nextPlan); return true }, syncNow: async () => ({ success: true }) } }
  const oldPlan = mount(pageDefinition('miniprogram/pages/plan/plan.js', planOverrides, baseline))
  const newPlan = mount(pageDefinition('miniprogram/pages/plan/plan.js', planOverrides))
  oldPlan.refreshPlan(); newPlan.refreshPlan()
  assert.equal(newPlan.data.plan.weeklySchedule, undefined)
  newPlan.onSelectWeek({ currentTarget: { dataset: { index: 2 } } })
  assert.equal(newPlan.data.activeWeekIndex, 2)
  const overrides = { '../../utils/tab-motion': { remaining: () => false }, '../../utils/purchased-media': { animation: () => null } }
  const oldCategory = mount(pageDefinition('miniprogram/pages/category/category.js', overrides, baseline))
  const newCategory = mount(pageDefinition('miniprogram/pages/category/category.js', overrides))
  oldCategory._visible = false; newCategory._visible = false
  oldCategory.onLoad(); newCategory.onLoad()
  assert.equal(newCategory.data.visibleExercises, undefined)
  assert.equal(newCategory.data.exerciseCount, require('../miniprogram/utils/exercise-library').list().length)
  const bytes = patch => Buffer.byteLength(JSON.stringify(patch))
  const stats = { planFirstRender: { before: bytes(oldPlan.writes[0]), after: bytes(newPlan.writes[0]) },
    categoryList: { before: bytes(oldCategory.writes.at(-1)), after: bytes(newCategory.writes.at(-1)) } }
  assert.ok(stats.planFirstRender.after < stats.planFirstRender.before * .65)
  assert.ok(stats.categoryList.after < stats.categoryList.before * .65)
  t.diagnostic(JSON.stringify(stats))
  const session = newPlan._plan.weeklySchedule[2].sessions[0]
  const sectionIndex = session.sections.findIndex(section => section.type === 'main')
  const location = { currentTarget: { dataset: { sessionIndex: 0, sectionIndex, exerciseIndex: 0 } } }
  newPlan.selectComponent = () => ({ start() {}, stop() {} })
  newPlan.onCompleteSet(location)
  assert.equal(newPlan.data.activeWeek.sessions[0].sections[sectionIndex].exercises[0].completedSets, 1)
  newPlan.onToggleSet({ ...location, detail: { setIndex: 0 } })
  assert.equal(newPlan.data.activeWeek.sessions[0].sections[sectionIndex].exercises[0].completedSets, 0)
  newPlan.setData({ resting: false })
  const original = newPlan._plan
  newPlan.onSubstitute(location)
  assert.notEqual(newPlan._plan, original)
  assert.equal(newPlan.data.plan.weeklySchedule, undefined)
  delete global.wx
})

test('single-stage vision prompt covers all 69 catalog entries & 100% of library machines, filters by body area cleanly, and parses wrapped JSON/clues', () => {
  const vision = require('../cloudfunctions/identifyEquipment/vision')
  const catalog = require('../cloudfunctions/identifyEquipment/catalog')
  const atlas = require('../miniprogram/data/atlas-index')
  const ogIds = new Set(require('../cloudfunctions/getOpenGymLibrary/opengym-catalog.json').rows.map(r => r[0]))
  const atlasIds = new Set(atlas.map(r => r[0]))
  assert.equal(vision.PROMPT_VERSION, 'hardware-single-v13')
  assert.equal(catalog.length, 69)
  const mappedIds = new Set()
  for (const item of catalog) {
    assert.ok(vision.CATALOG_META[item.id], 'missing CATALOG_META for ' + item.id)
    assert.ok(Array.isArray(vision.CATALOG_META[item.id].areas) && vision.CATALOG_META[item.id].areas.length > 0)
    for (const exId of item.exerciseIds) {
      assert.ok(atlasIds.has(exId) || ogIds.has(exId), 'unknown exerciseId ' + exId + ' in ' + item.id)
      mappedIds.add(exId)
    }
  }
  const machineTypes = new Set(['leverage machine', 'sled machine', 'smith machine', 'cable', 'upper body ergometer', 'skierg machine', 'stationary bike', 'elliptical machine', 'stepmill machine'])
  for (const row of atlas) {
    if (machineTypes.has(row[4])) {
      assert.ok(mappedIds.has(row[0]), 'unmapped bundled machine exercise ' + row[0] + ' (' + row[1] + ', ' + row[4] + ')')
    }
  }
  const fullPrompt = vision.buildPrompt('auto')
  const chestPrompt = vision.buildPrompt('chest')
  assert.ok(chestPrompt.length < fullPrompt.length * 0.5)
  assert.match(chestPrompt, /eq_chest_press/)
  assert.match(chestPrompt, /mc_smith/)
  assert.match(chestPrompt, /mc_cable_station/)
  const parsed = vision.parseResult('<|begin_of_box|>```json\n' + JSON.stringify({
    is_matched: false,
    equipment_id: 'eq_lat_pulldown',
    confidence: 0.55,
    resistance_path: 'cable',
    reason: 'ambiguous',
    clue: '铭牌LAT PULLDOWN\n+高位滑轮',
    candidates: [
      { equipment_id: 'eq_lat_pulldown', confidence: 0.55 },
      { equipment_id: 'mc_lever_pulldown', confidence: 0.42 },
      { equipment_id: 'mc_cable_station', confidence: 0.3 },
      { equipment_id: 'eq_seated_cable_row', confidence: 0.2 }
    ]
  }) + '\n```<|end_of_box|>')
  assert.equal(parsed.is_matched, false)
  assert.equal(parsed.candidates.length, 4)
  assert.equal(parsed.clue, '铭牌LAT PULLDOWN +高位滑轮')
  assert.equal(vision.normalizeBodyArea('invalid_area'), 'auto')
})

test('identifyEquipment reuses confirmed imageHash cache at zero model cost and forwards bodyArea on cache miss', async () => {
  const crypto = require('node:crypto')
  const jpegBytes = Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70])
  const jpegHash = crypto.createHash('sha256').update(jpegBytes).digest('hex')
  const dbMap = new Map()
  let visionCalls = [], quotaCalls = 0
  const collection = name => ({
    where: query => ({
      limit: () => ({
        get: async () => ({
          data: [...dbMap.entries()]
            .filter(([k, r]) => k.startsWith(name + '/') && Object.entries(query).every(([f, v]) => r[f] === v))
            .map(([, r]) => clone(r))
        })
      }),
      update: async ({ data }) => {
        let count = 0
        for (const [k, r] of dbMap.entries()) {
          if (k.startsWith(name + '/') && Object.entries(query).every(([f, v]) => r[f] === v)) {
            dbMap.set(k, { ...r, ...clone(data) })
            count++
          }
        }
        return { stats: { updated: count } }
      }
    }),
    doc: id => ({
      set: async ({ data }) => dbMap.set(name + '/' + id, { _id: id, ...clone(data) }),
      update: async ({ data }) => {
        const key = name + '/' + id
        if (dbMap.has(key)) dbMap.set(key, { ...dbMap.get(key), ...clone(data) })
      }
    })
  })
  const realVision = require('../cloudfunctions/identifyEquipment/vision')
  const api = evaluate('cloudfunctions/identifyEquipment/index.js', {
    'wx-server-sdk': {
      init() {}, DYNAMIC_CURRENT_ENV: 'test',
      getWXContext: () => ({ OPENID: 'user-recog' }),
      database: () => ({ createCollection: async () => {}, collection, serverDate: () => 1 }),
      downloadFile: async () => ({ fileContent: jpegBytes }),
      deleteFile: async () => {}
    },
    './recognition-quota': { COLLECTION: 'recognition_quota', reserve: async () => { quotaCalls++ } },
    './vision': {
      ...realVision,
      identify: async (_url, _key, opts) => {
        visionCalls.push(opts)
        return {
          is_matched: true, equipment_id: 'eq_chest_press', equipment_name: '坐姿平推胸机',
          confidence: 0.9, resistance_path: 'fixed_machine', reason: 'clear', clue: '前推摆臂',
          candidates: [{ equipment_id: 'eq_chest_press', equipment_name: '坐姿平推胸机', confidence: 0.9 }]
        }
      }
    }
  }, { process: { ...process, env: { ...process.env, ZHIPU_API_KEY: 'test-key' } }, console: { warn() {}, error() {}, log() {} } })

  const p1 = await api.main({ action: 'prepare', consent: true, bodyArea: 'chest' })
  assert.equal(p1.success, true)
  assert.equal(p1.bodyArea, 'chest')
  const r1 = await api.main({ action: 'identify', ticketId: p1.ticketId, fileID: 'cloud://env/' + p1.uploadPath })
  assert.equal(r1.success, true)
  assert.equal(quotaCalls, 2)
  assert.equal(visionCalls.length, 1)
  assert.equal(visionCalls[0].bodyArea, 'chest')

  // Seed training_dataset with the same imageHash for the same openid -> hits cache at 0 quota / 0 model calls.
  dbMap.set('training_dataset/prior1', { _id: 'prior1', _openid: 'user-recog', imageHash: jpegHash, verified_label: 'eq_lat_pulldown' })
  const p2 = await api.main({ action: 'prepare', consent: true, bodyArea: 'back' })
  const r2 = await api.main({ action: 'identify', ticketId: p2.ticketId, fileID: 'cloud://env/' + p2.uploadPath })
  assert.equal(r2.success, true)
  assert.equal(r2.cacheHit, true)
  assert.equal(r2.result.equipment_id, 'eq_lat_pulldown')
  assert.equal(quotaCalls, 3) // only prepare incremented quota, not identify!
  assert.equal(visionCalls.length, 1)
})

test('storage.js caches reads including empty keys, isolates object mutations, and handles set failures safely', () => {
  const backing = new Map([['OBJ', { a: 1 }]])
  let gets = 0, sets = 0, failSet = false
  const storage = evaluate('miniprogram/utils/storage.js', {}, {
    wx: {
      getStorageSync(key) { gets++; return backing.has(key) ? backing.get(key) : '' },
      setStorageSync(key, value) { sets++; if (failSet) throw Error('quota'); backing.set(key, value) }
    },
    console: { warn() {} }
  })
  const first = storage.safeGet('OBJ', null)
  first.a = 999
  const second = storage.safeGet('OBJ', null)
  assert.equal(second.a, 1)
  assert.equal(gets, 1)

  // Missing/empty key is also cached so repeated reads do not hit getStorageSync again.
  assert.equal(storage.safeGet('USER_OPENID', ''), '')
  assert.equal(storage.safeGet('USER_OPENID', ''), '')
  assert.equal(gets, 2)

  // Successful safeSet updates cache; failed safeSet leaves previous cache intact.
  assert.equal(storage.safeSet('OBJ', { a: 2 }), true)
  assert.equal(storage.safeGet('OBJ', null).a, 2)
  assert.equal(gets, 2)
  failSet = true
  assert.equal(storage.safeSet('OBJ', { a: 3 }), false)
  assert.equal(storage.safeGet('OBJ', null).a, 2)

  // clearCache forces fresh read.
  storage.clearCache('OBJ')
  assert.equal(storage.safeGet('OBJ', null).a, 2)
  assert.equal(gets, 3)
  assert.equal(sets, 2)
})

test('profile-sync enterGuest avoids redundant setStorageSync writes on clean guest launch', () => {
  const backing = new Map()
  let sets = 0
  const storage = evaluate('miniprogram/utils/storage.js', {}, {
    wx: {
      getStorageSync: key => backing.has(key) ? backing.get(key) : '',
      setStorageSync: (key, value) => { sets++; backing.set(key, value) }
    },
    console: { warn() {} }
  })
  const ps = evaluate('miniprogram/utils/profile-sync.js', { './storage': storage }, {
    getApp: () => ({ globalData: {} }),
    console: { warn() {} }
  })
  assert.equal(ps.enterGuest(), true)
  assert.equal(sets, 0)

  // Switching out of a logged-in account still persists account profile and clears USER_OPENID.
  storage.safeSet('USER_OPENID', 'user-1')
  storage.safeSet('PROFILE_SNAPSHOT', { owner: 'user-1', profile: { height: 170 }, activePlan: { planId: 'p1' }, updatedAt: 10 })
  sets = 0
  assert.equal(ps.enterGuest(), true)
  assert.ok(sets > 0)
  assert.equal(storage.safeGet('USER_OPENID', ''), '')
  assert.equal(storage.safeGet('ACCOUNT_PROFILE_user-1', null).activePlan.planId, 'p1')
})

test('category.js caps simultaneous in-flight poster loads to 3 and clears waiters on hide', async () => {
  const actions = Array.from({ length: 8 }, (_, i) => ({
    id: 'ax_' + i, name: '动作' + i, nameEn: 'act ' + i, categoryId: 'chest',
    equipmentType: 'barbell', equipmentLabel: '杠铃', targetMuscles: ['胸肌']
  }))
  let resolved = []
  const definition = pageDefinition('miniprogram/pages/category/category.js', {
    '../../utils/exercise-library': { list: () => actions, find: () => null, canonical: id => id },
    '../../utils/opengym-library': { load: async () => false, list: () => [] },
    '../../utils/recognition-catalog': { listEquipment: () => [], find: () => null },
    '../../utils/tab-motion': { remaining: () => false },
    '../../utils/purchased-media': {
      animation: id => ({ id }),
      invalidate() {},
      resolvePoster: async asset => { resolved.push(asset.id); return 'https://img/' + asset.id }
    }
  })
  const page = mount(definition)
  page._visible = true
  page.onLoad()
  // Allow microtasks for the first wave of 3 workers to resolve URLs and wait for bindload.
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(resolved.length, 3)

  // Firing bindload for the first item advances exactly 1 more item.
  page.onExercisePosterLoad({ currentTarget: { dataset: { id: 'ax_0', src: 'https://img/ax_0' } } })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(resolved.length, 4)

  // onHide resolves and clears all remaining waiters immediately (no lingering timers).
  page.onHide()
  await page._anatomyPromise
  assert.equal(Object.keys(page._posterWaiters || {}).length, 0)
})

test('purchased-media caches resolved signed URLs for 30 minutes and invalidates immediately on error', async () => {
  const manifest = require('../miniprogram/data/purchased-media')
  const sample = manifest.animations[0]
  let now = 1_700_000_000_000
  let calls = 0
  const RealDate = Date
  class FakeDate extends RealDate {
    static now() { return now }
  }
  const api = evaluate('miniprogram/utils/purchased-media.js', {
    './request-timeout': { run: fn => Promise.resolve().then(fn) }
  }, {
    Date: FakeDate,
    wx: {
      getNetworkType: ({ success }) => success({ networkType: 'wifi' }),
      cloud: {
        init() {},
        callFunction: async ({ data }) => {
          calls++
          const entry = data.variant === 'poster' ? sample.poster : sample
          return { result: { success: true, id: sample.id + (data.variant === 'poster' ? ':poster' : ''), hash: entry.sha256, bytes: entry.bytes, mime: entry.mime, url: 'https://example.invalid/' + calls } }
        }
      }
    }
  })
  const u1 = await api.resolvePoster(sample)
  assert.equal(u1, 'https://example.invalid/1')
  assert.equal(calls, 1)

  // 10 minutes later: still cached (previously expired after 4 minutes).
  now += 10 * 60 * 1000
  assert.equal(await api.resolvePoster(sample), 'https://example.invalid/1')
  assert.equal(calls, 1)

  // 31 minutes from start: expired, fetches fresh URL.
  now += 21 * 60 * 1000
  assert.equal(await api.resolvePoster(sample), 'https://example.invalid/2')
  assert.equal(calls, 2)

  // invalidate() forces immediate refetch.
  api.invalidate(sample)
  assert.equal(await api.resolvePoster(sample), 'https://example.invalid/3')
  assert.equal(calls, 3)
})

test('category.js paginates 69 machines to 12 per page, filters cleanly, and caps concurrent machine poster loads to 3', async () => {
  const equipment = Array.from({ length: 69 }, (_, i) => ({
    id: 'eq_' + i, name: i === 25 ? '史密斯深蹲架' : '固定器械 ' + i, exerciseIds: ['ax_' + i]
  }))
  let resolved = []
  const definition = pageDefinition('miniprogram/pages/category/category.js', {
    '../../utils/exercise-library': { list: () => [], find: () => null, canonical: id => id },
    '../../utils/opengym-library': { load: async () => false, list: () => [] },
    '../../utils/recognition-catalog': { listEquipment: () => equipment, find: id => equipment.find(x => x.id === id) || null },
    '../../utils/tab-motion': { remaining: () => false },
    '../../utils/purchased-media': {
      animation: id => ({ id }),
      invalidate() {},
      resolvePoster: async asset => { resolved.push(asset.id); return 'https://img/' + asset.id }
    }
  })
  const page = mount(definition)
  page.scrollToTop = () => {}
  page._visible = true
  page.onLoad()
  page.onSwitchMode({ currentTarget: { dataset: { mode: 'equipment' } } })
  assert.equal(page.data.machines.length, 12)
  assert.equal(page.data.machineMatchedCount, 69)
  assert.equal(page.data.machinePageCount, 6)
  assert.equal(page.data.machinePageIndex, 0)

  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(resolved.length, 3)
  page.onMachinePosterLoad({ currentTarget: { dataset: { id: 'eq_0', src: 'https://img/eq_0' } } })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(resolved.length, 4)

  // Pagination & search work across all 69 machines without exceeding 12 DOM children.
  page.onMachineNext()
  assert.equal(page.data.machinePageIndex, 1)
  assert.equal(page.data.machines[0].id, 'eq_12')
  page.onMachinePrevious()
  assert.equal(page.data.machinePageIndex, 0)
  page.onMachineSearch({ detail: { value: '史密斯' } })
  assert.equal(page.data.machineMatchedCount, 1)
  assert.equal(page.data.machines[0].id, 'eq_25')
  page.onClearMachineSearch()
  assert.equal(page.data.machineMatchedCount, 69)
  assert.equal(page.data.machines.length, 12)

  page.onHide()
  assert.equal(Object.keys(page._posterWaiters || {}).length, 0)
})
