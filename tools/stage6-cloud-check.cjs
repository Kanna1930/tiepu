// Real cloud checks use isolated Node VM clients; never write the user's mini-program storage.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), vm = require('node:vm'), assert = require('node:assert/strict')
const { createRequire } = require('node:module'), { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), mode = process.argv[2] || 'backup', folder = path.resolve(process.env.TIEPU_STAGE6_PRIVATE_DIR || '')
const relative = path.relative(root, folder), copy = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value))
if (!process.env.TIEPU_STAGE6_PRIVATE_DIR || !relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) throw Error('Set TIEPU_STAGE6_PRIVATE_DIR outside the project')
fs.mkdirSync(folder, { recursive: true })
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value && typeof value === 'object') return '{' + Object.keys(value).filter(key => value[key] !== undefined).sort().map(key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}'
  return JSON.stringify(value)
}
const hash = value => crypto.createHash('sha256').update(canonical(value)).digest('hex')
async function main() {
  const remote = await connect(), report = { verifiedAt: new Date().toISOString(), environment: 'cloud1-d9gjnumaka4a986dc', separateTestEnvironment: false,
    realCloud: true, actualWechatAccounts: 1, physicalDevices: 0, requests: [] }
  async function bridge(name, data) {
    const response = await remote.evaluate(async (name, data) => { const r = await wx.cloud.callFunction({ name, data }); return { result: r.result, requestID: r.requestID } }, name, data)
    report.requests.push({ name, action: data.action, requestId: response.requestID || null })
    fs.writeFileSync(path.join(folder, mode + '-progress.json'), JSON.stringify(report, null, 2)); return response
  }
  async function list(protocolVersion = 2) {
    const records = []; let offset = 0
    for (let page = 0; page < 1000; page++) {
      const result = (await bridge('syncTraining', { action: 'list', protocolVersion, offset })).result
      assert.equal(result.success, true, 'Cloud list failed: ' + result.code)
      records.push(...result.items)
      if (!result.hasMore) return records
      assert.ok(result.items.length); offset += result.items.length
    }
    throw Error('Cloud pagination did not finish')
  }
  function client() {
    const values = new Map(), modules = new Map(), storage = { safeGet: (key, fallback) => values.has(key) ? copy(values.get(key)) : fallback,
      safeSet(key, value) { values.set(key, copy(value)); return true } }, app = { globalData: { authenticated: true }, getSessionVersion: () => 1 }
    storage.safeSet('USER_OPENID', 'stage6-isolated-vm')
    let loseReply = false
    const wx = { cloud: { async callFunction({ name, data }) {
      const r = await bridge(name, data)
      if (loseReply && data.action === 'save') { loseReply = false; throw Error('Simulated reply loss after actual server acknowledgement') }
      return r
    } } }
    function load(relative) {
      const file = path.resolve(root, relative); if (modules.has(file)) return modules.get(file).exports
      const module = { exports: {} }; modules.set(file, module); const local = createRequire(file)
      const req = name => name === './storage' ? storage : name.startsWith('.') ? load(path.relative(root, local.resolve(name))) : local(name)
      vm.runInNewContext(fs.readFileSync(file, 'utf8'), { module, exports: module.exports, require: req, wx, getApp: () => app, Date, Math, Buffer, setTimeout, clearTimeout, console: { log() {}, warn() {}, error() {} } }, { filename: file })
      return module.exports
    }
    const journal = load('miniprogram/utils/training-store.js'), sync = load('miniprogram/utils/training-sync.js'); sync.setConsent(true)
    return { journal, sync, values, loseReply() { loseReply = true } }
  }
  try {
    const localBefore = await remote.evaluate(() => wx.getStorageInfoSync().keys.sort().map(key => [key, wx.getStorageSync(key)]))
    const profileBefore = (await bridge('syncProfile', { action: 'load' })).result
    assert.equal(profileBefore.success, true)
    const existing = await list()
    if (mode === 'backup') {
      fs.writeFileSync(path.join(folder, 'pre-deploy-data.json'), JSON.stringify({ local: localBefore, profile: profileBefore, training: existing }))
      report.trainingRecordCount = existing.length; report.profileReadable = true; report.success = true
    } else if (mode === 'verify') {
      const manifestPath = path.join(folder, 'fixture-manifest.json')
      if (fs.existsSync(manifestPath)) throw Error('Fixture manifest already exists; inspect and clean the previous run instead of blindly repeating writes')
      const prefix = 'stage6check_' + Date.now().toString(36) + '_' + crypto.randomBytes(5).toString('hex')
      const ids = { routine: prefix + '_routine', source: prefix + '_source', active: prefix + '_active', legacy: prefix + '_legacy' }
      fs.writeFileSync(manifestPath, JSON.stringify({ prefix, ids }, null, 2))
      fs.writeFileSync(path.join(folder, 'cleanup-query.json'), JSON.stringify({ 'item.id': { $in: Object.values(ids) } }))
      const a = client(), b = client(), j = a.journal, exercises = ['press', 'pull'].map(id => ({ id, name: '合成验收 ' + id, equipment: 'dumbbell', weightMeaning: 'per_dumbbell',
        repsMeaning: 'per_side', kind: 'work', sets: 4, setKinds: ['warmup', 'work', 'work', 'cooldown'], restSeconds: 0, group: 'pair', betweenRestSeconds: 300, roundRestSeconds: 600 }))
      j.saveRoutine({ id: ids.routine, title: '第六阶段合成课表', exercises })
      const sourceSpec = { title: '第六阶段来源场次', source: { type: 'verification', id: ids.routine, version: 1 }, exercises }
      let made = j.start(sourceSpec).session, data = j.read(); data.sessions.find(row => row.id === made.id).id = ids.source; j.write(data)
      const [left, right] = j.session(ids.source).exercises
      for (const [ex, index, weight] of [[left, 0, 10], [right, 0, 10], [left, 1, 20], [right, 1, 25], [right, 2, 30]]) {
        j.editRow(ids.source, ex.id, ex.rows[index].id, 'weight', weight); j.editRow(ids.source, ex.id, ex.rows[index].id, 'reps', 10); j.editRow(ids.source, ex.id, ex.rows[index].id, 'done', true)
      }
      j.editRow(ids.source, left.id, left.rows[2].id, 'weight', 50); j.setSkipped(ids.source, left.id, left.rows[2].id, true)
      j.finish(ids.source); j.feedback(ids.source, 'hard', left.id, '合成验收原因'); j.recovery(ids.source, 'good')
      j.decision(ids.source, 'apply', sourceSpec); made = j.start(j.adjustedSpec(sourceSpec, j.session(ids.source))).session
      data = j.read(); data.sessions.find(row => row.id === made.id).id = ids.active
      // Keep the synthetic consumption target aligned with the stable predeclared fixture ID.
      const source = data.sessions.find(row => row.id === ids.source); source.adjustment.usedBy = ids.active
      source.adjustmentHistory.filter(row => row.type === 'consume').forEach(row => { row.usedBy = ids.active }); j.write(data)
      const active = j.session(ids.active), [activeA, activeB] = active.exercises
      j.editRow(ids.active, activeA.id, activeA.rows[0].id, 'done', true); j.setSkipped(ids.active, activeB.id, activeB.rows[0].id, true)
      const activeDeadline = j.readRest(ids.active).deadline
      fs.writeFileSync(path.join(folder, 'fixture-payload-backup.json'), JSON.stringify(j.read()))
      const legacy = { id: ids.legacy, title: '第六阶段基础旧协议课表', updatedAt: Date.now(), exercises: [{ id: 'legacy', name: '基础验证', kind: 'work', sets: 1, restSeconds: 0 }] }
      assert.equal((await bridge('syncTraining', { action: 'save', type: 'routines', item: legacy, baseRevision: null })).result.success, true)
      assert.equal((await a.sync.syncNow()).success, true)
      assert.equal((await b.sync.syncNow()).success, true)
      const restored = b.journal.session(ids.active), restoredSource = b.journal.session(ids.source)
      assert.deepEqual(copy(restored.exercises[0].rows.map(row => row.kind)), ['warmup', 'work', 'cooldown'])
      assert.equal(restored.exercises[1].rows[0].skipped, true); assert.equal(b.journal.readRest(ids.active).deadline, activeDeadline)
      assert.equal(restored.appliedAdjustment.sourceSessionId, ids.source)
      assert.ok(restoredSource.adjustmentHistory.some(row => row.type === 'consume' && row.usedBy === ids.active))
      assert.equal(restoredSource.feedback.reason, '合成验收原因')
      report.newFieldsAndAuditReadback = true; report.independentClientRestore = true
      const legacyRead = (await bridge('syncTraining', { action: 'list' })).result
      assert.equal(legacyRead.code, 'CLIENT_UPDATE_REQUIRED'); assert.equal(legacyRead.items, undefined)
      const downgraded = copy(restored); for (const field of ['pending', 'revision', 'restState', 'appliedAdjustment']) delete downgraded[field]
      downgraded.exercises.forEach(ex => { delete ex.betweenRestSeconds; delete ex.roundRestSeconds; ex.rows.forEach(row => { delete row.kind; delete row.skipped }) })
      assert.equal((await bridge('syncTraining', { action: 'save', type: 'sessions', item: downgraded, baseRevision: restored.revision })).result.code, 'CLIENT_UPDATE_REQUIRED')
      report.legacyClientBlockedSafely = true
      j.editRow(ids.active, activeA.id, activeA.rows[0].id, 'rir', 2); a.loseReply()
      assert.equal((await a.sync.syncNow()).success, false); assert.equal((await b.sync.syncNow()).success, true)
      const recoveredRevision = b.journal.session(ids.active).revision
      assert.equal((await a.sync.syncNow()).success, true); assert.equal(j.session(ids.active).revision, recoveredRevision)
      report.lostReplyRetryIdempotent = true
      j.editRow(ids.active, activeA.id, activeA.rows[1].id, 'weight', 25)
      b.journal.editRow(ids.active, activeA.id, activeA.rows[1].id, 'weight', 27.5)
      assert.equal((await a.sync.syncNow()).success, true); assert.equal((await b.sync.syncNow()).success, false)
      assert.equal(b.journal.session(ids.active).exercises[0].rows[1].weight, 27.5)
      assert.equal(b.journal.read().conflicts[ids.active].item.exercises[0].rows[1].weight, 25)
      b.sync.resolve(ids.active, 'cloud'); assert.equal((await b.sync.syncNow()).success, true)
      report.realConflictPreservesBothVersions = true
      const invalid = copy(j.session(ids.active)); invalid.id = prefix + '_invalid'; invalid.exercises[0].rows[0].skipped = true
      assert.equal((await bridge('syncTraining', { action: 'save', protocolVersion: 2, type: 'sessions', item: invalid, baseRevision: null })).result.code, 'INVALID_RECORD')
      report.invalidSkipCompletionRejected = true
      const after = await list(), profileAfter = (await bridge('syncProfile', { action: 'load' })).result
      assert.equal(hash(profileAfter.snapshot), hash(profileBefore.snapshot))
      const nonFixtures = after.filter(row => !Object.values(ids).includes(row.item.id))
      assert.equal(hash(nonFixtures), hash(existing))
      const localAfter = await remote.evaluate(() => wx.getStorageInfoSync().keys.sort().map(key => [key, wx.getStorageSync(key)]))
      assert.equal(hash(localAfter), hash(localBefore))
      report.personalCloudDataUnchanged = true; report.entireMiniProgramStorageUnchanged = true
      report.fixtureCount = after.filter(row => Object.values(ids).includes(row.item.id)).length
      assert.equal(report.fixtureCount, 4)
      fs.writeFileSync(path.join(folder, 'fixture-readback-private.json'), JSON.stringify(after.filter(row => Object.values(ids).includes(row.item.id))))
      report.cleanupPending = true; report.success = true
    } else if (mode === 'acl') {
      report.directDatabaseChecks = await remote.evaluate(async () => {
        const results = []
        for (const collection of ['user_profiles', 'training_records_v1']) {
          for (const action of ['read', 'updateMissing']) {
            try {
              const target = wx.cloud.database().collection(collection)
              if (action === 'read') await target.limit(1).get()
              else await target.doc('stage6check_missing_non_upsert_' + Date.now()).update({ data: { stage6PermissionProbe: true } })
              results.push({ collection, action, denied: false })
            } catch (error) { results.push({ collection, action, denied: /permission|权限|不允许|无权/i.test(error.errMsg || error.message || ''), code: error.errCode || error.code || null }) }
          }
        }
        return results
      })
      assert.equal(report.directDatabaseChecks.length, 4)
      assert.ok(report.directDatabaseChecks.every(row => row.denied))
      report.cloudFunctionReadSucceeded = true; report.success = true
    } else if (mode === 'cleanup-check') {
      const { ids } = JSON.parse(fs.readFileSync(path.join(folder, 'fixture-manifest.json'), 'utf8'))
      report.remainingFixtures = existing.filter(row => Object.values(ids).includes(row.item.id)).length
      report.success = report.remainingFixtures === 0
    } else throw Error('Unknown mode')
    report.allRequestsHaveIds = report.requests.every(row => !!row.requestId)
  } catch (error) { report.success = false; report.error = String(error.stack || error).slice(0, 2000) }
  finally {
    fs.writeFileSync(path.join(folder, mode + '-result.json'), JSON.stringify(report, null, 2)); remote.close()
    const { requests, error, ...summary } = report; console.log(JSON.stringify({ ...summary, requestCount: requests.length, ...(error ? { error: error.split('\n')[0] } : {}) }))
    if (!report.success) process.exitCode = 1
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1 })
