const router = require('../../utils/tab-router')
const experience = require('../../utils/experience-mode')
const TITLES = ['精选', '今日跟练', '器械库', '我的']
Page({
  onReady() { require('../../utils/share').enable(this, 'shell') },
  onShareAppMessage() { return require('../../utils/share').friend(this, 'shell') },
  onShareTimeline() { return require('../../utils/share').timeline(this, 'shell') },
  data: { activeIndex: 0, mounted: [false, false, false, false], scrollTop: [0, 0, 0, 0], pageVisible: false, dockHidden: false, panelError: '', experienceMode: 'A', modeRequired: false },
  onLoad(options = {}) {
    router.attach(this); this._scroll = [0, 0, 0, 0]
    const pending = router.consume(0)
    const index = options.tab === 'library' ? 2 : options.tab === 'home' ? 0 : pending
    const selected = experience.read()
    this.setData({ activeIndex: index, ['mounted[' + index + ']']: true, experienceMode: selected.mode, modeRequired: !selected.chosen && index === 0 })
  },
  onShow() {
    this._pageVisible = true
    const index = router.consume(this.data.activeIndex)
    this.selectTab(index)
    this.setData({ pageVisible: true })
    const restore = getApp().globalData.sessionRestorePromise
    if (restore) Promise.resolve(restore).then(() => {
      if (!this._pageVisible) return
      this.selectTab(this.data.activeIndex)
      const home = this.data.activeIndex === 0 && this.selectComponent && this.selectComponent('#panel-0')
      if (home && home.refreshTrainingEntry) home.refreshTrainingEntry()
    })
  },
  onHide() { this._pageVisible = false; this.setData({ pageVisible: false }) },
  onUnload() { router.detach(this) },
  onTabChange(event) { this.selectTab(Number(event.detail.index), true) },
  onChooseMode(event) {
    const mode = event.currentTarget.dataset.mode
    if (!experience.choose(mode)) { wx.showToast({ title: '选择保存失败，请重试', icon: 'none' }); return }
    this.setData({ experienceMode: mode, modeRequired: false })
    this.selectTab(0)
  },
  selectTab(index, fromDock) {
    if (!router.valid(index)) return
    const selected = experience.read()
    const patch = { dockHidden: false, panelError: '', experienceMode: selected.mode, modeRequired: !selected.chosen && index === 0 }
    if (index !== this.data.activeIndex) patch.activeIndex = index
    if (!this.data.mounted[index]) patch['mounted[' + index + ']'] = true
    if (Object.keys(patch).some(key => this.data[key] !== patch[key])) this.setData(patch)
    experience.applyChrome(this.data.modeRequired ? 'A' : selected.mode)
    if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: index === 0 && selected.mode === 'B' ? '进阶训练' : TITLES[index] })
    const dock = this.selectComponent && this.selectComponent('#persistent-dock')
    if (dock && !fromDock) dock.setSelected(index)
  },
  onPanelScroll(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (index !== this.data.activeIndex || !this._pageVisible) return
    this._scroll[index] = Math.max(0, Number(event.detail.scrollTop) || 0)
    const panel = this.selectComponent('#panel-' + index)
    if (panel && panel.onPanelScroll) panel.onPanelScroll(event)
  },
  onScrollTop(event) {
    const index = event.detail.index
    if (index !== this.data.activeIndex) return
    this.setData({ ['scrollTop[' + index + ']']: this._scroll[index] || 1 }, () => this.setData({ ['scrollTop[' + index + ']']: 0 }))
  },
  onOverlayChange(event) { if (event.detail.index === this.data.activeIndex && this.data.dockHidden !== event.detail.hidden) this.setData({ dockHidden: event.detail.hidden }) },
  onPanelError(event) { if (event.detail.index === this.data.activeIndex) this.setData({ panelError: '页面暂未就绪，请切换后重试；本机记录仍保留。' }) }
})
