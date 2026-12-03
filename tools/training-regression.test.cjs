const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')
const root = path.resolve(__dirname, '..')
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value))
function harness(shared = { records: new Map(), queue: Promise.resolve() }) {
  const values = new Map(), records = shared.records, modules = new Map(), pages = new Map(), components = new Map()
  const storage = { safeGet: (key, fallback) => values.has(key) ? clone(values.get(key)) : fallback,
    safeSet(key, value) { values.set(key, clone(value)); return true } }
  const app = { globalData: { authenticated: true, openid: 'user-a' }, version: 1, getSessionVersion() { return this.version } }
  storage.safeSet('USER_OPENID', 'user-a')
  let serverOwner = 'user-a', failSave = false, failRead = false, loseReply = false
  function collection(name) {
    return {
      where(query) { let offset = 0, size = 20; const cursor = { orderBy() { return cursor }, skip(n) { offset = n; return cursor }, limit(n) { size = n; return cursor }, async get() {
        if (failRead) throw Error('read failed')
        return { data: [...records.entries()].filter(([key, row]) => key.startsWith(name + '/') && Object.entries(query).every(([k, v]) => (k === '_id' ? key.slice(name.length + 1) : row[k]) === v)).sort(([a], [b]) => a.localeCompare(b)).slice(offset, offset + size).map(([, row]) => clone(row)) }
      } }; return cursor },
      doc(id) { const key = name + '/' + id; return { async get() { return { data: clone(records.get(key)) || null } }, async set({ data }) { if (failSave) throw Error('write failed'); records.set(key, clone(data)) } } }
    }
  }
  const db = { collection, createCollection: async () => {}, serverDate: () => 1234,
    runTransaction(fn) { const result = shared.queue.then(() => fn({ collection })); shared.queue = result.catch(() => {}); return result } }
  const cloud = { init() {}, DYNAMIC_CURRENT_ENV: 'test', database: () => db, getWXContext: () => ({ OPENID: serverOwner }) }
  const wx = { cloud: { async callFunction({ name, data }) {
    const result = await load('cloudfunctions/' + name + '/index.js').main(clone(data))
    if (loseReply && data.action === 'save') { loseReply = false; throw Error('response lost') }
    return { result }
  } } }
  function load(relative) {
    const file = path.resolve(root, relative)
    if (modules.has(file)) return modules.get(file).exports
    const module = { exports: {} }; modules.set(file, module)
    const localRequire = createRequire(file)
    const requireLocal = name => name === 'wx-server-sdk' ? cloud : (name === './storage' || name === '../../utils/storage' || name === '../../../utils/storage') ? storage : name === './request-timeout' ? { run: fn => Promise.resolve().then(fn) } :
      name.startsWith('.') ? load(path.relative(root, localRequire.resolve(name))) : localRequire(name)
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module, exports: module.exports, require: requireLocal, wx, getApp: () => app,
      console: { warn() {}, error() {}, log() {} }, Buffer, Date, Math, setTimeout, clearTimeout, setInterval, clearInterval, Page(definition) { pages.set(relative, definition) }, Component(definition) { components.set(relative, definition) } }, { filename: file })
    return module.exports
  }
  return { load, storage, values, records, pages, components, app, wx, setOwner(owner) { serverOwner = owner; app.globalData.openid = owner; app.version++; storage.safeSet('USER_OPENID', owner) },
    failSave(value) { failSave = value }, failRead(value) { failRead = value }, loseReply() { loseReply = true } }
}
const exercise = (id = 'press', extra = {}) => ({ id, name: id, equipment: 'machine', weightMeaning: 'external', kind: 'work', sets: 3, restSeconds: 90, targetReps: '8-12', group: '', ...extra })
const spec = (exercises = [exercise()]) => ({ title: '上肢训练', source: { type: 'routine', id: 'r1', version: 100 }, exercises })
function complete(journal, item) {
  const ex = item.exercises[0], row = ex.rows[0]
  journal.editRow(item.id, ex.id, row.id, 'weight', '20')
  journal.editRow(item.id, ex.id, row.id, 'reps', '12')
  journal.editRow(item.id, ex.id, row.id, 'done', true)
  return journal.finish(item.id)
}
test('sessions resume, keep unknown actuals empty, preserve snapshots and permit multiple sessions per day', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), source = spec()
  const first = j.start(source).session
  assert.equal(first.exercises[0].rows[0].weight, null)
  assert.equal(j.start(source).session.id, first.id)
  source.exercises[0].sets = 9
  assert.equal(j.session(first.id).exercises[0].rows.length, 3)
  complete(j, first)
  const second = j.start(spec()).session
  assert.notEqual(first.id, second.id)
  assert.equal(second.exercises[0].rows[0].weight, 20)
  assert.equal(second.exercises[0].rows[0].done, false)
  h.setOwner('user-b'); assert.equal(j.finished().length, 0); assert.equal(j.active(), null)
  h.setOwner('user-a'); assert.equal(j.active().id, second.id)
})
test('weight meanings cannot carry previous loads across equipment conventions', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  complete(j, j.start(spec()).session)
  const next = j.start(spec([exercise('press', { weightMeaning: 'assistance' })])).session
  assert.equal(next.exercises[0].rows[0].weight, null)
  assert.equal(next.exercises[0].lastText, '')
})
test('invalid input and local storage failures do not mutate saved records', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), current = j.start(spec()).session
  const ex = current.exercises[0], row = ex.rows[0]
  assert.throws(() => j.editRow(current.id, ex.id, row.id, 'reps', '1.5'))
  assert.equal(j.session(current.id).exercises[0].rows[0].reps, null)
  h.storage.safeSet = () => false
  assert.throws(() => j.editRow(current.id, ex.id, row.id, 'weight', '20'), /保存失败/)
  assert.equal(j.session(current.id).exercises[0].rows[0].weight, null)
})
test('superset order alternates, rests after the round, excludes warmups from formal totals', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const routine = spec([exercise('press', { group: 'pair' }), exercise('row', { group: 'pair', restSeconds: 120 }), exercise('warm', { kind: 'warmup', sets: 1 })])
  j.saveRoutine(routine)
  const item = j.start(routine).session, [a, b] = item.exercises
  assert.equal(j.nextRow(item).entryId, a.id)
  let next = j.editRow(item.id, a.id, a.rows[0].id, 'done', true)
  assert.equal(j.nextRow(next).entryId, b.id); assert.equal(j.afterRest(next, a.id, a.rows[0].id), 0)
  next = j.editRow(item.id, b.id, b.rows[0].id, 'done', true)
  assert.equal(j.nextRow(next).rowId, a.rows[1].id); assert.equal(j.afterRest(next, b.id, b.rows[0].id), 120)
  next = j.editRow(item.id, item.exercises[2].id, item.exercises[2].rows[0].id, 'done', true)
  assert.equal(j.summary(next).done, 3); assert.equal(j.summary(next).work, 2)
  assert.throws(() => j.saveRoutine(spec([exercise('a', { group: 'x' }), exercise('b', { group: 'x', sets: 2 })])), /轮数相同/)
})
test('feedback never guesses load, recovery can override easy, decisions target a specific future plan version', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), original = complete(j, j.start(spec()).session)
  let past = j.feedback(original.id, 'easy')
  assert.equal(j.proposal(past).kind, 'hold')
  past = j.recovery(original.id, 'poor')
  assert.equal(j.proposal(past).kind, 'lighter')
  const future = spec([exercise('legs')]); future.source.version = 200
  past = j.decision(original.id, 'apply', future)
  assert.equal(j.adjustmentPreview(future, past)[0].after, 2)
  assert.equal(j.adjustedSpec(future, past).exercises[0].sets, 2)
  future.source.version++
  assert.equal(j.adjustedSpec(future, past).exercises[0].sets, 3)
  past = j.recovery(original.id, 'discomfort')
  assert.equal(j.proposal(past).kind, 'stop'); assert.equal(past.adjustment, null)
  assert.equal(j.session(original.id).exercises[0].rows.length, 3)
})
test('training cloud saves real records, retries lost replies, restores to a fresh local store, and isolates accounts', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), sync = h.load('miniprogram/utils/training-sync.js')
  complete(j, j.start(spec()).session)
  assert.equal((await sync.syncNow()).reason, 'CONSENT_REQUIRED')
  sync.setConsent(true); h.loseReply()
  assert.equal((await sync.syncNow()).success, false)
  assert.equal((await sync.syncNow()).success, true) // readback acknowledges an identical retry.
  assert.equal(sync.status().conflicts, 0)
  const id = j.finished()[0].id
  assert.equal((await sync.syncNow()).success, true)
  h.values.delete(j.key())
  assert.equal((await sync.syncNow()).success, true)
  assert.equal(j.finished()[0].exercises[0].rows[0].weight, 20)
  h.setOwner('user-b'); sync.setConsent(true)
  assert.equal((await sync.syncNow()).success, true); assert.equal(j.read().sessions.length, 0)
})
test('cloud conflicts retain two versions and resolving local uses the latest server revision', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), sync = h.load('miniprogram/utils/training-sync.js')
  const item = complete(j, j.start(spec()).session); sync.setConsent(true); await sync.syncNow()
  const server = [...h.records.values()][0]
  server.revision++; server.item.title = '另一个设备修改'; server.payloadHash = 'changed'
  j.feedback(item.id, 'hard')
  assert.equal((await sync.syncNow()).success, false); assert.equal(j.session(item.id).title, item.title)
  sync.resolve(item.id, 'local'); assert.equal((await sync.syncNow()).success, true)
  assert.equal([...h.records.values()][0].revision, 3)
})
test('server rejects malformed training records and stale revisions', async () => {
  const h = harness(), api = h.load('cloudfunctions/syncTraining/index.js'), j = h.load('miniprogram/utils/training-store.js')
  const { pending, revision, ...item } = j.start(spec()).session
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', item, baseRevision: null })).revision, 1)
  const changed = clone(item); changed.exercises[0].rows[0].reps = -1
  assert.equal((await api.main({ action: 'save', type: 'sessions', item: changed, baseRevision: 1 })).code, 'INVALID_RECORD')
  changed.exercises[0].rows[0].reps = 10
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', item: changed, baseRevision: null })).code, 'RECORD_CONFLICT')
})
test('plan backup is verified only after an actual cloud readback, and new edits invalidate the proof', async () => {
  const h = harness(), p = h.load('miniprogram/utils/profile-sync.js')
  const profile = { height: 175, weight: 70, fitness_level: 'beginner', primary_goal: 'general_fitness', duration_minutes: 20, days_per_week: 2, posture_issues: [] }
  const plan = { planId: 'test', weeklySchedule: Array.from({ length: 4 }, () => ({ sessions: [{}, {}] })) }
  assert.equal(p.saveLocal(profile, plan), true)
  assert.equal((await p.verifyBackup()).verified, true)
  assert.equal(p.backupStatus().verified, true)
  p.saveLocal({ ...profile, weight: 71 }, plan)
  assert.equal(p.backupStatus().verified, false)
  h.failRead(true)
  assert.equal((await p.verifyBackup()).success, false)
})
test('legacy cloud save acknowledgements without revisions cannot masquerade as verified backups', async () => {
  const h = harness(), p = h.load('miniprogram/utils/profile-sync.js')
  p.saveLocal({ height: 175 }, { planId: 'local' })
  h.wx.cloud.callFunction = async () => ({ result: { success: true } })
  assert.equal((await p.verifyBackup()).reason, 'CLOUD_VERSION_REQUIRED')
  assert.equal(p.currentSnapshot().pending, true); assert.equal(p.backupStatus().verified, false)
})
test('mode choice is independent of fitness profile and is isolated per account', () => {
  const h = harness(), mode = h.load('miniprogram/utils/experience-mode.js')
  h.storage.safeSet('USER_PROFILE', { fitness_level: 'beginner' })
  assert.equal(mode.read().chosen, false); assert.equal(mode.choose('B'), true)
  assert.equal(h.storage.safeGet('USER_PROFILE').fitness_level, 'beginner')
  h.setOwner('user-b'); assert.equal(mode.read().chosen, false)
  h.setOwner('user-a'); assert.equal(mode.read().mode, 'B')
})

test('discomfort stays in history and an explicit current readiness confirmation offers a recovery path', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = complete(j, j.start(spec()).session)
  j.feedback(item.id, 'discomfort')
  let past = j.recovery(item.id, 'discomfort')
  assert.equal(j.proposal(past).kind, 'stop')
  past = j.recovery(item.id, 'cleared')
  assert.equal(j.proposal(past).kind, 'hold')
  assert.equal(past.feedback.value, 'discomfort')
  assert.equal(past.recoveryHistory[0].value, 'discomfort')
})

test('saved action-specific feedback restores its target, and an account change clears the displayed workout', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = complete(j, j.start(spec()).session)
  j.feedback(item.id, 'hard', item.exercises[0].id)
  h.load('miniprogram/pkg-training/pages/workout/workout.js')
  const definition = h.pages.get('miniprogram/pkg-training/pages/workout/workout.js'), page = { ...definition, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  page.onLoad({ id: item.id })
  assert.equal(page.data.feedbackTargetIndex, 1)
  h.setOwner('user-b'); page.onShow()
  assert.equal(page.data.workout, null); assert.match(page.data.errorText, /账号已切换/)
})

test('explicit login adoption keeps a guest copy and does not copy it into a second account', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  h.setOwner(''); const guest = complete(j, j.start(spec()).session)
  h.setOwner('user-a'); assert.equal(j.adoptGuest(), true); assert.equal(j.finished()[0].id, guest.id)
  h.setOwner('user-b'); assert.equal(j.adoptGuest(), true); assert.equal(j.finished().length, 0)
})

test('set copy carries actual values only, clears explicitly, and repeating preserves history snapshots', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js')
  const item = j.start(spec()).session, ex = item.exercises[0], [first, second] = ex.rows
  j.editRow(item.id, ex.id, first.id, 'weight', '22.5'); j.editRow(item.id, ex.id, first.id, 'reps', '8')
  j.editRow(item.id, ex.id, first.id, 'rir', '2'); j.editRow(item.id, ex.id, first.id, 'done', true)
  assert.throws(() => j.copyPreviousRow(item.id, ex.id, first.id), /没有可复制/)
  const copied = j.copyPreviousRow(item.id, ex.id, second.id).exercises[0].rows[1]
  assert.equal(copied.weight, 22.5); assert.equal(copied.reps, 8); assert.equal(copied.rir, null); assert.equal(copied.done, false)
  j.editRow(item.id, ex.id, second.id, 'done', true)
  const cleared = j.copyPreviousRow(item.id, ex.id, second.id, true).exercises[0].rows[1]
  assert.equal(cleared.weight, null); assert.equal(cleared.done, false)
  j.finish(item.id)
  const repeated = j.start(plans.fromHistory(item.id)).session
  assert.notEqual(repeated.id, item.id); assert.equal(repeated.source.type, 'repeat')
  assert.equal(repeated.exercises[0].rows[0].weight, 22.5); assert.equal(repeated.exercises[0].rows[0].done, false)
  j.editRow(repeated.id, repeated.exercises[0].id, repeated.exercises[0].rows[0].id, 'weight', '30')
  assert.equal(j.session(item.id).exercises[0].rows[0].weight, 22.5)
})

test('exercise history uses completed formal sets and assistance loads keep their meaning', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), insights = h.load('miniprogram/utils/training-insights.js')
  const item = j.start(spec([exercise('pull', { weightMeaning: 'assistance' }), exercise('pull', { kind: 'warmup', sets: 1 })])).session
  const ex = item.exercises[0]
  for (const [i, weight] of [[0, '25'], [1, '20']]) { j.editRow(item.id, ex.id, ex.rows[i].id, 'weight', weight); j.editRow(item.id, ex.id, ex.rows[i].id, 'done', true) }
  j.editRow(item.id, ex.id, ex.rows[2].id, 'weight', '5')
  assert.equal(insights.exerciseHistory(j.read().sessions, 'pull').length, 0)
  j.finish(item.id)
  const rows = insights.exerciseHistory(j.read().sessions, 'pull')
  assert.equal(rows.length, 1); assert.equal(rows[0].bestWeight, 20); assert.equal(rows[0].sets, 2)
  assert.doesNotMatch(insights.workoutText(j.session(item.id)), /\. 5kg/)
})

test('plate calculations respect actual stock, balance both sides, and never exceed an unavailable target', () => {
  const { plateMath } = require('../miniprogram/utils/training-insights')
  const stock = [{ weight: 20, pairs: 1 }, { weight: 10, pairs: 2 }, { weight: 2.5, pairs: 1 }]
  let result = plateMath('60', '20', stock)
  assert.equal(result.exact, true); assert.deepEqual(result.perSide, [20])
  result = plateMath('67', '20', stock)
  assert.equal(result.exact, false); assert.equal(result.total, 65); assert.deepEqual(result.perSide, [20, 2.5])
  assert.equal(plateMath('20', '20', []).total, 20)
  assert.equal(plateMath('20.1', '20', []).total, 20)
  for (const count of [-1, 'oops', 1.5, 21]) assert.throws(() => plateMath('60', '20', [{ weight: 20, pairs: count }]))
  assert.throws(() => plateMath('', '20', stock)); assert.throws(() => plateMath('10', '20', stock))
})

test('template drafts work without assessment, stay editable and do not create records until saved', () => {
  const h = harness(), templates = h.load('miniprogram/utils/routine-templates.js'), j = h.load('miniprogram/utils/training-store.js')
  h.setOwner('')
  assert.equal(templates.list().length, 2)
  const first = templates.create('upper-machines'), second = templates.create('upper-machines')
  assert.equal(j.read().routines.length, 0)
  first.exercises[0].sets = 1
  assert.equal(second.exercises[0].sets, 3)
  for (const row of templates.list()) {
    const draft = templates.create(row.id), routine = j.saveRoutine(draft)
    const item = j.start({ ...draft, source: { type: 'routine', id: routine.id, version: routine.updatedAt } }).session
    assert.equal(item.exercises[0].rows[0].weight, null)
    j.abandon(item.id)
  }
  assert.throws(() => templates.create('missing'), /模板不存在/)
  h.load('miniprogram/pkg-training/pages/routine/routine.js')
  const definition = h.pages.get('miniprogram/pkg-training/pages/routine/routine.js')
  const page = { ...definition, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  page.onLoad({ templates: '1' }); page.onTemplate({ currentTarget: { dataset: { id: 'lower-machines' } } })
  assert.equal(page.data.exercises.length, 3); assert.equal(page.data.fromTemplate, true)
  page.data.title = '我的未保存修改'
  page.onTemplate({ currentTarget: { dataset: { id: 'upper-machines' } } })
  assert.equal(page.data.title, '我的未保存修改'); assert.match(page.data.errorText, /先保存/)
})

test('history corrections preserve IDs, recalculate summaries and cannot finish with invalid input', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = complete(j, j.start(spec()).session)
  h.load('miniprogram/pkg-training/pages/workout/workout.js')
  const definition = h.pages.get('miniprogram/pkg-training/pages/workout/workout.js')
  const page = { ...definition, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  page.onLoad({ id: item.id }); page.onEditHistory()
  const ex = item.exercises[0], row = ex.rows[0], event = value => ({ currentTarget: { dataset: { entry: ex.id, row: row.id, field: 'weight' } }, detail: { value } })
  page.onField(event('-1')); page.onEditHistory()
  assert.equal(page.data.editingHistory, true); assert.match(page.data.errorText, /修正输入/)
  assert.equal(j.session(item.id).exercises[0].rows[0].weight, 20)
  page.onField(event('25')); page.onEditHistory()
  assert.equal(page.data.editingHistory, false)
  const updated = j.session(item.id)
  assert.equal(updated.exercises[0].rows[0].weight, 25)
  assert.equal(updated.exercises[0].rows[0].id, row.id); assert.equal(j.finished().length, 1)
  j.editRow(item.id, ex.id, row.id, 'done', false)
  assert.equal(j.summary(j.session(item.id)).work, 0)
})

test('offline sync and failed local edits keep a resumable session and retry without duplicating rows', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), sync = h.load('miniprogram/utils/training-sync.js')
  const item = j.start(spec()).session, ex = item.exercises[0], row = ex.rows[0]
  j.editRow(item.id, ex.id, row.id, 'weight', '22.5'); sync.setConsent(true)
  h.failRead(true)
  assert.equal((await sync.syncNow()).success, false)
  assert.equal(j.active().id, item.id); assert.equal(j.active().pending, true)
  const save = h.storage.safeSet; h.storage.safeSet = () => false
  assert.throws(() => j.editRow(item.id, ex.id, row.id, 'weight', '30'), /保存失败/)
  h.storage.safeSet = save
  assert.equal(j.active().exercises[0].rows[0].weight, 22.5)
  h.failRead(false); assert.equal((await sync.syncNow()).success, true)
  assert.equal((await sync.syncNow()).success, true)
  assert.equal(h.records.size, 1); assert.equal(j.active().exercises[0].rows.length, 3)
})

