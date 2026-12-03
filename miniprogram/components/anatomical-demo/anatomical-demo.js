var purchased = require('../../utils/purchased-media')
var supplement = require('../../utils/opengym-library')
Component({
  properties: { exerciseId: { type: String, value: '' }, embedded: { type: Boolean, value: false } },
  data: { asset: null, src: '', loading: false, stopped: false, error: '' },
  observers: { exerciseId: function (id) {
    this._token = (this._token || 0) + 1
    this.setData({ asset: purchased.animation(id), src: '', error: '', stopped: false })
    if (this._attached) this.load()
  } },
  lifetimes: {
    attached: function () { this._attached = true; this._hidden = false; this.setData({ asset: purchased.animation(this.data.exerciseId) }); this.load() },
    detached: function () { this._attached = false; this._token = (this._token || 0) + 1 }
  },
  pageLifetimes: {
    hide: function () { this._hidden = true; this._token = (this._token || 0) + 1; this.setData({ src: '', loading: false }) },
    show: function () { this._hidden = false; if (!this.data.stopped) this.load() }
  },
  methods: {
    load: function () {
      var id = this.data.exerciseId
      if (!this._attached || this._hidden || this.data.stopped) return Promise.resolve()
      if (!this.data.asset && !supplement.idPattern.test(id)) return Promise.resolve()
      var component = this, token = this._token = (this._token || 0) + 1
      this.setData({ loading: true, error: '' })
      var ready = this.data.asset ? Promise.resolve(this.data.asset) : supplement.load().then(function () { return purchased.animation(id) })
      return ready.then(function (asset) {
        if (!component._attached || component._hidden || token !== component._token) return ''
        if (!asset) {
          component.setData({ src: '', loading: false, error: '动图暂不可用，请重试；下方文字教程仍可阅读。' })
          if (component.triggerEvent) component.triggerEvent('unavailable')
          return ''
        }
        component.setData({ asset: asset })
        return purchased.resolve(asset)
      }).then(function (src) {
        if (!component._attached || component._hidden || token !== component._token) return
        if (!component.data.asset) return
        component.setData({ src: src || '', loading: false, error: src ? '' : '动图暂不可用，请重试；下方文字教程仍可阅读。' })
        if (!src && component.triggerEvent) component.triggerEvent('unavailable')
      }).catch(function () {
        if (!component._attached || component._hidden || token !== component._token) return
        component.setData({ src: '', loading: false, error: '动图暂不可用，请重试；下方文字教程仍可阅读。' })
        if (component.triggerEvent) component.triggerEvent('unavailable')
      })
    },
    onToggle: function () {
      var stopped = !this.data.stopped
      this._token = (this._token || 0) + 1
      this.setData({ stopped: stopped, src: '', loading: false })
      if (!stopped) this.load()
    },
    onPreview: function () {
      if (this.data.src && typeof wx !== 'undefined' && wx.previewImage) {
        wx.previewImage({ current: this.data.src, urls: [this.data.src] })
      }
    },
    onRetry: function () { purchased.invalidate(this.data.asset); this.setData({ stopped: false }); return this.load() },
    onError: function (event) {
      if (!this._attached || this._hidden || this.data.stopped || !this.data.src) return
      if (event && event.currentTarget && event.currentTarget.dataset.src !== this.data.src) return
      purchased.invalidate(this.data.asset)
      this.setData({ src: '', loading: false, error: '动图加载失败，请重试；下方文字教程仍可阅读。' })
      if (this.triggerEvent) this.triggerEvent('unavailable')
    }
  }
})
