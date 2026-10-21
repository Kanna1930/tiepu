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
  const definition = pageDefinition('miniprogram/pages/exercises/exercises.js', {
    '../../utils/recognition-catalog': { getEquipmentById: () => ({ id: 'family' }), actions: () => actions },
    '../../utils/purchased-media': { animation: id => id, invalidate() {}, resolvePoster: async id => {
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
  const follow = mount(pageDefinition('miniprogram/pages/follow/follow.js'))
  follow._plan = { weeklySchedule: [] }
  assert.doesNotThrow(() => follow.refreshTraining())
  assert.match(follow.data.courseError, /暂不可用/)
  assert.equal(follow.data.activeLesson, null)
  const detail = mount(pageDefinition('miniprogram/pages/detail/detail.js', {
    '../../data/equipment': { getEquipmentById: () => ({ id: 'eq_test', name: '测试', atlasExerciseId: 'missing', setupSteps: [] }) },
    '../../utils/purchased-media': { animation: () => null },
    '../../utils/exercise-library': { find: () => null, detail: () => Promise.reject(Error('unavailable')) },
    '../../utils/screen': { enableKeepScreenOn: async () => {} }
  }))
  await detail.onLoad({ id: 'eq_test' }); await new Promise(resolve => setImmediate(resolve))
  assert.match(detail.data.actionError, /暂不可用/)
})
test('detail can show instructions when its index entry is missing', async () => {
  const detail = mount(pageDefinition('miniprogram/pages/detail/detail.js', {
    '../../data/equipment': { getEquipmentById: () => ({ name: '测试器械', atlasExerciseId: 'missing', setupSteps: [] }) },
    '../../utils/purchased-media': { animation: () => null },
    '../../utils/exercise-library': { find: () => null, detail: async () => ({ success: true, item: { instructions: ['步骤一'] } }) },
    '../../utils/screen': { enableKeepScreenOn: async () => {} }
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
  assert.deepEqual(client, server); assert.equal(client.version, 'hardware-atlas-20261010-v2')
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
