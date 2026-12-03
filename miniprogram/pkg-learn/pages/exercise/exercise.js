var library = require('../../../utils/exercise-library')
var supplement = require('../../../utils/opengym-library')
var screen = require('../../../utils/screen')
var setupGuide = require('../../../utils/equipment-setup-guide')
var purchased = require('../../../utils/purchased-media')
var directory = require('../../../utils/video-directory')
function formGuide(item) {
  var category = item.guideCategory || 'other', type = item.exerciseType || ''
  if (type === '拉伸') return {
    wrong: '不要弹震、憋气或强压到疼痛位置；不要为了追求幅度而扭动关节。',
    correct: '缓慢进入舒适的牵拉范围，保持平稳呼吸；出现锐痛、麻木时立即停止。'
  }
  if (type === '有氧') return {
    wrong: '避免突然冲到高强度、失去身体控制或在不适时硬撑。',
    correct: '从能稳定完成的强度开始，逐步调整速度与阻力；出现胸闷、眩晕或异常疼痛时停止。'
  }
  if (['奥举', '大力士', '力量举', '爆发力'].indexOf(type) !== -1) return {
    wrong: '不要在未掌握技术时直接加大负重或追求速度，也不要独自尝试高风险动作。',
    correct: '先由专业教练检查动作和保护措施，从轻负荷、可控速度开始。'
  }
  var guides = {
    chest: ['避免耸肩、手腕折弯或把手臂强行拉到肩前侧疼痛的位置。', '肩胛与躯干保持稳定，在无痛范围内完成动作并控制回程。'],
    back: ['避免弓背、猛拉或大幅摆动躯干借力。', '先稳定躯干，再按步骤控制拉动和还原；肩颈保持放松。'],
    leg: ['避免脚掌失稳、膝盖明显内扣或用反弹完成动作。', '在舒适范围内保持脚掌稳定，膝盖大致跟随脚尖方向并控制速度。'],
    shoulder: ['避免耸肩、明显后仰借力或强迫手臂进入疼痛范围。', '保持躯干稳定，肩部放松，选择可控且无痛的活动范围。'],
    arm: ['避免躯干摇摆、腕关节折弯或为了加重量而失去控制。', '使用能稳定完成的负重，保持腕部自然并控制回程。'],
    core: ['避免猛拉颈部、憋气或用甩动腰背代替核心控制。', '保持呼吸和可控范围；腰背出现疼痛时停止并重新评估动作。']
  }
  var selected = guides[category] || ['避免甩动、反弹或强迫关节进入疼痛范围。', '选择自己能稳定控制的负荷与活动范围，保持呼吸并缓慢还原。']
  return { wrong: selected[0], correct: selected[1] }
}

