const spring = require('../../utils/dock-spring')
const work = require('../../utils/tab-motion')
const ITEMS = [
  { text: '精选', key: 'home' }, { text: '计划', key: 'plan' },
  { text: '器械库', key: 'category' }, { text: '我的', key: 'mine' }
]
function valid(index) { return Number.isInteger(index) && index >= 0 && index < 4 }
Component({
  options: { styleIsolation: 'isolated' },
  properties: { experienceMode: { type: String, value: 'A', observer(value) { this.setData({ 'list[0].text': value === 'B' ? '训练' : '精选' }) } }, currentIndex: { type: Number, value: 0, observer(index) { this.setSelected(index) } }, hidden: { type: Boolean, value: false, observer(value) {
    if (value) this._stop()
    else if (this._attached && wx.nextTick) wx.nextTick(() => this._measure())
  } } },
  data: { selected: 0, restIndex: 0, theme: 'light', list: ITEMS, pressedIndex: -1,
    moving: false, motionId: 0, motionClass: '', motionVars: '', tintStatic: 'clip-path:inset(0 75% 0 0 round 26px);' },
  lifetimes: {
    attached() {
      this._attached = true
      this._detached = false
      let theme = 'light'
      try { theme = wx.getAppBaseInfo ? wx.getAppBaseInfo().theme : wx.getSystemInfoSync().theme } catch (_) {}
      this.setData({ theme: theme === 'dark' ? 'dark' : 'light' })
      this._themeListener = event => this.setData({ theme: event.theme === 'dark' ? 'dark' : 'light' })
      this._resizeListener = () => { this._stop(); this._rect = null; this._measure() }
      if (wx.onThemeChange) wx.onThemeChange(this._themeListener)
      if (wx.onWindowResize) wx.onWindowResize(this._resizeListener)
    },
    ready() { this._measure() },
    detached() {
      this._attached = false
      this._detached = true; this._stop()
      if (wx.offThemeChange) wx.offThemeChange(this._themeListener)
      if (wx.offWindowResize) wx.offWindowResize(this._resizeListener)
    }
  },
  pageLifetimes: { hide() { this._stop() }, show() { this._measure() } },
  methods: {
    _measure() {
      if (this._detached || this._measuring || !this.createSelectorQuery) return
      this._measuring = true
      this.createSelectorQuery().select('.dock-track').boundingClientRect().select('.dock-motion-preference').boundingClientRect().exec(rects => {
        this._measuring = false
        if (this._detached) return
        this._rect = rects[0] && rects[0].width ? rects[0] : null
        this._reduced = !!(rects[1] && rects[1].width >= .5)
      })
    },
    _static(index) { return 'clip-path:inset(0 ' + ((3 - index) * 25) + '% 0 ' + (index * 25) + '% round 26px);' },
    _snap(index) {
      clearTimeout(this._timer)
      work.releaseContent(this._hold)
      this._motion = null
      this.setData({ restIndex: index, moving: false, motionClass: '', tintStatic: this._static(index) })
    },
    _stop() {
      this._motionId = (this._motionId || 0) + 1
      this._pressTarget = null
      if (!this._detached) this.setData({ pressedIndex: -1 })
      clearTimeout(this._timer); work.releaseContent(this._hold)
      if (!this._detached) this._snap(this.data.selected)
    },
    _animate(index) {
      if (!valid(index)) return
      clearTimeout(this._timer)
      const rect = this._rect
      if (!rect || this._reduced) { this._snap(index); return }
      const id = this._motionId = (this._motionId || 0) + 1
      const motion = this._motion = spring.begin(this._motion, this.data.restIndex, index)
      this._hold = work.holdContent(spring.DURATION)
      this.setData({ moving: true, motionId: id, motionClass: id % 2 ? 'dock-motion-a' : 'dock-motion-b',
        motionVars: spring.style(motion, rect.width / 4, rect.width, rect.height) }, () => {
        if (this._detached || this._motionId !== id) return
        // Fallback if a platform omits CSS animation events. Prefer its real
        // animationstart boundary, rather than the earlier data submission.
        if (this._startedMotionId !== id) { motion.startedAt = Date.now(); this._armExpiry(id) }
      })
    },
    _armExpiry(id) {
      clearTimeout(this._timer)
      const remaining = Math.max(0, spring.DURATION - (Date.now() - this._motion.startedAt))
      this._hold = work.holdContent(remaining)
      this._timer = setTimeout(() => {
        if (!this._detached && this._motionId === id && this._motion) this._snap(this._motion.to)
      }, remaining + 16)
    },
    _motionEventValid(event) {
      const id = Number(event.currentTarget && event.currentTarget.dataset.id)
      const name = event.detail && event.detail.animationName
      const expected = this.data.motionClass === 'dock-motion-a' ? 'dock-lens-a' : 'dock-lens-b'
      return this.data.moving && id === this._motionId && (!name || name === expected)
    },
    onMotionStart(event) {
      if (!this._motion || !this._motionEventValid(event)) return
      this._startedMotionId = this._motionId
      const eventTime = Number(event.timeStamp)
      const start = Number.isFinite(eventTime) && Number.isFinite(this._eventEpoch) ? this._eventEpoch + eventTime : Date.now()
      this._motion.startedAt = Math.min(Date.now(), start)
      this._armExpiry(this._motionId)
    },
    onMotionEnd(event) {
      // An old event queued before two rapid re-targets can share the alternating
      // animation name. It must not finish a newly started spring.
      if (this._motion && this._motionEventValid(event) && Date.now() - this._motion.startedAt >= spring.DURATION - 40) this._snap(this._motion.to)
    },
    setSelected(index) {
      if (!valid(index) || index === this.data.selected) return
      this._pressTarget = null
      this._animate(index)
      this.setData({ selected: index, pressedIndex: -1 })
    },
    _commit(index) {
      this._pressTarget = null
      if (index !== this.data.selected) {
        this.setData({ selected: index, pressedIndex: -1 })
        this.triggerEvent('change', { index })
      } else this.setData({ pressedIndex: -1 })
    },
    onTouchStart(event) {
      if (this.properties.hidden) return
      const index = Number(event.currentTarget.dataset.index)
      if (!valid(index)) return
      if (Number.isFinite(event.timeStamp)) this._eventEpoch = Date.now() - event.timeStamp
      this._pressTarget = index
      this.setData({ pressedIndex: index })
      this._animate(index)
    },
    onTouchMove(event) {
      if (this._pressTarget === null || this._pressTarget === undefined || !this._rect) return
      const touch = event.touches && event.touches[0]
      if (!touch) return
      const index = Math.max(0, Math.min(3, Math.floor((touch.clientX - this._rect.left) / (this._rect.width / 4))))
      // Only re-target at a new slot, never per pointer frame through setData.
      if (index === this._pressTarget) return
      this._pressTarget = index; this.setData({ pressedIndex: index }); this._animate(index)
    },
    onTouchEnd() { if (valid(this._pressTarget)) { this._suppressTapUntil = Date.now() + 300; this._commit(this._pressTarget) } },
    onTouchCancel() { this._suppressTapUntil = Date.now() + 300; this._pressTarget = null; this.setData({ pressedIndex: -1 }); this._animate(this.data.selected) },
    onTap(event) {
      if (this.properties.hidden) return
      if (Date.now() < (this._suppressTapUntil || 0)) return
      const index = Number(event.currentTarget.dataset.index)
      if (!valid(index) || index === this.data.selected) return
      if (Number.isFinite(event.timeStamp)) this._eventEpoch = Date.now() - event.timeStamp
      // Touch already commits on release; this path also serves keyboard/mouse.
      this._animate(index); this._commit(index)
    }
  }
})