test('independent clients restore, retry lost replies, preserve conflicts and isolate account changes', async () => {
  const shared = { records: new Map(), queue: Promise.resolve() }, a = harness(shared), b = harness(shared)
  const ja = a.load('miniprogram/utils/training-store.js'), jb = b.load('miniprogram/utils/training-store.js')
  const sa = a.load('miniprogram/utils/training-sync.js'), sb = b.load('miniprogram/utils/training-sync.js')
  const item = complete(ja, ja.start(spec()).session), ex = item.exercises[0], row = ex.rows[0]
  sa.setConsent(true); sb.setConsent(true)
  assert.equal((await sa.syncNow()).success, true)
  assert.equal(jb.finished().length, 0)
  assert.equal((await sb.syncNow()).success, true)
  assert.equal(jb.session(item.id).exercises[0].rows[0].weight, 20)
  assert.notEqual(a.values, b.values)
  ja.editRow(item.id, ex.id, row.id, 'weight', 25)
  jb.editRow(item.id, ex.id, row.id, 'weight', 30)
  assert.equal((await sa.syncNow()).success, true)
  assert.equal((await sb.syncNow()).success, false)
  assert.equal(jb.session(item.id).exercises[0].rows[0].weight, 30)
  assert.equal(jb.read().conflicts[item.id].item.exercises[0].rows[0].weight, 25)
  sb.resolve(item.id, 'cloud'); assert.equal((await sb.syncNow()).success, true)
  assert.equal(jb.session(item.id).exercises[0].rows[0].weight, 25)
  ja.editRow(item.id, ex.id, row.id, 'reps', 9); a.loseReply()
  assert.equal((await sa.syncNow()).success, false)
  assert.equal((await sb.syncNow()).success, true)
  assert.equal(jb.session(item.id).exercises[0].rows[0].reps, 9)
  assert.equal((await sa.syncNow()).success, true)
  assert.equal(shared.records.size, 1)
  b.setOwner('user-b'); sb.setConsent(true); assert.equal((await sb.syncNow()).success, true)
  assert.equal(jb.read().sessions.length, 0)
  b.setOwner('user-a'); assert.equal(jb.finished().length, 1)
})

test('legacy checkins remain readable and are never invented as actual session data', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), progress = h.load('miniprogram/utils/training-progress.js')
  const plan = { planId: 'old-plan' }, key = progress.storageKey(plan), saved = { oldExercise: 2, other: [true, false, true] }
  h.storage.safeSet(key, saved)
  const before = JSON.stringify([...h.values.entries()])
  assert.equal(progress.loadProgress(plan).oldExercise, 2)
  assert.deepEqual(clone(progress.setState(saved.oldExercise, 3).checkedSets), [true, true, false])
  assert.deepEqual(clone(progress.setState(saved.other, 3).checkedSets), [true, false, true])
  assert.equal(j.read().sessions.length, 0)
  assert.equal(JSON.stringify([...h.values.entries()]), before)
})

test('repetition conventions survive snapshots, repeats and cloud restore without inferring old records', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js'), units = h.load('miniprogram/utils/training-units.js')
  const old = complete(j, j.start(spec()).session)
  const state = j.read(); delete state.sessions[0].exercises[0].repsMeaning; j.write(state)
  const rawBefore = JSON.stringify(h.storage.safeGet(j.key()))
  assert.equal(units.repsMeaning(j.session(old.id).exercises[0]), 'unspecified')
  assert.equal(JSON.stringify(h.storage.safeGet(j.key())), rawBefore)
  const perSide = j.start(spec([exercise('press', { repsMeaning: 'per_side' })])).session
  assert.equal(perSide.exercises[0].rows[0].weight, null)
  assert.equal(perSide.exercises[0].lastText, '')
  complete(j, perSide)
  const repeat = plans.fromHistory(perSide.id)
  assert.equal(repeat.exercises[0].repsMeaning, 'per_side')
  const later = j.start(repeat).session
  assert.equal(later.exercises[0].rows[0].weight, 20)
  j.abandon(later.id)
  const total = j.start(spec([exercise('press', { repsMeaning: 'total' })])).session
  assert.equal(total.exercises[0].rows[0].weight, null)
  j.abandon(total.id)
  const insights = h.load('miniprogram/utils/training-insights.js')
  assert.match(insights.workoutText(j.session(perSide.id)), /每侧次数/)
  assert.equal(insights.exerciseHistory(j.finished(), 'press').find(row => row.sessionId === perSide.id).repsMeaning, 'per_side')
  const sync = h.load('miniprogram/utils/training-sync.js'); sync.setConsent(true)
  assert.equal((await sync.syncNow()).success, true)
  h.values.delete(j.key()); assert.equal((await sync.syncNow()).success, true)
  assert.equal(j.session(perSide.id).exercises[0].repsMeaning, 'per_side')
  assert.equal(j.session(old.id).exercises[0].repsMeaning, undefined)
  assert.throws(() => j.saveRoutine({ title: 'invalid', exercises: [exercise('press', { repsMeaning: 'guessed' })] }), /次数口径/)
})

test('rest deadlines survive a fresh process, expire by elapsed time and remain isolated by account and session', () => {
  const h = harness(), rest = h.load('miniprogram/utils/training-rest.js'), j = h.load('miniprogram/utils/training-store.js')
  const item = j.start(spec()).session, row = item.exercises[0].rows[0]
  const detail = { running: true, deadline: 160000, totalSeconds: 90, label: '组间休息' }
  let writes = 0; const original = h.storage.safeSet
  h.storage.safeSet = (...args) => { writes++; return original(...args) }
  rest.save(item.id, detail, row.id); rest.save(item.id, { ...detail, remaining: 45 }, row.id)
  assert.equal(writes, 1)
  const fresh = harness(); for (const [key, value] of h.values) fresh.values.set(key, clone(value))
  const restored = fresh.load('miniprogram/utils/training-rest.js')
  assert.equal(restored.read(item.id, 115000).remaining, 45)
  assert.equal(restored.read('other-workout', 115000), null)
  fresh.setOwner('user-b'); assert.equal(restored.read(item.id, 115000), null)
  fresh.setOwner('user-a'); assert.equal(restored.read(item.id, 160001), null)
  assert.equal(fresh.load('miniprogram/utils/training-store.js').active().id, item.id)
  assert.equal(rest.read(item.id, 115000).remaining, 45)
  h.storage.safeSet = () => false
  assert.throws(() => rest.save(item.id, { ...detail, deadline: 170000 }, row.id), /未能保存/)
  assert.equal(rest.read(item.id, 115000).deadline, 160000)
})

test('workout restores rest only for a completed row and stops display on account change without deleting the first account rest', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), rest = h.load('miniprogram/utils/training-rest.js')
  const item = j.start(spec()).session, ex = item.exercises[0], row = ex.rows[0]
  j.editRow(item.id, ex.id, row.id, 'done', true)
  const legacyState = j.read(); delete legacyState.sessions[0].restState; j.write(legacyState)
  rest.save(item.id, { running: true, deadline: Date.now() + 60000, totalSeconds: 60, label: '继续休息' }, row.id)
  h.load('miniprogram/pkg-training/pages/workout/workout.js')
  const definition = h.pages.get('miniprogram/pkg-training/pages/workout/workout.js'), calls = []
  const timer = { restore(saved) { calls.push(saved) }, stop() { calls.push('stop') } }
  const page = { ...definition, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) }, selectComponent() { return timer } }
  page.onLoad({ id: item.id }); page.onReady()
  assert.equal(calls.length, 1); assert.equal(calls[0].rowId, row.id)
  h.setOwner('user-b'); page.onShow()
  assert.equal(calls.at(-1), 'stop'); assert.equal(page.data.workout, null)
  h.setOwner('user-a'); assert.equal(j.readRest(item.id).rowId, row.id); assert.equal(rest.read(item.id), null)
  j.editRow(item.id, ex.id, row.id, 'done', false)
  page.onLoad({ id: item.id }); page.onReady(); assert.equal(rest.read(item.id), null)
})

test('timer restoration retains the original deadline instead of restarting a full rest', () => {
  const h = harness(); h.load('miniprogram/components/rest-timer/rest-timer.js')
  const definition = h.components.get('miniprogram/components/rest-timer/rest-timer.js'), events = []
  const timer = { ...definition.methods, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) }, triggerEvent(name, detail) { events.push({ name, detail }) }, runTicker() {} }
  const deadline = Date.now() + 10000
  timer.restore({ deadline, totalSeconds: 90, label: '恢复' })
  assert.equal(timer.deadline, deadline); assert.equal(timer.data.visible, true)
  assert.ok(timer.data.remaining <= 10 && timer.data.remaining >= 9)
  assert.ok(timer.data.percent < 12); assert.equal(events.at(-1).detail.deadline, deadline)
  timer.restore({ deadline: Date.now() - 1, totalSeconds: 90, label: '过期' })
  assert.equal(timer.data.visible, false); assert.equal(events.at(-1).detail.running, false)
})

function stage3Plan() {
  const ids = ['chest_press_machine', 'seated_row_machine', 'leg_press_machine']
  return { planId: 'stage3-plan', weeklySchedule: Array.from({ length: 4 }, (_, week) => ({ sessions: ids.map((id, day) => ({
    name: '第' + (week + 1) + '周训练' + (day + 1), sections: [{ type: 'main', exercises: [{ id, name: id, equipment: 'machine', prescription: { sets: 2, reps: '8-12', restSeconds: 60 } }] }]
  })) })) }
}
function finishDay(journal, plans, week, day, partial = false) {
  const item = journal.start(plans.fromPlan(week, day)).session
  for (const ex of item.exercises) for (const [index, row] of ex.rows.entries()) if (!partial || index === 0) journal.editRow(item.id, ex.id, row.id, 'done', true)
  return journal.finish(item.id)
}

test('next training day is the first unfinished day, with no skipped-day pileup or date-based assumptions', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js')
  h.storage.safeSet('CURRENT_USER_PLAN', stage3Plan())
  finishDay(j, plans, 0, 1)
  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 0, sessionIndex: 0 })
  finishDay(j, plans, 0, 0)
  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 0, sessionIndex: 2 })
  finishDay(j, plans, 0, 2, true)
  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 0, sessionIndex: 2 })
  j.abandon(j.start(plans.fromPlan(0, 2)).session.id)
  assert.equal(plans.nextLocation().sessionIndex, 2)
  finishDay(j, plans, 0, 2); finishDay(j, plans, 2, 0)
  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 1, sessionIndex: 0 })
})

test('all-complete and historical corrections refresh recommendations without modifying snapshots', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js'), entry = h.load('miniprogram/utils/training-entry.js')
  h.storage.safeSet('CURRENT_USER_PLAN', stage3Plan())
  let first
  for (let w = 0; w < 4; w++) for (let d = 0; d < 3; d++) { const row = finishDay(j, plans, w, d); if (!first) first = row }
  assert.equal(plans.nextLocation(), null); assert.equal(entry.read().planComplete, true)
  const stateBefore = JSON.stringify(j.read()); plans.nextLocation(); entry.read()
  assert.equal(JSON.stringify(j.read()), stateBefore)
  j.editRow(first.id, first.exercises[0].id, first.exercises[0].rows[0].id, 'done', false)
  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 0, sessionIndex: 0 })
  assert.equal(entry.read().planComplete, false)
})

test('plan changes and invalid old locations do not hide training; accepted lighter snapshots still count as completed', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js')
  const plan = stage3Plan(); h.storage.safeSet('CURRENT_USER_PLAN', plan)
  const original = plans.fromPlan(0, 0), lighter = clone(original); lighter.exercises[0].sets = 1
  const item = complete(j, j.start(lighter).session)
  assert.equal(plans.nextLocation().sessionIndex, 1)
  const stale = j.read(); stale.sessions.push({ ...clone(item), id: 'orphan', source: { type: 'plan', planId: plan.planId, weekIndex: 99, sessionIndex: 99 } }); j.write(stale)
  assert.equal(plans.nextLocation().sessionIndex, 1)
  plan.weeklySchedule[0].sessions[0].sections[0].exercises[0].prescription.sets = 4
  h.storage.safeSet('CURRENT_USER_PLAN', plan)
  assert.equal(plans.nextLocation().sessionIndex, 0)
  assert.equal(j.session(item.id).exercises[0].rows.length, 1)
  const legacy = j.read(); delete legacy.sessions[0].source.daySignature; j.write(legacy)
  assert.equal(plans.nextLocation().sessionIndex, 1) // old records can match action identities without inventing actual values.
})

test('both home modes share active training, tolerate a damaged plan and preserve rest and history when a routine changes', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), entry = h.load('miniprogram/utils/training-entry.js'), plans = h.load('miniprogram/utils/training-plan.js')
  const mode = h.load('miniprogram/utils/experience-mode.js'), rest = h.load('miniprogram/utils/training-rest.js')
  const routine = j.saveRoutine({ title: '原安排', exercises: [exercise()] })
  const current = j.start(plans.fromRoutine(routine.id)).session, ex = current.exercises[0], row = ex.rows[0]
  j.editRow(current.id, ex.id, row.id, 'done', true)
  rest.save(current.id, { running: true, deadline: Date.now() + 60000, totalSeconds: 60, label: '休息中' }, row.id)
  const snapshot = JSON.stringify(j.session(current.id))
  mode.choose('A'); assert.equal(entry.read().activeWorkout.id, current.id)
  mode.choose('B'); assert.equal(entry.read().activeWorkout.id, current.id)
  assert.equal(rest.read(current.id).rowId, row.id); assert.equal(JSON.stringify(j.session(current.id)), snapshot)
  h.storage.safeSet('CURRENT_USER_PLAN', { weeklySchedule: [{ sessions: [{ name: '损坏日' }] }] })
  const result = entry.read()
  assert.equal(result.activeWorkout.id, current.id); assert.equal(result.routines.length, 1); assert.ok(result.errorText)
  h.wx.navigateTo = ({ url }) => { h.lastUrl = url }
  entry.openCurrent(); assert.match(h.lastUrl, new RegExp(current.id + '$'))
  j.finish(current.id)
  const finishedSnapshot = JSON.stringify(j.session(current.id))
  j.saveRoutine({ id: routine.id, title: '以后安排', exercises: [exercise('press', { sets: 5, restSeconds: 120 })] })
  assert.equal(JSON.stringify(j.session(current.id)), finishedSnapshot)
  const next = j.start(plans.fromRoutine(routine.id)).session
  assert.equal(next.exercises[0].rows.length, 5); assert.equal(next.exercises[0].restSeconds, 120)
})

test('finishing account restore refreshes the visible home entry without forcing a tab change or refreshing a hidden page', async () => {
  for (const hidden of [false, true]) {
    const h = harness(); h.load('miniprogram/pages/shell/shell.js')
    let finish, refreshes = 0
    h.app.globalData.sessionRestorePromise = new Promise(resolve => { finish = resolve })
    const definition = h.pages.get('miniprogram/pages/shell/shell.js')
    const page = { ...definition, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) }, selectComponent(id) {
      return id === '#panel-0' ? { refreshTrainingEntry() { refreshes++ } } : { setSelected() {} }
    } }
    page.onLoad({}); page.onShow()
    if (hidden) page.onHide()
    finish(); await new Promise(resolve => setTimeout(resolve, 0))
    assert.equal(refreshes, hidden ? 0 : 1)
    assert.equal(page.data.activeIndex, 0)
    page.onUnload()
  }
})

test('repeating feedback, recovery and the same decision preserves timestamps, history and the selected suggestion', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), first = complete(j, j.start(spec()).session), next = spec()
  j.feedback(first.id, 'hard', 'all', '重量或次数不合适'); j.recovery(first.id, 'poor')
  j.decision(first.id, 'apply', next)
  const snapshot = JSON.stringify(j.session(first.id))
  j.feedback(first.id, 'hard', 'all', '重量或次数不合适'); j.recovery(first.id, 'poor'); j.decision(first.id, 'apply', next)
  assert.equal(JSON.stringify(j.session(first.id)), snapshot)
  assert.equal(j.adjustedSpec(next, j.session(first.id)).exercises[0].sets, 2)
})

test('corrected actuals or feedback invalidate unconsumed choices and keep an audit trail without touching later sessions', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = complete(j, j.start(spec()).session), next = spec()
  j.feedback(item.id, 'hard'); j.decision(item.id, 'apply', next)
  j.editRow(item.id, item.exercises[0].id, item.exercises[0].rows[0].id, 'reps', 9)
  let past = j.session(item.id)
  assert.equal(past.adjustment, null); assert.equal(past.adjustmentHistory.at(-1).type, 'invalidate')
  assert.equal(j.adjustedSpec(next, past).exercises[0].sets, 3)
  j.decision(item.id, 'apply', next)
  const applied = j.start(j.adjustedSpec(next, j.session(item.id))).session, snapshot = JSON.stringify(applied)
  j.feedback(item.id, 'easy', 'all', '今天整体状态不同')
  assert.equal(j.session(item.id).feedbackHistory.at(-1).value, 'hard')
  assert.equal(JSON.stringify(j.session(applied.id)), snapshot)
  assert.equal(j.session(applied.id).appliedAdjustment.basis.difficulty, '太累')
})

test('a choice applies to one session only, is saved atomically, and can be undone only before the session starts', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), first = complete(j, j.start(spec()).session), next = spec()
  j.feedback(first.id, 'hard'); j.decision(first.id, 'apply', next)
  j.decision(first.id, 'undo'); assert.equal(j.adjustedSpec(next, j.session(first.id)).exercises[0].sets, 3)
  j.decision(first.id, 'apply', next)
  const adjusted = j.adjustedSpec(next, j.session(first.id)), before = JSON.stringify(j.read()), save = h.storage.safeSet
  h.storage.safeSet = () => false; assert.throws(() => j.start(adjusted), /保存失败/)
  h.storage.safeSet = save; assert.equal(JSON.stringify(j.read()), before)
  const active = j.start(adjusted).session
  assert.equal(active.exercises[0].rows.length, 2)
  assert.equal(j.start(adjusted).session.id, active.id)
  assert.equal(j.session(first.id).adjustmentHistory.filter(x => x.type === 'consume').length, 1)
  assert.throws(() => j.decision(first.id, 'undo'), /已经用于/)
  j.abandon(active.id)
  assert.equal(j.adjustedSpec(next, j.session(first.id)).exercises[0].sets, 3)
  assert.throws(() => j.decision(first.id, 'apply', next), /已经用于/)
})

test('action-specific changes keep superset rounds together but leave unrelated work and warmups unchanged', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), engine = h.load('miniprogram/utils/training-adjustments.js')
  const plan = spec([exercise('press', { group: 'pair' }), exercise('row', { group: 'pair' }), exercise('legs'), exercise('warm', { kind: 'warmup', sets: 2 })])
  const first = complete(j, j.start(plan).session)
  let past = j.feedback(first.id, 'hard', first.exercises[0].id)
  assert.deepEqual(clone(j.adjustmentPreview(plan, past).map(x => x.after)), [2, 2])
  j.decision(first.id, 'apply', plan)
  assert.deepEqual(clone(j.adjustedSpec(plan, j.session(first.id)).exercises.map(x => x.sets)), [2, 2, 3, 2])
  assert.equal(engine.proposal(past).basis.scope, 'press')
  past = j.feedback(first.id, 'hard', first.exercises[2].id) // this action was not completed.
  assert.equal(j.adjustmentPreview(plan, past).length, 0)
  j.recovery(first.id, 'poor'); assert.equal(j.adjustmentPreview(plan, j.session(first.id)).length, 3)
})

