const journal = require('../../utils/training-store')
const sync = require('../../utils/training-sync')
const insights = require('../../utils/training-insights')
Page({
  data: { items: [], exerciseEntries: [], exerciseName: '', conflicts: [], consent: false, loggedIn: false, busy: false, statusText: '', errorText: '' },
  onLoad(options) { this._exerciseId = options.exercise || '' },
  onShow() { require('../../utils/experience-mode').applyPage(this); this._owner = journal.owner(); this.refresh() },
  refresh() {
    try {
      const state = journal.read(), status = sync.status(), loggedIn = !!getApp().globalData.authenticated
      const exerciseEntries = this._exerciseId ? insights.exerciseHistory(state.sessions, this._exerciseId).map(row => ({ ...row, detail: row.detail + ' · ' + row.repsLabel, date: new Date(row.date).toLocaleDateString() })) : []
      this.setData({ loggedIn, consent: status.consent, exerciseEntries, exerciseName: exerciseEntries[0]?.name || (this._exerciseId ? '这个动作' : ''),
        items: state.sessions.slice().sort((a, b) => b.startedAt - a.startedAt).map(item => ({ id: item.id, title: item.title, status: item.status,
          date: new Date(item.startedAt).toLocaleString(), pending: item.pending, ...journal.summary(item) })),
        conflicts: Object.entries(state.conflicts || {}).map(([id, row]) => ({ id, title: row.item.title })),
        statusText: !loggedIn ? '未登录 · 记录仅保存在当前设备' : !status.consent ? '尚未开启训练记录云端备份' : status.conflicts ? '有 ' + status.conflicts + ' 条记录需要选择版本' : status.pending ? status.pending + ' 条记录等待备份' : status.lastSync ? '上次同步完成：' + new Date(status.lastSync).toLocaleString() : '尚未核对云端训练记录' })
    } catch (error) { this.setData({ items: [], exerciseEntries: [], conflicts: [], errorText: error.message }) }
  },
  onConsent(event) {
    const value = event.detail.value.includes('backup')
    if (!sync.setConsent(value)) { this.setData({ errorText: '设置保存失败，请重试。' }); return }
    this.refresh()
    if (value) this.onSync()
  },
  async onSync() {
    if (this.data.busy) return
    this.setData({ busy: true, errorText: '' })
    try {
      const result = await sync.syncNow()
      if (this._owner !== journal.owner()) return
      this.refresh()
      if (!result.success && result.reason) this.setData({ errorText: result.reason === 'CONSENT_REQUIRED' ? '请先登录并同意训练记录备份。' : '训练记录暂未同步（' + result.reason + '），本机记录已保留。请检查网络后重新同步。' })
    } finally { this.setData({ busy: false }) }
  },
  onOpen(event) { wx.navigateTo({ url: '/pages/workout/workout?id=' + event.currentTarget.dataset.id }) },
  onResolve(event) {
    try {
      if (this._owner !== journal.owner()) throw Error('账号已切换，请重新打开。')
      sync.resolve(event.currentTarget.dataset.id, event.currentTarget.dataset.choice); this.refresh(); this.onSync()
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onLogin() { require('../../utils/tab-router').open(3, wx) }
})
