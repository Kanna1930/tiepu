const motion = require('../utils/tab-motion')

Component({
  data: {
    selected: 0,
    hidden: false,
    shellOwned: true,
    theme: 'light',
    indicatorIndex: 0,
    indicatorPosition: 0,
    movingIndicators: [],
    iconAnimation: {},
    iconRestAnimation: {},
    animating: false,
    list: [
      { pagePath: '/pages/shell/shell', text: '精选', iconPath: '/images/tab_home.png', selectedIconPath: '/images/tab_home_active.png', darkIcon: '/images/tab_home_dark.png', darkActive: '/images/tab_home_dark_active.png' },
      { pagePath: '/pages/plan/plan', text: '计划', iconPath: '/images/tab_plan.png', selectedIconPath: '/images/tab_plan_active.png', darkIcon: '/images/tab_plan_dark.png', darkActive: '/images/tab_plan_dark_active.png' },
      { pagePath: '/pages/category/category', text: '器械库', iconPath: '/images/tab_category.png', selectedIconPath: '/images/tab_category_active.png', darkIcon: '/images/tab_category_dark.png', darkActive: '/images/tab_category_dark_active.png' },
      { pagePath: '/pages/mine/mine', text: '我的', iconPath: '/images/tab_mine.png', selectedIconPath: '/images/tab_mine_active.png', darkIcon: '/images/tab_mine_dark.png', darkActive: '/images/tab_mine_dark_active.png' }
    ]
  },
  lifetimes: {
    attached() {
      this._detached = false
      let theme = 'light'
      try { theme = wx.getAppBaseInfo ? wx.getAppBaseInfo().theme : wx.getSystemInfoSync().theme } catch (_) {}
      this.setData({ theme: theme === 'dark' ? 'dark' : 'light' })
      this._themeListener = event => this.setData({ theme: event.theme === 'dark' ? 'dark' : 'light' })
      if (wx.onThemeChange) wx.onThemeChange(this._themeListener)
      this._resizeListener = () => { this._tabWidth = 0 }
      if (wx.onWindowResize) wx.onWindowResize(this._resizeListener)
    },
    detached() {
      this._detached = true
      clearTimeout(this._motionTimer)
      if (wx.offThemeChange && this._themeListener) wx.offThemeChange(this._themeListener)
      if (wx.offWindowResize && this._resizeListener) wx.offWindowResize(this._resizeListener)
    }
  },
  pageLifetimes: {
    show() { this._visible = true },
    hide() {
      this._visible = false
      clearTimeout(this._motionTimer)
      this._motionId = null
      this._activeTransition = null
    }
  },
  methods: {
    setSelected(index, page) {
      if (!Number.isInteger(index) || !this.data.list[index]) return
      this._visible = true
      let transition = motion.activate(index)
      if (!transition && this._activeTransition && this._activeTransition.to === index &&
          motion.timeLeft(this._activeTransition)) transition = this._activeTransition
      if (transition && this._renderTransition) this._renderTransition(transition, page)
      else {
        clearTimeout(this._motionTimer)
        this._motionId = null
        this._activeTransition = null
        this._settle(index)
      }
    },
    _restIcon() {
      if (typeof wx.createAnimation !== 'function') return {}
      return wx.createAnimation({ duration: 0 }).scale(1).step({ duration: 0 }).export()
    },
    _settle(index) {
      // Removing the keyed moving node really releases native transform state.
      // A plain left offset owns the resting capsule; {} is not an animation reset.
      const rest = this._restIcon()
      this.setData({ selected: index, indicatorIndex: index, indicatorPosition: index * 25,
        movingIndicators: [], animating: false, iconAnimation: rest, iconRestAnimation: rest })
    },
    _renderTransition(transition, page) {
      if (this._motionId === transition.id) {
        if (page && this._contentMotionId !== transition.id) {
          this._motionPage = page
          if (this._layoutReady) {
            motion.playContent(page, transition, this._reducedMotion)
            this._contentMotionId = transition.id
          }
        }
        return
      }
      this._activeTransition = transition
      this._motionId = transition.id
      this._motionPage = page
      this._layoutReady = false
      clearTimeout(this._motionTimer)
      // Independent destination instances start at the shared *current* shape,
      // not the source Tab's old endpoint. Keep it visible while layout resolves.
      const current = motion.sample(transition, motion.DURATION - motion.timeLeft(transition))
      this.setData({ selected: transition.to, indicatorPosition: current.left * 25 })
      if (typeof wx.createAnimation !== 'function') {
        motion.markRendered(transition.id, 0)
        this._settle(transition.to)
        return
      }
      const render = rects => {
        if (this._detached || this._visible === false || this._motionId !== transition.id) return
        const tabWidth = rects[0] && rects[0].width / 4
        const reduced = !!(rects[1] && rects[1].width >= .5)
        if (tabWidth) this._tabWidth = tabWidth
        this._reducedMotion = reduced
        this._layoutReady = true
        if (!tabWidth || reduced || !motion.timeLeft(transition)) {
          motion.markRendered(transition.id, 0)
          this._settle(transition.to)
          return
        }
        const indicator = wx.createAnimation({ duration: 0, timingFunction: 'linear', transformOrigin: '0% 50%' })
        const frames = motion.frames(transition)
        frames.forEach(frame => {
          indicator.translateX(frame.left * tabWidth).scaleX(frame.width).scaleY(frame.height).step({ duration: frame.duration })
        })
        const icon = wx.createAnimation({ timingFunction: 'ease-out' })
        const remaining = frames.reduce((sum, frame) => sum + frame.duration, 0)
        const shrink = Math.round(remaining * .22)
        icon.scale(.94).step({ duration: shrink })
        icon.scale(1).step({ duration: remaining - shrink })
        const exported = indicator.export()
        this.setData({ animating: true,
          movingIndicators: [{ id: transition.id, animation: exported }],
          iconAnimation: icon.export(), iconRestAnimation: this._restIcon() }, () => {
          if (this._detached || this._visible === false || this._motionId !== transition.id) return
          if (!motion.markRendered(transition.id, remaining)) return
          motion.playContent(this._motionPage, transition, reduced)
          if (this._motionPage) this._contentMotionId = transition.id
          this._motionTimer = setTimeout(() => {
            if (this._detached || this._visible === false || this._motionId !== transition.id) return
            this._settle(transition.to)
            this._activeTransition = null
          }, remaining + 16)
        })
      }
      const query = this.createSelectorQuery && this.createSelectorQuery()
      if (!query) { motion.markRendered(transition.id, 0); this._settle(transition.to); return }
      const cachedWidth = this._tabWidth
      if (!cachedWidth) query.select('.tab-list').boundingClientRect()
      // Preferences can change without a resize; do not cache this probe.
      query.select('.motion-preference').boundingClientRect()
      query.exec(rects => render(cachedWidth ? [{ width: cachedWidth * 4 }, rects[0]] : rects))
    },
    onTabTap(event) {
      const index = Number(event.currentTarget.dataset.index)
      const item = this.data.list[index]
      if (!item || index === this.data.selected) return
      const from = this.data.selected
      const transition = motion.begin(from, index)
      // Source page disappears on switchTab. Animate once, in destination onShow,
      // rather than querying layout and constructing two parallel native timelines.
      this.setData({ selected: index })
      motion.navigate({ url: item.pagePath, switchTab: options => wx.switchTab(options), fail: () => {
        if (!motion.cancel(transition.id)) return
        clearTimeout(this._motionTimer)
        this._motionId = null
        this._activeTransition = null
        this._settle(from)
        if (wx.showToast) wx.showToast({ title: '页面未切换，请重试', icon: 'none' })
      } })
    }
  }
})