test('warmup-only or skipped feedback cannot create a load increase, and stale versions cannot consume an old choice', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), engine = h.load('miniprogram/utils/training-adjustments.js')
  const first = complete(j, j.start(spec([exercise('warm', { kind: 'warmup' })])).session)
  let past = j.feedback(first.id, 'hard')
  assert.equal(j.proposal(past).kind, 'hold'); assert.throws(() => j.decision(first.id, 'apply', spec()), /没有可应用/)
  past = j.feedback(first.id, 'skipped'); assert.equal(j.proposal(past).kind, 'hold')
  const work = complete(j, j.start(spec()).session), next = spec(); j.feedback(work.id, 'hard'); j.decision(work.id, 'apply', next)
  const adjusted = j.adjustedSpec(next, j.session(work.id))
  j.recovery(work.id, 'good')
  assert.throws(() => j.start(adjusted), /依据或课表已变化/)
  j.decision(work.id, 'apply', next); next.source.version++
  assert.equal(engine.state(next, j.session(work.id)).kind, 'stale')
  assert.equal(j.adjustedSpec(next, j.session(work.id)).exercises[0].sets, 3)
})

test('decision histories and applied provenance restore through cloud sync and repeated history arrangements remain valid', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js'), sync = h.load('miniprogram/utils/training-sync.js')
  const first = complete(j, j.start(spec()).session); j.feedback(first.id, 'hard')
  const repeat = plans.fromHistory(first.id)
  j.decision(first.id, 'apply', repeat)
  assert.equal(plans.isCurrent(repeat), true)
  const applied = j.start(j.adjustedSpec(repeat, j.session(first.id))).session
  sync.setConsent(true); assert.equal((await sync.syncNow()).success, true)
  h.values.delete(j.key()); assert.equal((await sync.syncNow()).success, true)
  assert.equal(j.session(applied.id).appliedAdjustment.sourceSessionId, first.id)
  assert.equal(j.session(first.id).adjustmentHistory.at(-1).usedBy, applied.id)
  assert.equal(j.adjustedSpec(repeat, j.session(first.id)).exercises[0].sets, 3)
})

test('legacy choices and changed rule versions require reconfirmation while retaining the old choice in the audit trail', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), engine = h.load('miniprogram/utils/training-adjustments.js')
  const first = complete(j, j.start(spec()).session), next = spec(); j.feedback(first.id, 'hard')
  const state = j.read(); state.sessions[0].adjustment = { choice: 'apply', targetSource: next.source, basedOn: 'old-format' }; j.write(state)
  assert.equal(engine.state(next, j.session(first.id)).kind, 'stale')
  assert.equal(j.adjustedSpec(next, j.session(first.id)).exercises[0].sets, 3)
  j.decision(first.id, 'apply', next)
  assert.equal(j.session(first.id).adjustmentHistory[0].decisionId, 'legacy')
  const adjusted = j.adjustedSpec(next, j.session(first.id)), changed = j.read()
  changed.sessions[0].adjustment.ruleVersion = 'older-rule'; j.write(changed)
  assert.equal(engine.state(next, j.session(first.id)).kind, 'stale')
  assert.throws(() => j.start(adjusted), /依据或课表已变化/)
})

test('a changed target can be reloaded in place and requires a fresh readiness confirmation and decision', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js')
  const routine = j.saveRoutine({ title: '原课表', exercises: [exercise()] }), first = complete(j, j.start(plans.fromRoutine(routine.id)).session)
  j.feedback(first.id, 'hard'); h.load('miniprogram/pkg-training/pages/workout/workout.js')
  const definition = h.pages.get('miniprogram/pkg-training/pages/workout/workout.js'), page = { ...definition, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  page.onLoad({ routine: routine.id }); page.onPrepared({ detail: { value: ['ready'] } }); page.onDecision({ currentTarget: { dataset: { value: 'apply' } } })
  j.saveRoutine({ id: routine.id, title: '新版课表', exercises: [exercise('press', { sets: 4 })] })
  page.onShow(); assert.equal(page.data.specChanged, true)
  page.onStart(); assert.equal(j.active(), null)
  page.onReloadSpec(); assert.equal(page.data.prepared, false); assert.equal(page.data.specChanged, false)
  assert.equal(page.data.adjustmentState.kind, 'stale')
  page.onDecision({ currentTarget: { dataset: { value: 'keep' } } }); page.onPrepared({ detail: { value: ['ready'] } }); page.onStart()
  assert.equal(j.active().exercises[0].rows.length, 4)
})

test('skipping or changing an answer cannot dismiss unresolved discomfort; a later explicit confirmation remains traceable', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), first = complete(j, j.start(spec()).session)
  j.feedback(first.id, 'discomfort'); j.recovery(first.id, 'poor')
  j.feedback(first.id, 'skipped'); assert.equal(j.proposal(j.session(first.id)).kind, 'stop')
  j.recovery(first.id, 'skipped'); assert.equal(j.proposal(j.session(first.id)).kind, 'stop')
  j.recovery(first.id, 'cleared'); assert.equal(j.proposal(j.session(first.id)).kind, 'hold')
  j.recovery(first.id, 'poor'); assert.equal(j.proposal(j.session(first.id)).kind, 'lighter')
  j.feedback(first.id, 'discomfort'); assert.equal(j.proposal(j.session(first.id)).kind, 'stop')
  assert.ok(j.session(first.id).recoveryHistory.some(answer => answer.value === 'cleared'))
})

test('professional appearance follows theme changes and refreshes navigation and visible checkbox accents', () => {
  const h = harness(), navigation = [], background = [], profileUpdates = []
  h.wx.getAppBaseInfo = () => ({ theme: 'light' })
  h.wx.setNavigationBarColor = value => navigation.push(value)
  h.wx.setBackgroundColor = value => background.push(value)
  const mode = h.load('miniprogram/utils/experience-mode.js')
  mode.choose('B')
  const page = { data: {}, setData(value) { Object.assign(this.data, value) }, selectComponent() { return { setData(value) { profileUpdates.push(value) } } } }
  mode.applyPage(page)
  assert.equal(page.data.accentColor, '#2563EB'); assert.equal(navigation.at(-1).frontColor, '#000000')
  assert.equal(background.at(-1).backgroundColor, '#F3F7FF')
  mode.refreshTheme(page, 'dark')
  assert.equal(page.data.accentColor, '#8CB9FF'); assert.equal(navigation.at(-1).frontColor, '#ffffff')
  assert.equal(background.at(-1).backgroundColor, '#132238'); assert.equal(profileUpdates.at(-1).accentColor, '#8CB9FF')
  mode.refreshTheme(page, 'light')
  assert.equal(page.data.accentColor, '#2563EB'); assert.equal(navigation.at(-1).frontColor, '#000000')
  const count = navigation.length
  mode.refreshTheme({ data: {} }, 'dark'); assert.equal(navigation.length, count)
  page.data.experienceMode = 'A'; mode.refreshTheme(page, 'dark')
  assert.equal(background.at(-1).backgroundColor, '#17191C'); assert.equal(page.data.accentColor, '#F78343')
})

test('weight entry steps preserve decimals and reject blanks, out-of-range values and implicit clamping', () => {
  const w = harness().load('miniprogram/utils/training-weight.js')
  assert.equal(w.stepped(0.1, 0.2, 1), 0.3)
  assert.equal(w.stepped(12.5, 1.25, -1), 11.25)
  assert.equal(w.stepped(0.01, 0.01, -1), 0)
  assert.equal(w.stepped(1999.5, 0.5, 1), 2000)
  for (const input of ['', null, undefined, true, -1, 2001, '1.234', 'NaN', Infinity]) assert.throws(() => w.amount(input))
  assert.throws(() => w.stepped(0, 0.5, -1), /超出/)
  assert.throws(() => w.stepped(2000, 0.01, 1), /超出/)
  assert.throws(() => w.stepped(null, 2.5, 1), /空白/)
  assert.throws(() => w.stepped(10, 0, 1))
  assert.throws(() => w.stepped(10, 101, 1))
  assert.throws(() => w.stepped(10, 1, 2))
  assert.match(w.directionText(exercise('pull', { weightMeaning: 'assistance' })), /助力越大越省力/)
})

test('weight preferences are local and isolated by account, exercise, equipment, meanings and set type', () => {
  const h = harness(), w = h.load('miniprogram/utils/training-weight.js'), ex = exercise('press', { repsMeaning: 'total' })
  w.savePreferences(ex, { step: 1.25, common: [20, 0, 12.5, 20] })
  assert.deepEqual(clone(w.preferences(ex)), { step: 1.25, common: [0, 12.5, 20] })
  for (const altered of [exercise('other'), { ...ex, equipment: 'barbell' }, { ...ex, weightMeaning: 'assistance' }, { ...ex, repsMeaning: 'per_side' }, { ...ex, kind: 'warmup' }]) {
    assert.deepEqual(clone(w.preferences(altered)), { step: 2.5, common: [] })
  }
  h.setOwner('user-b'); assert.deepEqual(clone(w.preferences(ex)), { step: 2.5, common: [] })
  h.setOwner('user-a'); assert.equal(w.preferences(ex).step, 1.25)
  assert.equal(h.values.has('TRAINING_JOURNAL_V1_user-a'), false)
  assert.equal(h.records.size, 0)
  assert.throws(() => w.preferences({ ...ex, weightMeaning: undefined }), /口径/)
  assert.throws(() => w.preferences({ ...ex, kind: 'legacy' }), /口径/)
})

test('weight preference failures preserve prior values and original malformed data', () => {
  const h = harness(), w = h.load('miniprogram/utils/training-weight.js'), ex = exercise()
  w.savePreferences(ex, { step: 1, common: [0, 25] })
  const before = clone(h.values.get(w.key()))
  for (const next of [{ step: 0, common: [] }, { step: 1, common: Array.from({ length: 9 }, (_, i) => i) }, { step: 1, common: [-1] }]) assert.throws(() => w.savePreferences(ex, next))
  assert.deepEqual(h.values.get(w.key()), before)
  h.storage.safeSet = () => false
  assert.throws(() => w.savePreferences(ex, { step: 5, common: [] }), /保存失败/)
  assert.deepEqual(h.values.get(w.key()), before)
  const broken = { schemaVersion: 2, entries: [] }; h.values.set(w.key(), broken)
  assert.throws(() => w.preferences(ex), /格式异常/)
  assert.deepEqual(h.values.get(w.key()), broken)
})

test('prefill and weight references never cross set kinds or known recording conventions, including legacy unknowns', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), w = h.load('miniprogram/utils/training-weight.js')
  const ex = exercise(), formal = complete(j, j.start(spec([ex])).session)
  const warmup = j.start(spec([{ ...ex, kind: 'warmup' }])).session
  assert.equal(warmup.exercises[0].rows[0].weight, null)
  j.editRow(warmup.id, warmup.exercises[0].id, warmup.exercises[0].rows[0].id, 'weight', 5)
  j.editRow(warmup.id, warmup.exercises[0].id, warmup.exercises[0].rows[0].id, 'done', true)
  j.finish(warmup.id)
  const next = j.start(spec([ex])).session
  assert.equal(next.exercises[0].rows[0].weight, 20)
  const last = w.reference(j.read().sessions, next.exercises[0], next.id)
  assert.equal(last.sessionId, formal.id); assert.equal(last.rows.length, 1)
  for (const changed of [{ kind: undefined }, { equipment: 'unknown' }, { repsMeaning: 'per_side' }, { weightMeaning: 'assistance' }]) assert.equal(w.reference(j.read().sessions, { ...next.exercises[0], ...changed }, next.id), null)
  // The latest matching completed row has no known load. Do not silently substitute older values.
  j.editRow(next.id, next.exercises[0].id, next.exercises[0].rows[0].id, 'weight', '')
  j.editRow(next.id, next.exercises[0].id, next.exercises[0].rows[0].id, 'done', true); j.finish(next.id)
  assert.equal(w.reference(j.read().sessions, ex).rows[0].weight, null)
})

function weightPage(h, item) {
  h.load('miniprogram/pkg-training/pages/workout/workout.js')
  const definition = h.pages.get('miniprogram/pkg-training/pages/workout/workout.js')
  const page = { ...definition, data: clone(definition.data), setData(patch) {
    for (const [key, value] of Object.entries(clone(patch))) {
      const parts = key.split('.'); let target = this.data
      for (const part of parts.slice(0, -1)) target = target[part]
      target[parts.at(-1)] = value
    }
  } }
  page._owner = 'user-a'; page._id = item.id; page.refresh()
  page.onWeightTools({ currentTarget: { dataset: { entry: item.exercises[0].id } } })
  return page
}
test('weight shortcuts change only their selected row and preserve completion, other fields, routines and account boundaries', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), w = h.load('miniprogram/utils/training-weight.js')
  const saved = j.saveRoutine({ title: '保持原课表', exercises: [exercise()] }), item = complete(j, j.start(spec()).session), ex = item.exercises[0]
  const page = weightPage(h, item)
  assert.equal(page.data.weightTools, null); assert.match(page.data.errorText, /历史纠错/)
  page.data.editingHistory = true; page.onWeightTools({ currentTarget: { dataset: { entry: ex.id } } })
  page.onWeightRow({ detail: { value: 0 } }); page.onWeightStep({ currentTarget: { dataset: { direction: 1 } } })
  let corrected = j.session(item.id)
  assert.equal(corrected.exercises[0].rows[0].weight, 22.5)
  assert.equal(corrected.exercises[0].rows[0].reps, 12); assert.equal(corrected.exercises[0].rows[0].done, true)
  assert.deepEqual(clone(corrected.exercises[0].rows.slice(1)), clone(ex.rows.slice(1)))
  assert.deepEqual(clone(j.read().routines[0]), clone(saved))
  page.onWeightRemember(); assert.deepEqual(clone(w.preferences(corrected.exercises[0]).common), [22.5])
  const before = JSON.stringify(j.read())
  page.onWeightStepChoice({ detail: { value: 0 } }); assert.equal(w.preferences(ex).step, 0.5)
  assert.equal(JSON.stringify(j.read()), before)
  page.data.editingHistory = false; page.onWeightStep({ currentTarget: { dataset: { direction: 1 } } }); assert.equal(JSON.stringify(j.read()), before)
  h.setOwner('user-b'); page.onWeightRemember()
  assert.match(page.data.errorText, /账号已切换/); assert.equal(page.data.weightTools, null)
  assert.equal(h.values.has(w.key()), false)
})

test('live historical corrections refresh weight reference and quick fill never marks a set done', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), past = complete(j, j.start(spec()).session)
  const item = j.start(spec()).session, ex = item.exercises[0], page = weightPage(h, item)
  page.onWeightRow({ detail: { value: 1 } })
  const reference = page.data.weightTools.history[0]
  j.editRow(past.id, past.exercises[0].id, past.exercises[0].rows[0].id, 'weight', 17.5)
  page.onWeightHistory({ currentTarget: { dataset: { row: reference.id } } })
  assert.equal(j.session(item.id).exercises[0].rows[1].weight, null)
  assert.match(page.data.errorText, /历史参考已变化/)
  assert.equal(page.data.weightTools.history[0].weight, 17.5)
  page.onWeightHistory({ currentTarget: { dataset: { row: reference.id } } })
  assert.equal(j.session(item.id).exercises[0].rows[1].weight, 17.5)
  assert.equal(j.session(item.id).exercises[0].rows[1].done, false)
  assert.equal(j.session(item.id).exercises[0].rows[1].reps, null)
  page.onWeightRemember(); const before = JSON.stringify(j.read())
  page.onWeightCommon({ currentTarget: { dataset: { weight: 999 } } }); assert.equal(JSON.stringify(j.read()), before)
  j.editRow(past.id, past.exercises[0].id, past.exercises[0].rows[0].id, 'done', false)
  page.onWeightHistory({ currentTarget: { dataset: { row: reference.id } } }); assert.equal(JSON.stringify(j.session(item.id)), JSON.stringify(JSON.parse(before).sessions.find(s => s.id === item.id)))
  // Copy is still explicit and leaves completion and RIR untouched.
  j.editRow(item.id, ex.id, ex.rows[1].id, 'rir', 3)
  j.copyPreviousRow(item.id, ex.id, ex.rows[1].id)
  const second = j.session(item.id).exercises[0].rows[1]
  assert.equal(second.weight, 20); assert.equal(second.reps, 12); assert.equal(second.done, false); assert.equal(second.rir, 3)
})

test('a stale weight or step is refreshed before incremental edits, and a failed shortcut never reports a new saved weight', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = j.start(spec()).session, ex = item.exercises[0]
  j.editRow(item.id, ex.id, ex.rows[0].id, 'weight', 10)
  const page = weightPage(h, j.session(item.id))
  j.editRow(item.id, ex.id, ex.rows[0].id, 'weight', 15)
  page.onWeightStep({ currentTarget: { dataset: { direction: 1 } } })
  assert.equal(j.session(item.id).exercises[0].rows[0].weight, 15)
  assert.equal(page.data.weightTools.weight, 15); assert.match(page.data.errorText, /已变化/)
  h.storage.safeSet = () => false
  page.onWeightStep({ currentTarget: { dataset: { direction: 1 } } })
  assert.equal(page.data.weightTools.weight, 15); assert.equal(j.session(item.id).exercises[0].rows[0].weight, 15)
  assert.match(page.data.errorText, /保存失败/)
})

test('mixed set kinds survive start and repeat, while legacy defaults and unknown rows stay distinct without migration', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), types = h.load('miniprogram/utils/training-sets.js')
  const source = spec([exercise('press', { sets: 4, setKinds: ['warmup', 'work', 'work', 'cooldown'] })]), item = j.start(source).session, ex = item.exercises[0]
  assert.deepEqual(clone(ex.rows.map(row => row.kind)), clone(source.exercises[0].setKinds))
  for (const row of ex.rows) j.editRow(item.id, ex.id, row.id, 'done', true)
  j.finish(item.id)
  assert.deepEqual(clone(j.summary(j.session(item.id))), { total: 4, done: 4, skipped: 0, work: 2, warmup: 1, cooldown: 1, unknown: 0 })
  const plans = h.load('miniprogram/utils/training-plan.js'), repeat = plans.fromHistory(item.id)
  assert.deepEqual(clone(repeat.exercises[0].setKinds), ['warmup', 'work', 'work', 'cooldown'])
  const legacy = j.session(item.id); delete legacy.exercises[0].rows[0].kind; legacy.exercises[0].rows[1].kind = 'future-special'
  const before = JSON.stringify(legacy)
  assert.equal(types.kind(legacy.exercises[0], legacy.exercises[0].rows[0]), 'work')
  assert.equal(types.summary(legacy).unknown, 1); assert.equal(types.summary(legacy).work, 2)
  assert.equal(JSON.stringify(legacy), before)
  assert.throws(() => j.saveRoutine({ title: 'bad', exercises: [exercise('press', { setKinds: ['work'] })] }), /每组/)
  assert.throws(() => j.editRow(item.id, ex.id, ex.rows[0].id, 'kind', 'drop'), /有效/)
})