Page({
  onReady() { require('../../../utils/share').enable(this, 'exercise') },
  onShareAppMessage() { return require('../../../utils/share').friend(this, 'exercise') },
  onShareTimeline() { return require('../../../utils/share').timeline(this, 'exercise') },
  data: { exercise: null, formGuide: null, loading: false, errorText: '', notFound: false,
    teachingSteps: [], selectedStep: 0, anatomicalMedia: null, watched: false },
  onLoad: function (options) {
    this._unloaded = false; this._incomingId = options && options.id || ''
    this.openExercise()
  },
  openExercise: function () {
    this._id = library.canonical(this._incomingId)
    if (!this._id && supplement.idPattern.test(this._incomingId)) {
      this.setData({ loading: true, errorText: '' })
      return supplement.load().then(ready => {
        if (this._unloaded) return
        if (!ready) { this.setData({ loading: false, errorText: '联网后可打开新增动作。' }); return }
        this._id = library.canonical(this._incomingId)
        this.showExercise()
        if (this._visible && this._id) this.onShow()
      })
    }
    this.showExercise()
  },
  showExercise: function () {
    var item = library.find(this._id)
    if (!item) { this.setData({ notFound: true, loading: false }); return }
    this.setData({ anatomicalMedia: purchased.animation(this._id), exercise: Object.assign({}, item, {
      instructions: [], description: '', secondaryMuscles: [], safetyTips: [] }), watched: directory.watchedIds().indexOf(this._id) !== -1 })
    wx.setNavigationBarTitle({ title: item.name.slice(0, 25) })
  },
  onShow: function () {
    this._visible = true
    if (!this._id || this.data.notFound) return
    if (!this._screenRequested) { this._screenRequested = true; screen.enableKeepScreenOn() }
    if (!this._loaded) return this.refresh()
  },
  onHide: function () { this._visible = false; this.releaseScreen() },
  onUnload: function () { this._unloaded = true; this.releaseScreen() },
  releaseScreen: function () { if (this._screenRequested) { this._screenRequested = false; screen.releaseKeepScreenOn() } },
  refresh: function () {
    if (this._request) return this._request
    var page = this; this.setData({ loading: true, errorText: '' })
    this._request = library.detail(this._id).then(function (result) {
      if (page._unloaded) return
      if (!result.success) { page.setData({ loading: false, errorText: '联网后可查看新包分步教学；旧素材已移除，不再自动回退。' }); return }
      page._loaded = true
      page.setData({ exercise: result.item, formGuide: formGuide(result.item),
        teachingSteps: setupGuide.instructionSteps(result.item.instructions), selectedStep: 0, loading: false,
        errorText: result.cached ? '当前使用已缓存的新包教学文字。' : '' })
    }).catch(function () { if (!page._unloaded) page.setData({ loading: false, errorText: '教学暂不可用，请稍后重试。' }) })
      .then(function () { page._request = null })
    return this._request
  },
  onRetry: function () { return this._id ? this.refresh() : this.openExercise() },
  onAnatomicalUnavailable: function () {},
  onSelectStep: function (event) { var index = Number(event.detail.index); if (Number.isInteger(index) && this.data.teachingSteps[index]) this.setData({ selectedStep: index }) },
  onMarkWatched: function () { if (directory.markWatched(this._id)) this.setData({ watched: true }); else if (wx.showToast) wx.showToast({ title: '保存失败，请重试', icon: 'none' }) },
  onFindSimilar: function () {
    var current = this.data.exercise
    if (!current || typeof library.list !== 'function' || typeof wx === 'undefined' || !wx.showActionSheet) return
    var muscles = Array.isArray(current.targetMuscles) ? current.targetMuscles : []
    var scored = library.list().filter(function (item) { return item && item.id !== current.id }).map(function (item) {
      var overlap = (item.targetMuscles || []).filter(function (m) { return muscles.indexOf(m) !== -1 }).length
      var sameCat = (item.categoryId && item.categoryId === current.categoryId) || (item.guideCategory && item.guideCategory === current.guideCategory) ? 2 : 0
      return { item: item, score: overlap * 3 + sameCat }
    }).filter(function (row) { return row.score > 0 }).sort(function (a, b) { return b.score - a.score }).slice(0, 6)
    if (!scored.length) { if (wx.showToast) wx.showToast({ title: '暂无同类替代动作', icon: 'none' }); return }
    wx.showActionSheet({
      itemList: scored.map(function (row) { return row.item.name + ' · ' + (row.item.equipmentLabel || '动作') }),
      success: function (res) {
        var picked = scored[res.tapIndex]
        if (picked && wx.navigateTo) wx.navigateTo({ url: '/pkg-learn/pages/exercise/exercise?id=' + encodeURIComponent(picked.item.id) })
      }
    })
  },
  onAddToRoutine: function () {
    var current = this.data.exercise
    if (!current) return
    require('../../../utils/routine-bridge').addExerciseFlow(wx, {
      atlasId: this._id,
      name: current.name,
      equipmentType: current.equipmentType
    })
  },
  onBackToLibrary: function () { require('../../../utils/tab-router').open(2, wx) }
})
