Component({
  properties: {
    feedback: { type: Object, value: null },
    compact: { type: Boolean, value: false },
    pulseKey: { type: Number, value: 0 }, latestLabel: { type: String, value: '' }
  },
  data: { pulsing: false },
  observers: {
    pulseKey: function (value) {
      clearTimeout(this._pulseTimer)
      if (!value) { this.setData({ pulsing: false }); return }
      var component = this
      this.setData({ pulsing: true })
      this._pulseTimer = setTimeout(function () { component.setData({ pulsing: false }) }, 1800)
    }
  },
  lifetimes: { detached: function () { clearTimeout(this._pulseTimer) } },
  pageLifetimes: {
    hide: function () { clearTimeout(this._pulseTimer); this.setData({ pulsing: false }) }
  }
})