test('mixed-kind prefill uses the same ordinal within each kind and never borrows a formal load for warmup', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), w = h.load('miniprogram/utils/training-weight.js')
  const source = exercise('press', { sets: 4, repsMeaning: 'total', setKinds: ['warmup', 'work', 'work', 'cooldown'] }), item = j.start(spec([source])).session, ex = item.exercises[0]
  for (const [index, weight] of [[0, 10], [1, 40], [2, 45], [3, 5]]) {
    j.editRow(item.id, ex.id, ex.rows[index].id, 'weight', weight); j.editRow(item.id, ex.id, ex.rows[index].id, 'done', true)
  }
  j.finish(item.id)
  const next = j.start(spec([{ ...source, setKinds: ['work', 'warmup', 'work', 'cooldown'] }])).session
  assert.deepEqual(clone(next.exercises[0].rows.map(row => row.weight)), [40, 10, 45, 5])
  assert.deepEqual(clone(w.reference(j.read().sessions, { ...next.exercises[0], kind: 'warmup' }, next.id).rows.map(row => row.weight)), [10])
  const page = weightPage(h, next)
  page.onWeightRemember(); page.onWeightRow({ detail: { value: 1 } })
  assert.equal(page.data.weightTools.kind, 'warmup'); assert.equal(page.data.weightTools.common.length, 0)
  assert.deepEqual(clone(page.data.weightTools.history.map(row => row.weight)), [10])
})

test('formal volume excludes warmups, unknown types, missing values and assistance without multiplying recording conventions', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), insights = h.load('miniprogram/utils/training-insights.js')
  const item = j.start(spec([exercise('press', { sets: 5, repsMeaning: 'per_side', weightMeaning: 'per_dumbbell', setKinds: ['warmup', 'work', 'work', 'cooldown', 'work'] })])).session, ex = item.exercises[0]
  for (const [index, weight, reps] of [[0, 1000, 100], [1, 20, 10], [2, 30, null], [3, 500, 50], [4, 40, 0]]) {
    Object.assign(ex.rows[index], { weight, reps, done: true })
  }
  const metric = insights.loadStats(ex)
  assert.equal(metric.volume, 200); assert.equal(metric.included, 1); assert.equal(metric.total, 3)
  assert.match(metric.text, /不自动翻倍/)
  assert.equal(insights.loadStats({ ...ex, weightMeaning: 'assistance' }).volume, null)
  assert.equal(insights.loadStats({ ...ex, repsMeaning: 'unspecified' }).volume, null)
  assert.equal(insights.loadStats({ ...ex, equipment: 'unknown' }).volume, null)
  ex.rows[1].weight = 0
  assert.equal(insights.loadStats({ ...ex, weightMeaning: 'bodyweight_added' }).volume, 0)
  ex.rows[1].kind = 'future'; assert.equal(insights.loadStats(ex).volume, null)
})

test('records compare only completed formal sets with matching repetitions and scopes; corrections recalculate from facts', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), insights = h.load('miniprogram/utils/training-insights.js')
  const item = j.start(spec([exercise('press', { sets: 4, repsMeaning: 'total', setKinds: ['warmup', 'work', 'work', 'work'] })])).session, ex = item.exercises[0]
  for (const [index, weight, reps] of [[0, 100, 10], [1, 20, 10], [2, 30, 5], [3, 25, 10]]) {
    j.editRow(item.id, ex.id, ex.rows[index].id, 'weight', weight); j.editRow(item.id, ex.id, ex.rows[index].id, 'reps', reps); j.editRow(item.id, ex.id, ex.rows[index].id, 'done', true)
  }
  j.finish(item.id)
  let records = insights.exerciseRecords(j.read().sessions, 'press')
  assert.equal(records.length, 2); assert.equal(records.find(row => row.reps === 10).weight, 25)
  j.editRow(item.id, ex.id, ex.rows[3].id, 'kind', 'warmup')
  records = insights.exerciseRecords(j.read().sessions, 'press'); assert.equal(records.find(row => row.reps === 10).weight, 20)
  j.editRow(item.id, ex.id, ex.rows[1].id, 'done', false)
  assert.equal(insights.exerciseRecords(j.read().sessions, 'press').length, 1)
  const snapshot = j.session(item.id), mixed = clone(snapshot)
  mixed.id = 'different'; mixed.exercises[0].weightMeaning = 'assistance'; mixed.exercises[0].rows[2].weight = 15
  const assistance = clone(mixed); assistance.id = 'assisted-second'; assistance.exercises[0].rows[2].weight = 12
  records = insights.exerciseRecords([snapshot, mixed, assistance, { ...mixed, id: 'active', status: 'active' }], 'press')
  assert.equal(records.length, 2); assert.equal(records.find(row => row.weightMeaning === 'assistance').weight, 12)
  mixed.exercises[0].repsMeaning = 'unspecified'; assert.equal(insights.exerciseRecords([mixed], 'press').length, 0)
  assert.match(insights.workoutText(snapshot), /1\. 热身组/)
  assert.match(insights.workoutText(snapshot), /4\. 热身组/)
})

test('lighter arrangements remove only a shared formal round and preserve warmup and cooldown kinds', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), a = h.load('miniprogram/utils/training-adjustments.js')
  const kinds = ['warmup', 'work', 'work', 'cooldown'], source = spec([exercise('press', { sets: 4, setKinds: kinds, group: 'pair' }), exercise('pull', { sets: 4, setKinds: kinds, group: 'pair' })])
  const item = j.start(source).session, ex = item.exercises[0]
  j.editRow(item.id, ex.id, ex.rows[1].id, 'done', true); j.finish(item.id); j.feedback(item.id, 'hard', ex.id)
  const target = spec(source.exercises); j.decision(item.id, 'apply', target)
  const lighter = j.adjustedSpec(target, j.session(item.id))
  assert.deepEqual(clone(lighter.exercises.map(ex => ex.setKinds)), [['warmup', 'work', 'cooldown'], ['warmup', 'work', 'cooldown']])
  assert.equal(a.basis(j.session(item.id)).completedSets, 1)
  j.editRow(item.id, ex.id, ex.rows[1].id, 'kind', 'warmup')
  assert.equal(j.session(item.id).adjustment, null); assert.equal(j.proposal(j.session(item.id)).kind, 'hold')
  assert.equal(j.session(item.id).exercises[0].rows[1].done, true)
})

test('version-three consumed evidence remains consumed after upgrade; old unconsumed choices require reconfirmation', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), a = h.load('miniprogram/utils/training-adjustments.js'), item = complete(j, j.start(spec()).session)
  j.feedback(item.id, 'hard'); const past = j.session(item.id)
  past.consumedEvidenceKey = a.evidenceKey(past, true)
  past.adjustment = { id: 'legacy', ruleVersion: 'subjective-lighter-v3', choice: 'apply', basedOn: past.consumedEvidenceKey, usedBy: 'already-started' }
  assert.equal(a.state(spec(), past).kind, 'used')
  delete past.consumedEvidenceKey; assert.equal(a.state(spec(), past).kind, 'stale')
})

test('set kinds and mixed routine snapshots survive cloud-model restore and invalid optional types are rejected', async () => {
  const shared = { records: new Map(), queue: Promise.resolve() }, h = harness(shared), j = h.load('miniprogram/utils/training-store.js'), sync = h.load('miniprogram/utils/training-sync.js')
  const routine = j.saveRoutine({ title: 'mixed', exercises: [exercise('press', { setKinds: ['warmup', 'work', 'work'], repsMeaning: 'total' })] })
  const item = j.start(spec(routine.exercises)).session
  j.editRow(item.id, item.exercises[0].id, item.exercises[0].rows[1].id, 'done', true); j.finish(item.id)
  sync.setConsent(true); assert.equal((await sync.syncNow()).success, true)
  const fresh = harness(shared), restored = fresh.load('miniprogram/utils/training-store.js'), freshSync = fresh.load('miniprogram/utils/training-sync.js')
  freshSync.setConsent(true); assert.equal((await freshSync.syncNow()).success, true)
  assert.equal(restored.summary(restored.session(item.id)).work, 1)
  assert.deepEqual(clone(restored.read().routines[0].exercises[0].setKinds), ['warmup', 'work', 'work'])
  const server = h.load('cloudfunctions/syncTraining/index.js'), bad = clone(item); bad.id = 'bad-new-types'; bad.exercises[0].rows[0].kind = 'drop'
  assert.equal((await server.main({ action: 'save', type: 'sessions', baseRevision: null, item: bad })).code, 'INVALID_RECORD')
  const badRoutine = clone(routine); badRoutine.id = 'bad-types'; badRoutine.exercises[0].setKinds = ['work']
  assert.equal((await server.main({ action: 'save', type: 'routines', baseRevision: null, item: badRoutine })).code, 'INVALID_RECORD')
})

test('routine editor mirrors paired round types and reloads mixed kinds without modifying prior sessions', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const routine = j.saveRoutine({ title: 'pair', exercises: [exercise('press', { group: 'pair' }), exercise('pull', { group: 'pair' })] })
  const old = complete(j, j.start(spec(routine.exercises)).session), before = JSON.stringify(j.session(old.id))
  h.load('miniprogram/pkg-training/pages/routine/routine.js'); const definition = h.pages.get('miniprogram/pkg-training/pages/routine/routine.js')
  const page = { ...definition, data: clone(definition.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  page.onLoad({ id: routine.id })
  page.onSetKind({ currentTarget: { dataset: { index: 1, position: 0 } }, detail: { value: 1 } })
  assert.equal(page.data.errorText, '')
  assert.deepEqual(page.data.exercises.map(ex => ex.setKinds), [['warmup', 'work', 'work'], ['warmup', 'work', 'work']])
  const saved = j.saveRoutine({ id: routine.id, title: routine.title, exercises: page.data.exercises })
  page.onLoad({ id: saved.id }); assert.equal(page.data.exercises[1].mixedKinds, true)
  assert.equal(page.data.exercises[1].setRows[0].label, '热身组')
  page.onKind({ currentTarget: { dataset: { index: 1 } }, detail: { value: 0 } })
  assert.equal(page.data.exercises[0].mixedKinds, false); assert.equal(page.data.exercises[1].setKinds, undefined)
  assert.equal(JSON.stringify(j.session(old.id)), before)
})

test('kind correction failures retain rows and aggregates, and repeating the inherited legacy type is a no-op', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = complete(j, j.start(spec()).session), state = j.read()
  delete state.sessions[0].exercises[0].rows[0].kind; j.write(state)
  const ex = item.exercises[0], before = JSON.stringify(j.session(item.id))
  j.editRow(item.id, ex.id, ex.rows[0].id, 'kind', 'work'); assert.equal(JSON.stringify(j.session(item.id)), before)
  h.storage.safeSet = () => false
  assert.throws(() => j.editRow(item.id, ex.id, ex.rows[0].id, 'kind', 'warmup'), /保存失败/)
  assert.equal(JSON.stringify(j.session(item.id)), before); assert.equal(j.summary(j.session(item.id)).work, 1)
})

const pairedSpec = (extra = {}) => spec([exercise('press', { group: 'pair', betweenRestSeconds: 15, roundRestSeconds: 120, ...extra }), exercise('pull', { group: 'pair', betweenRestSeconds: 15, roundRestSeconds: 120, ...extra })])
test('superset transitions save row facts and exact between/round deadlines together, skip advances but never completes a round', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), flow = h.load('miniprogram/utils/training-flow.js'), item = j.start(pairedSpec()).session, [a, b] = item.exercises
  j.editRow(item.id, a.id, a.rows[0].id, 'weight', 25); j.editRow(item.id, a.id, a.rows[0].id, 'done', true)
  let saved = j.session(item.id), rest = j.readRest(item.id)
  assert.equal(rest.phase, 'between'); assert.equal(rest.totalSeconds, 15); assert.equal(saved.restState.active.id, rest.id)
  assert.equal(j.nextRow(saved).rowId, b.rows[0].id)
  j.setSkipped(item.id, b.id, b.rows[0].id, true)
  saved = j.session(item.id); rest = j.readRest(item.id)
  assert.equal(rest.phase, 'round'); assert.equal(rest.totalSeconds, 120)
  assert.equal(j.nextRow(saved).rowId, a.rows[1].id)
  assert.equal(j.summary(saved).done, 1); assert.equal(j.summary(saved).skipped, 1)
  assert.equal(flow.groups(saved)[0].complete, 0); assert.equal(flow.groups(saved)[0].settled, 1)
  const unchanged = JSON.stringify(saved); j.setSkipped(item.id, b.id, b.rows[0].id, true); assert.equal(JSON.stringify(j.session(item.id)), unchanged)
  j.setSkipped(item.id, b.id, b.rows[0].id, false)
  assert.equal(j.readRest(item.id), null); assert.equal(j.nextRow(j.session(item.id)).rowId, b.rows[0].id)
  assert.equal(j.session(item.id).exercises[0].rows[0].weight, 25)
})

test('skip-only rounds do not start rest, all-settled is not all-complete, and skip-only sessions cannot finish', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = j.start(pairedSpec({ sets: 1 })).session
  for (const ex of item.exercises) j.setSkipped(item.id, ex.id, ex.rows[0].id, true)
  const saved = j.session(item.id)
  assert.equal(j.nextRow(saved), null); assert.equal(j.readRest(item.id), null)
  assert.equal(j.summary(saved).done, 0); assert.equal(j.summary(saved).skipped, 2)
  assert.throws(() => j.finish(item.id), /至少记录/)
  j.setSkipped(item.id, saved.exercises[0].id, saved.exercises[0].rows[0].id, false)
  assert.equal(j.session(item.id).exercises[0].rows[0].done, false)
})

test('failed local writes roll back both completion and rest; stale timer events never clear a newer deadline', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = j.start(pairedSpec()).session, [a, b] = item.exercises
  const originalSet = h.storage.safeSet, before = JSON.stringify(j.session(item.id))
  h.storage.safeSet = () => false
  assert.throws(() => j.editRow(item.id, a.id, a.rows[0].id, 'done', true), /保存失败/)
  assert.equal(JSON.stringify(j.session(item.id)), before)
  h.storage.safeSet = originalSet
  j.editRow(item.id, a.id, a.rows[0].id, 'done', true); const first = j.readRest(item.id)
  j.editRow(item.id, b.id, b.rows[0].id, 'done', true); const second = j.readRest(item.id)
  j.setRest(item.id, first.id, { running: false })
  assert.equal(j.readRest(item.id).id, second.id)
  const at = j.session(item.id).updatedAt
  j.setRest(item.id, second.id, { running: true, deadline: second.deadline, totalSeconds: second.totalSeconds, remaining: 99 })
  assert.equal(j.session(item.id).updatedAt, at)
  j.editRow(item.id, a.id, a.rows[0].id, 'done', false); assert.equal(j.readRest(item.id), null)
})

test('a fresh module restores the existing deadline, expiration leaves a cleared marker and accounts remain separate', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = j.start(pairedSpec()).session, a = item.exercises[0]
  j.editRow(item.id, a.id, a.rows[0].id, 'done', true); const rest = j.readRest(item.id)
  const fresh = harness(); for (const [key, value] of h.values) fresh.values.set(key, clone(value))
  const restored = fresh.load('miniprogram/utils/training-store.js')
  assert.equal(restored.readRest(item.id).deadline, rest.deadline)
  assert.equal(restored.readRest(item.id, rest.deadline + 1), null)
  assert.equal(restored.session(item.id).restState.active, null)
  h.setOwner('user-b'); assert.equal(j.readRest(item.id), null)
  h.setOwner('user-a'); assert.equal(j.readRest(item.id).deadline, rest.deadline)
})

test('skipped values stay visible but never enter formal volume, records, prefills or day completion', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), insights = h.load('miniprogram/utils/training-insights.js')
  const item = j.start(spec([exercise('press', { repsMeaning: 'total' })])).session, ex = item.exercises[0]
  for (const [index, weight] of [[0, 20], [1, 100]]) { j.editRow(item.id, ex.id, ex.rows[index].id, 'weight', weight); j.editRow(item.id, ex.id, ex.rows[index].id, 'reps', 10) }
  j.editRow(item.id, ex.id, ex.rows[0].id, 'done', true); j.setSkipped(item.id, ex.id, ex.rows[1].id, true); j.finish(item.id)
  const saved = j.session(item.id)
  assert.equal(insights.loadStats(saved.exercises[0]).volume, 200)
  assert.equal(insights.exerciseRecords([saved], 'press')[0].weight, 20)
  assert.match(insights.workoutText(saved), /已跳过（填写值不计为完成）.*100kg/)
  const next = j.start(spec([exercise('press', { repsMeaning: 'total' })])).session
  assert.equal(next.exercises[0].rows[1].weight, null); assert.notEqual(next.exercises[0].rows[1].skipped, true)
  const planHarness = harness(), pj = planHarness.load('miniprogram/utils/training-store.js'), plans = planHarness.load('miniprogram/utils/training-plan.js')
  planHarness.storage.safeSet('CURRENT_USER_PLAN', stage3Plan())
  const day = pj.start(plans.fromPlan(0, 0)).session, main = day.exercises[0]
  pj.editRow(day.id, main.id, main.rows[0].id, 'done', true); pj.setSkipped(day.id, main.id, main.rows[1].id, true); pj.finish(day.id)
  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 0, sessionIndex: 0 })
})

test('routine rest settings are mirrored, snapshots are immutable and legacy groups keep zero transition and last-action round rest', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js')
  const routine = j.saveRoutine({ title: 'pair', exercises: pairedSpec().exercises }), item = j.start(plans.fromRoutine(routine.id)).session
  j.saveRoutine({ id: routine.id, title: routine.title, exercises: pairedSpec({ betweenRestSeconds: 30 }).exercises })
  assert.equal(j.session(item.id).exercises[0].betweenRestSeconds, 15)
  assert.throws(() => j.saveRoutine({ title: 'bad', exercises: [exercise('press', { group: 'pair', betweenRestSeconds: 10 }), exercise('pull', { group: 'pair' })] }), /相同/)
  assert.throws(() => j.saveRoutine({ title: 'bad', exercises: [exercise('press', { betweenRestSeconds: -1 })] }), /休息/)
  const legacy = harness(), lj = legacy.load('miniprogram/utils/training-store.js'), old = lj.start(spec([exercise('press', { group: 'old' }), exercise('pull', { group: 'old', restSeconds: 75 })])).session, [a, b] = old.exercises
  lj.editRow(old.id, a.id, a.rows[0].id, 'done', true); assert.equal(lj.readRest(old.id), null)
  lj.editRow(old.id, b.id, b.rows[0].id, 'done', true); assert.equal(lj.readRest(old.id).totalSeconds, 75)
})

test('cloud model restores skip and active rest together, and new validators reject contradictory states and invalid times', async () => {
  const shared = { records: new Map(), queue: Promise.resolve() }, h = harness(shared), j = h.load('miniprogram/utils/training-store.js'), sync = h.load('miniprogram/utils/training-sync.js')
  const item = j.start(pairedSpec()).session, [a, b] = item.exercises
  j.editRow(item.id, a.id, a.rows[0].id, 'done', true); j.setSkipped(item.id, b.id, b.rows[0].id, true)
  const rest = j.readRest(item.id); sync.setConsent(true); assert.equal((await sync.syncNow()).success, true)
  const fresh = harness(shared), fj = fresh.load('miniprogram/utils/training-store.js'), fsync = fresh.load('miniprogram/utils/training-sync.js')
  fsync.setConsent(true); assert.equal((await fsync.syncNow()).success, true)
  assert.equal(fj.summary(fj.session(item.id)).skipped, 1); assert.equal(fj.readRest(item.id).deadline, rest.deadline)
  const server = h.load('cloudfunctions/syncTraining/index.js'), bad = clone(j.session(item.id)); bad.id = 'bad-skip'; bad.exercises[0].rows[0].skipped = true
  assert.equal((await server.main({ action: 'save', type: 'sessions', baseRevision: null, item: bad })).code, 'INVALID_RECORD')
  const badRest = clone(j.session(item.id)); badRest.id = 'bad-rest'; badRest.restState.active.totalSeconds = 999
  assert.equal((await server.main({ action: 'save', type: 'sessions', baseRevision: null, item: badRest })).code, 'INVALID_RECORD')
})

