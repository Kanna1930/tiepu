const { connect } = require('./miniapp-probe.cjs')
const path = require('node:path')
const fs = require('node:fs')
const { generatePersonalizedPlan } = require('../miniprogram/skills/lzheng-fitness')
const profile = { height: 175, weight: 70, gender: 'male', fitness_level: 'beginner', primary_goal: 'general_fitness', duration_minutes: 45, days_per_week: 3,
  training_mode: 'full_body', training_environment: 'gym', daily_activity: 'mixed', posture_issues: [] }
const plan = generatePersonalizedPlan(profile); plan.planId = 'qa_review_plan'; plan.planName = '演示 · 四周训练计划'
const owner = 'qa-review-20261023', folder = path.resolve(__dirname, '../.impeccable/review')
const pause = () => new Promise(resolve => setTimeout(resolve, 900))
async function main() {
  const app = await connect(), errors = [], mockedMethods = new Set()
  async function mock(method, result) { await app.send('App.mockWxMethod', { method, result }); mockedMethods.add(method) }
  await app.send('App.enableLog')
  const backup = await app.evaluate(() => {
    const keys = ['USER_OPENID', 'USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT'], all = wx.getStorageInfoSync().keys
    const a = getApp()
    return { keys: keys.map(key => ({ key, present: all.includes(key), value: wx.getStorageSync(key) })),
      globalData: { authenticated: a.globalData.authenticated, openid: a.globalData.openid, localReady: a.globalData.localReady, sessionRestoring: a.globalData.sessionRestoring, sessionRestoreFailed: a.globalData.sessionRestoreFailed },
      remembered: a._rememberedOpenid, version: a.getSessionVersion() }
  })
  if (process.env.TIEPU_UI_PRIVATE_BACKUP) {
    const backupPath = path.resolve(process.env.TIEPU_UI_PRIVATE_BACKUP)
    if (backupPath.startsWith(path.resolve(__dirname, '..') + path.sep)) throw Error('UI recovery backup must be outside the source tree')
    fs.mkdirSync(path.dirname(backupPath), { recursive: true }); fs.writeFileSync(backupPath, JSON.stringify(backup))
  }
  async function route(url) { await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function method(name, ...args) { const page = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: page.pageId, method: name, args }) }
  async function capture(name) { await pause(); const file = path.join(folder, name + '.png'); await app.screenshot(file); console.log(JSON.stringify({ capture: file })) }
  try {
    await app.evaluate(qa => {
      const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++
      a.globalData.authenticated = false; a.globalData.openid = ''; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestoring = false
      a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); wx.removeStorageSync('CURRENT_USER_PLAN'); wx.removeStorageSync('USER_PROFILE'); wx.removeStorageSync('PROFILE_SNAPSHOT')
      wx.removeStorageSync('EXPERIENCE_MODE_V1_' + qa); wx.removeStorageSync('TRAINING_JOURNAL_V1_' + qa)
    }, owner)
    await route('/pages/shell/shell'); await capture('phone-mode-choice')
    await method('onChooseMode', { currentTarget: { dataset: { mode: 'A' } } }); await capture('phone-a-home')
    await method('onChooseMode', { currentTarget: { dataset: { mode: 'B' } } }); await capture('stage1-b-empty')
    await route('/pkg-training/pages/routine/routine?templates=1'); await capture('stage1-template-picker')
    const templateBefore = await app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return { options: p.data.templates.length, actions: p.data.exercises.length } })
    if (templateBefore.options !== 2 || templateBefore.actions !== 0) throw Error('Template chooser missing on first use')
    await method('onTemplate', { currentTarget: { dataset: { id: 'upper-machines' } } }); await capture('stage1-template-draft')
    const templateAfter = await app.evaluate(qa => { const p = getCurrentPages().slice(-1)[0], journal = wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa); return { actions: p.data.exercises.length, unsaved: !journal || !journal.routines.length, fromTemplate: p.data.fromTemplate } }, owner)
    if (templateAfter.actions !== 3 || !templateAfter.unsaved || !templateAfter.fromTemplate) throw Error('Template draft saved prematurely or failed to load')
    await app.evaluate((p, data, qa) => { wx.setStorageSync('USER_PROFILE', p); wx.setStorageSync('CURRENT_USER_PLAN', data); wx.setStorageSync('PROFILE_SNAPSHOT', { owner: qa, profile: p, activePlan: data, updatedAt: 100, pending: true, revision: null }) }, profile, plan, owner)
    await route('/pages/shell/shell'); await method('onChooseMode', { currentTarget: { dataset: { mode: 'B' } } }); await capture('phone-b-home')
    await route('/pkg-training/pages/routine/routine')
    await method('onTitle', { detail: { value: '演示 · 上肢超级组' } })
    const indices = await app.evaluate(() => { const choices = getCurrentPages().slice(-1)[0].data.choices; return [choices.findIndex(ex => ex.id === 'chest_press_machine'), choices.findIndex(ex => ex.id === 'seated_row_machine')] })
    for (const index of indices) await method('onAdd', { detail: { value: index } })
    await method('onRepsMeaning', { currentTarget: { dataset: { index: 0 } }, detail: { value: '1' } })
    await method('onGroup', { currentTarget: { dataset: { index: 0 } } }); await capture('phone-routine-editor')
    // This controller save only touches the isolated QA owner's local storage; cloud sync is disabled.
    await app.evaluate(() => { const page = getCurrentPages().slice(-1)[0]; page.onSave() }); await pause()
    const routine = await app.evaluate(qa => wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).routines[0].id, owner)
    await route('/pkg-training/pages/workout/workout?routine=' + routine)
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart'); await pause()
    const repetitionConvention = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.workout.exercises[0].repsMeaning)
    if (repetitionConvention !== 'per_side') throw Error('Repetition convention missing from workout snapshot')
    const data = await app.evaluate(() => { const item = getCurrentPages().slice(-1)[0].data.workout, ex = item.exercises[0]; return { sessionId: item.id, entry: ex.id, row: ex.rows[0].id } })
    for (const [field, value] of [['weight', '20'], ['reps', '10']]) await method('onField', { currentTarget: { dataset: { entry: data.entry, row: data.row, field } }, detail: { value } })
    await method('onToggle', { currentTarget: { dataset: { entry: data.entry, row: data.row } } }); await capture('phone-b-workout')
    await mock('showActionSheet', { tapIndex: 0 })
    const secondRow = await app.evaluate(() => { const ex = getCurrentPages().slice(-1)[0].data.workout.exercises[0]; return { entry: ex.id, row: ex.rows[1].id } })
    await method('onSetMenu', { currentTarget: { dataset: secondRow } })
    const copied = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.workout.exercises[0].rows[1])
    if (copied.weight !== 20 || copied.reps !== 10 || copied.done || copied.rir !== null) throw Error('Set menu did not copy values without marking complete')
    const rowLayout = await app.evaluate(() => new Promise(resolve => wx.createSelectorQuery().select('.training-set-compact').boundingClientRect().selectAll('.training-set-compact .training-input').boundingClientRect().select('.training-set-check').boundingClientRect().exec(resolve)))
    if (rowLayout[2].right > rowLayout[0].right + 1 || rowLayout[2].width < 44 || rowLayout[1][0].right > rowLayout[1][1].left + 1) throw Error('Compact row overflow or undersized completion control')
    await method('onJumpNext'); await capture('phone-superset-next-action')
    const progress = await app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return { done: p.data.summary.done, resting: p.data.resting, next: p.data.next.entryId !== p.data.workout.exercises[0].id } })
    if (progress.done !== 1 || progress.resting || !progress.next) throw Error('Superset UI did not alternate without a rest between paired actions')
    await mock('showModal', { confirm: true, cancel: false })
    await method('onFinish'); await pause()
    await method('onFeedback', { currentTarget: { dataset: { value: 'hard' } } })
    await method('onTarget', { detail: { value: 1 } }); await method('onFeedback', { currentTarget: { dataset: { value: 'hard' } } })
    await route('/pkg-training/pages/workout/workout?id=' + data.sessionId)
    const restoredTarget = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.feedbackTargetIndex)
    if (restoredTarget !== 1) throw Error('Saved feedback target was not restored')
    await app.send('App.callWxMethod', { method: 'pageScrollTo', args: [{ scrollTop: 99999, duration: 0 }] }); await capture('phone-training-feedback')
    await route('/pkg-training/pages/workout/workout?routine=' + routine)
    await method('onRecovery', { currentTarget: { dataset: { value: 'poor' } } }); await capture('phone-next-training')
    const changes = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.adjustmentPreview.map(row => [row.before, row.after]))
    if (!changes.length || changes.some(([before, after]) => after !== before - 1)) throw Error('Adjustment preview did not show actual target changes')
    await method('onDecision', { currentTarget: { dataset: { value: 'apply' } } })
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const applied = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.workout.exercises.map(ex => ex.rows.length))
    if (applied.some(count => count !== 2)) throw Error('Accepted lighter superset was not applied')
    // Finish a separate QA session to verify the discomfort acknowledgement route.
    const activeRow = await app.evaluate(() => { const ex = getCurrentPages().slice(-1)[0].data.workout.exercises[0]; return { entry: ex.id, row: ex.rows[0].id } })
    await method('onToggle', { currentTarget: { dataset: activeRow } }); await method('onFinish'); await pause()
    await method('onFeedback', { currentTarget: { dataset: { value: 'discomfort' } } })
    await route('/pkg-training/pages/workout/workout?routine=' + routine); await capture('phone-discomfort-recovery')
    await method('onRecovery', { currentTarget: { dataset: { value: 'cleared' } } })
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const recovered = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.workout.status === 'active')
    if (!recovered) throw Error('Explicit recovery acknowledgement could not start a new workout')
    await route('/pkg-training/pages/history/history'); await capture('phone-history')
    await route('/pkg-training/pages/history/history?exercise=chest_press_machine'); await capture('phone-exercise-history')
    const exerciseHistory = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.exerciseEntries.length)
    if (exerciseHistory < 1) throw Error('Completed formal sets missing from exercise history')
    await route('/pkg-training/pages/workout/workout?id=' + data.sessionId)
    await mock('setClipboardData', { errMsg: 'setClipboardData:ok' })
    await method('onCopy'); await method('onRepeat'); await pause()
    const repeat = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.specTitle)
    if (repeat !== '演示 · 上肢超级组') throw Error('Repeat did not load the recorded routine snapshot')
    // The separate QA active workout is resumed; no extra workout is started by merely opening repeat.
    await route('/pkg-training/pages/training-tools/training-tools'); await method('onCalculate'); await capture('phone-plate-tools')
    const plateResult = await app.evaluate(() => getCurrentPages().slice(-1)[0].data.result)
    if (!plateResult.exact || plateResult.total !== 60 || plateResult.perSide.join(',') !== '20') throw Error('Plate UI result incorrect')
    await route('/pages/shell/shell'); await capture('phone-b-home')
    await method('selectTab', 3); await capture('phone-b-mine')
    const report = { simulatedData: true, ownerIsolated: true, originalStateRestoredInFinally: true, supersetUi: progress, copiedPreviousSet: true, rowLayout, nextSessionSets: applied, restoredFeedbackTarget: restoredTarget, discomfortRecovery: recovered, exerciseHistoryEntries: exerciseHistory, repeatTitle: repeat, plateResult, errors }
    Object.assign(report, { verifiedAt: new Date().toISOString(), templateBefore, templateAfter, repetitionConvention })
    fs.writeFileSync(path.join(folder, 'ui-check.json'), JSON.stringify(report, null, 2))
    console.log(JSON.stringify({ passed: true, templateBefore, templateAfter, repetitionConvention, supersetUi: progress, nextSessionSets: applied, errors }))
  } finally {
    for (const method of mockedMethods) await app.send('App.mockWxMethod', { method }).catch(() => {})
    await app.evaluate((saved, qa) => {
      for (const item of saved.keys) { if (item.present) wx.setStorageSync(item.key, item.value); else wx.removeStorageSync(item.key) }
      for (const prefix of ['EXPERIENCE_MODE_V1_', 'TRAINING_JOURNAL_V1_', 'TRAINING_BACKUP_CONSENT_V1_']) wx.removeStorageSync(prefix + qa)
      const a = getApp(); Object.assign(a.globalData, saved.globalData); a._rememberedOpenid = saved.remembered; a._sessionVersion = saved.version
      a.globalData.sessionRestorePromise = Promise.resolve({ success: saved.globalData.authenticated })
    }, backup, owner)
    await route('/pages/shell/shell')
    app.close()
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1 })
