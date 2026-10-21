const motion = require('../../utils/tab-motion')
const { buildMask } = require('../../utils/skeleton-mask')
Component({
  data: { maskStyle: '', paused: true },
  lifetimes: {
    attached() {
      this._active = true
      this._resize = () => { this._window = null; this.refresh() }
      if (wx.onWindowResize) wx.onWindowResize(this._resize)
      this.refresh()
    },
    detached() {
      this._active = false; this._generation = (this._generation || 0) + 1
      clearTimeout(this._refreshTimer); clearTimeout(this._scrollTimer)
      if (wx.offWindowResize && this._resize) wx.offWindowResize(this._resize)
    }
  },
  pageLifetimes: {
    show() { this._active = this._panelActive !== false; if (this._active) this.refresh() },
    hide() {
      this._active = false; this._generation = (this._generation || 0) + 1
      clearTimeout(this._refreshTimer); this._refreshTimer = null
      clearTimeout(this._scrollTimer); this._scrollTimer = null
      if (this.data.maskStyle) this.setData({ maskStyle: '', paused: true })
    }
  },
  methods: {
    setPanelActive(active, scope) {
      this._panelActive = active; this._active = active
      if (scope) this._queryScope = scope
      if (active) { this.refresh(); return }
      this._generation = (this._generation || 0) + 1
      clearTimeout(this._refreshTimer); this._refreshTimer = null
      clearTimeout(this._scrollTimer); this._scrollTimer = null
      if (this.data.maskStyle) this.setData({ maskStyle: '', paused: true })
    },
    refresh() {
      if (!this._active || this._refreshTimer) return
      const wait = motion.remaining()
      if (wait && !this.data.paused) this.setData({ paused: true })
      // Only measure when the Tab animation has finished, then coalesce arrivals.
      this._refreshTimer = setTimeout(() => {
        this._refreshTimer = null
        if (!this._active) return
        if (motion.remaining()) this.refresh()
        else this._measure()
      }, wait ? wait + 20 : 32)
    },
    pauseForScroll() {
      if (!this._active || !this._hasLoading) return
      clearTimeout(this._refreshTimer); this._refreshTimer = null
      clearTimeout(this._scrollTimer)
      this._generation = (this._generation || 0) + 1
      if (this.data.maskStyle) this.setData({ maskStyle: '', paused: true })
      // Static placeholders while scrolling; no moving full-screen paint layer.
      this._scrollTimer = setTimeout(() => { this._scrollTimer = null; this.refresh() }, 120)
    },
    _measure() {
      if (!this._active || !wx.createSelectorQuery) return
      const generation = this._generation = (this._generation || 0) + 1
      if (!this._window) {
        try { this._window = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync() } catch (_) { return }
      }
      // Page-level placeholders only; includes no user text or image sources.
      const query = wx.createSelectorQuery()
      if (this._queryScope && query.in) query.in(this._queryScope)
      query.selectAll('.feed-skeleton-region.is-loading')
        .fields({ rect: true, size: true, dataset: true, computedStyle: ['border-radius'] }).exec(values => {
          if (!this._active || generation !== this._generation) return
          const rects = values[0] || []
          this._hasLoading = rects.length > 0
          const maskStyle = buildMask(rects, this._window.windowWidth, this._window.windowHeight)
          if (maskStyle !== this.data.maskStyle || this.data.paused) this.setData({ maskStyle, paused: false })
        })
    }
  }
})