test('a failed rest-stop write restores the persisted countdown and ticks never stamp or rewrite training facts', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = j.start(pairedSpec()).session, a = item.exercises[0]
  j.editRow(item.id, a.id, a.rows[0].id, 'done', true)
  const page = weightPage(h, j.session(item.id)), timer = { data: { visible: false },
    restore(saved) { this.deadline = saved.deadline; this.data.visible = true; this.saved = saved; page.onRest({ detail: { running: true, deadline: saved.deadline, totalSeconds: saved.totalSeconds, remaining: saved.remaining } }) },
    stop() { this.data.visible = false; page.onRest({ detail: { running: false, deadline: null, totalSeconds: this.saved.totalSeconds, remaining: 0 } }) } }
  page.selectComponent = () => timer; page.restoreRest()
  const before = JSON.stringify(j.session(item.id)), savedDeadline = timer.deadline
  page.onRest({ detail: { running: true, deadline: savedDeadline, totalSeconds: 15, remaining: 12 } })
  assert.equal(JSON.stringify(j.session(item.id)), before)
  h.storage.safeSet = () => false; timer.stop()
  assert.equal(timer.data.visible, true); assert.equal(timer.deadline, savedDeadline); assert.equal(page.data.resting, true)
  assert.equal(JSON.stringify(j.session(item.id)), before); assert.match(page.data.errorText, /保存失败/)
})

test('protocol gate keeps basic legacy records compatible but blocks advanced reads and destructive legacy overwrites', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), server = h.load('cloudfunctions/syncTraining/index.js')
  const legacy = { id: 'legacy-routine', title: 'old', updatedAt: 1, exercises: [exercise()] }
  const oldSave = await server.main({ action: 'save', type: 'routines', item: legacy, baseRevision: null })
  assert.equal(oldSave.success, true); assert.equal(oldSave.protocolVersion, 2)
  assert.equal((await server.main({ action: 'list' })).success, true)
  const current = j.start(spec()).session, payload = clone(current); delete payload.revision; delete payload.pending
  assert.equal((await server.main({ action: 'save', type: 'sessions', item: payload, baseRevision: null })).code, 'CLIENT_UPDATE_REQUIRED')
  assert.equal((await server.main({ action: 'save', protocolVersion: 2, type: 'sessions', item: payload, baseRevision: null })).success, true)
  const blockedList = await server.main({ action: 'list' }); assert.equal(blockedList.code, 'CLIENT_UPDATE_REQUIRED'); assert.equal(blockedList.items, undefined)
  const downgrade = clone(payload); delete downgrade.restState; downgrade.exercises.forEach(ex => ex.rows.forEach(row => { delete row.kind; delete row.skipped }))
  downgrade.updatedAt++
  assert.equal((await server.main({ action: 'save', type: 'sessions', item: downgrade, baseRevision: 1 })).code, 'CLIENT_UPDATE_REQUIRED')
  const latest = (await server.main({ action: 'list', protocolVersion: 2 })).items.find(row => row.item.id === payload.id)
  assert.equal(latest.revision, 1); assert.ok(latest.item.restState)
})

test('new client refuses an unversioned server response before merging or uploading any local training data', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), sync = h.load('miniprogram/utils/training-sync.js'), item = j.start(spec()).session
  sync.setConsent(true); const before = JSON.stringify(j.read()), calls = []
  h.wx.cloud.callFunction = async ({ data }) => { calls.push(data); return { result: { success: true, items: [], hasMore: false } } }
  const result = await sync.syncNow()
  assert.equal(result.reason, 'TRAINING_PROTOCOL_REQUIRED'); assert.equal(JSON.stringify(j.read()), before)
  assert.equal(calls.length, 1); assert.equal(calls[0].action, 'list'); assert.equal(calls[0].protocolVersion, 2)
  assert.equal(j.session(item.id).pending, true)
})

function reverseKeys(value) {
  if (Array.isArray(value)) return value.map(reverseKeys)
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).reverse().map(key => [key, reverseKeys(value[key])]))
  return value
}
test('database object-key reordering after a lost reply is equivalent data and never creates a false client conflict', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), sync = h.load('miniprogram/utils/training-sync.js'), item = j.start(pairedSpec()).session
  const original = h.wx.cloud.callFunction
  h.wx.cloud.callFunction = async args => { const r = await original(args); return args.data.action === 'list' ? reverseKeys(r) : r }
  sync.setConsent(true); h.loseReply(); assert.equal((await sync.syncNow()).success, false)
  assert.equal(j.session(item.id).pending, true); assert.equal([...h.records.values()][0].revision, 1)
  assert.equal((await sync.syncNow()).success, true)
  assert.equal(Object.keys(j.read().conflicts).length, 0); assert.equal(j.session(item.id).revision, 1)
  assert.equal([...h.records.values()][0].revision, 1)
})

test('server retry is semantic across key order and historic noncanonical hashes without allowing changed payloads', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), api = h.load('cloudfunctions/syncTraining/index.js'), source = j.start(spec()).session
  const { pending, revision, ...item } = source
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', baseRevision: null, item })).revision, 1)
  const stored = [...h.records.values()][0]; stored.payloadHash = 'historic-order-sensitive-hash'
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', baseRevision: null, item: reverseKeys(item) })).revision, 1)
  const changed = reverseKeys(item); changed.title = '实际内容不同'
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', baseRevision: null, item: changed })).code, 'RECORD_CONFLICT')
})

test('weekly scheduling supports multiple routines per day, month boundaries and preservation while editing a routine', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), calendar = h.load('miniprogram/utils/training-schedule.js')
  const a = j.saveRoutine({ title: '推', exercises: [exercise()] }), b = j.saveRoutine({ title: '拉', exercises: [exercise('pull')] })
  calendar.configure('weekly', [{ id: a.id, enabled: true, weekdays: [1, 7] }, { id: b.id, enabled: true, weekdays: [7] }])
  const now = new Date(2026, 10, 1, 14).getTime(), result = calendar.read(j.read().routines, [], now)
  assert.equal(result.week[0].key, '2026-10-26'); assert.equal(result.week[6].key, '2026-11-01')
  assert.equal(result.week[6].items.length, 2); assert.equal(result.next.id, a.id)
  j.saveRoutine({ id: a.id, title: '推 · 修改', exercises: [exercise()] })
  assert.deepEqual(clone(j.read().routines[0].schedule.weekdays), [1, 7])
  const before = JSON.stringify(j.read()); h.storage.safeSet = () => false
  assert.throws(() => calendar.configure('rotation', [{ id: a.id, enabled: true, weekdays: [] }, { id: b.id, enabled: true, weekdays: [] }]), /保存失败/)
  assert.equal(JSON.stringify(j.read()), before)
})

test('rotation advances only on a complete matching routine after configuration, preserving partial facts and account isolation', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), calendar = h.load('miniprogram/utils/training-schedule.js')
  const a = j.saveRoutine({ title: '推', exercises: [exercise()] }), b = j.saveRoutine({ title: '拉', exercises: [exercise('pull')] })
  calendar.configure('rotation', [{ id: a.id, enabled: true, weekdays: [] }, { id: b.id, enabled: true, weekdays: [] }])
  const routines = j.read().routines, at = routines[0].schedule.configuredAt
  const history = [{ id: 'partial', status: 'finished', source: { type: 'routine', id: a.id }, startedAt: at + 1, finishedAt: at + 2,
    exercises: [{ kind: 'work', rows: [{ done: true }, { done: false, skipped: true }] }] }]
  assert.equal(calendar.read(routines, history, at + 10).next.id, a.id)
  history[0].exercises[0].rows[1] = { done: true }
  assert.equal(calendar.read(routines, history, at + 10).next.id, b.id)
  history[0].startedAt = at - 1; assert.equal(calendar.read(routines, history, at + 10).next.id, a.id)
  h.setOwner('user-b'); assert.equal(calendar.read(j.read().routines, j.read().sessions).next, null)
  h.setOwner('user-a'); assert.equal(calendar.read(j.read().routines, j.read().sessions).next.id, a.id)
})

test('invalid schedule drafts never partially overwrite a schedule', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), calendar = h.load('miniprogram/utils/training-schedule.js')
  const a = j.saveRoutine({ title: '推', exercises: [exercise()] }), before = JSON.stringify(j.read())
  for (const entries of [[], [{ id: a.id, enabled: true, weekdays: [8] }], [{ id: a.id, enabled: true, weekdays: [1, 1] }], [{ id: a.id, enabled: true, weekdays: [] }]]) assert.throws(() => calendar.configure('weekly', entries))
  assert.equal(JSON.stringify(j.read()), before)
})

test('all eighteen programme packs are editable, idempotent, load-free and atomically preserved on storage failure', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), programmes = h.load('miniprogram/utils/training-programmes.js')
  assert.equal(programmes.list().length, 18)
  for (const p of programmes.list()) { programmes.install(p.id); programmes.install(p.id) }
  assert.equal(j.read().routines.length, 47); assert.equal(programmes.list().every(p => p.installed), true)
  const routine = j.read().routines.find(r => r.programmeId === 'five-by-five')
  const purchased = h.load('miniprogram/utils/purchased-media.js')
  assert.equal(routine.exercises[0].kind, 'work')
  assert.match(routine.exercises[0].mediaId, /^ax_/)
  assert.equal(purchased.known(purchased.animation(routine.exercises[0].mediaId)), true)
  assert.equal(routine.exercises[0].sets, 5)
  const desk = j.read().routines.find(r => r.programmeId === 'desk-reset')
  assert.equal(desk.exercises[0].kind, 'warmup')
  const gvt = j.read().routines.find(r => r.programmeId === 'ten-sets-of-ten')
  assert.equal(gvt.exercises.find(ex => ex.kind === 'work').sets, 10)
  assert.ok(j.read().routines.some(r => r.programmeId === 'bands') && j.read().routines.some(r => r.programmeId === 'home-bw'))
  const active = j.start({ title: routine.title, source: { type: 'routine', id: routine.id }, exercises: routine.exercises }).session
  assert.equal(active.exercises.every(ex => ex.rows.every(row => row.weight === null && !row.done)), true)
  const f = harness(), fj = f.load('miniprogram/utils/training-store.js'), packs = f.load('miniprogram/utils/training-programmes.js')
  f.storage.safeSet = () => false; assert.throws(() => packs.install('ppl'), /保存失败/); assert.equal(fj.read().routines.length, 0)
})

test('scheduled routines restore on independent clients and editing metadata does not strip schedule or programme identity', async () => {
  const shared = { records: new Map(), queue: Promise.resolve() }, h = harness(shared), j = h.load('miniprogram/utils/training-store.js'), calendar = h.load('miniprogram/utils/training-schedule.js'), sync = h.load('miniprogram/utils/training-sync.js')
  const a = j.saveRoutine({ title: '推', programmeId: 'ppl', programmeDay: 0, exercises: [exercise()] })
  calendar.configure('weekly', [{ id: a.id, enabled: true, weekdays: [2, 4] }]); sync.setConsent(true); assert.equal((await sync.syncNow()).success, true)
  const fresh = harness(shared), fj = fresh.load('miniprogram/utils/training-store.js'), fsync = fresh.load('miniprogram/utils/training-sync.js')
  fsync.setConsent(true); assert.equal((await fsync.syncNow()).success, true)
  assert.deepEqual(clone(fj.read().routines[0].schedule.weekdays), [2, 4])
  fj.saveRoutine({ id: a.id, title: '修改', exercises: [exercise()] })
  assert.equal(fj.read().routines[0].programmeId, 'ppl'); assert.equal(fj.read().routines[0].schedule.mode, 'weekly')
})

test('analytics counts only corrected finished facts, separates conventions and renders an empty future in the heatmap', () => {
  const h = harness(), analytics = h.load('miniprogram/utils/training-analytics.js'), now = new Date(2026, 10, 1, 12).getTime()
  const ex = { exerciseId: 'chest_press_machine', name: '推胸', equipment: 'pin_loaded_machine', weightMeaning: 'external', repsMeaning: 'total', kind: 'work', rows: [
    { kind: 'work', done: true, weight: 20, reps: 10, seconds: null }, { kind: 'warmup', done: true, weight: 100, reps: 10 }, { kind: 'work', done: true, skipped: true, weight: 200, reps: 10 }] }
  const sessions = [{ id: 'a', status: 'finished', startedAt: now - 1000, finishedAt: now, exercises: [ex] },
    { id: 'b', status: 'finished', startedAt: now - 2000, finishedAt: now, exercises: [{ ...ex, equipment: 'dumbbell', weightMeaning: 'per_dumbbell' }] },
    { id: 'active', status: 'active', startedAt: now - 3000, exercises: [ex] }, { id: 'future', status: 'finished', startedAt: now + 86400000, exercises: [ex] }]
  const overview = analytics.overview(sessions, now)
  assert.equal(overview.weeklySessions, 2); assert.equal(overview.weeklyDays, 1); assert.equal(overview.weeklySets, 2)
  assert.equal(overview.choices.length, 2); assert.equal(overview.muscleGroups.find(g => g.id === 'chest').count, 2)
  assert.equal(overview.heatmap.flatMap(w => w.days).filter(d => d.count === 2).length, 1)
  assert.deepEqual(clone(analytics.trend(sessions, analytics.scope(ex), 'weight', now).points.map(p => p.value)), [20])
  const volume = analytics.trend(sessions, analytics.scope(ex), 'volume', now); assert.equal(volume.points[0].value, 200)
  ex.rows[0].weight = 15; assert.equal(analytics.trend(sessions, analytics.scope(ex), 'weight', now).records[0].weight, 15)
})

test('assistance trends use minimum assistance, missing values never become zero and bodyweight-only reps remain visible', () => {
  const h = harness(), analytics = h.load('miniprogram/utils/training-analytics.js'), now = Date.now()
  const ex = { exerciseId: 'assisted_pull_up', name: '助力引体', equipment: 'assisted_machine', weightMeaning: 'assistance', repsMeaning: 'total', kind: 'work', rows: [
    { done: true, weight: 40, reps: 8 }, { done: true, weight: 30, reps: 8 }] }
  const history = [{ id: 'a', title: '拉日', status: 'finished', startedAt: now - 1, finishedAt: now, exercises: [ex] }]
  assert.equal(analytics.trend(history, analytics.scope(ex), 'weight').points[0].value, 30)
  assert.equal(analytics.trend(history, analytics.scope(ex), 'volume').points.length, 0)
  ex.rows.forEach(r => { r.weight = null }); assert.equal(analytics.trend(history, analytics.scope(ex), 'weight').points.length, 0)
  assert.equal(analytics.trend(history, analytics.scope(ex), 'reps').points[0].value, 8)
})

test('quick extra sets mirror superset rounds, copy only input values, keep rest deadline and roll back failures', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = j.start(pairedSpec()).session, [a, b] = item.exercises
  const last = a.rows.at(-1); j.editRow(item.id, a.id, last.id, 'weight', 25); j.editRow(item.id, a.id, last.id, 'reps', 10); j.editRow(item.id, a.id, last.id, 'rir', 2)
  j.editRow(item.id, a.id, a.rows[0].id, 'done', true); const deadline = j.readRest(item.id).deadline
  const result = j.appendSet(item.id, a.id); assert.equal(result.exercises[0].rows.length, a.rows.length + 1); assert.equal(result.exercises[1].rows.length, b.rows.length + 1)
  const added = result.exercises[0].rows.at(-1); assert.equal(added.weight, 25); assert.equal(added.reps, 10); assert.equal(added.done, false); assert.equal(added.rir, null)
  assert.equal(j.readRest(item.id).deadline, deadline)
  const before = JSON.stringify(j.session(item.id)); h.storage.safeSet = () => false; assert.throws(() => j.appendSet(item.id, a.id), /保存失败/); assert.equal(JSON.stringify(j.session(item.id)), before)
})

test('keeping the screen awake is opt-in, released on hide and unload, and rejects account or session changes', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), item = j.start(spec()).session, page = weightPage(h, item), calls = []
  h.wx.setKeepScreenOn = args => { calls.push(args.keepScreenOn) }
  page.onKeepAwake({ detail: { value: true } }); assert.equal(page.data.keepAwake, true); assert.equal(calls.at(-1), true)
  page.onHide(); assert.equal(calls.at(-1), false); page.onUnload(); assert.equal(calls.at(-1), false)
  h.setOwner('user-b'); page.fail(Error('账号已切换')); assert.equal(page.data.keepAwake, false); assert.equal(calls.at(-1), false)
})

test('mixed schedule revisions are explicitly marked and unknown formats remain untouched', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), calendar = h.load('miniprogram/utils/training-schedule.js')
  const a = j.saveRoutine({ title: '推', exercises: [exercise()] }), b = j.saveRoutine({ title: '拉', exercises: [exercise('pull')] })
  calendar.configure('rotation', [{ id: a.id, enabled: true, weekdays: [] }, { id: b.id, enabled: true, weekdays: [] }])
  const routines = clone(j.read().routines); routines[0].schedule.configuredAt--
  assert.equal(calendar.read(routines, []).incomplete, true)
  routines[0].schedule.schemaVersion = 99; const before = JSON.stringify(routines)
  assert.throws(() => calendar.read(routines, []), /已保留/); assert.equal(JSON.stringify(routines), before)
})

function mountWorkout(h) {
  h.wx.showToast = () => {}
  h.wx.showModal = opts => { h.modalCalls = (h.modalCalls || 0) + 1; if (opts.success) opts.success({ confirm: true }) }
  h.load('miniprogram/pkg-training/pages/workout/workout.js')
  const definition = h.pages.get('miniprogram/pkg-training/pages/workout/workout.js')
  const timer = { data: { visible: false }, calls: [], restore(saved) { this.deadline = saved.deadline; this.data.visible = true; this.calls.push(saved) }, stop() { this.data.visible = false; this.calls.push('stop') } }
  const page = { ...definition, data: clone(definition.data), selectComponent() { return timer }, setData(patch) {
    for (const [key, value] of Object.entries(clone(patch))) {
      const parts = key.split('.'); let target = this.data
      for (const part of parts.slice(0, -1)) target = target[part]
      target[parts.at(-1)] = value
    }
  } }
  return { page, timer }
}

test('readiness acknowledgement is per-account, auto-starts normal sessions, and still pauses for recovery, discomfort, adjustments or reload', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), readiness = h.load('miniprogram/utils/training-readiness.js')
  const routine = j.saveRoutine({ title: '上肢', exercises: [exercise()] })
  const first = mountWorkout(h).page
  first.onLoad({ routine: routine.id })
  assert.equal(first.data.workout, null); assert.equal(first.data.prepared, false)
  first.onPrepared({ detail: { value: ['ready'] } }); first.onStart()
  assert.equal(readiness.isAcknowledged(), true)
  const firstSession = j.active()
  j.editRow(firstSession.id, firstSession.exercises[0].id, firstSession.exercises[0].rows[0].id, 'done', true)
  j.finish(firstSession.id); j.recovery(firstSession.id, 'good')

  h.setOwner('user-b')
  assert.equal(readiness.isAcknowledged(), false)
  const other = mountWorkout(h).page, otherRoutine = j.saveRoutine({ title: 'B课表', exercises: [exercise()] })
  other.onLoad({ routine: otherRoutine.id })
  assert.equal(other.data.workout, null); assert.equal(other.data.readinessAcknowledged, false)

  h.setOwner('user-a')
  const second = mountWorkout(h).page
  second.onLoad({ routine: routine.id })
  assert.ok(second.data.workout); assert.equal(second.data.workout.status, 'active')
  const secondSession = j.active()
  j.editRow(secondSession.id, secondSession.exercises[0].id, secondSession.exercises[0].rows[0].id, 'done', true)
  j.finish(secondSession.id)

  // Missing recovery pauses on prep page even when acknowledged.
  const needsRecovery = mountWorkout(h).page
  needsRecovery.onLoad({ routine: routine.id })
  assert.equal(needsRecovery.data.workout, null)

  // Unresolved discomfort blocks start even when acknowledged.
  j.feedback(secondSession.id, 'discomfort'); j.recovery(secondSession.id, 'poor')
  const blocked = mountWorkout(h).page
  blocked.onLoad({ routine: routine.id })
  assert.equal(blocked.data.workout, null)
  blocked.onStart()
  assert.match(blocked.data.errorText, /不适/)
  assert.equal(j.active(), null)
})

