// Stage 3 uses isolated synthetic local data. No login or cloud writes.
const fs = require('node:fs'), path = require('node:path')
const { connect } = require('./miniapp-probe.cjs')
const { generatePersonalizedPlan } = require('../miniprogram/skills/lzheng-fitness')
const root = path.resolve(__dirname, '..'), qa = 'qa-stage3-20261026', folder = path.join(root, '.impeccable/review/stage3')
const profile = { height: 175, weight: 70, gender: 'male', fitness_level: 'beginner', primary_goal: 'general_fitness', duration_minutes: 45,
  days_per_week: 3, training_mode: 'full_body', training_environment: 'gym', daily_activity: 'mixed', posture_issues: [] }
const plan = generatePersonalizedPlan(profile); plan.planId = 'qa-stage3-plan'; plan.planName = '演示 · 四周训练计划'
const pause = () => new Promise(resolve => setTimeout(resolve, 600))
async function main() {
  const app = await connect(), mocked = new Set()
  const saved = await app.evaluate(() => {
    const keys = ['USER_OPENID', 'USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT'], all = wx.getStorageInfoSync().keys, a = getApp()
    return { keys: keys.map(key => ({ key, present: all.includes(key), value: wx.getStorageSync(key) })),
      globalData: { authenticated: a.globalData.authenticated, openid: a.globalData.openid, localReady: a.globalData.localReady,
        sessionRestoring: a.globalData.sessionRestoring, sessionRestoreFailed: a.globalData.sessionRestoreFailed }, remembered: a._rememberedOpenid, version: a.getSessionVersion() }
  })
  if (process.env.TIEPU_UI_PRIVATE_BACKUP) {
    const file = path.resolve(process.env.TIEPU_UI_PRIVATE_BACKUP), relative = path.relative(root, file)
    if (!relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) { app.close(); throw Error('Private backup must be outside the source tree') }
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(saved))
  }
  async function route(url) { console.log('route ' + url.split('?')[0]); await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function method(name, ...args) { console.log('action ' + name); const p = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: p.pageId, method: name, args }) }
  async function capture(name) { await pause(); fs.mkdirSync(folder, { recursive: true }); await app.screenshot(path.join(folder, name + '.png')); console.log('capture ' + name) }
  async function mock(name, result) { await app.send('App.mockWxMethod', { method: name, result }); mocked.add(name) }
  const report = { verifiedAt: new Date().toISOString(), syntheticLocalData: true, cloudWrites: false, physicalDevices: 0 }
  try {
    await app.evaluate((qa, profile, plan) => {
      const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++; a.globalData.authenticated = false; a.globalData.openid = ''
      a.globalData.sessionRestoring = false; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); wx.setStorageSync('USER_PROFILE', profile); wx.setStorageSync('CURRENT_USER_PLAN', plan)
      wx.setStorageSync('PROFILE_SNAPSHOT', { owner: qa, profile, activePlan: plan, updatedAt: 100, revision: null, pending: true })
      wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'B', chosen: true })
    }, qa, profile, plan)
    // Seed a genuinely later day using the actual start snapshot; no actual weight is invented.
    await route('/pkg-training/pages/workout/workout?week=0&session=1')
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    await app.evaluate(qa => {
      const key = 'TRAINING_JOURNAL_V1_' + qa, state = wx.getStorageSync(key), item = state.sessions.find(x => x.status === 'active')
      item.status = 'finished'; item.finishedAt = Date.now(); item.exercises.forEach(ex => ex.rows.forEach(row => { row.done = true }))
      wx.setStorageSync(key, state)
    }, qa)
    await route('/pages/shell/shell')
    const next = await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#panel-0').data.nextLocation)
    if (next.weekIndex !== 0 || next.sessionIndex !== 0) throw Error('Earlier unfinished day was skipped')
    report.firstUnfinishedRecommended = true; await capture('advanced-unfinished')
    await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#panel-0').onNext()); await pause()
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const first = await app.evaluate(() => { const item = getCurrentPages().slice(-1)[0].data.workout, ex = item.exercises.find(x => x.kind === 'work'); return { id: item.id, entry: ex.id, row: ex.rows[0].id } })
    await method('onToggle', { currentTarget: { dataset: { entry: first.entry, row: first.row } } })
    const originalRest = await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#rest-timer').deadline)
    const originalWorkout = await app.evaluate((qa, id) => JSON.stringify(wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).sessions.find(x => x.id === id)), qa, first.id)
    await route('/pages/shell/shell'); await method('onChooseMode', { currentTarget: { dataset: { mode: 'A' } } }); await pause()
    const a = await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#panel-0').data.trainingEntry.activeWorkout)
    if (a.id !== first.id) throw Error('Beginner home lost the active session')
    const bounds = await app.evaluate(() => new Promise(resolve => { const home = getCurrentPages().slice(-1)[0].selectComponent('#panel-0'); wx.createSelectorQuery().in(home).select('.home-training-entry').boundingClientRect().select('.home-training-action').boundingClientRect().exec(resolve) }))
    if (!bounds[1] || bounds[1].height < 44 || bounds[1].right > bounds[0].right + 1) throw Error('Beginner training action overflowed or is too small')
    report.beginnerControlBounds = { entryWidth: bounds[0].width, buttonWidth: bounds[1].width, buttonHeight: bounds[1].height }
    await capture('beginner-resume')
    await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#panel-0').onTrainingEntry()); await pause()
    const resumed = await app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return { id: p.data.workout.id, mode: p.data.mode, deadline: p.selectComponent('#rest-timer').deadline } })
    if (resumed.id !== first.id || resumed.mode !== 'A' || resumed.deadline !== originalRest) throw Error('Mode switch reset session or rest')
    await route('/pages/shell/shell'); await method('onChooseMode', { currentTarget: { dataset: { mode: 'B' } } }); await pause()
    const b = await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#panel-0').data.activeWorkout)
    const afterSwitch = await app.evaluate((qa, id) => JSON.stringify(wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).sessions.find(x => x.id === id)), qa, first.id)
    if (b.id !== first.id || afterSwitch !== originalWorkout) throw Error('Mode switch modified recorded data')
    report.sharedSessionAcrossModes = true; report.restDeadlinePreserved = true; report.modeSwitchDoesNotRewriteHistory = true
    await capture('advanced-resume')
    await route('/pkg-training/pages/workout/workout?id=' + first.id); await mock('showModal', { confirm: true, cancel: false }); await method('onFinish')
    await route('/pkg-training/pages/routine/routine?templates=1'); await method('onTemplate', { currentTarget: { dataset: { id: 'upper-machines' } } })
    await method('onTitle', { detail: { value: '演示 · 编辑前安排' } }); await method('onSave'); await pause()
    const routineId = await app.evaluate(qa => wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).routines[0].id, qa)
    await route('/pkg-training/pages/workout/workout?routine=' + routineId); await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const custom = await app.evaluate(() => { const item = getCurrentPages().slice(-1)[0].data.workout, ex = item.exercises[0]; return { id: item.id, entry: ex.id, row: ex.rows[0].id } })
    await method('onToggle', { currentTarget: { dataset: { entry: custom.entry, row: custom.row } } }); await method('onFinish')
    const historyBefore = await app.evaluate((qa, id) => JSON.stringify(wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).sessions.find(x => x.id === id)), qa, custom.id)
    await route('/pkg-training/pages/routine/routine?id=' + routineId); await method('onTitle', { detail: { value: '演示 · 以后使用新安排' } })
    await method('onField', { currentTarget: { dataset: { index: 0, field: 'sets' } }, detail: { value: '5' } })
    await method('onField', { currentTarget: { dataset: { index: 0, field: 'restSeconds' } }, detail: { value: '120' } }); await method('onSave'); await pause()
    const historyAfter = await app.evaluate((qa, id) => JSON.stringify(wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).sessions.find(x => x.id === id)), qa, custom.id)
    if (historyAfter !== historyBefore) throw Error('Routine edit rewrote finished history')
    await route('/pkg-training/pages/workout/workout?routine=' + routineId); await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const updated = await app.evaluate(() => { const ex = getCurrentPages().slice(-1)[0].data.workout.exercises[0]; return { sets: ex.rows.length, rest: ex.restSeconds } })
    if (updated.sets !== 5 || updated.rest !== 120) throw Error('New routine did not apply to future training')
    report.routineEditsPreserveSnapshots = true; report.futureRoutineUpdated = true
    // Explicit synthetic completion fixtures for the full-plan empty state.
    await app.evaluate((qa, plan) => {
      const key = 'TRAINING_JOURNAL_V1_' + qa, state = wx.getStorageSync(key), now = Date.now()
      state.sessions = plan.weeklySchedule.flatMap((week, wi) => week.sessions.map((day, si) => ({ id: 'qa_complete_' + wi + '_' + si, title: '演示 · ' + day.name,
        status: 'finished', startedAt: now, finishedAt: now, updatedAt: now, pending: true, revision: null, source: { type: 'plan', planId: plan.planId, weekIndex: wi, sessionIndex: si },
        exercises: day.sections.flatMap(section => section.exercises.map((ex, ei) => ({ id: 'qa_entry_' + section.type + '_' + ei, exerciseId: ex.id, name: ex.name,
          equipment: ex.equipment, weightMeaning: 'external', kind: section.type === 'main' ? 'work' : section.type === 'activation' ? 'warmup' : 'cooldown',
          rows: Array.from({ length: ex.prescription.sets || 1 }, (_, ri) => ({ id: 'qa_set_' + ei + '_' + ri, done: true, weight: null, reps: null, seconds: null, rir: null })) }))) })))
      wx.setStorageSync(key, state); wx.removeStorageSync('TRAINING_REST_V1_' + qa)
    }, qa, plan)
    await route('/pages/shell/shell')
    const completed = await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#panel-0').data.planComplete)
    if (!completed) throw Error('Finished plan is shown as a new empty plan')
    report.completedPlanState = true; await capture('advanced-complete')
    await method('onChooseMode', { currentTarget: { dataset: { mode: 'A' } } }); await pause(); await capture('beginner-complete')
    report.success = true
  } finally {
    for (const name of mocked) await app.send('App.mockWxMethod', { method: name }).catch(() => {})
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
