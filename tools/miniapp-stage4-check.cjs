// Local-only feedback/adjustment acceptance, with isolated QA storage and finally restoration.
const fs = require('node:fs'), path = require('node:path'), { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), qa = 'qa-stage4-20261026', folder = path.join(root, '.impeccable/review/stage4')
const pause = () => new Promise(resolve => setTimeout(resolve, 500))
async function main() {
  const app = await connect(), mocks = new Set()
  const saved = await app.evaluate(() => { const all = wx.getStorageInfoSync().keys, a = getApp(); return {
    keys: ['USER_OPENID', 'USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT'].map(key => ({ key, present: all.includes(key), value: wx.getStorageSync(key) })),
    globalData: { authenticated: a.globalData.authenticated, openid: a.globalData.openid, localReady: a.globalData.localReady,
      sessionRestoring: a.globalData.sessionRestoring, sessionRestoreFailed: a.globalData.sessionRestoreFailed }, remembered: a._rememberedOpenid, version: a.getSessionVersion() } })
  if (process.env.TIEPU_UI_PRIVATE_BACKUP) {
    const file = path.resolve(process.env.TIEPU_UI_PRIVATE_BACKUP), relative = path.relative(root, file)
    if (!relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) { app.close(); throw Error('Private backup must be outside the source tree') }
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(saved))
  }
  async function route(url) { console.log('route ' + url.split('?')[0]); await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function method(name, ...args) { const p = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: p.pageId, method: name, args }) }
  const event = value => ({ currentTarget: { dataset: { value } } })
  async function state() { return app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return { previous: p.data.previous && p.data.previous.id, kind: p.data.adjustmentState && p.data.adjustmentState.kind,
    canDecide: p.data.adjustmentState && p.data.adjustmentState.canDecide, changes: p.data.adjustmentPreview, suggestion: p.data.suggestion && p.data.suggestion.kind, error: p.data.errorText, workout: p.data.workout } }) }
  async function snapshot(id) { return app.evaluate((qa, id) => JSON.stringify(wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).sessions.find(x => x.id === id)), qa, id) }
  async function capture(name, bottom = false) {
    if (bottom) await app.send('App.callWxMethod', { method: 'pageScrollTo', args: [{ scrollTop: 99999, duration: 0 }] })
    await pause(); fs.mkdirSync(folder, { recursive: true }); await app.screenshot(path.join(folder, name + '.png')); console.log('capture ' + name)
  }
  const report = { verifiedAt: new Date().toISOString(), syntheticLocalData: true, cloudWrites: false, physicalDevices: 0 }
  try {
    await app.evaluate(qa => {
      const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++; a.globalData.authenticated = false; a.globalData.openid = ''
      a.globalData.sessionRestoring = false; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); for (const key of ['USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT']) wx.removeStorageSync(key)
      wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'B', chosen: true })
    }, qa)
    console.log('initialized isolated QA state')
    await app.send('App.mockWxMethod', { method: 'showModal', result: { confirm: true, cancel: false } }); mocks.add('showModal')
    await route('/pkg-training/pages/routine/routine?templates=1'); await method('onTemplate', { currentTarget: { dataset: { id: 'upper-machines' } } })
    await method('onTitle', { detail: { value: '演示 · 反馈与透明调整' } }); await method('onGroup', { currentTarget: { dataset: { index: 0 } } }); await method('onSave')
    const routineId = await app.evaluate(qa => wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).routines[0].id, qa)
    await route('/pkg-training/pages/workout/workout?routine=' + routineId); await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const first = await app.evaluate(() => { const item = getCurrentPages().slice(-1)[0].data.workout, ex = item.exercises[0]; return { id: item.id, entry: ex.id, row: ex.rows[0].id } })
    for (const [field, value] of [['weight', '20'], ['reps', '10']]) await method('onField', { currentTarget: { dataset: { entry: first.entry, row: first.row, field } }, detail: { value } })
    await method('onToggle', { currentTarget: { dataset: { entry: first.entry, row: first.row } } }); await method('onFinish')
    await method('onFeedback', event('hard')); await method('onTarget', { detail: { value: '1' } }); await method('onFeedbackReason', { detail: { value: '2' } })
    const feedbackBefore = await snapshot(first.id)
    await method('onFeedback', event('hard')); await method('onFeedbackReason', { detail: { value: '2' } })
    if (await snapshot(first.id) !== feedbackBefore) throw Error('Repeated feedback changed the saved evidence')
    report.feedbackIdempotent = true; await capture('feedback-and-reason', true)
    await route('/pkg-training/pages/workout/workout?routine=' + routineId); await method('onRecovery', event('good'))
    let s = await state()
    if (s.changes.length !== 2 || s.changes.some(x => x.after !== 2 || !x.linked)) throw Error('Action scope or linked superset changes are wrong')
    report.actionScopeAndSuperset = true; await capture('basis-and-differences')
    await method('onDecision', event('apply')); const selected = await snapshot(first.id)
    await method('onDecision', event('apply')); if (await snapshot(first.id) !== selected) throw Error('Repeated decision added another event')
    await method('onDecision', event('undo')); if ((await state()).kind !== 'none') throw Error('Undo did not restore original choice state')
    await method('onDecision', event('apply')); report.decisionIdempotentAndUndoable = true
    await route('/pkg-training/pages/routine/routine?id=' + routineId)
    for (const index of [0, 1]) await method('onField', { currentTarget: { dataset: { index, field: 'sets' } }, detail: { value: '4' } })
    await method('onSave'); await route('/pkg-training/pages/workout/workout?routine=' + routineId)
    if ((await state()).kind !== 'stale') throw Error('Old target version remained selected')
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    s = await state(); if (s.workout || !s.error) throw Error('Stale selection started a workout')
    report.staleVersionBlocked = true; await capture('stale-choice')
    await method('onDecision', event('apply')); await method('onStart')
    s = await state(); const applied = s.workout
    if (!applied.appliedAdjustment || applied.appliedAdjustment.sourceSessionId !== first.id || applied.exercises[0].rows.length !== 3 || applied.exercises[1].rows.length !== 3 || applied.exercises[2].rows.length !== 3) throw Error('New confirmed choice did not apply to the correct actions')
    const appliedBefore = await snapshot(applied.id)
    report.provenanceSaved = true; await capture('applied-once')
    await method('onAbandon'); await route('/pkg-training/pages/workout/workout?routine=' + routineId)
    if ((await state()).kind !== 'used' || (await state()).canDecide) throw Error('Used suggestion became available again')
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    if ((await state()).workout.exercises[0].rows.length !== 4) throw Error('Used suggestion was applied a second time')
    await method('onAbandon'); report.singleUseAfterAbandon = true
    await route('/pkg-training/pages/workout/workout?id=' + first.id)
    await method('onEditRecovery'); await method('onCorrectRecovery', event('poor'))
    // Compare applied provenance only: abandoning intentionally changes that session's status.
    const originalApplied = JSON.parse(appliedBefore).appliedAdjustment, nowApplied = JSON.parse(await snapshot(applied.id)).appliedAdjustment
    if (JSON.stringify(originalApplied) !== JSON.stringify(nowApplied)) throw Error('Correction rewrote already applied provenance')
    await method('onAdjustmentHistory'); await capture('adjustment-audit', true)
    report.correctionsKeepAppliedHistory = true
    await method('onFeedback', event('discomfort')); await route('/pkg-training/pages/workout/workout?routine=' + routineId)
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    if ((await state()).workout || (await state()).suggestion !== 'stop') throw Error('Discomfort entered ordinary load adjustment')
    report.discomfortSeparated = true; await capture('discomfort-separated')
    await route('/pkg-training/pages/workout/workout?id=' + first.id); await method('onFeedback', event('skipped'))
    await route('/pkg-training/pages/workout/workout?routine=' + routineId)
    if ((await state()).suggestion !== 'stop') throw Error('Skipping an answer dismissed unresolved discomfort')
    report.skipDoesNotDismissDiscomfort = true
    await method('onRecovery', event('cleared')); await method('onRecovery', event('skipped'))
    if ((await state()).suggestion !== 'hold' || (await state()).canDecide) throw Error('Skipped answers produced a guessed adjustment')
    report.skippedAnswersNotInferred = true; report.success = true
  } finally {
    for (const name of mocks) await app.send('App.mockWxMethod', { method: name }).catch(() => {})
    await app.evaluate((saved, qa) => {
      for (const row of saved.keys) { if (row.present) wx.setStorageSync(row.key, row.value); else wx.removeStorageSync(row.key) }
      for (const prefix of ['EXPERIENCE_MODE_V1_', 'TRAINING_JOURNAL_V1_', 'TRAINING_BACKUP_CONSENT_V1_', 'TRAINING_REST_V1_']) wx.removeStorageSync(prefix + qa)
      const a = getApp(); Object.assign(a.globalData, saved.globalData); a._rememberedOpenid = saved.remembered; a._sessionVersion = saved.version
      a.globalData.sessionRestorePromise = Promise.resolve({ success: saved.globalData.authenticated })
    }, saved, qa)
    await route('/pages/shell/shell')
    report.originalStateRestored = await app.evaluate(saved => { const keys = wx.getStorageInfoSync().keys; return saved.keys.every(row => keys.includes(row.key) === row.present &&
      (!row.present || JSON.stringify(wx.getStorageSync(row.key)) === JSON.stringify(row.value))) && getApp().globalData.authenticated === saved.globalData.authenticated && getApp().globalData.openid === saved.globalData.openid }, saved)
    app.close(); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report))
    if (!report.originalStateRestored) throw Error('Original data restoration not verified')
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1 })