test('resting never blocks logging the next set, updates deadline, and clears stale countdown on 0-second rest', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const routine = j.saveRoutine({ title: '混合休息', exercises: [exercise('press', { sets: 2, restSeconds: 90 }), exercise('abs', { sets: 1, restSeconds: 0 })] })
  const item = j.start(spec(routine.exercises)).session, [a, b] = item.exercises
  const { page, timer } = mountWorkout(h)
  page._owner = 'user-a'; page._id = item.id; page.refresh(); page.restoreRest()

  page.onToggle({ currentTarget: { dataset: { entry: a.id, row: a.rows[0].id } } })
  page.setData({ resting: true, restRemaining: 90 })
  const firstDeadline = timer.deadline
  assert.ok(firstDeadline > Date.now())

  // Directly complete next set while resting: should succeed and issue a fresh rest deadline.
  page.onToggle({ currentTarget: { dataset: { entry: a.id, row: a.rows[1].id } } })
  assert.equal(j.session(item.id).exercises[0].rows[1].done, true)
  assert.ok(timer.deadline >= firstDeadline)

  // Directly complete a 0-second rest exercise while resting: should succeed and stop the timer.
  page.setData({ resting: true, restRemaining: 80 })
  page.onToggle({ currentTarget: { dataset: { entry: b.id, row: b.rows[0].id } } })
  assert.equal(j.session(item.id).exercises[1].rows[0].done, true)
  assert.equal(j.readRest(item.id), null)
  assert.equal(timer.data.visible, false)
})

test('onCopyPrev copies previous set values without marking done or copying RIR and updates canCopyPrev', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const item = j.start(spec([exercise('press', { sets: 3 })])).session, ex = item.exercises[0]
  j.editRow(item.id, ex.id, ex.rows[0].id, 'weight', 40)
  j.editRow(item.id, ex.id, ex.rows[0].id, 'reps', 10)
  j.editRow(item.id, ex.id, ex.rows[0].id, 'rir', 2)
  j.editRow(item.id, ex.id, ex.rows[0].id, 'done', true)

  const { page } = mountWorkout(h)
  page._owner = 'user-a'; page._id = item.id; page.refresh()
  assert.equal(page.data.workout.exercises[0].rows[1].canCopyPrev, true)
  assert.match(page.data.workout.exercises[0].rows[1].copyHint, /40kg × 10次/)

  page.onCopyPrev({ currentTarget: { dataset: { entry: ex.id, row: ex.rows[1].id } } })
  const updated = j.session(item.id).exercises[0].rows[1]
  assert.equal(updated.weight, 40); assert.equal(updated.reps, 10)
  assert.equal(updated.done, false); assert.equal(updated.rir, null)
  assert.equal(page.data.workout.exercises[0].rows[1].canCopyPrev, false)
})

test('onFinish skips modal when all sets are handled and keeps modal confirmation when sets remain', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const item1 = j.start(spec([exercise('press', { sets: 2 })])).session, ex1 = item1.exercises[0]
  j.editRow(item1.id, ex1.id, ex1.rows[0].id, 'done', true)
  const p1 = mountWorkout(h).page
  p1._owner = 'user-a'; p1._id = item1.id; p1.refresh()
  p1.onFinish()
  assert.equal(h.modalCalls, 1)
  assert.equal(j.session(item1.id).status, 'finished')

  const item2 = j.start(spec([exercise('press', { sets: 2 })])).session, ex2 = item2.exercises[0]
  j.editRow(item2.id, ex2.id, ex2.rows[0].id, 'done', true)
  j.setSkipped(item2.id, ex2.id, ex2.rows[1].id, true)
  const p2 = mountWorkout(h).page
  p2._owner = 'user-a'; p2._id = item2.id; p2.refresh()
  p2.onFinish()
  assert.equal(h.modalCalls, 1)
  assert.equal(j.session(item2.id).status, 'finished')
})

test('follow remembers readiness per account, keeps safety checks, and allows logging during rest', () => {
  const h = harness(), readiness = h.load('miniprogram/utils/training-readiness.js')
  h.wx.showToast = () => {}
  h.wx.getStorageSync = key => h.storage.safeGet(key, '')
  h.wx.setStorageSync = (key, value) => h.storage.safeSet(key, value)
  h.load('miniprogram/pkg-learn/pages/follow/follow.js')
  const def = h.pages.get('miniprogram/pkg-learn/pages/follow/follow.js')
  const timer = { start() {}, stop() {} }
  const mountFollow = () => ({ ...def, data: clone(def.data), selectComponent() { return timer }, setData(patch) { Object.assign(this.data, clone(patch)) } })

  const p1 = mountFollow()
  p1.onLoad({})
  assert.equal(p1.data.trainingStarted, false)
  p1.onReadiness({ detail: { value: ['ready'] } }); p1.onStartTraining()
  assert.equal(p1.data.trainingStarted, true); assert.equal(readiness.isAcknowledged(), true)

  // Reopen as same user: automatically ready and started.
  const p2 = mountFollow()
  p2.onLoad({})
  assert.equal(p2.data.trainingStarted, true)

  // Resting does not block toggling the next set or switching lessons/days.
  p2.setData({ resting: true, restRemaining: 60 })
  const firstLesson = p2.data.activeLesson
  p2.onCompleteSet({ currentTarget: { dataset: { lessonId: firstLesson.id } } })
  assert.equal(p2.data.activeLesson.completedSets, 1)
  p2.onDay({ currentTarget: { dataset: { id: 'pull' } } })
  assert.equal(p2.data.activeDay, 'pull')

  // Safety restriction still prevents auto-start and logging even when acknowledged.
  h.storage.safeSet('USER_PROFILE', { medicalRestriction: true })
  const p3 = mountFollow()
  p3.onLoad({})
  assert.equal(p3.data.trainingStarted, false)
  p3.onReadiness({ detail: { value: ['ready'] } }); p3.onStartTraining()
  assert.equal(p3.data.trainingStarted, false)
  assert.match(p3.data.readinessError, /限制/)
})

test('focus mode defaults on, writes weight and reps via sliders/steppers without marking done, and switches exercises/rows', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const item = j.start(spec([exercise('press', { sets: 2, targetReps: '8-12' }), exercise('row', { sets: 2 })])).session
  const [ex1, ex2] = item.exercises
  const { page } = mountWorkout(h)
  page._owner = 'user-a'; page._id = item.id; page.refresh()

  assert.equal(page.data.focusMode, true)
  assert.equal(page.data.focusState.entryId, ex1.id)
  assert.equal(page.data.focusState.rowId, ex1.rows[0].id)

  page.onFocusWeightStep({ currentTarget: { dataset: { direction: 1 } } })
  assert.equal(j.session(item.id).exercises[0].rows[0].weight, 2.5)
  assert.equal(j.session(item.id).exercises[0].rows[0].done, false)

  page.onFocusRepsStep({ currentTarget: { dataset: { direction: 1 } } })
  assert.equal(j.session(item.id).exercises[0].rows[0].reps, 8)
  assert.equal(j.session(item.id).exercises[0].rows[0].done, false)

  page.onFocusQuickWeight({ currentTarget: { dataset: { weight: 30 } } })
  page.onFocusWeightSlider({ detail: { value: 32.5 } })
  page.onFocusRepsSlider({ detail: { value: 10 } })
  const updatedRow = j.session(item.id).exercises[0].rows[0]
  assert.equal(updatedRow.weight, 32.5); assert.equal(updatedRow.reps, 10); assert.equal(updatedRow.done, false)

  page.onFocusExercise({ currentTarget: { dataset: { entry: ex2.id } } })
  assert.equal(page.data.focusState.entryId, ex2.id)
  page.onFocusRow({ currentTarget: { dataset: { row: ex2.rows[1].id } } })
  assert.equal(page.data.focusState.rowId, ex2.rows[1].id)
  page.onFocusModeToggle()
  assert.equal(page.data.focusMode, false)
})

test('onFocusCopyAndComplete copies previous set, completes, advances focus, preserves RIR, and clears on owner change', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const item = j.start(spec([exercise('press', { sets: 3 })])).session, ex = item.exercises[0]
  j.editRow(item.id, ex.id, ex.rows[0].id, 'weight', 40)
  j.editRow(item.id, ex.id, ex.rows[0].id, 'reps', 10)
  j.editRow(item.id, ex.id, ex.rows[0].id, 'rir', 2)

  const { page } = mountWorkout(h)
  page._owner = 'user-a'; page._id = item.id; page.refresh()
  page.onFocusComplete()
  assert.equal(j.session(item.id).exercises[0].rows[0].done, true)
  assert.equal(page.data.focusState.rowId, ex.rows[1].id)
  assert.equal(page.data.focusState.canCopyAndComplete, true)
  assert.match(page.data.focusState.copyCompleteLabel, /40kg × 10次/)

  page.onFocusCopyAndComplete()
  const second = j.session(item.id).exercises[0].rows[1]
  assert.equal(second.weight, 40); assert.equal(second.reps, 10); assert.equal(second.done, true); assert.equal(second.rir, null)
  assert.equal(page.data.focusState.rowId, ex.rows[2].id)

  h.setOwner('user-b'); page.onShow()
  assert.equal(page.data.focusState, null); assert.equal(page.data.focusEntryId, '')
})

test('custom capsule slider snaps ratios cleanly with haptics, respects per-exercise researched limits without runaway ratcheting, supports timed exercises & all-settled state', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const timedSpec = spec([
    exercise('seated_row_machine', { sets: 1 }),
    exercise('dumbbell_reverse_fly', { sets: 1, weightMeaning: 'per_dumbbell', targetReps: '5' }),
    exercise('leg_press_machine', { sets: 1 }),
    exercise('barbell_bench_press', { sets: 1 }),
    exercise('child_pose_lat_stretch', { sets: 1, kind: 'cooldown', targetReps: '30 秒', weightMeaning: 'bodyweight_added' })
  ])
  const item = j.start(timedSpec).session
  let vibrated = 0
  h.wx.vibrateShort = () => { vibrated += 1 }
  const { page, timer } = mountWorkout(h)
  let timerStopped = 0
  timer.stop = () => { timerStopped += 1 }
  page._owner = 'user-a'; page._id = item.id; page.refresh()

  assert.equal(page.data.focusState.nextExercise.id, item.exercises[1].id)
  assert.equal(page.data.focusState.sliderMaxWeight, 60)
  assert.equal(page.data.focusState.maxWeightCeiling, 135)
  assert.equal(page.data.focusState.sliderMaxReps, 15)
  assert.equal(page.data.focusState.maxRepsCeiling, 30)
  assert.equal(page.data.focusState.isTimed, false)
  assert.equal(page.data.focusState.allSettled, false)
  page.applyCapsuleRatio('weight', 0.5, false)
  page.applyCapsuleRatio('weight', 1.0, true)
  page.applyCapsuleRatio('reps', 1.0, true)
  const firstRow = j.session(item.id).exercises[0].rows[0]
  assert.equal(firstRow.weight, 60)
  assert.equal(firstRow.reps, 15)
  assert.equal(firstRow.done, false)
  assert.equal(page.data.focusState.sliderMaxWeight, 60)
  assert.equal(page.data.focusState.sliderMaxReps, 15)
  assert.ok(vibrated >= 1)

  page.setWeightRange(item.exercises[0].id, 200)
  assert.equal(page.data.focusState.sliderMaxWeight, 135)
  page.applyCapsuleRatio('weight', 1.0, true)
  assert.equal(j.session(item.id).exercises[0].rows[0].weight, 135)
  page.onFocusWeightStep({ currentTarget: { dataset: { direction: 1 } } })
  assert.equal(j.session(item.id).exercises[0].rows[0].weight, 135)

  page.onFocusComplete()
  assert.equal(page.data.focusState.entryId, item.exercises[1].id)
  assert.equal(page.data.focusState.sliderMaxWeight, 15)
  assert.equal(page.data.focusState.maxWeightCeiling, 35)
  assert.equal(page.data.focusState.sliderMaxReps, 10)
  assert.deepEqual(page.data.focusState.quickWeights, [2.5, 5, 10, 15])
  page.onFocusComplete()

  assert.equal(page.data.focusState.entryId, item.exercises[2].id)
  assert.equal(page.data.focusState.sliderMaxWeight, 120)
  assert.equal(page.data.focusState.maxWeightCeiling, 430)
  page.onFocusComplete()

  assert.equal(page.data.focusState.entryId, item.exercises[3].id)
  assert.equal(page.data.focusState.sliderMaxWeight, 100)
  assert.equal(page.data.focusState.maxWeightCeiling, 355)
  page.onFocusComplete()

  assert.equal(page.data.focusState.entryId, item.exercises[4].id)
  assert.equal(page.data.focusState.isTimed, true)
  assert.equal(page.data.focusState.hideWeightByDefault, true)
  assert.equal(page.data.focusState.sliderMaxSeconds, 45)
  assert.equal(page.data.focusState.nextExercise, null)
  page.applyCapsuleRatio('seconds', 0.67, true)
  const fifthRow = j.session(item.id).exercises[4].rows[0]
  assert.equal(fifthRow.seconds, 30)
  assert.equal(fifthRow.done, false)

  page.onFocusComplete()
  assert.equal(page.data.focusState.allSettled, true)

  page.onSkipRest()
  assert.equal(timerStopped, 1)
})

test('profile sync preserves real cloud error reasons on syncNow and verifyBackup failures', async () => {
  const h = harness()
  const p = h.load('miniprogram/utils/profile-sync.js')
  const plan = { weeklySchedule: [{ week: 1, sessions: [{}, {}, {}] }, { week: 2, sessions: [{}, {}, {}] }, { week: 3, sessions: [{}, {}, {}] }, { week: 4, sessions: [{}, {}, {}] }] }
  const profile = { height: 175, weight: 70, fitness_level: 'beginner', primary_goal: 'general_fitness', duration_minutes: 45, days_per_week: 3, posture_issues: [] }
  p.bindAccount('user-a')
  p.saveLocal(profile, plan)
  h.wx.cloud = {
    callFunction: async () => { const err = new Error('PROFILE_TIMEOUT'); err.errCode = -501000; throw err }
  }
  const syncRes = await p.syncNow()
  assert.equal(syncRes.success, false)
  assert.equal(syncRes.offline, true)
  assert.equal(syncRes.reason, '-501000')

  const verifyRes = await p.verifyBackup()
  assert.equal(verifyRes.success, false)
  assert.equal(verifyRes.reason, '-501000')
})

test('body weight store isolates accounts, deduplicates daily logs, and computes weekly delta and chart points', () => {
  const h = harness(), bw = h.load('miniprogram/utils/body-weight.js')
  const t0 = new Date(2026, 10, 1, 9).getTime()
  const t7 = new Date(2026, 10, 8, 9).getTime()
  assert.throws(() => bw.log(10, t0))
  assert.throws(() => bw.setGoal('invalid', 70))
  bw.setGoal('cut', 68.5)
  bw.log(72.4, t0)
  bw.log(72.0, t0 + 3600000)
  bw.log(70.8, t7)
  const sum = bw.summary(t7)
  assert.equal(sum.count, 2)
  assert.equal(sum.goal, 'cut')
  assert.equal(sum.targetKg, 68.5)
  assert.equal(sum.latest.kg, 70.8)
  assert.equal(sum.weeklyDelta, -1.2)
  assert.equal(sum.points.length, 2)
  h.setOwner('other-user')
  assert.equal(bw.read().entries.length, 0)
})

test('analytics e1rm excludes assistance and computes muscleStatus recovering and untrained windows', () => {
  const h = harness(), analytics = h.load('miniprogram/utils/training-analytics.js')
  const now = new Date(2026, 10, 10, 12).getTime()
  const chestEx = { exerciseId: 'chest_press_machine', name: '坐姿推胸机', equipment: 'pin_loaded_machine', weightMeaning: 'external', repsMeaning: 'total', kind: 'work', rows: [
    { kind: 'work', done: true, weight: 60, reps: 10, seconds: null }
  ] }
  const assistEx = { exerciseId: 'lat_pulldown_machine', name: '助力高位下拉', equipment: 'assisted_machine', weightMeaning: 'assistance', repsMeaning: 'total', kind: 'work', rows: [
    { kind: 'work', done: true, weight: 30, reps: 10, seconds: null }
  ] }
  const oldRowEx = { exerciseId: 'leg_curl_machine', name: '俯卧腿弯举机', equipment: 'pin_loaded_machine', weightMeaning: 'external', repsMeaning: 'total', kind: 'work', rows: [
    { kind: 'work', done: true, weight: 40, reps: 10, seconds: null }
  ] }
  const sessions = [
    { id: 's1', status: 'finished', startedAt: now - 10 * 3600000, finishedAt: now - 9 * 3600000, exercises: [chestEx, assistEx] },
    { id: 's2', status: 'finished', startedAt: now - 10 * 86400000, finishedAt: now - 10 * 86400000 + 1800000, exercises: [oldRowEx] }
  ]
  const chestTrend = analytics.trend(sessions, analytics.scope(chestEx), 'e1rm', now)
  assert.equal(chestTrend.points.length, 1)
  assert.equal(chestTrend.points[0].value, 80)
  const assistTrend = analytics.trend(sessions, analytics.scope(assistEx), 'e1rm', now)
  assert.equal(assistTrend.points.length, 0)
  const ov = analytics.overview(sessions, now)
  assert.equal(ov.muscleStatus.recovering.some(m => m.id === 'chest'), true)
  assert.equal(ov.muscleStatus.untrained.some(m => m.id === 'hamstrings'), true)
})

test('workout swaps active exercise without touching routine and detects live volume and PRs', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const routine = j.saveRoutine({ title: '推日', exercises: [
    exercise('chest_press_machine', { name: '坐姿推胸机', equipment: 'pin_loaded_machine', weightMeaning: 'external', repsMeaning: 'total', sets: 2, targetReps: '10' })
  ] })
  const past = j.start({ title: '推日', source: { type: 'routine', id: routine.id }, exercises: routine.exercises }).session
  j.editRow(past.id, past.exercises[0].id, past.exercises[0].rows[0].id, 'weight', 60)
  j.editRow(past.id, past.exercises[0].id, past.exercises[0].rows[0].id, 'reps', 10)
  j.editRow(past.id, past.exercises[0].id, past.exercises[0].rows[0].id, 'done', true)
  j.finish(past.id)

  const cur = j.start({ title: '推日', source: { type: 'routine', id: routine.id }, exercises: routine.exercises }).session
  const { page } = mountWorkout(h)
  page._owner = 'user-a'; page._id = cur.id; page.refresh()
  const eId = cur.exercises[0].id, r0Id = cur.exercises[0].rows[0].id
  j.editRow(cur.id, eId, r0Id, 'weight', 65)
  j.editRow(cur.id, eId, r0Id, 'reps', 10)
  page.refresh()
  page.onFocusComplete()
  assert.equal(page.data.liveVolume, 650)
  assert.ok(page.data.prBanner && page.data.prBanner.kind === 'weight')

  page.swapCurrentExercise('barbell_bench_press')
  const updated = j.session(cur.id)
  assert.equal(updated.exercises[0].exerciseId, 'barbell_bench_press')
  assert.equal(updated.exercises[0].swappedFrom, '坐姿推胸机')
  assert.equal(page.data.focusState.swappedFrom, '坐姿推胸机')
  assert.equal(j.read().routines[0].exercises[0].id, 'chest_press_machine')
})

test('warmup zone provides targeted protocols with media and launches warmup-only sessions without inflating formal work sets', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js'), warmups = h.load('miniprogram/utils/warmup-routines.js'), purchased = h.load('miniprogram/utils/purchased-media.js')
  const list = warmups.list()
  assert.equal(list.length, 7)
  for (const protocol of list) {
    assert.ok(protocol.exercises.length >= 3)
    assert.equal(protocol.exercises.every(ex => /^ax_/.test(ex.mediaId) && purchased.known(purchased.animation(ex.mediaId)) && Boolean(ex.cue)), true)
  }
  const chestSpec = plans.fromWarmup('chest')
  assert.equal(plans.isCurrent(chestSpec), true)
  assert.equal(chestSpec.exercises.every(ex => ex.kind === 'warmup'), true)
  const started = j.start(chestSpec).session
  const { page } = mountWorkout(h)
  page._owner = 'user-a'; page._id = started.id; page.refresh()
  assert.equal(page.data.showFocusDemo, true)
  assert.equal(page.data.focusState.isSimpleSet, true)
  assert.equal(page.data.focusState.hideWeightByDefault, true)
  assert.equal(page.data.focusState.simpleAutoComplete, true)

  page.onToggleFocusDemo()
  assert.equal(page.data.showFocusDemo, false)
  page.onToggleWarmupAdjust()
  assert.equal(page.data.showWarmupAdjust, true)

  const firstEx = started.exercises[0]
  page.onFocusComplete()
  const updatedFirst = j.session(started.id).exercises[0].rows[0]
  assert.equal(updatedFirst.done, true)
  assert.equal(updatedFirst.reps, 12)
  assert.equal(updatedFirst.weight, null)
  const summary = j.summary(j.session(started.id))
  assert.equal(summary.warmup, 1)
  assert.equal(summary.work, 0)
})

