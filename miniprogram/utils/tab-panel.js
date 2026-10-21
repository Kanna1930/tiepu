const definitions = require('./tab-panel-definition')
const HOOKS = ['onLoad', 'onShow', 'onReady', 'onHide', 'onUnload', 'onPageScroll']
function create(key, index, load) {
  const controller = definitions.get(key, load)
  const methods = {}
  Object.keys(controller).forEach(name => { if (typeof controller[name] === 'function' && HOOKS.indexOf(name) < 0) methods[name] = controller[name] })
  return {
    options: { styleIsolation: 'apply-shared' },
    properties: { active: { type: Boolean, value: false, observer: '_reconcile' } },
    data: Object.assign({}, controller.data, { panelActive: false }),
    observers: { 'privacyVisible, consentVisible, editing': function () { this._syncOverlay() } },
    lifetimes: {
      attached() {
        this._shellPanel = true; this._panelActive = false; this._visible = false
        this._facade = {
          setSelected() {},
          setData: patch => { if (!this._panelActive) return; if (typeof patch.hidden === 'boolean') { this._forcedDockHidden = patch.hidden; this._syncOverlay() } }
        }
        this._panelDock = this._facade
        if (controller.onLoad) controller.onLoad.call(this, {})
      },
      ready() {
        this._ready = true
        const skeleton = this.selectComponent('#feed-skeleton')
        if (skeleton && skeleton.setPanelActive) skeleton.setPanelActive(false, this)
        if (controller.onReady) controller.onReady.call(this)
        this._reconcile()
      },
      detached() {
        if (this._panelActive) this._setActive(false)
        this._ready = false
        if (controller.onUnload) controller.onUnload.call(this)
      }
    },
    methods: Object.assign(methods, {
      scrollToTop() { this.triggerEvent('scrolltop', { index }) },
      onPanelScroll(event) { if (this._panelActive && controller.onPageScroll) controller.onPageScroll.call(this, event) },
      _reconcile() { if (this._ready) this._setActive(!!this.properties.active) },
      _setActive(active) {
        if (active === this._panelActive) return
        this._panelActive = active; this._visible = active
        this.setData({ panelActive: active })
        for (const id of ['#feed-skeleton', '#rest-timer']) {
          const child = this.selectComponent(id)
          if (child && child.setPanelActive) child.setPanelActive(active, this)
        }
        const hook = active ? controller.onShow : controller.onHide
        if (hook) {
          const result = hook.call(this)
          if (result && result.catch) result.catch(() => { if (this._panelActive) this.triggerEvent('panelerror', { index }) })
        }
        if (active) this._syncOverlay()
      },
      _syncOverlay() {
        if (!this._panelActive) return
        this.triggerEvent('overlaychange', { index, hidden: !!(this._forcedDockHidden || this.data.privacyVisible || this.data.consentVisible || this.data.editing) })
      }
    })
  }
}
module.exports = { create }
