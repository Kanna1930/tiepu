// Isolated local simulator checks. No login or cloud writes; original state is restored in finally.
const fs = require('node:fs'), path = require('node:path')
const { connect } = require('./miniapp-probe.cjs')
const root = path.resolve(__dirname, '..'), qa = 'qa-rest-recovery-20261025', folder = path.join(root, '.impeccable/review')
const pause = () => new Promise(resolve => setTimeout(resolve, 500))
async function main() {
  const app = await connect()
  const backup = await app.evaluate(() => {
    const keys = ['USER_OPENID', 'USER_PROFILE', 'CURRENT_USER_PLAN', 'PROFILE_SNAPSHOT'], all = wx.getStorageInfoSync().keys, a = getApp()
    return { keys: keys.map(key => ({ key, present: all.includes(key), value: wx.getStorageSync(key) })),
      globalData: { authenticated: a.globalData.authenticated, openid: a.globalData.openid, localReady: a.globalData.localReady,
        sessionRestoring: a.globalData.sessionRestoring, sessionRestoreFailed: a.globalData.sessionRestoreFailed }, remembered: a._rememberedOpenid, version: a.getSessionVersion() }
  })
  if (process.env.TIEPU_UI_PRIVATE_BACKUP) {
    const file = path.resolve(process.env.TIEPU_UI_PRIVATE_BACKUP), relative = path.relative(root, file)
    if (!relative || !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) { app.close(); throw Error('Private recovery backup must be outside the source tree') }
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(backup))
  }
  async function route(url) { await app.send('App.callWxMethod', { method: 'reLaunch', args: [{ url }] }); await pause() }
  async function method(name, ...args) { const page = await app.send('App.getCurrentPage'); return app.send('Page.callMethod', { pageId: page.pageId, method: name, args }) }
  const report = { verifiedAt: new Date().toISOString(), scope: 'native-simulator-page-recreation', syntheticLocalData: true, cloudWrites: false }
  try {
    await app.evaluate(qa => {
      const a = getApp(); a._rememberedOpenid = ''; a._sessionVersion++; a.globalData.authenticated = false; a.globalData.openid = ''
      a.globalData.sessionRestoring = false; a.globalData.sessionRestoreFailed = false; a.globalData.sessionRestorePromise = Promise.resolve({ success: false })
      wx.setStorageSync('USER_OPENID', qa); wx.removeStorageSync('USER_PROFILE'); wx.removeStorageSync('CURRENT_USER_PLAN'); wx.removeStorageSync('PROFILE_SNAPSHOT')
      wx.setStorageSync('EXPERIENCE_MODE_V1_' + qa, { mode: 'B', chosen: true })
    }, qa)
    await route('/pkg-training/pages/routine/routine?templates=1')
    await method('onTemplate', { currentTarget: { dataset: { id: 'upper-machines' } } })
    await method('onTitle', { detail: { value: '演示 · 退出重进恢复' } })
    await method('onSave'); await pause()
    const routineId = await app.evaluate(qa => wx.getStorageSync('TRAINING_JOURNAL_V1_' + qa).routines[0].id, qa)
    await route('/pkg-training/pages/workout/workout?routine=' + routineId)
    await method('onPrepared', { detail: { value: ['ready'] } }); await method('onStart')
    const row = await app.evaluate(() => { const p = getCurrentPages().slice(-1)[0], ex = p.data.workout.exercises[0]; return { sessionId: p.data.workout.id, entry: ex.id, row: ex.rows[0].id } })
    await method('onToggle', { currentTarget: { dataset: { entry: row.entry, row: row.row } } })
    const before = await app.evaluate(qa => { const p = getCurrentPages().slice(-1)[0], timer = p.selectComponent('#rest-timer'); return { deadline: timer.deadline,
      total: timer.data.totalSeconds, visible: timer.data.visible, saved: !!wx.getStorageSync('TRAINING_REST_V1_' + qa) } }, qa)
    if (!before.visible || !before.saved) throw Error('Initial rest not saved')
    await route('/pkg-training/pages/workout/workout?id=' + row.sessionId)
    const after = await app.evaluate(() => { const p = getCurrentPages().slice(-1)[0], timer = p.selectComponent('#rest-timer'); return {
      deadline: timer.deadline, remaining: timer.data.remaining, visible: timer.data.visible, done: p.data.summary.done, status: p.data.workout.status } })
    if (!after.visible || after.deadline !== before.deadline || after.remaining > before.total || after.done !== 1 || after.status !== 'active') throw Error('Rest or session failed after page recreation')
    report.restoredOriginalDeadline = true; report.completedRowsPreserved = true; report.didNotAutoFinish = true
    fs.mkdirSync(folder, { recursive: true }); await app.screenshot(path.join(folder, 'stage2-rest-restored.png'))
    await app.evaluate(qa => wx.setStorageSync('USER_OPENID', qa + '-other'), qa)
    await method('onShow')
    const hidden = await app.evaluate(() => { const p = getCurrentPages().slice(-1)[0]; return p.data.workout === null && !p.selectComponent('#rest-timer').data.visible })
    if (!hidden) throw Error('Other account can still see prior workout/rest')
    await app.evaluate(qa => wx.setStorageSync('USER_OPENID', qa), qa)
    await route('/pkg-training/pages/workout/workout?id=' + row.sessionId)
    const returned = await app.evaluate(() => getCurrentPages().slice(-1)[0].selectComponent('#rest-timer').data.visible)
    if (!returned) throw Error('Returning account lost the saved rest')
    report.accountIsolationPreservesOriginalRest = true
    // End the old component first: a running ticker still owns its in-memory deadline.
    await route('/pages/shell/shell')
    await app.evaluate(qa => { const key = 'TRAINING_REST_V1_' + qa, saved = wx.getStorageSync(key); wx.setStorageSync(key, { ...saved, deadline: Date.now() - 1000 }) }, qa)
    await route('/pkg-training/pages/workout/workout?id=' + row.sessionId)
    const expired = await app.evaluate(qa => { const p = getCurrentPages().slice(-1)[0]; return !p.selectComponent('#rest-timer').data.visible && !wx.getStorageSync('TRAINING_REST_V1_' + qa) && p.data.workout.status === 'active' }, qa)
    if (!expired) throw Error('Expired rest restarted or marked workout complete')
    report.expiredRestCleared = true; report.success = true
  } finally {
    await app.evaluate((saved, qa) => {
      for (const item of saved.keys) { if (item.present) wx.setStorageSync(item.key, item.value); else wx.removeStorageSync(item.key) }
      for (const suffix of [qa, qa + '-other']) for (const prefix of ['EXPERIENCE_MODE_V1_', 'TRAINING_JOURNAL_V1_', 'TRAINING_BACKUP_CONSENT_V1_', 'TRAINING_REST_V1_']) wx.removeStorageSync(prefix + suffix)
      const a = getApp(); Object.assign(a.globalData, saved.globalData); a._rememberedOpenid = saved.remembered; a._sessionVersion = saved.version
      a.globalData.sessionRestorePromise = Promise.resolve({ success: saved.globalData.authenticated })
    }, backup, qa)
    await route('/pages/shell/shell')
    report.originalStateRestored = await app.evaluate(saved => {
      const keys = wx.getStorageInfoSync().keys, a = getApp()
      return saved.keys.every(row => keys.includes(row.key) === row.present && (!row.present || JSON.stringify(wx.getStorageSync(row.key)) === JSON.stringify(row.value))) &&
        a.globalData.authenticated === saved.globalData.authenticated && a.globalData.openid === saved.globalData.openid
    }, backup)
    app.close(); fs.writeFileSync(path.join(folder, 'recovery-check.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report))
    if (!report.originalStateRestored) throw Error('Original state restoration could not be verified')
  }
}
main().catch(error => { console.error(error.stack); process.exitCode = 1 })