test('mine.js onLogin triggers consented training sync without ReferenceError', async () => {
  const h = harness()
  h.app.globalData.authenticated = false
  h.app.globalData.sessionRestorePromise = null
  h.app.isLoginInFlight = () => false
  h.app.login = async () => {
    h.app.globalData.authenticated = true
    return { success: true }
  }
  h.load('miniprogram/utils/training-sync.js').setConsent(true)
  h.load('miniprogram/utils/privacy.js').request = async () => {}
  h.load('miniprogram/utils/profile-sync.js').verifyBackup = async () => ({ success: false, reason: 'NO_PLAN' })
  h.load('miniprogram/pages/mine/mine.js')
  const definition = h.pages.get('miniprogram/pages/mine/mine.js')
  const page = {
    ...definition,
    data: { ...clone(definition.data), consent: true },
    _visible: true,
    _unloaded: false,
    selectComponent() { return null },
    setData(patch, cb) { Object.assign(this.data, clone(patch)); if (cb) cb() }
  }
  await page.onLogin()
  assert.equal(page.data.loggedIn, true)
  assert.equal(page.data.errorText, '')
})

test('analytics translates all taxonomy target muscles and history/filters use 瑞士球 consistently', () => {
  const h = harness()
  const analytics = h.load('miniprogram/utils/training-analytics.js')
  const taxonomy = h.load('miniprogram/skills/lzheng-fitness/rules/exercise-taxonomy.js')
  const filters = h.load('miniprogram/data/atlas-filters.js')
  const now = Date.now()
  const sessions = [{
    id: 's_muscles',
    status: 'finished',
    startedAt: now - 3600000,
    finishedAt: now,
    exercises: ['single_leg_balance', 'calf_raise', 'doorway_chest_stretch', 'half_kneeling_hip_flexor_stretch'].map(id => ({
      exerciseId: id, name: id, equipment: 'bodyweight', weightMeaning: 'bodyweight_added', repsMeaning: 'total', kind: 'work',
      rows: [{ kind: 'work', done: true, weight: 0, reps: 10, seconds: null }]
    }))
  }]
  const ov = analytics.overview(sessions, now)
  for (const id of ['calves', 'ankle_stabilizers', 'front_shoulder', 'hip_flexors']) {
    const found = ov.muscleGroups.find(g => g.id === id)
    assert.ok(found, 'missing muscle group ' + id)
    assert.match(found.name, /[\u4e00-\u9fff]/)
  }
  assert.equal(taxonomy.EXERCISES.every(ex => (ex.targetMuscles || []).every(m => {
    const entry = ov.muscleStatus.all.find(item => item.id === m)
    return entry && /[\u4e00-\u9fff]/.test(entry.name)
  })), true)
  assert.equal(filters.equipmentTypes.find(t => t.id === 'stability ball').name, '瑞士球')

  h.load('miniprogram/pkg-training/pages/history/history.js')
  const historyDef = h.pages.get('miniprogram/pkg-training/pages/history/history.js')
  const j = h.load('miniprogram/utils/training-store.js')
  const s = j.start({ title: '球', source: { type: 'routine', id: 'r_ball', version: 1 }, exercises: [exercise('stability_ball_leg_curl', { equipment: 'stability_ball', repsMeaning: 'total', name: '瑞士球腿弯举' })] }).session
  j.editRow(s.id, s.exercises[0].id, s.exercises[0].rows[0].id, 'weight', 10)
  j.editRow(s.id, s.exercises[0].id, s.exercises[0].rows[0].id, 'reps', 12)
  j.editRow(s.id, s.exercises[0].id, s.exercises[0].rows[0].id, 'done', true)
  j.finish(s.id)
  const historyPage = { ...historyDef, data: clone(historyDef.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  historyPage.onLoad({ exercise: 'stability_ball_leg_curl' })
  historyPage.onShow()
  assert.equal(historyPage.data.recordEntries[0].equipmentLabel, '瑞士球')
})

test('routine.js strips UI index fields on save and generates non-colliding superset IDs', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  h.wx.showToast = () => {}
  h.wx.navigateBack = () => {}
  h.load('miniprogram/pkg-training/pages/routine/routine.js')
  const def = h.pages.get('miniprogram/pkg-training/pages/routine/routine.js')
  const page = { ...def, data: clone(def.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  page.onLoad({})
  page.onTitle({ detail: { value: '超级组测试' } })
  page.onAdd({ detail: { value: 0 } })
  page.onAdd({ detail: { value: 1 } })
  page.onAdd({ detail: { value: 2 } })
  page.onAdd({ detail: { value: 3 } })
  page.onGroup({ currentTarget: { dataset: { index: 0 } } })
  page.onGroup({ currentTarget: { dataset: { index: 2 } } })
  assert.notEqual(page.data.exercises[0].group, page.data.exercises[2].group)
  page.onSave()
  const saved = j.read().routines[0]
  assert.ok(saved)
  for (const ex of saved.exercises) {
    assert.equal('meaningIndex' in ex, false)
    assert.equal('kindIndex' in ex, false)
    assert.equal('repsIndex' in ex, false)
    assert.equal('advancedOpen' in ex, false)
    assert.equal('setRows' in ex, false)
  }
})

test('workout.js shows readable Chinese errors instead of TypeError when previous or session is missing', () => {
  const h = harness()
  const { page } = mountWorkout(h)
  page._owner = 'user-a'
  page._id = 'missing_session'
  page.data.previous = null
  page.data.workout = { status: 'active', exercises: [] }
  page.onRecovery({ currentTarget: { dataset: { value: 'good' } } })
  assert.match(page.data.errorText, /[\u4e00-\u9fff]/)
  page.onDecision({ currentTarget: { dataset: { value: 'undo' } } })
  assert.match(page.data.errorText, /[\u4e00-\u9fff]/)
  page.onToggle({ currentTarget: { dataset: { entry: 'e1', row: 'r1' } } })
  assert.match(page.data.errorText, /[\u4e00-\u9fff]/)
  page.onCopy()
  assert.match(page.data.errorText, /[\u4e00-\u9fff]/)
})

test('syncTraining enforces per-user record cap, per-minute rate limit, and preserves rollback marker', async () => {
  const syncSrc = fs.readFileSync(path.join(root, 'cloudfunctions/syncTraining/index.js'), 'utf8')
  assert.equal(syncSrc.split('    const db = cloud.database()').length, 2)

  const records = new Map()
  let serverOwner = 'user-limit'
  const db = {
    createCollection: async () => {},
    collection: name => ({
      where(query) {
        let offset = 0, size = 20
        const cursor = {
          orderBy() { return cursor },
          skip(n) { offset = n; return cursor },
          limit(n) { size = n; return cursor },
          async get() {
            return { data: [...records.entries()].filter(([k, r]) => k.startsWith(name + '/') && Object.entries(query).every(([f, v]) => r[f] === v)).sort(([a], [b]) => a.localeCompare(b)).slice(offset, offset + size).map(([, r]) => clone(r)) }
          }
        }
        return cursor
      },
      doc(id) {
        const key = name + '/' + id
        return {
          async get() { return { data: clone(records.get(key)) || null } },
          async set({ data }) { records.set(key, clone(data)) }
        }
      }
    }),
    runTransaction(fn) { return fn({ collection: db.collection }) }
  }
  const cloud = { init() {}, DYNAMIC_CURRENT_ENV: 'test', database: () => db, getWXContext: () => ({ OPENID: serverOwner }) }
  const mod = { exports: {} }
  const localReq = createRequire(path.join(root, 'cloudfunctions/syncTraining/index.js'))
  vm.runInNewContext(syncSrc, {
    module: mod, exports: mod.exports,
    require: n => n === 'wx-server-sdk' ? cloud : localReq(n),
    process: { env: { SYNC_TRAINING_MAX_RECORDS: '2', SYNC_TRAINING_RATE_LIMIT: '5' } },
    console: { error() {}, warn() {}, log() {} }, Buffer, Date, Math
  })
  const api = mod.exports
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const makeItem = id => { const { pending, revision, ...item } = j.start(spec()).session; j.abandon(item.id); item.id = id; return item }
  const i1 = makeItem('item_1'), i2 = makeItem('item_2'), i3 = makeItem('item_3')
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', item: i1, baseRevision: null })).success, true)
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', item: i2, baseRevision: null })).success, true)
  // 3rd distinct record hits cap, but updating i1 still succeeds and out-of-range offset is rejected.
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', item: i3, baseRevision: null })).code, 'RECORD_LIMIT_EXCEEDED')
  assert.equal((await api.main({ action: 'save', protocolVersion: 2, type: 'sessions', item: { ...i1, title: '更新标题' }, baseRevision: 1 })).success, true)
  assert.equal((await api.main({ action: 'list', protocolVersion: 2, offset: 3 })).code, 'INVALID_OFFSET')
  // 6th call within a minute triggers rate limit.
  assert.equal((await api.main({ action: 'list', protocolVersion: 2, offset: 0 })).code, 'RATE_LIMITED')
})

test('deleteRoutine removes routine while preserving finished sessions, and programmes expose previewDays', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), progs = h.load('miniprogram/utils/training-programmes.js')
  const r1 = j.saveRoutine({ title: '推日课表', exercises: [exercise()] })
  const r2 = j.saveRoutine({ title: '拉日课表', exercises: [exercise('pull')] })
  const started = j.start({ source: 'routine', id: r1.id, title: r1.title, exercises: r1.exercises }).session
  j.editRow(started.id, started.exercises[0].id, started.exercises[0].rows[0].id, 'done', true)
  j.finish(started.id)
  assert.equal(j.deleteRoutine(r1.id), true)
  assert.deepEqual(clone(j.read().routines.map(r => r.id)), [r2.id])
  assert.equal(j.finished().length, 1)
  assert.throws(() => j.deleteRoutine('missing-id'), /未找到/)
  const list = progs.list()
  assert.ok(list.length > 0 && Array.isArray(list[0].previewDays) && list[0].previewDays[0].exercises.length > 0)
})

test('duplicateRoutine creates an independent copy without programme or schedule metadata', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const orig = j.saveRoutine({ title: '推胸课表', programmeId: 'ppl', programmeDay: 0, schedule: { mode: 'weekly', enabled: true, weekdays: [1, 4], order: 0 }, exercises: [exercise('chest_press_machine')] })
  const dup = j.duplicateRoutine(orig.id)
  assert.notEqual(dup.id, orig.id)
  assert.equal(dup.title, '推胸课表（副本）')
  assert.equal(dup.programmeId, undefined)
  assert.equal(dup.programmeDay, undefined)
  assert.equal(dup.schedule, undefined)
  assert.equal(j.read().routines.length, 2)
  assert.throws(() => j.duplicateRoutine('nonexistent'), /未找到/)
})

test('workout gymMode persists per account, continuous paddle repeat cleans up on hide, and quickWeights expands cleanly', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  h.wx.getStorageSync = key => h.values.has(key) ? clone(h.values.get(key)) : undefined
  h.wx.setStorageSync = (key, val) => { h.values.set(key, clone(val)) }
  const routine = j.saveRoutine({ title: '测试极简', exercises: [exercise('chest_press_machine', { weightMeaning: 'external' })] })
  const first = mountWorkout(h).page
  let resumed = null
  try {
    first.onLoad({ routine: routine.id })
    first.onPrepared({ detail: { value: ['ready'] } })
    first.onStart()
    assert.equal(first.data.gymMode, false)
    first.onGymModeToggle()
    assert.equal(first.data.gymMode, true)
    first.onToggleGymAdjust()
    assert.equal(first.data.gymAdjustOpen, true)

    // Account B remains independent.
    h.setOwner('user-b')
    const other = mountWorkout(h).page
    const otherRoutine = j.saveRoutine({ title: 'B', exercises: [exercise('chest_press_machine')] })
    other.onLoad({ routine: otherRoutine.id })
    assert.equal(other.data.gymMode, false)

    // Account A restores gymMode=true and tests continuous stepper + cleanup + smart quickWeights.
    h.setOwner('user-a')
    resumed = mountWorkout(h).page
    resumed.onLoad({ id: first._id })
    assert.equal(resumed.data.gymMode, true)
    resumed.onPaddleLongPress({ currentTarget: { dataset: { kind: 'weight', direction: '1' } } })
    assert.ok(resumed._paddleTimer)
    assert.equal(resumed.data.focusState.weight, 2.5)
    resumed.onFocusQuickWeight({ currentTarget: { dataset: { weight: 30 } } })
    assert.ok(resumed.data.focusState.quickWeights.length >= 4 && resumed.data.focusState.quickWeights.includes(30))
    resumed.onHide()
    assert.equal(resumed._paddleTimer, null)
  } finally {
    first.onUnload()
    if (resumed) resumed.onUnload()
  }
})

test('routine searchable picker filters by Chinese keywords & recent exercises, and add query prefills exercise', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const finished = j.start(spec([exercise('chest_press_machine', { name: '坐姿推胸机' })])).session
  j.editRow(finished.id, finished.exercises[0].id, finished.exercises[0].rows[0].id, 'done', true)
  j.finish(finished.id)

  h.load('miniprogram/pkg-training/pages/routine/routine.js')
  const def = h.pages.get('miniprogram/pkg-training/pages/routine/routine.js')
  const page = { ...def, data: clone(def.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  page.onLoad({ add: 'lat_pulldown_machine' })
  assert.equal(page.data.exercises.length, 1)
  assert.equal(page.data.exercises[0].id, 'lat_pulldown_machine')
  assert.match(page.data.prefillNote, /已预选/)
  assert.ok(page.data.recentIds.includes('chest_press_machine'))
  page.onTogglePicker()
  assert.equal(page.data.pickerOpen, true)
  const pulled = page.data.choices.find(c => c.id === 'lat_pulldown_machine')
  page.onPickerSearch({ detail: { value: pulled.name } })
  const match = page.data.pickerItems.find(item => item.id === 'lat_pulldown_machine')
  assert.ok(match && match.added === true)
})

test('warmup guided countdown runs sequentially, pauses on hide, releases keepScreenOn, and logs zero workouts', async () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js')
  const screenCalls = []
  h.wx.setKeepScreenOn = opts => { screenCalls.push(opts.keepScreenOn); if (opts.success) opts.success() }
  h.wx.vibrateShort = () => {}
  h.wx.vibrateLong = () => {}
  h.load('miniprogram/pkg-training/pages/warmup/warmup.js')
  const def = h.pages.get('miniprogram/pkg-training/pages/warmup/warmup.js')
  const page = { ...def, data: clone(def.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  try {
    page.onLoad({ focus: 'chest' })
    page.onStartGuide()
    await new Promise(r => setTimeout(r, 5))
    assert.equal(page.data.guideActive, true)
    assert.equal(page.data.guideIndex, 0)
    assert.ok(page.data.guideRemaining > 0)
    assert.equal(screenCalls.at(-1), true)
    page.onGuideNext()
    assert.equal(page.data.guideIndex, 1)
    page.onHide()
    await new Promise(r => setTimeout(r, 5))
    assert.equal(page.data.guidePaused, true)
    assert.equal(screenCalls.at(-1), false)
    page.onStopGuide()
    assert.equal(page.data.guideActive, false)
    assert.equal(j.read().sessions.length, 0)
  } finally {
    page.onUnload()
  }
})

test('routine-bridge resolves atlas IDs back to taxonomy IDs and appends exercises cleanly', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), bridge = h.load('miniprogram/utils/routine-bridge.js')
  assert.equal(bridge.atlasToTaxonomyId('ax_0577'), 'chest_press_machine')
  const routine = j.saveRoutine({ title: '上肢', exercises: [exercise('lat_pulldown_machine')] })
  const added = bridge.appendToRoutine(routine.id, { atlasId: 'ax_0577', name: '坐姿器械推胸' })
  assert.equal(added.duplicate, false)
  assert.equal(added.routine.exercises.length, 2)
  const dup = bridge.appendToRoutine(routine.id, { atlasId: 'ax_0577', name: '坐姿器械推胸' })
  assert.equal(dup.duplicate, true)
})

test('warmup-routines builds focus-matched pre-workout URLs and warmup gate skips or continues cleanly without creating sessions', () => {
  const h = harness(), wr = h.load('miniprogram/utils/warmup-routines.js'), j = h.load('miniprogram/utils/training-store.js')
  assert.equal(wr.recommendedFocusFor(['chest_press_machine', 'incline_dumbbell_press']), 'chest')
  assert.equal(wr.recommendedFocusFor(['lat_pulldown_machine', 'seated_row_machine']), 'back')
  assert.equal(wr.recommendedFocusFor(['leg_press_machine', 'leg_curl_machine']), 'legs')
  assert.equal(wr.recommendedFocusFor(['chest_press_machine', 'lat_pulldown_machine', 'leg_press_machine']), 'fullbody')
  const url = wr.buildPreWorkoutUrl({ workoutUrl: '/pkg-training/pages/workout/workout?week=0&session=1', exerciseIds: ['lat_pulldown_machine'], title: '背部训练日' })
  assert.match(url, /^\/pkg-training\/pages\/warmup\/warmup\?focus=back&next=/)

  const redirects = []
  h.wx.redirectTo = opts => redirects.push(opts.url)
  h.load('miniprogram/pkg-training/pages/warmup/warmup.js')
  const def = h.pages.get('miniprogram/pkg-training/pages/warmup/warmup.js')
  const page = { ...def, data: clone(def.data), setData(patch) { Object.assign(this.data, clone(patch)) } }
  try {
    page.onLoad({ focus: 'back', next: encodeURIComponent('/pkg-training/pages/workout/workout?week=0&session=1'), title: encodeURIComponent('背部训练日') })
    assert.equal(page.data.preWorkout, true)
    assert.equal(page.data.selectedId, 'back')
    assert.equal(page.data.nextTitle, '背部训练日')
    page.onSkipToWorkout()
    assert.equal(redirects.at(-1), '/pkg-training/pages/workout/workout?week=0&session=1')
    page.onBackToTrain()
    assert.equal(redirects.length, 2)
    assert.equal(j.read().sessions.length, 0)
  } finally {
    page.onUnload()
  }
})

test('training-plan strips activation warmups from formal sessions, tracks inline completion, and routes new launches via warmup gate', () => {
  const h = harness(), j = h.load('miniprogram/utils/training-store.js'), plans = h.load('miniprogram/utils/training-plan.js'), entry = h.load('miniprogram/utils/training-entry.js')
  const planWithWarmup = stage3Plan()
  planWithWarmup.weeklySchedule[0].sessions[0].sections.unshift({
    type: 'activation',
    exercises: [{ id: 'warmup_arm_circles', name: '手臂绕环', equipment: 'bodyweight', prescription: { sets: 1, reps: 10 }, targetMuscles: ['shoulders'] }]
  })
  h.storage.safeSet('CURRENT_USER_PLAN', planWithWarmup)
  const specObj = plans.fromPlan(0, 0)
  assert.equal(specObj.exercises.some(ex => ex.kind === 'warmup'), false)

  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 0, sessionIndex: 0 })
  plans.markInlineSessionDone(planWithWarmup, 0, 0, true)
  const summary = plans.progressSummary()
  assert.equal(summary.completedCount, 1)
  assert.deepEqual(clone(plans.nextLocation()), { weekIndex: 0, sessionIndex: 1 })

  const urls = []
  h.wx.navigateTo = opts => urls.push(opts.url)
  entry.openCurrent()
  assert.match(urls.at(-1), /^\/pkg-training\/pages\/warmup\/warmup\?/)
  assert.match(decodeURIComponent(urls.at(-1)), /week=0&session=1/)

  const active = j.start(plans.fromPlan(0, 1)).session
  entry.openCurrent()
  assert.equal(urls.at(-1), '/pkg-training/pages/workout/workout?id=' + active.id)
})

