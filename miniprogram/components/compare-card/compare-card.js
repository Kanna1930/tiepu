Component({
  properties: {
    correctImage: { type: String, value: '' },
    correctText: { type: String, value: '' },
    wrongImage: { type: String, value: '' },
    wrongText: { type: String, value: '注意控制速度与活动范围' },
    consequence: { type: String, value: '' },
    mnemonic: { type: String, value: '' },
    generic: { type: Boolean, value: false }
  },
  data: { correctImageFailed: false, wrongImageFailed: false, warningActive: false, explanationExpanded: false },
  observers: {
    'correctImage': function () { this.setData({ correctImageFailed: false }) },
    'wrongImage': function () { this.setData({ wrongImageFailed: false }) }
  },
  lifetimes: { detached: function () { clearTimeout(this._warningTimer) } },
  methods: {
    onWrongTap: function () {
      if (this.setData) {
        clearTimeout(this._warningTimer)
        var component = this
        this.setData({ warningActive: true })
        this._warningTimer = setTimeout(function () { component.setData({ warningActive: false }) }, 350)
      }
      if (typeof wx !== 'undefined' && wx.vibrateShort) {
        wx.vibrateShort({ type: 'medium', fail: function () {} })
      }
      this.triggerEvent('wrongtap')
    },
    onToggleExplanation: function () { this.setData({ explanationExpanded: !this.data.explanationExpanded }) },
    onCorrectImageError: function () { this.setData({ correctImageFailed: true }) },
    onWrongImageError: function () { this.setData({ wrongImageFailed: true }) }
  }
})
