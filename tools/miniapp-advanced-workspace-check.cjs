// Real DevTools UI, synthetic local account only; no cloud writes or personal record edits.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), crypto = require('node:crypto')
const { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), qa = 'qa-advanced-workspace-20261101', folder = path.join(root, '.impeccable/review/advanced-workspace')
const privateFolder = path.resolve(process.env.TIEPU_STAGE6_PRIVATE_DIR || ''), relative = path.relative(root, privateFolder)
if (!process.env.TIEPU_STAGE6_PRIVATE_DIR || !relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) throw Error('Set a private folder outside the project')
const pause = () => new Promise(resolve => setTimeout(resolve, 500)), event = data => ({ currentTarget: { dataset: data } })
const hash = data => crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex')
async function main() {
  const app = await connect(), report = { verifiedAt: new Date().toISOString(), syntheticLocalData: true, cloudWrites: false, physicalDevices: 0 }
  const before = await app.evaluate(() => wx.getStorageInfoSync().keys.sort().map(key => [key, wx.getStorageSync(key)]))
  const saved = await app.evaluate(() => { const a = getApp(); a.__advancedNativeOriginals = { showModal: wx.showModal }; return {
    globalData: { authenticated: a.globalData.authenticated, openid: a.globalData.openid, localReady: a.globalData.localReady, sessionRestoring: a.globalData.sessionRestoring, sessionRestoreFailed: a.globalData.sessionRestoreFailed }, remembered: a._rememberedOpenid, version: a.getSessionVersion() } })
  fs.mkdirSync(privateFolder, { recursive: true }); fs.writeFileSync(path.join(privateFolder, 'advanced-workspace-before-private.json'), JSON.stringify({ before, saved }))
  async function route(url) { await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function panel(name, ...args) { return app.evaluate((name, args) => getCurrentPages().slice(-1)[0].selectComponent('#panel-0')[name](...args), name, args) }
  async function data() { return app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#panel-0').data) }
  async function method(name, ...args) { const page = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: page.pageId, method: name, args }) }
  async function capture(name, scroll = 0) { await app.evaluate(scroll => { wx.hideToast(); const p = getCurrentPages().slice(-1)[0]; if (p.route === 'pages/shell/shell') p.setData({ 'scrollTop[0]': scroll }); else wx.pageScrollTo({ scrollTop: scroll, duration: 0 }) }, scroll); await pause(); fs.mkdirSync(folder, { recursive: true }); await app.screenshot(path.join(folder, name + '.png')) }
  try {
    await app.evaluate(qa => { const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++; a.globalData.authenticated = false; a.globalData.openid = ''; a.globalData.sessionRestoring = false; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); for (const key of ['USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT']) wx.removeStorageSync(key)
      wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'B', chosen: true })
    }, qa)
    await route('/pages/shell/shell'); let s = await data(); assert.equal(s.routines.length, 0); await capture('empty-training')
    await panel('onSection', event({ section: 'plan' })); await panel('onProgramme', event({ id: 'ppl' })); s = await data()
    assert.equal(s.routines.length, 3); await panel('onProgramme', event({ id: 'ppl' })); assert.equal((await data()).routines.length, 3)
    report.programmeInstallIdempotent = true; await capture('programme-routines')
    await panel('onScheduleEdit'); await panel('onScheduleMode', event({ mode: 'weekly' }))
    const weekday = (new Date().getDay() + 6) % 7 + 1
    for (const r of s.routines) await panel('onScheduleDay', event({ id: r.id, day: weekday }))
    await panel('onScheduleSave'); s = await data(); assert.equal(s.schedule.mode, 'weekly'); assert.equal(s.dayItems.length, 3)
    report.weeklyScheduleSaved = true; await capture('weekly-schedule')
    const bounds = await app.evaluate(() => new Promise(resolve => { const p = getCurrentPages().slice(-1)[0].selectComponent('#panel-0'); wx.createSelectorQuery().in(p).select('.advanced-week').boundingClientRect().selectAll('.advanced-day').boundingClientRect().exec(resolve) }))
    assert.equal(bounds[1].length, 7); assert.ok(bounds[1].every(r => r.right <= bounds[0].right + 1 && r.left >= bounds[0].left - 1), 'Week controls overflow their container'); report.sevenDayControlsFit = true
    await panel('onScheduleEdit'); await panel('onScheduleMode', event({ mode: 'rotation' })); await panel('onScheduleMove', event({ id: s.routines[1].id, direction: -1 })); await panel('onScheduleSave')
    s = await data(); assert.equal(s.schedule.next.id, s.routines[1].id); report.rotationOrderSaved = true
    await panel('onSection', event({ section: 'train' })); await capture('training-home'); await panel('onResume'); await pause()
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const active = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.workout), ex = active.exercises[0], row = ex.rows.at(-1)
    for (const [field, value] of [['weight', '25'], ['reps', '10']]) await method('onField', { ...event({ entry: ex.id, row: row.id, field }), detail: { value } })
    await method('onAppendSet', event({ entry: ex.id }))
    let current = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.workout)
    assert.equal(current.exercises[0].rows.length, ex.rows.length + 1); assert.equal(current.exercises[0].rows.at(-1).weight, 25); assert.equal(current.exercises[0].rows.at(-1).done, false)
    report.quickExtraSet = true; await capture('quick-record')
    await app.send('App.mockWxMethod', { method: 'showModal', result: { confirm: true, cancel: false } })
    await method('onToggle', event({ entry: ex.id, row: row.id })); await method('onFinish'); await pause()
    current = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.workout); assert.equal(current.status, 'finished')
    await app.evaluate((qa, id) => { const key = 'TRAINING_JOURNAL_V1_' + qa, state = wx.getStorageSync(key), source = state.sessions.find(s => s.id === id)
      for (let i = 1; i <= 5; i++) { const copy = JSON.parse(JSON.stringify(source)), d = new Date(); d.setDate(d.getDate() - i * 2); copy.id = 'qa-older-' + i; copy.startedAt = d.getTime(); copy.finishedAt = d.getTime() + 1000; copy.feedback = null
        for (const ex of copy.exercises) ex.rows.forEach(row => { row.done = true; row.kind = 'work'; row.weight = 25 - i * 2.5; row.reps = 10; row.skipped = false }); state.sessions.push(copy) }
      wx.setStorageSync(key, state)
    }, qa, current.id)
    await route('/pages/shell/shell'); await panel('onSection', event({ section: 'progress' })); s = await data()
    assert.equal(s.overview.totalSessions, 6); assert.ok(s.overview.choices.length >= 3); assert.ok(s.progressTrend.points.length > 1)
    report.progressFromRealModuleFacts = true; await capture('progress-overview'); await capture('exercise-trend', 700)
    await panel('onProgressMetric', event({ metric: 'volume' })); assert.equal((await data()).progressTrend.metric, 'volume'); report.metricSwitchWorks = true
    await app.evaluate(qa => wx.setStorageSync('USER_OPENID', qa + '-other'), qa); await panel('refreshTrainingEntry'); s = await data()
    assert.equal(s.overview.totalSessions, 0); assert.equal(s.routines.length, 0); assert.equal(s.progressTrend, null); report.accountIsolation = true
    report.success = true
  } finally {
    await app.send('App.mockWxMethod', { method: 'showModal' }).catch(() => {})
    await app.evaluate((before, saved, qa) => {
      const a = getApp(); if (a.__advancedNativeOriginals) { wx.showModal = a.__advancedNativeOriginals.showModal; delete a.__advancedNativeOriginals }
      const originalKeys = before.map(([key]) => key)
      for (const key of wx.getStorageInfoSync().keys) if (key.includes(qa) && !originalKeys.includes(key)) wx.removeStorageSync(key)
      for (const key of ['USER_OPENID', 'USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT']) { const row = before.find(([name]) => name === key); if (row) wx.setStorageSync(key, row[1]); else wx.removeStorageSync(key) }
      Object.assign(a.globalData, saved.globalData); a._rememberedOpenid = saved.remembered; a._sessionVersion = saved.version; a.globalData.sessionRestorePromise = Promise.resolve({ success: saved.globalData.authenticated })
    }, before, saved, qa)
    await route('/pages/shell/shell')
    const after = await app.evaluate(() => wx.getStorageInfoSync().keys.sort().map(key => [key, wx.getStorageSync(key)]))
    report.entireOriginalStorageRestored = hash(before) === hash(after); report.nativeModalRestored = await app.evaluate(() => typeof wx.showModal === 'function')
    fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify(report, null, 2)); app.close(); console.log(JSON.stringify(report))
    if (!report.entireOriginalStorageRestored || !report.nativeModalRestored) throw Error('Original state restoration failed')
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1 })
