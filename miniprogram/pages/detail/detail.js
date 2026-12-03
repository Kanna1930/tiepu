var equipmentStore = require('../../data/equipment')
var screen = require('../../utils/screen')
var setupGuide = require('../../utils/equipment-setup-guide')
var purchased = require('../../utils/purchased-media')
var library = require('../../utils/exercise-library')
Page({
  onReady() { require('../../utils/share').enable(this, 'detail') },
  onShareAppMessage() { return require('../../utils/share').friend(this, 'detail') },
  onShareTimeline() { return require('../../utils/share').timeline(this, 'detail') },
  data: { equipmentId: '', purchasedPoster: '', anatomicalMedia: null, equipment: null, expandedStepIndex: 0, teachingSteps: [], diagram: null, notFound: false, actionSteps: [], actionName: '', actionError: '' },
  onLoad: function (options) {
    var id = options && options.id || '', item = equipmentStore.getEquipmentById(id), guide = setupGuide.getGuide(item)
    this._unloaded = false
    this.setData({ equipmentId: id, equipment: item, anatomicalMedia: purchased.animation(id), teachingSteps: guide.steps, diagram: guide.diagram, notFound: !item })
    if (item && wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: item.name })
    this.loadPoster()
    if (item && item.atlasExerciseId) {
      var page = this
      library.detail(item.atlasExerciseId).then(function (result) {
        if (page._unloaded) return
        var action = library.find(item.atlasExerciseId)
        var available = !!(result && result.success && result.item)
        page.setData({ actionName: action ? action.name : item.name, actionSteps: available ? setupGuide.instructionSteps(result.item.instructions) : [], actionError: available ? '' : '联网后可查看素材包的动作步骤。' })
      }).catch(function () {
        if (!page._unloaded) page.setData({ actionSteps: [], actionError: '动作步骤暂不可用，请稍后重新进入。' })
      })
    }
    return this.requestScreenLock()
  },
  onShow: function () { this._hidden = false; this.loadPoster(); return this.requestScreenLock() },
  onHide: function () { this._hidden = true; this._posterToken = (this._posterToken || 0) + 1; return this.releaseScreenLock() },
  onUnload: function () { this._unloaded = true; return this.onHide() },
  loadPoster: function () {
    if (!this.data.anatomicalMedia || this._unloaded || this._hidden) return Promise.resolve()
    var page = this, token = this._posterToken = (this._posterToken || 0) + 1
    return purchased.resolvePoster(this.data.anatomicalMedia).then(function (src) {
      if (!page._unloaded && !page._hidden && page._posterToken === token) page.setData({ purchasedPoster: src })
    })
  },
  requestScreenLock: function () { if (this._screenLockRequested) return Promise.resolve(); this._screenLockRequested = true; return screen.enableKeepScreenOn() },
  releaseScreenLock: function () { if (!this._screenLockRequested) return Promise.resolve(); this._screenLockRequested = false; return screen.releaseKeepScreenOn() },
  onToggleStep: function (event) { var index = Number(event.detail && event.detail.index !== undefined ? event.detail.index : event.currentTarget.dataset.index)
    if (Number.isInteger(index) && this.data.teachingSteps[index]) this.setData({ expandedStepIndex: index }) },
  onAnatomicalUnavailable: function () {},
  onPreviewPoster: function () {
    if (this.data.purchasedPoster && typeof wx !== 'undefined' && wx.previewImage) {
      wx.previewImage({ current: this.data.purchasedPoster, urls: [this.data.purchasedPoster] })
    }
  },
  onBackToLibrary: function () { require('../../utils/tab-router').open(2, wx) }
})
