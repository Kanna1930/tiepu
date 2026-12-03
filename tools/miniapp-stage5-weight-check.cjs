// Isolated local native acceptance; no cloud training writes or login calls.
const fs = require('node:fs'), path = require('node:path'), { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), qa = 'qa-stage5-weight-20261026', other = qa + '-other'
const folder = path.join(root, '.impeccable/review/stage5-weight'), pause = () => new Promise(resolve => setTimeout(resolve, 500))
async function main() {
  const app = await connect(), mocks = new Set()
  const saved = await app.evaluate(() => { const keys = wx.getStorageInfoSync().keys, a = getApp(); return {
    keys: ['USER_OPENID', 'USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT'].map(key => ({ key, present: keys.includes(key), value: wx.getStorageSync(key) })),
    globalData: { authenticated: a.globalData.authenticated, openid: a.globalData.openid, localReady: a.globalData.localReady,
      sessionRestoring: a.globalData.sessionRestoring, sessionRestoreFailed: a.globalData.sessionRestoreFailed }, remembered: a._rememberedOpenid, version: a.getSessionVersion() } })
  if (process.env.TIEPU_UI_PRIVATE_BACKUP) {
    const file = path.resolve(process.env.TIEPU_UI_PRIVATE_BACKUP), relative = path.relative(root, file)
    if (!relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) { app.close(); throw Error('Private backup must be outside the source tree') }
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(saved))
  }
  const report = { verifiedAt: new Date().toISOString(), batch: 'stage5-weight-input', syntheticLocalData: true, cloudWrites: false, physicalDevices: 0 }
  async function route(url) { await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function method(name, ...args) { const p = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: p.pageId, method: name, args }) }
  async function state() { return app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return { tools: p.data.weightTools, mode: p.data.mode, workout: p.data.workout, error: p.data.errorText, customStep: p.data.customStep } }) }
  async function mock(name, result) { await app.send('App.mockWxMethod', { method: name, result }); mocks.add(name) }
  async function capture(name, entry, extra = 0) {
    await app.send('App.callWxMethod', { method: 'pageScrollTo', args: [{ selector: '#weight-tools-' + entry, offsetTop: -20 + extra, duration: 0 }] }); await pause()
    fs.mkdirSync(folder, { recursive: true }); await app.screenshot(path.join(folder, name + '.png')); console.log('capture ' + name)
  }
  async function createRoutine() {
    await route('/pkg-training/pages/routine/routine?templates=1'); await method('onTemplate', { currentTarget: { dataset: { id: 'upper-machines' } } })
    await method('onTitle', { detail: { value: '演示 · 助力重量录入' } })
    await method('onMeaning', { currentTarget: { dataset: { index: 0 } }, detail: { value: '3' } }); await method('onSave')
    return app.evaluate(() => wx.getStorageSync('TRAINING_JOURNAL_V1_' + wx.getStorageSync('USER_OPENID')).routines[0].id)
  }
  async function start(routine) { await route('/pkg-training/pages/workout/workout?routine=' + routine); await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart'); return (await state()).workout }
  async function rowField(entry, row, field, value) { await method('onField', { currentTarget: { dataset: { entry, row, field } }, detail: { value } }) }
  async function data(owner) { return app.evaluate(owner => JSON.stringify(wx.getStorageSync('TRAINING_JOURNAL_V1_' + owner)), owner) }
  try {
    await app.evaluate(qa => {
      const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++; a.globalData.authenticated = false; a.globalData.openid = ''
      a.globalData.sessionRestoring = false; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); for (const key of ['USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT']) wx.removeStorageSync(key)
      wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'B', chosen: true })
    }, qa)
    await mock('showModal', { confirm: true, cancel: false })
    const routine = await createRoutine(), first = await start(routine), a = first.exercises[0]
    await rowField(a.id, a.rows[0].id, 'weight', '20'); await rowField(a.id, a.rows[0].id, 'reps', '10')
    await method('onToggle', { currentTarget: { dataset: { entry: a.id, row: a.rows[0].id } } }); await method('onFinish')
    const current = await start(routine), ex = current.exercises[0], row = ex.rows[1]
    await method('onWeightTools', { currentTarget: { dataset: { entry: ex.id } } }); await method('onWeightRow', { detail: { value: '1' } })
    let s = await state()
    if (s.tools.weight !== null || s.tools.canMinus || s.tools.canPlus || !s.tools.direction.includes('助力越大越省力')) throw Error('Blank or assistance meaning is wrong')
    await method('onWeightStep', { currentTarget: { dataset: { direction: 1 } } }); if (!(await state()).error.includes('空白')) throw Error('Blank weight became zero')
    report.blankIsNotZero = true; report.assistanceDirectionVisible = true
    await method('onWeightStepChoice', { detail: { value: '6' } }); await method('onWeightStepDraft', { detail: { value: '0' } }); await method('onWeightStepSave')
    if (!(await state()).customStep || (await state()).tools.step !== 2.5) throw Error('Invalid step replaced the previous preference')
    await method('onWeightStepDraft', { detail: { value: '0.1' } }); await method('onWeightStepSave')
    await rowField(ex.id, row.id, 'weight', '0.1')
    for (let i = 0; i < 2; i++) await method('onWeightStep', { currentTarget: { dataset: { direction: 1 } } })
    if ((await state()).tools.weight !== 0.3) throw Error('Decimal drift in weight step')
    await method('onWeightRemember'); await method('onWeightStepChoice', { detail: { value: '6' } }); await method('onWeightStepDraft', { detail: { value: '0.2' } }); await method('onWeightStepSave')
    report.customDecimalStep = true
    await capture('decimal-step-and-common', ex.id)
    const history = (await state()).tools.history[0]
    await method('onWeightHistory', { currentTarget: { dataset: { row: history.id } } })
    s = await state(); if (s.tools.weight !== 20 || s.workout.exercises[0].rows[1].done || s.workout.exercises[0].rows[1].reps !== null) throw Error('History fill modified non-weight facts')
    await method('onWeightRemember'); report.historyWeightOnly = true
    await method('onWeightCommon', { currentTarget: { dataset: { weight: '0.3' } } })
    if ((await state()).tools.weight !== 0.3) throw Error('Common weight did not fill target')
    await capture('historical-reference', ex.id, 250)
    await rowField(ex.id, row.id, 'rir', '3'); await mock('showActionSheet', { tapIndex: 0 })
    await method('onSetMenu', { currentTarget: { dataset: { entry: ex.id, row: row.id } } })
    s = await state(); let copied = s.workout.exercises[0].rows[1]
    if (copied.weight !== 20 || copied.reps !== 10 || copied.done || copied.rir !== 3) throw Error('Copy changed completion or copied the wrong fields')
    await mock('showActionSheet', { tapIndex: 1 }); await method('onSetMenu', { currentTarget: { dataset: { entry: ex.id, row: row.id } } })
    copied = (await state()).workout.exercises[0].rows[1]
    if (copied.weight !== null || copied.reps !== null || copied.rir !== null || copied.done) throw Error('Explicit clear failed')
    report.copyAndClear = true
    await route('/pkg-training/pages/workout/workout?id=' + current.id); await method('onWeightTools', { currentTarget: { dataset: { entry: ex.id } } })
    s = await state(); if (s.tools.step !== 0.2 || s.tools.common.join(',') !== '0.3,20') throw Error('Local preferences did not survive page recreation')
    report.preferencesRestored = true
    const beforeSwitch = await data(qa)
    await app.evaluate(qa => wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'A', chosen: true }), qa)
    await route('/pkg-training/pages/workout/workout?id=' + current.id)
    if ((await state()).mode !== 'A' || await data(qa) !== beforeSwitch) throw Error('Mode switch changed training facts')
    report.beginnerReadsSameHistory = true
    await app.evaluate((qa, other) => { wx.setStorageSync('USER_OPENID', other); wx.setStorageSync('EXPERIENCE_MODE_V1_' + other, { mode: 'B', chosen: true }) }, qa, other)
    await method('onWeightStep', { currentTarget: { dataset: { direction: 1 } } })
    if (!(await state()).error.includes('账号已切换') || (await state()).tools) throw Error('Stale account callback retained weights')
    const otherRoutine = await createRoutine(), otherSession = await start(otherRoutine), otherEx = otherSession.exercises[0]
    await method('onWeightTools', { currentTarget: { dataset: { entry: otherEx.id } } })
    s = await state(); if (s.tools.step !== 2.5 || s.tools.common.length || s.tools.history.length || s.tools.weight !== null) throw Error('Account preferences or history leaked')
    if (await data(qa) !== beforeSwitch) throw Error('Other account mutated original QA records')
    report.accountIsolated = true; await capture('empty-other-account', otherEx.id)
    report.success = true
  } finally {
    for (const name of mocks) await app.send('App.mockWxMethod', { method: name }).catch(() => {})
    await app.evaluate((saved, owners) => {
      for (const row of saved.keys) { if (row.present) wx.setStorageSync(row.key, row.value); else wx.removeStorageSync(row.key) }
      for (const owner of owners) for (const prefix of ['EXPERIENCE_MODE_V1_', 'TRAINING_JOURNAL_V1_', 'TRAINING_BACKUP_CONSENT_V1_', 'TRAINING_REST_V1_', 'TRAINING_INPUT_PREFS_V1_']) wx.removeStorageSync(prefix + owner)
      const a = getApp(); Object.assign(a.globalData, saved.globalData); a._rememberedOpenid = saved.remembered; a._sessionVersion = saved.version
      a.globalData.sessionRestorePromise = Promise.resolve({ success: saved.globalData.authenticated })
    }, saved, [qa, other])
    await route('/pages/shell/shell')
    report.originalStateRestored = await app.evaluate(saved => { const keys = wx.getStorageInfoSync().keys; return saved.keys.every(row => keys.includes(row.key) === row.present &&
      (!row.present || JSON.stringify(wx.getStorageSync(row.key)) === JSON.stringify(row.value))) && getApp().globalData.authenticated === saved.globalData.authenticated && getApp().globalData.openid === saved.globalData.openid }, saved)
    app.close(); fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(path.join(folder, 'report.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report))
    if (!report.originalStateRestored) throw Error('Original data restoration not verified')
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1 })
