// Native simulator acceptance on isolated synthetic local data. No cloud training writes.
const fs = require('node:fs'), path = require('node:path'), { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), qa = 'qa-stage5-types-20261028', folder = path.join(root, '.impeccable/review/stage5-types')
const pause = () => new Promise(resolve => setTimeout(resolve, 500))
async function main() {
  const app = await connect(), mocks = new Set()
  const saved = await app.evaluate(() => { const keys = wx.getStorageInfoSync().keys, a = getApp(); return {
    keys: ['USER_OPENID', 'USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT'].map(key => ({ key, present: keys.includes(key), value: wx.getStorageSync(key) })),
    globalData: { authenticated: a.globalData.authenticated, openid: a.globalData.openid, localReady: a.globalData.localReady, sessionRestoring: a.globalData.sessionRestoring,
      sessionRestoreFailed: a.globalData.sessionRestoreFailed }, remembered: a._rememberedOpenid, version: a.getSessionVersion() } })
  if (process.env.TIEPU_UI_PRIVATE_BACKUP) {
    const file = path.resolve(process.env.TIEPU_UI_PRIVATE_BACKUP), relative = path.relative(root, file)
    if (!relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) { app.close(); throw Error('Private backup must be outside the source tree') }
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(saved))
  }
  const report = { verifiedAt: new Date().toISOString(), batch: 'stage5-set-types', syntheticLocalData: true, cloudWrites: false, physicalDevices: 0 }
  async function route(url) { await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function method(name, ...args) { const p = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: p.pageId, method: name, args }) }
  async function state() { return app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return { summary: p.data.summary, workout: p.data.workout, tools: p.data.weightTools,
    records: p.data.recordEntries, entries: p.data.exerciseEntries, mode: p.data.mode, exercises: p.data.exercises, error: p.data.errorText } }) }
  async function capture(name, selector, offset = -20) {
    await app.send('App.callWxMethod', { method: 'pageScrollTo', args: [selector ? { selector, offsetTop: offset, duration: 0 } : { scrollTop: 0, duration: 0 }] }); await pause()
    fs.mkdirSync(folder, { recursive: true }); await app.screenshot(path.join(folder, name + '.png')); console.log('capture ' + name)
  }
  async function mock(name, result) { await app.send('App.mockWxMethod', { method: name, result }); mocks.add(name) }
  const event = value => ({ currentTarget: { dataset: { value } } })
  async function rowField(entry, row, field, value) { await method('onField', { currentTarget: { dataset: { entry, row, field } }, detail: { value } }) }
  try {
    await app.evaluate(() => {
      const a = getApp()
      if (typeof wx.showModal !== 'function' || typeof wx.showActionSheet !== 'function') throw Error('Native APIs unavailable; recompile the simulator before acceptance')
      a.__tiepuStage5TypeNativeOriginals = { showModal: wx.showModal, showActionSheet: wx.showActionSheet }
    })
    await app.evaluate(qa => {
      const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++; a.globalData.authenticated = false; a.globalData.openid = ''
      a.globalData.sessionRestoring = false; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); for (const key of ['USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT']) wx.removeStorageSync(key)
      wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'B', chosen: true })
    }, qa)
    await mock('showModal', { confirm: true, cancel: false })
    await route('/pkg-training/pages/routine/routine?templates=1'); await method('onTemplate', { currentTarget: { dataset: { id: 'upper-machines' } } })
    await method('onTitle', { detail: { value: '演示 · 热身与正式分开记录' } })
    for (const index of [0, 1]) {
      await method('onField', { currentTarget: { dataset: { index, field: 'sets' } }, detail: { value: '4' } })
      await method('onRepsMeaning', { currentTarget: { dataset: { index } }, detail: { value: '2' } })
    }
    await method('onGroup', { currentTarget: { dataset: { index: 0 } } })
    for (const [position, value] of [[0, '1'], [3, '2']]) await method('onSetKind', { currentTarget: { dataset: { index: 1, position } }, detail: { value } })
    let s = await state()
    if (!s.exercises.slice(0, 2).every(ex => ex.setKinds.join(',') === 'warmup,work,work,cooldown')) throw Error('Paired routine kinds were not mirrored')
    await method('onSetTypes', { currentTarget: { dataset: { index: 1 } } }); await capture('routine-round-types', '#routine-set-types-1')
    await method('onSave')
    const routine = await app.evaluate(qa => wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).routines[0].id, qa)
    report.routineKindsAndPairMirroring = true
    await route('/pkg-training/pages/workout/workout?routine=' + routine); await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    s = await state(); const first = s.workout, ex = first.exercises[0], originalRowIds = ex.rows.map(row => row.id).join(',')
    for (const [index, weight] of [[0, '20'], [1, '40'], [2, '50'], [3, '5']]) {
      await rowField(ex.id, ex.rows[index].id, 'weight', weight); await rowField(ex.id, ex.rows[index].id, 'reps', '10')
      await method('onToggle', { currentTarget: { dataset: { entry: ex.id, row: ex.rows[index].id } } })
    }
    await method('onFinish'); s = await state()
    if (s.summary.work !== 2 || s.summary.warmup !== 1 || s.summary.cooldown !== 1 || !s.workout.exercises[0].loadText.includes('900 kg')) throw Error('Mixed set summary or volume is wrong')
    report.mixedSummaryAndVolume = true
    await capture('mixed-set-rows', '#set-' + ex.rows[0].id)
    await route('/pkg-training/pages/history/history?exercise=' + ex.exerciseId); s = await state()
    if (s.records.length !== 1 || s.records[0].weight !== 50 || s.records[0].reps !== 10 || s.entries[0].sets !== 2) throw Error('Record mixed in warmups or wrong repetitions')
    report.formalRecordOnly = true; await capture('formal-record-and-volume')
    await route('/pkg-training/pages/workout/workout?id=' + first.id); await method('onEditHistory')
    // Both sheets deliberately select index 2: open type menu, then choose cooldown.
    await mock('showActionSheet', { tapIndex: 2 })
    await method('onSetMenu', { currentTarget: { dataset: { entry: ex.id, row: ex.rows[2].id } } })
    if ((await state()).summary.cooldown !== 2) throw Error('Set-type action sheets did not update the selected row')
    await method('setRowKind', ex.id, ex.rows[2].id, 'warmup'); s = await state()
    if (s.summary.work !== 1 || s.summary.warmup !== 2 || s.workout.exercises[0].rows.map(row => row.id).join(',') !== originalRowIds || !s.workout.exercises[0].rows[2].done) throw Error('Correction lost row identity or completion')
    await method('onEditHistory'); await method('onFeedback', event('hard'))
    await route('/pkg-training/pages/history/history?exercise=' + ex.exerciseId); s = await state()
    if (s.records.length !== 1 || s.records[0].weight !== 40 || !s.entries[0].loadText.includes('400 kg') || s.entries[0].sets !== 1) throw Error('Correction did not recalculate history')
    report.correctionRecalculatesFacts = true; await capture('corrected-record')
    await route('/pkg-training/pages/workout/workout?routine=' + routine); await method('onRecovery', event('good')); await method('onDecision', event('apply'))
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart'); s = await state()
    if (!s.workout.appliedAdjustment || !s.workout.exercises.slice(0, 2).every(ex => ex.rows.map(row => row.kind).join(',') === 'warmup,work,cooldown')) throw Error('Lighter plan removed a non-formal row')
    report.lighterKeepsWarmupsAndCooldown = true
    const nextEx = s.workout.exercises[0]
    if (nextEx.rows[0].weight !== 20 || nextEx.rows[1].weight !== 40) throw Error('Mixed-kind prefill chose the wrong previous row')
    await method('onWeightTools', { currentTarget: { dataset: { entry: nextEx.id } } }); await method('onWeightRow', { detail: { value: '1' } })
    s = await state(); if (s.tools.kind !== 'work' || s.tools.history.length !== 1 || s.tools.history[0].weight !== 40) throw Error('Weight tools mixed warmup history into a formal row')
    report.weightReferenceUsesSelectedKind = true; await method('onAbandon')
    await app.evaluate(qa => wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'A', chosen: true }), qa)
    await route('/pkg-training/pages/workout/workout?id=' + first.id); s = await state()
    if (s.mode !== 'A' || s.summary.work !== 1 || s.summary.warmup !== 2) throw Error('Beginner view could not read mixed types')
    report.beginnerReadsMixedTypes = true; report.success = true
  } finally {
    for (const name of mocks) await app.send('App.mockWxMethod', { method: name }).catch(() => {})
    report.nativeApisRestored = await app.evaluate(() => {
      const a = getApp(), originals = a.__tiepuStage5TypeNativeOriginals
      if (!originals) return false
      for (const name of Object.keys(originals)) wx[name] = originals[name]
      const restored = Object.keys(originals).every(name => typeof wx[name] === 'function' && wx[name] === originals[name])
      delete a.__tiepuStage5TypeNativeOriginals; return restored
    })
    await app.evaluate((saved, qa) => {
      for (const row of saved.keys) { if (row.present) wx.setStorageSync(row.key, row.value); else wx.removeStorageSync(row.key) }
      for (const prefix of ['EXPERIENCE_MODE_V1_', 'TRAINING_JOURNAL_V1_', 'TRAINING_BACKUP_CONSENT_V1_', 'TRAINING_REST_V1_', 'TRAINING_INPUT_PREFS_V1_']) wx.removeStorageSync(prefix + qa)
      const a = getApp(); Object.assign(a.globalData, saved.globalData); a._rememberedOpenid = saved.remembered; a._sessionVersion = saved.version
      a.globalData.sessionRestorePromise = Promise.resolve({ success: saved.globalData.authenticated })
    }, saved, qa)
    await route('/pages/shell/shell')
    report.originalStateRestored = await app.evaluate(saved => { const keys = wx.getStorageInfoSync().keys; return saved.keys.every(row => keys.includes(row.key) === row.present &&
      (!row.present || JSON.stringify(wx.getStorageSync(row.key)) === JSON.stringify(row.value))) && getApp().globalData.authenticated === saved.globalData.authenticated && getApp().globalData.openid === saved.globalData.openid }, saved)
    app.close(); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report))
    if (!report.originalStateRestored) throw Error('Original data restoration not verified')
    if (!report.nativeApisRestored) throw Error('Native APIs restoration not verified')
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1 })
