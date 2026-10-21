var vectors = require('../../utils/exercise-vector')
Component({
  properties: { exerciseId: { type: String, value: '', observer: 'resetScene' } },
  data: { sketch: null, playing: false, ready: false, canvasFailed: false, posterFailed: false, pose: 0, speed: 1, expanded: false },
  lifetimes: {
    attached: function () { this._attached = true; this._visible = true; this.resetScene(this.data.exerciseId) },
    ready: function () { this.initCanvas() },
    detached: function () { this._attached = false; this._visible = false; this._generation = (this._generation || 0) + 1; this.stop(); this._canvas = null; this._context = null }
  },
  pageLifetimes: { hide: function () { this._visible = false; this.stop() }, show: function () { this._visible = true }, resize: function () { this.stop(); this.initCanvas() } },
  methods: {
    resetScene: function (id) {
      this.stop(); this._generation = (this._generation || 0) + 1; this._elapsed = 0
      this._canvas = null; this._context = null
      var component = this
      this.setData({ sketch: vectors.get(id), pose: 0, posterFailed: false, ready: false, canvasFailed: false }, function () {
        if (component._attached) component.initCanvas()
      })
    },
    initCanvas: function () {
      if (!this._attached || !this.data.sketch || !this.createSelectorQuery) return
      var component = this, generation = this._generation
      this.createSelectorQuery().select('#sketch-canvas').fields({ node: true, size: true }).exec(function (result) {
        if (!component._attached || generation !== component._generation) return
        var selected = result && result[0]
        if (!selected || !selected.node || !selected.width || !selected.height) { component.failCanvas(); return }
        try {
          var canvas = selected.node, context = canvas.getContext('2d'), dpr = 1
          if (typeof wx !== 'undefined' && wx.getWindowInfo) dpr = Math.min(3, Math.max(1, wx.getWindowInfo().pixelRatio || 1))
          canvas.width = Math.round(selected.width * dpr); canvas.height = Math.round(selected.height * dpr)
          var scale = Math.min(canvas.width / 360, canvas.height / 280)
          context.translate((canvas.width - 360 * scale) / 2, (canvas.height - 280 * scale) / 2)
          context.scale(scale, scale)
          component._canvas = canvas; component._context = context
          component.setData({ ready: true, canvasFailed: false })
          component.draw(component.data.pose)
        } catch (_) { component.failCanvas() }
      })
    },
    failCanvas: function () { this.stop(); this._canvas = null; this._context = null; this.setData({ ready: false, canvasFailed: true }) },
    draw: function (amount) {
      if (!this._context || !this.data.sketch) return
      try { vectors.paint(this._context, vectors.frame(this.data.exerciseId, amount)) } catch (_) { this.failCanvas() }
    },
    stop: function () {
      if (this._raf !== undefined && this._canvas && this._canvas.cancelAnimationFrame) this._canvas.cancelAnimationFrame(this._raf)
      this._raf = undefined
      if (this.data.playing) this.setData({ playing: false })
    },
    onPlay: function () {
      if (this.data.playing) { this.stop(); return }
      if (!this._attached || !this._visible || !this.data.ready || !this._canvas || !this._canvas.requestAnimationFrame) return
      var component = this, generation = this._generation
      this._started = Date.now() - (this._elapsed || 0); this._lastPaint = 0
      this.setData({ playing: true })
      function tick() {
        component._raf = undefined
        if (!component._attached || !component._visible || generation !== component._generation || !component.data.playing) return
        var now = Date.now(), elapsed = now - component._started, state = vectors.motion(elapsed, component.data.speed)
        if (state.cycles >= 3) { component.stop(); component._elapsed = 0; component.setData({ pose: 0 }); component.draw(0); return }
        component._elapsed = elapsed
        // Draw at <= 25 fps; don't send animation frames through setData.
        if (now - component._lastPaint >= 40) { component.draw(state.amount); component._lastPaint = now }
        if (component.data.playing) component._raf = component._canvas.requestAnimationFrame(tick)
      }
      this._raf = this._canvas.requestAnimationFrame(tick)
    },
    onPose: function (event) {
      var pose = Number(event.currentTarget.dataset.pose)
      if (pose !== 0 && pose !== 1) return
      this.stop(); this._elapsed = 0; this.setData({ pose: pose }); this.draw(pose)
    },
    onSpeed: function () { this.stop(); this._elapsed = 0; this.setData({ speed: this.data.speed === 1 ? 0.5 : 1 }) },
    onExpand: function () { this.stop(); var component = this; this.setData({ expanded: !this.data.expanded }, function () { component.initCanvas() }) },
    onPosterError: function () { this.setData({ posterFailed: true }) }
  }
})
