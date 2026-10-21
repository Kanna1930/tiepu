Component({
  properties: {
    percent: { type: Number, value: 0 }, value: { type: Number, value: 0 },
    unit: { type: String, value: '秒' }, compact: { type: Boolean, value: false }
  },
  data: { ringStyle: '' },
  observers: {
    percent: function (value) {
      var percent = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0
      this.setData({ ringStyle: 'background: conic-gradient(var(--accent-orange) ' + percent * 3.6 + 'deg, var(--line-soft) 0deg);' })
    }
  }
})
