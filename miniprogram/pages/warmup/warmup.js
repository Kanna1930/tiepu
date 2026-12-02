const warmupRoutines = require('../../utils/warmup-routines')
const mode = require('../../utils/experience-mode')

Page({
  onReady() { require('../../utils/share').enable(this, 'warmup') },
  onShareAppMessage() { return require('../../utils/share').friend(this, 'warmup') },
  onShareTimeline() { return require('../../utils/share').timeline(this, 'warmup') },
  data: {
    protocols: [],
    selectedId: 'chest',
    selected: null,
    expandedId: ''
  },
  onLoad(options) {
    mode.applyPage(this)
    const protocols = warmupRoutines.list()
    const requested = options && options.focus
    const initial = protocols.find(item => item.id === requested) || protocols[0] || null
    this.setData({
      protocols,
      selectedId: initial ? initial.id : '',
      selected: initial,
      expandedId: initial && initial.exercises.length ? initial.exercises[0].id : ''
    })
  },
  onShow() {
    mode.applyPage(this)
  },
  onSelectCategory(event) {
    const id = event.currentTarget.dataset.id
    const picked = this.data.protocols.find(item => item.id === id)
    if (!picked) return
    this.setData({
      selectedId: picked.id,
      selected: picked,
      expandedId: picked.exercises.length ? picked.exercises[0].id : ''
    })
  },
  onToggleDemo(event) {
    const id = event.currentTarget.dataset.id
    this.setData({ expandedId: this.data.expandedId === id ? '' : id })
  },
  onOpenDetail(event) {
    const mediaId = event.currentTarget.dataset.media
    if (!mediaId) return
    wx.navigateTo({ url: '/pages/exercise/exercise?id=' + encodeURIComponent(mediaId) })
  },
  onStartWarmup() {
    if (!this.data.selectedId) return
    wx.navigateTo({ url: '/pages/workout/workout?warmup=' + encodeURIComponent(this.data.selectedId) })
  }
})
