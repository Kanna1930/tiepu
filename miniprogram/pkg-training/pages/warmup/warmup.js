const warmupRoutines = require('../../../utils/warmup-routines')
const mode = require('../../../utils/experience-mode')
const screen = require('../../../utils/screen')

Page({
  onReady() { require('../../../utils/share').enable(this, 'warmup') },
  onShareAppMessage() { return require('../../../utils/share').friend(this, 'warmup') },
  onShareTimeline() { return require('../../../utils/share').timeline(this, 'warmup') },
  data: {
    protocols: [],
    selectedId: 'chest',
    selected: null,
    expandedId: '',
    preWorkout: false,
    nextUrl: '',
    nextTitle: '',
    guideActive: false,
    guideIndex: 0,
    guideRemaining: 0,
    guideTotal: 35,
    guidePaused: false,
    guideDone: false,
    guideProgressPct: 0,
    guideStepPct: 100,
    guideExercise: null
  },
  onLoad(options = {}) {
    mode.applyPage(this)
    const protocols = warmupRoutines.list()
    const requested = options && options.focus
    let rawNext = ''
    try { rawNext = options && options.next ? decodeURIComponent(options.next) : '' } catch (_) { rawNext = '' }
    const nextUrl = /^\/(?:pkg-(?:learn|training)\/)?pages\/[a-z0-9_-]+\/[a-z0-9_-]+/i.test(rawNext) ? rawNext : ''
    let nextTitle = ''
    try { nextTitle = options && options.title ? decodeURIComponent(options.title) : '' } catch (_) { nextTitle = '' }
    const initial = protocols.find(item => item.id === requested) || protocols[0] || null
    this.setData({
      protocols,
      selectedId: initial ? initial.id : '',
      selected: initial,
      expandedId: initial && initial.exercises.length ? initial.exercises[0].id : '',
      preWorkout: Boolean(nextUrl),
      nextUrl,
      nextTitle
    })
  },
  onShow() {
    mode.applyPage(this)
  },
  onHide() {
    if (this.data.guideActive && !this.data.guideDone && !this.data.guidePaused) {
      this.pauseGuideInternal()
    }
    this.releaseScreenLock()
  },
  onUnload() {
    this.clearGuideTimer()
    this.releaseScreenLock()
  },
  requestScreenLock() {
    if (this._screenLockRequested) return
    this._screenLockRequested = true
    screen.enableKeepScreenOn()
  },
  releaseScreenLock() {
    if (!this._screenLockRequested) return
    this._screenLockRequested = false
    screen.releaseKeepScreenOn()
  },
  clearGuideTimer() {
    if (this._guideTimer) {
      clearInterval(this._guideTimer)
      this._guideTimer = null
    }
  },
  pauseGuideInternal() {
    this.clearGuideTimer()
    if (this._guideDeadline) {
      const rem = Math.max(1, Math.ceil((this._guideDeadline - Date.now()) / 1000))
      const total = this.data.guideTotal || 35
      this.setData({
        guideRemaining: rem,
        guideStepPct: Math.min(100, Math.max(0, Math.round((rem / total) * 100))),
        guidePaused: true
      })
    } else {
      this.setData({ guidePaused: true })
    }
    this.releaseScreenLock()
  },
  startGuideStep(index) {
    const selected = this.data.selected
    const exercises = selected && Array.isArray(selected.exercises) ? selected.exercises : []
    if (!exercises.length || index < 0 || index >= exercises.length) {
      this.finishGuide()
      return
    }
    this.clearGuideTimer()
    const ex = exercises[index]
    const total = Number(ex.guideSeconds) > 0 ? Number(ex.guideSeconds) : 35
    this._guideDeadline = Date.now() + total * 1000
    const progressPct = Math.round(((index + 1) / exercises.length) * 100)
    this.setData({
      guideActive: true,
      guideDone: false,
      guidePaused: false,
      guideIndex: index,
      guideTotal: total,
      guideRemaining: total,
      guideProgressPct: progressPct,
      guideStepPct: 100,
      guideExercise: ex
    })
    this.requestScreenLock()
    this._guideTimer = setInterval(() => this.tickGuide(), 250)
  },
  tickGuide() {
    if (!this.data.guideActive || this.data.guidePaused || this.data.guideDone) {
      this.clearGuideTimer()
      return
    }
    const diff = this._guideDeadline - Date.now()
    if (diff <= 0) {
      this.advanceGuide()
      return
    }
    const rem = Math.ceil(diff / 1000)
    if (rem !== this.data.guideRemaining) {
      const total = this.data.guideTotal || 35
      this.setData({
        guideRemaining: rem,
        guideStepPct: Math.min(100, Math.max(0, Math.round((rem / total) * 100)))
      })
    }
  },
  advanceGuide() {
    const selected = this.data.selected
    const exercises = selected && Array.isArray(selected.exercises) ? selected.exercises : []
    const nextIdx = this.data.guideIndex + 1
    try { if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'medium', fail() {} }) } catch (_) {}
    if (nextIdx < exercises.length) {
      this.startGuideStep(nextIdx)
    } else {
      this.finishGuide()
    }
  },
  finishGuide() {
    this.clearGuideTimer()
    this._guideDeadline = 0
    this.releaseScreenLock()
    try { if (typeof wx !== 'undefined' && wx.vibrateLong) wx.vibrateLong({ fail() {} }) } catch (_) {}
    this.setData({
      guideActive: true,
      guideDone: true,
      guidePaused: false,
      guideRemaining: 0,
      guideStepPct: 0,
      guideProgressPct: 100
    })
  },
  onStartGuide() {
    if (!this.data.selected || !this.data.selected.exercises.length) return
    this.startGuideStep(0)
  },
  onGuideTogglePause() {
    if (!this.data.guideActive || this.data.guideDone) return
    if (!this.data.guidePaused) {
      this.pauseGuideInternal()
      return
    }
    const rem = Math.max(1, Number(this.data.guideRemaining) || 1)
    this._guideDeadline = Date.now() + rem * 1000
    this.setData({ guidePaused: false })
    this.requestScreenLock()
    this.clearGuideTimer()
    this._guideTimer = setInterval(() => this.tickGuide(), 250)
  },
  onGuidePrev() {
    if (!this.data.guideActive || this.data.guideIndex <= 0) return
    this.startGuideStep(this.data.guideIndex - 1)
  },
  onGuideNext() {
    if (!this.data.guideActive) return
    this.advanceGuide()
  },
  onStopGuide() {
    this.clearGuideTimer()
    this._guideDeadline = 0
    this.releaseScreenLock()
    this.setData({
      guideActive: false,
      guideDone: false,
      guidePaused: false,
      guideIndex: 0,
      guideRemaining: 0,
      guideExercise: null
    })
  },
  onSkipToWorkout() {
    this.onStopGuide()
    if (this.data.nextUrl && typeof wx !== 'undefined') {
      if (wx.redirectTo) wx.redirectTo({ url: this.data.nextUrl, fail: () => wx.navigateTo && wx.navigateTo({ url: this.data.nextUrl }) })
      else if (wx.navigateTo) wx.navigateTo({ url: this.data.nextUrl })
      return
    }
    if (typeof wx !== 'undefined' && wx.navigateBack) {
      wx.navigateBack({ fail: () => require('../../../utils/tab-router').open(1, wx) })
    }
  },
  onBackToTrain() {
    if (this.data.nextUrl) {
      this.onSkipToWorkout()
      return
    }
    this.onStopGuide()
    if (typeof wx !== 'undefined' && wx.navigateBack) {
      wx.navigateBack({ fail: () => require('../../../utils/tab-router').open(1, wx) })
    }
  },
  onSelectCategory(event) {
    const id = event.currentTarget.dataset.id
    const picked = this.data.protocols.find(item => item.id === id)
    if (!picked) return
    this.onStopGuide()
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
    wx.navigateTo({ url: '/pkg-learn/pages/exercise/exercise?id=' + encodeURIComponent(mediaId) })
  },
  onStartWarmup() {
    if (!this.data.selectedId) return
    this.onStopGuide()
    wx.navigateTo({ url: '/pkg-training/pages/workout/workout?warmup=' + encodeURIComponent(this.data.selectedId) })
  }
})