test('follow auto-rotates push -> pull -> legs -> push on next day and stays on completed day same-day per account', () => {
  const h = harness(), training = h.load('miniprogram/utils/training-progress.js')
  h.wx.getStorageSync = key => h.values.has(key) ? clone(h.values.get(key)) : undefined
  h.wx.setStorageSync = (key, val) => { h.values.set(key, clone(val)) }
  h.load('miniprogram/pkg-learn/pages/follow/follow.js')
  const def = h.pages.get('miniprogram/pkg-learn/pages/follow/follow.js')
  const mountFollow = () => ({ ...def, data: clone(def.data), selectComponent() { return null }, setData(patch) { Object.assign(this.data, clone(patch)) } })

  const p1 = mountFollow()
  p1.onLoad({})
  assert.equal(p1.data.activeDay, 'push')
  assert.equal(p1.data.recommendedDay, 'push')

  // Simulate completing push today -> same-day stays on push, banner points to pull for next session.
  h.storage.safeSet('FOLLOW_LAST_DONE_user-a', { day: 'push', date: training.todayKey(), at: Date.now() })
  const p2 = mountFollow()
  p2.onLoad({})
  assert.equal(p2.data.activeDay, 'push')
  assert.match(p2.data.followBanner, /下次推荐「拉日」/)

  // Simulate completing push on an earlier date -> recommends and opens pull directly!
  h.storage.safeSet('FOLLOW_LAST_DONE_user-a', { day: 'push', date: '2026-11-01', at: Date.now() - 86400000 })
  const p3 = mountFollow()
  p3.onLoad({})
  assert.equal(p3.data.activeDay, 'pull')
  assert.equal(p3.data.recommendedDay, 'pull')
  assert.match(p3.data.followBanner, /今日推荐「拉日」/)

  // Wrap legs -> push and isolate per account.
  h.storage.safeSet('FOLLOW_LAST_DONE_user-a', { day: 'legs', date: '2026-11-02', at: Date.now() - 86400000 })
  const p4 = mountFollow()
  p4.onLoad({})
  assert.equal(p4.data.activeDay, 'push')

  h.setOwner('user-b')
  const pb = mountFollow()
  pb.onLoad({})
  assert.equal(pb.data.activeDay, 'push')
  assert.match(pb.data.followBanner, /首次跟练/)
})

test('assessment generator produces genuinely distinct formal workouts for every one of the 11 assessment fields', () => {
  const { generatePersonalizedPlan } = require('../miniprogram/skills/lzheng-fitness')
  const formalSignature = (plan) => plan.weeklySchedule.map(w => w.sessions.map(s =>
    s.sections.filter(sec => sec.type !== 'activation').map(sec =>
      sec.type + ':' + sec.exercises.map(e => [
        e.id, e.prescription.sets, e.prescription.reps || e.prescription.durationSeconds,
        e.prescription.restSeconds, e.prescription.rpe || '',
        e.prescription.startingLoad ? e.prescription.startingLoad.recommendedKg : ''
      ].join('/')).join(',')
    ).join('|')
  ).join(';')).join('\n')

  const base = {
    gender: 'male', height: 175, weight: 72, fitness_level: 'beginner',
    primary_goal: 'general_fitness', duration_minutes: 45, days_per_week: 3,
    training_mode: 'full_body', training_environment: 'gym',
    daily_activity: 'mixed', posture_issues: []
  }
  const baseSig = formalSignature(generatePersonalizedPlan(base))

  // 1. gender
  const femalePlan = generatePersonalizedPlan({ ...base, gender: 'female' })
  assert.notEqual(formalSignature(femalePlan), baseSig)
  assert.equal(femalePlan.profile.gender, 'female')

  // 2. height -> BMI high (>=28) & underweight (<18.5)
  const highBmiPlan = generatePersonalizedPlan({ ...base, height: 160 })
  assert.notEqual(formalSignature(highBmiPlan), baseSig)
  assert.ok(highBmiPlan.customizationTags.includes('BMI 关节友好'))
  const lowBmiPlan = generatePersonalizedPlan({ ...base, height: 195, weight: 60 })
  assert.notEqual(formalSignature(lowBmiPlan), baseSig)
  assert.ok(lowBmiPlan.customizationTags.includes('复合力量优先'))

  // 3. weight
  assert.notEqual(formalSignature(generatePersonalizedPlan({ ...base, weight: 88 })), baseSig)

  // 4. fitness_level in full_body (different exercise templates, not just weight)
  const interPlan = generatePersonalizedPlan({ ...base, fitness_level: 'intermediate' })
  assert.notEqual(formalSignature(interPlan), baseSig)
  const begDay1Ids = generatePersonalizedPlan(base).weeklySchedule[0].sessions[0].sections[1].exercises.map(e => e.id)
  const intDay1Ids = interPlan.weeklySchedule[0].sessions[0].sections[1].exercises.map(e => e.id)
  assert.notDeepEqual(intDay1Ids, begDay1Ids)

  // 5. primary_goal (all 3 mutually distinct)
  const fatLossSig = formalSignature(generatePersonalizedPlan({ ...base, primary_goal: 'fat_loss' }))
  const postureSig = formalSignature(generatePersonalizedPlan({ ...base, primary_goal: 'posture_correction' }))
  assert.notEqual(fatLossSig, baseSig)
  assert.notEqual(postureSig, baseSig)
  assert.notEqual(fatLossSig, postureSig)

  // 6. duration_minutes (all 8 durations mutually distinct, including 45 vs 50 and 60 vs 75)
  const durSigs = [20, 30, 40, 45, 50, 60, 75, 90].map(d => formalSignature(generatePersonalizedPlan({ ...base, duration_minutes: d })))
  assert.equal(new Set(durSigs).size, 8)

  // 7. days_per_week
  assert.notEqual(formalSignature(generatePersonalizedPlan({ ...base, days_per_week: 2 })), baseSig)
  assert.notEqual(formalSignature(generatePersonalizedPlan({ ...base, days_per_week: 4 })), baseSig)

  // 8. training_mode
  const pplBase = { ...base, training_mode: 'push_pull_legs' }
  const pplBaseSig = formalSignature(generatePersonalizedPlan(pplBase))
  assert.notEqual(pplBaseSig, baseSig)

  // 9. training_environment (all 5 mutually distinct)
  const envSigs = ['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight']
    .map(env => formalSignature(generatePersonalizedPlan({ ...base, training_environment: env })))
  assert.equal(new Set(envSigs).size, 5)

  // 10. daily_activity (all 3 mutually distinct)
  const sitSig = formalSignature(generatePersonalizedPlan({ ...base, daily_activity: 'mostly_sitting' }))
  const actSig = formalSignature(generatePersonalizedPlan({ ...base, daily_activity: 'active' }))
  assert.notEqual(sitSig, baseSig)
  assert.notEqual(actSig, baseSig)
  assert.notEqual(sitSig, actSig)

  // 11. all 7 posture_issues produce distinct formal workouts in BOTH full_body AND push_pull_legs
  const issues = ['hunchback', 'forward_head', 'anterior_pelvic_tilt', 'hip_stiffness', 'knee_control', 'ankle_stability', 'asymmetry']
  const fbIssueSigs = issues.map(issue => formalSignature(generatePersonalizedPlan({ ...base, posture_issues: [issue] })))
  const pplIssueSigs = issues.map(issue => formalSignature(generatePersonalizedPlan({ ...pplBase, posture_issues: [issue] })))
  for (let i = 0; i < issues.length; i++) {
    assert.notEqual(fbIssueSigs[i], baseSig, 'full_body should differ for ' + issues[i])
    assert.notEqual(pplIssueSigs[i], pplBaseSig, 'push_pull_legs should differ for ' + issues[i])
  }
  assert.equal(new Set(fbIssueSigs).size, issues.length)
  assert.equal(new Set(pplIssueSigs).size, issues.length)
})

test('posture adjustments preserve full-body balance and realistic starting loads', () => {
  const { generatePersonalizedPlan } = require('../miniprogram/skills/lzheng-fitness')
  const base = {
    gender: 'male', height: 175, weight: 72, fitness_level: 'beginner',
    primary_goal: 'general_fitness', duration_minutes: 45, days_per_week: 3,
    training_mode: 'full_body', training_environment: 'gym', daily_activity: 'mixed'
  }
  const lowerPatterns = new Set(['knee_dominant', 'hip_extension', 'hip_hinge', 'knee_flexion'])
  const upperPatterns = new Set(['horizontal_push', 'vertical_push', 'horizontal_pull', 'vertical_pull', 'external_rotation', 'shoulder_abduction', 'scapular_control', 'horizontal_abduction'])

  for (const issue of ['hunchback', 'knee_control', 'anterior_pelvic_tilt', 'ankle_stability', 'asymmetry']) {
    const plan = generatePersonalizedPlan({ ...base, posture_issues: [issue] })
    for (const session of plan.weeklySchedule[0].sessions) {
      const main = session.sections.find(s => s.type === 'main').exercises
      assert.ok(main.some(e => lowerPatterns.has(e.movementPattern)), `${issue} ${session.name} must keep lower body`)
      assert.ok(main.some(e => upperPatterns.has(e.movementPattern)), `${issue} ${session.name} must keep upper body`)
      const rowCount = main.filter(e => e.movementPattern === 'horizontal_pull').length
      assert.ok(rowCount <= 2, `${issue} ${session.name} must not stack 3+ rows`)
    }
  }

  // Goblet squat starting load for 72kg beginner must be realistic (<= 20kg, not 35kg).
  const kneePlan = generatePersonalizedPlan({ ...base, posture_issues: ['knee_control'] })
  const goblet = kneePlan.weeklySchedule[0].sessions[0].sections[1].exercises.find(e => e.id === 'goblet_squat')
  assert.ok(goblet && goblet.prescription.startingLoad.recommendedKg <= 20)
})

test('generated plans across environments, modes, levels, goals, high BMI and postures are duplicate-free, equipment-legal and syncProfile-valid', () => {
  const { generatePersonalizedPlan } = require('../miniprogram/skills/lzheng-fitness')
  const planMedia = require('../miniprogram/skills/lzheng-fitness/rules/plan-media')
  const envs = ['gym', 'home_dumbbells_bands', 'home_dumbbells', 'home_bands', 'home_bodyweight']
  const modes = ['full_body', 'push_pull_legs']
  const levels = ['beginner', 'intermediate']
  const goals = ['posture_correction', 'fat_loss', 'general_fitness']
  const postureSets = [[], ['hunchback', 'anterior_pelvic_tilt'], ['knee_control', 'ankle_stability'], ['asymmetry', 'forward_head']]

  for (const env of envs) {
    for (const mode of modes) {
      for (const level of levels) {
        const goal = goals[(envs.indexOf(env) + modes.indexOf(mode)) % goals.length]
        const posture_issues = postureSets[(envs.indexOf(env) + levels.indexOf(level)) % postureSets.length]
        const profile = {
          gender: level === 'intermediate' ? 'female' : 'male',
          height: env === 'gym' ? 160 : 172,
          weight: env === 'gym' ? 80 : 65,
          fitness_level: level,
          primary_goal: goal,
          duration_minutes: 75,
          days_per_week: 3,
          training_mode: mode,
          training_environment: env,
          daily_activity: level === 'beginner' ? 'mostly_sitting' : 'active',
          posture_issues
        }
        const plan = generatePersonalizedPlan(profile)
        assert.equal(plan.weeklySchedule.length, 4)
        assert.ok(Buffer.byteLength(JSON.stringify(plan)) < 250000, 'plan payload must fit syncProfile 300KB limit')
        for (const week of plan.weeklySchedule) {
          assert.equal(week.sessions.length, 3)
          for (const session of week.sessions) {
            for (const section of session.sections) {
              const ids = section.exercises.map(e => e.id)
              assert.equal(new Set(ids).size, ids.length, `duplicate exercise in ${env}/${mode}/${level}/${section.type}`)
              if (section.type === 'main') {
                for (const ex of section.exercises) {
                  assert.ok(planMedia.allowedEquipment(env, ex.equipment), `disallowed equipment ${ex.equipment} (${ex.id}) in ${env}`)
                }
              }
            }
          }
        }
      }
    }
  }
})

test('all curated og_* plan media mappings exist in OpenGym with clips and Chinese steps, and plan.js lazily loads OpenGym posters', async () => {
  const planMediaRules = require('../miniprogram/skills/lzheng-fitness/rules/plan-media')
  const ogCatalog = require('../cloudfunctions/getOpenGymLibrary/opengym-catalog.json')
  const ogAssets = require('../cloudfunctions/getOpenGymLibrary/opengym-assets.json').assets
  const ogRows = new Map(ogCatalog.rows.map(r => [r[0], r]))

  const ogEntries = Object.entries(planMediaRules.ATLAS_IDS).filter(([, id]) => /^og_/.test(id))
  assert.equal(ogEntries.length, 22)
  for (const [taxId, ogId] of ogEntries) {
    assert.ok(ogRows.has(ogId), `missing OpenGym row for ${taxId} -> ${ogId}`)
    assert.equal(ogRows.get(ogId)[7], 1, `expected animated clip for ${taxId} -> ${ogId}`)
    assert.ok(ogAssets[ogId] && ogAssets[ogId].clip && ogAssets[ogId].poster, `missing OpenGym assets for ${ogId}`)
    assert.ok(ogCatalog.details[ogId] && ogCatalog.details[ogId].instructions.length >= 3, `missing OpenGym instructions for ${ogId}`)
  }

  // Before opengym.load(), utils/plan-media.teaching returns Chinese fallback name (never raw English ID).
  const h = harness()
  const utilsPlanMedia = h.load('miniprogram/utils/plan-media.js')
  const beforeLoad = utilsPlanMedia.teaching('hip_thrust_machine')
  assert.equal(beforeLoad.id, 'og_2146')
  assert.equal(beforeLoad.name, '臀推机')
  assert.equal(beforeLoad.opengym, true)

  // plan.js loadTeachingPosters lazily triggers real opengym-library.load() when an og_* mediaId is present.
  let indexCalls = 0
  let mediaCalls = 0
  const hipRow = ogRows.get('og_2146')
  const hipAsset = ogAssets.og_2146
  h.wx.getStorageSync = key => h.values.has(key) ? clone(h.values.get(key)) : undefined
  h.wx.setStorageSync = (key, val) => { h.values.set(key, clone(val)) }
  h.wx.cloud = {
    init() {},
    async callFunction({ name, data }) {
      assert.equal(name, 'getOpenGymLibrary')
      if (data.action === 'index') {
        indexCalls++
        return { result: { success: true, revision: ogCatalog.revision, rows: [hipRow] } }
      }
      if (data.action === 'media' && data.id === 'og_2146' && data.variant === 'poster') {
        mediaCalls++
        return { result: { success: true, revision: ogCatalog.revision, id: 'og_2146', hash: hipAsset.poster[1], bytes: hipAsset.poster[2], mime: 'image/webp', url: 'https://example.invalid/og_2146.webp' } }
      }
      return { result: { success: false } }
    }
  }
  const planPageMod = h.load('miniprogram/pages/plan/plan.js')
  const def = h.pages.get('miniprogram/pages/plan/plan.js') || planPageMod
  const page = {
    ...def,
    _visible: true,
    data: { ...clone(def.data), activeSessionIndex: 0, activeWeek: { sessions: [{ sections: [{ type: 'main', exercises: [{ mediaId: 'og_2146' }] }] }] } },
    setData(patch) {
      for (const [k, v] of Object.entries(patch)) {
        if (k.includes('.')) {
          const [p, c] = k.split('.')
          this.data[p] = { ...(this.data[p] || {}), [c]: v }
        } else {
          this.data[k] = clone(v)
        }
      }
    }
  }
  await page.loadTeachingPosters()
  assert.equal(indexCalls, 1)
  assert.equal(mediaCalls, 1)
  assert.equal(page.data.teachingPosters.og_2146, 'https://example.invalid/og_2146.webp')
})

test('assessment profile recommends matching OpenGym-style programmes without equipment mismatch and installs with mediaIds', () => {
  const h = harness()
  const progs = h.load('miniprogram/utils/training-programmes.js')

  const bwRecs = clone(progs.recommendForProfile({ training_environment: 'home_bodyweight', daily_activity: 'mostly_sitting', primary_goal: 'posture_correction' }, 2))
  assert.deepEqual(bwRecs.map(r => r.id), ['home-bw', 'desk-reset'])

  const bandRecs = clone(progs.recommendForProfile({ training_environment: 'home_bands', daily_activity: 'mixed', primary_goal: 'general_fitness' }, 2))
  assert.deepEqual(bandRecs.map(r => r.id), ['bands', 'home-bw'])

  const dbRecs = clone(progs.recommendForProfile({ training_environment: 'home_dumbbells', primary_goal: 'fat_loss', duration_minutes: 30 }, 2))
  assert.deepEqual(dbRecs.map(r => r.id), ['dumbbell-pro', 'circuit-25'])

  const gymFemaleRecs = clone(progs.recommendForProfile({ training_environment: 'gym', gender: 'female', days_per_week: 3, training_mode: 'full_body', daily_activity: 'mixed', primary_goal: 'general_fitness', fitness_level: 'beginner' }, 2))
  assert.equal(gymFemaleRecs[0].id, 'glute-lower')

  const gymInter4Recs = clone(progs.recommendForProfile({ training_environment: 'gym', days_per_week: 4, training_mode: 'full_body', fitness_level: 'intermediate', daily_activity: 'active', primary_goal: 'general_fitness' }, 2))
  assert.equal(gymInter4Recs[0].id, 'phul')

  // Installing a recommended programme marks it installed and populates og_* / ax_* mediaIds.
  const added = clone(progs.install('glute-lower'))
  assert.equal(added.length, 3)
  const hipThrustEntry = added[0].exercises.find(ex => ex.id === 'hip_thrust_machine')
  assert.equal(hipThrustEntry.mediaId, 'og_2146')
  const afterInstall = clone(progs.recommendForProfile({ training_environment: 'gym', gender: 'female', days_per_week: 3, training_mode: 'full_body', daily_activity: 'mixed', primary_goal: 'general_fitness', fitness_level: 'beginner' }, 2))
  assert.equal(afterInstall[0].installed, true)
})

test('app.js onPageNotFound redirects legacy moved page routes into subpackages with query preserved', () => {
  const appFile = path.join(root, 'miniprogram/app.js')
  const redirects = [], relaunches = []
  let appDef
  const localReq = createRequire(appFile)
  vm.runInNewContext(fs.readFileSync(appFile, 'utf8'), {
    module: { exports: {} }, exports: {},
    require: n => n === './utils/storage' ? { safeGet: () => '', safeSet: () => true } : n === './utils/profile-sync' ? { enterGuest: () => true } : localReq(n),
    App(def) { appDef = def },
    wx: { redirectTo({ url }) { redirects.push(url) }, reLaunch({ url }) { relaunches.push(url) } },
    console: { warn() {}, error() {}, log() {} }
  }, { filename: appFile })
  appDef.onPageNotFound({ path: 'pages/exercise/exercise', query: { id: 'ax_0001' } })
  assert.equal(redirects.at(-1), '/pkg-learn/pages/exercise/exercise?id=ax_0001')
  appDef.onPageNotFound({ path: '/pages/workout/workout', query: {} })
  assert.equal(redirects.at(-1), '/pkg-training/pages/workout/workout')
  appDef.onPageNotFound({ path: 'pages/nonexistent/nonexistent', query: {} })
  assert.equal(relaunches.at(-1), '/pages/shell/shell')
})
