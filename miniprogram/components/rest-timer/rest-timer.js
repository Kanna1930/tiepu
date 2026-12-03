const { enableKeepScreenOn, releaseKeepScreenOn } = require('../../utils/screen')
Component({
  properties: { bottomInset: { type: Number, value: 92 }, hideBar: { type: Boolean, value: false } },
  data: { visible: false, remaining: 60, totalSeconds: 60, percent: 100, label: '' },
  lifetimes: {
    detached() { this.clearTicker(); if (this.data.visible) releaseKeepScreenOn() }
  },
  pageLifetimes: {
    hide() { this.clearTicker(); if (this.data.visible) releaseKeepScreenOn() },
    show() {
      if (this._panelActive !== false && this.data.visible) {
        this.tick()
        if (this.data.visible) this.runTicker()
      }
    }
  },
  methods: {
    setPanelActive(active) {
      this._panelActive = active
      if (!active) { this.clearTicker(); if (this.data.visible) releaseKeepScreenOn(); return }
      if (this.data.visible) { this.tick(); if (this.data.visible) this.runTicker() }
    },
    emitState() {
      this.triggerEvent('statechange', { running: this.data.visible, remaining: this.data.remaining,
        totalSeconds: this.data.totalSeconds, percent: this.data.percent, label: this.data.label, deadline: this.deadline })
    },
    start(seconds = 60, label = '') {
      this.clearTicker()
      const value = Number(seconds)
      const totalSeconds = Number.isFinite(value) && value > 0 ? Math.min(600, Math.ceil(value)) : 60
      this.deadline = Date.now() + totalSeconds * 1000
      this.setData({ visible: true, remaining: totalSeconds, totalSeconds, percent: 100, label })
      this.emitState()
      this.runTicker()
    },
    restore(saved) {
      this.clearTicker()
      const remaining = Math.min(saved.totalSeconds, Math.max(0, Math.ceil((saved.deadline - Date.now()) / 1000)))
      if (!remaining) { this.stop(); return }
      this.deadline = Math.min(saved.deadline, Date.now() + saved.totalSeconds * 1000)
      this.setData({ visible: true, remaining, totalSeconds: saved.totalSeconds, percent: remaining / saved.totalSeconds * 100, label: saved.label })
      this.emitState(); this.runTicker()
    },
    clearTicker() { if (this.ticker) clearInterval(this.ticker); this.ticker = null },
    runTicker() {
      this.clearTicker()
      if (!this.data.visible || this._panelActive === false) return
      enableKeepScreenOn()
      this.ticker = setInterval(() => this.tick(), 250)
    },
    tick() {
      if (!this.data.visible) return
      const remaining = Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000))
      if (remaining !== this.data.remaining) {
        this.setData({ remaining, percent: remaining / this.data.totalSeconds * 100 })
        if (remaining) this.emitState()
      }
      if (!remaining) {
        this.stop()
        try { if (typeof wx !== 'undefined' && wx.vibrateLong) wx.vibrateLong({ fail: () => {} }) } catch (_) {}
        this.triggerEvent('finish')
      }
    },
    extend(seconds = 15) {
      if (!this.data.visible || !this.deadline) return
      const extra = Number(seconds) > 0 ? Math.min(120, Math.ceil(Number(seconds))) : 15
      this.deadline = Math.min(Date.now() + 600 * 1000, this.deadline + extra * 1000)
      const remaining = Math.max(1, Math.ceil((this.deadline - Date.now()) / 1000))
      const totalSeconds = Math.max(this.data.totalSeconds, remaining)
      this.setData({ remaining, totalSeconds, percent: remaining / totalSeconds * 100 })
      this.emitState()
    },
    stop() {
      this.clearTicker()
      this.deadline = null
      this.setData({ visible: false, remaining: 0, percent: 0 })
      releaseKeepScreenOn()
      this.emitState()
    }
  }
})
