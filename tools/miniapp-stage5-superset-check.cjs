// Local native acceptance with synthetic QA state, original API references and finally restoration.
const fs = require('node:fs'), path = require('node:path'), { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), qa = 'qa-stage5-superset-20261029', folder = path.join(root, '.impeccable/review/stage5-superset')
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
  const report = { verifiedAt: new Date().toISOString(), batch: 'stage5-superset', syntheticLocalData: true, cloudWrites: false, physicalDevices: 0 }
  async function route(url) { await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function method(name, ...args) { const p = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: p.pageId, method: name, args }) }
  async function state() { return app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return { workout: p.data.workout, summary: p.data.summary, groups: p.data.groupProgress,
    next: p.data.next, resting: p.data.resting, error: p.data.errorText, timer: p.selectComponent('#rest-timer') && p.selectComponent('#rest-timer').data,
    deadline: p.selectComponent('#rest-timer') && p.selectComponent('#rest-timer').deadline } }) }
  async function capture(name, selector) {
    await app.send('App.callWxMethod', { method: 'pageScrollTo', args: [selector ? { selector, offsetTop: -20, duration: 0 } : { scrollTop: 0, duration: 0 }] }); await pause()
    fs.mkdirSync(folder, { recursive: true }); await app.screenshot(path.join(folder, name + '.png')); console.log('capture ' + name)
  }
  const rowEvent = (entry, row) => ({ currentTarget: { dataset: { entry, row } } })
  async function field(entry, row, name, value) { await method('onField', { currentTarget: { dataset: { entry, row, field: name } }, detail: { value } }) }
  async function stopRest() { await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#rest-timer').stop()) }
  try {
    await app.evaluate(() => {
      if (typeof wx.showModal !== 'function' || typeof wx.showActionSheet !== 'function') throw Error('Recompile the simulator to restore native APIs before acceptance')
      getApp().__tiepuSupersetNativeOriginals = { showModal: wx.showModal, showActionSheet: wx.showActionSheet }
    })
    await app.evaluate(qa => {
      const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++; a.globalData.authenticated = false; a.globalData.openid = ''
      a.globalData.sessionRestoring = false; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); for (const key of ['USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT']) wx.removeStorageSync(key)
      wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'B', chosen: true })
    }, qa)
    await app.send('App.mockWxMethod', { method: 'showModal', result: { confirm: true, cancel: false } }); mocks.add('showModal')
    await route('/pkg-training/pages/routine/routine?templates=1'); await method('onTemplate', { currentTarget: { dataset: { id: 'upper-machines' } } })
    await method('onTitle', { detail: { value: '演示 · 超级组休息与跳过' } })
    for (const index of [0, 1]) await method('onField', { currentTarget: { dataset: { index, field: 'sets' } }, detail: { value: '2' } })
    await method('onGroup', { currentTarget: { dataset: { index: 0 } } })
    for (const [field, value] of [['betweenRestSeconds', '15'], ['roundRestSeconds', '60']]) await method('onGroupRest', { currentTarget: { dataset: { index: 0, field } }, detail: { value } })
    await capture('separate-rest-settings', '#superset-rest-0'); await method('onSave')
    const routine = await app.evaluate(qa => wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).routines[0].id, qa)
    await route('/pkg-training/pages/workout/workout?routine=' + routine); await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    let s = await state(); const first = s.workout, [a, b] = first.exercises
    await field(a.id, a.rows[0].id, 'weight', '20'); await field(a.id, a.rows[0].id, 'reps', '10'); await method('onToggle', rowEvent(a.id, a.rows[0].id))
    s = await state(); const firstDeadline = s.workout.restState.active.deadline
    if (!s.resting || s.workout.restState.active.phase !== 'between' || s.timer.totalSeconds !== 15 || s.next.rowId !== b.rows[0].id) throw Error('Between-action rest or alternating target is wrong')
    report.separateRestPhases = true; await capture('between-action-rest')
    await route('/pkg-training/pages/workout/workout?id=' + first.id); s = await state()
    if (!s.resting || s.deadline !== firstDeadline || s.workout.restState.active.deadline !== firstDeadline) throw Error('Reopen restarted instead of restoring the deadline')
    report.deadlineSurvivesReopen = true
    await stopRest(); await method('skipRow', b.id, b.rows[0].id, true); s = await state()
    if (s.summary.done !== 1 || s.summary.skipped !== 1 || s.workout.restState.active.phase !== 'round' || s.timer.totalSeconds !== 60 || s.groups[0].complete !== 0 || s.groups[0].settled !== 1 || s.next.rowId !== a.rows[1].id) throw Error('Partial round or skip was counted as completion')
    report.skipNotCompletion = true
    await method('onGroupProgress', { currentTarget: { dataset: { id: a.group } } }); await capture('partial-round-and-rest', '#group-progress-' + a.group)
    await method('onToggle', rowEvent(b.id, b.rows[0].id)); s = await state()
    if (s.workout.exercises[1].rows[0].done || s.workout.exercises[1].rows[0].skipped || s.resting || s.next.rowId !== b.rows[0].id) throw Error('Restoring skip marked completion or retained a stale round rest')
    report.restoreReturnsPending = true
    await field(b.id, b.rows[0].id, 'weight', '30'); await field(b.id, b.rows[0].id, 'reps', '10'); await method('onToggle', rowEvent(b.id, b.rows[0].id))
    s = await state(); const roundDeadline = s.workout.restState.active.deadline
    await method('skipRow', a.id, a.rows[1].id, true); await method('skipRow', b.id, b.rows[1].id, true); s = await state()
    if (s.workout.restState.active.deadline !== roundDeadline || s.groups[0].complete !== 1 || s.groups[0].settled !== 2 || s.summary.skipped !== 2) throw Error('Skip-only round started another rest or became complete')
    report.skipOnlyRoundKeepsExistingRest = true
    await stopRest(); await method('onFinish'); s = await state()
    if (s.workout.status !== 'finished' || s.summary.done !== 2 || s.summary.skipped !== 2 || s.workout.restState.active !== null) throw Error('Partial finish lost actual state')
    report.partialFinishPreservesFacts = true; await capture('partial-finish')
    await route('/pkg-training/pages/workout/workout?repeat=' + first.id); await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart'); s = await state()
    if (s.workout.exercises.some(ex => ex.rows.some(row => row.skipped || row.done)) || s.workout.exercises[0].rows[1].weight !== null || s.workout.exercises[0].betweenRestSeconds !== 15 || s.workout.exercises[1].roundRestSeconds !== 60) throw Error('Repeat copied skip/completion or lost settings')
    report.repeatResetsStates = true
    const next = s.workout, ex = next.exercises[0]
    await method('onToggle', rowEvent(ex.id, ex.rows[0].id)); const savedDeadline = (await state()).workout.restState.active.deadline
    await app.evaluate(qa => wx.setStorageSync('USER_OPENID', qa + '-other'), qa); await method('onShow'); s = await state()
    if (s.workout || s.resting) throw Error('Account change retained training data or timer UI')
    await app.evaluate(qa => wx.setStorageSync('USER_OPENID', qa), qa); await route('/pkg-training/pages/workout/workout?id=' + next.id); s = await state()
    if (!s.resting || s.deadline !== savedDeadline) throw Error('Account switch erased or reset original rest')
    report.accountChangeRetainsOriginalDeadline = true; await stopRest(); await method('onAbandon')
    report.success = true
  } finally {
    for (const name of mocks) await app.send('App.mockWxMethod', { method: name }).catch(() => {})
    report.nativeApisRestored = await app.evaluate(() => {
      const a = getApp(), originals = a.__tiepuSupersetNativeOriginals; if (!originals) return false
      for (const name of Object.keys(originals)) wx[name] = originals[name]
      const ok = Object.keys(originals).every(name => typeof wx[name] === 'function' && wx[name] === originals[name]); delete a.__tiepuSupersetNativeOriginals; return ok
    })
    await app.evaluate((saved, qa) => {
      for (const row of saved.keys) { if (row.present) wx.setStorageSync(row.key, row.value); else wx.removeStorageSync(row.key) }
      for (const owner of [qa, qa + '-other']) for (const prefix of ['EXPERIENCE_MODE_V1_', 'TRAINING_JOURNAL_V1_', 'TRAINING_BACKUP_CONSENT_V1_', 'TRAINING_REST_V1_', 'TRAINING_INPUT_PREFS_V1_']) wx.removeStorageSync(prefix + owner)
      const a = getApp(); Object.assign(a.globalData, saved.globalData); a._rememberedOpenid = saved.remembered; a._sessionVersion = saved.version
      a.globalData.sessionRestorePromise = Promise.resolve({ success: saved.globalData.authenticated })
    }, saved, qa)
    await route('/pages/shell/shell')
    report.originalStateRestored = await app.evaluate(saved => { const keys = wx.getStorageInfoSync().keys; return saved.keys.every(row => keys.includes(row.key) === row.present &&
      (!row.present || JSON.stringify(wx.getStorageSync(row.key)) === JSON.stringify(row.value))) && getApp().globalData.authenticated === saved.globalData.authenticated && getApp().globalData.openid === saved.globalData.openid }, saved)
    app.close(); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report))
    if (!report.originalStateRestored || !report.nativeApisRestored) throw Error('Original state or native API restoration not verified')
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1 })
