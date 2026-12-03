var recognition = require('../../../utils/recognition-catalog')
var media = require('../../../utils/purchased-media')
var supplement = require('../../../utils/opengym-library')
Page({
  onReady: function () { require('../../../utils/share').enable(this, 'exercises') },
  onShareAppMessage: function () { return require('../../../utils/share').friend(this, 'exercises') },
  onShareTimeline: function () { return require('../../../utils/share').timeline(this, 'exercises') },
  data: { family: null, query: '', items: [], total: 0, pageIndex: 0, pageCount: 1 },
  onLoad: function (options) {
    this._unloaded = false
    var family = recognition.getEquipmentById(options && options.equipmentId)
    this._actions = family ? recognition.actions(family.id) : []
    this.setData({ family: family })
    var initial = this.renderActions(true)
    var hasRemote = family && Array.isArray(family.exerciseIds) && family.exerciseIds.some(function (id) { return supplement.idPattern.test(id) })
    if (hasRemote && this._actions.length < family.exerciseIds.length) {
      var page = this
      supplement.load().then(function (ok) {
        if (!ok || page._unloaded) return
        var refreshed = recognition.actions(family.id)
        if (refreshed.length !== page._actions.length) {
          page._actions = refreshed
          page.renderActions(true)
        }
      })
    }
    return initial
  },
  onUnload: function () { this._unloaded = true; this.onHide() },
  onHide: function () { clearTimeout(this._searchTimer); this._hidden = true; this._token = (this._token || 0) + 1 },
  onShow: function () { if (this._hidden) { this._hidden = false; return this._renderQuery === this.data.query ? this.loadPosters() : this.renderActions(true) } },
  onSearch: function (event) {
    this.setData({ query: event.detail.value }); clearTimeout(this._searchTimer)
    this._searchTimer = setTimeout(() => { if (!this._hidden && !this._unloaded) this.renderActions(true) }, 200)
  },
  onClearSearch: function () {
    clearTimeout(this._searchTimer)
    this.setData({ query: '' })
    return this.renderActions(true)
  },
  renderActions: function (reset) {
    clearTimeout(this._searchTimer)
    this._renderQuery = this.data.query
    var query = this.data.query.trim().toLowerCase(), filtered = (this._actions || []).filter(function (row) {
      return !query || [row.name, row.nameEn, row.englishName].concat(row.targetMuscles || []).filter(Boolean).join(' ').toLowerCase().indexOf(query) >= 0
    })
    var count = Math.max(1, Math.ceil(filtered.length / 24)), index = reset ? 0 : Math.min(this.data.pageIndex, count - 1)
    var items = filtered.slice(index * 24, (index + 1) * 24).map(function (row) {
      return { id: row.id, name: row.name, muscles: (row.targetMuscles || []).join('、'), thumbnail: '', thumbnailLabel: '插画加载中' }
    })
    this.setData({ total: filtered.length, pageCount: count, pageIndex: index, items: items })
    return this.loadPosters()
  },
  loadPosters: function () {
    if (this._hidden || this._unloaded) return Promise.resolve()
    var page = this, token = this._token = (this._token || 0) + 1
    var items = this.data.items.map(function (item, index) { return { item: item, index: index } })
      .filter(function (row) { return !row.item.thumbnail })
    var cursor = 0
    function worker() {
      if (page._unloaded || page._token !== token || cursor >= items.length) return Promise.resolve()
      var next = items[cursor++], item = next.item
      return media.resolvePoster(media.animation(item.id)).catch(function () { return '' }).then(function (src) {
        if (page._unloaded || page._token !== token) return
        page.patchThumbnail(next.index, src || '', src ? '' : '联网查看插画')
        return worker()
      })
    }
    return Promise.all([worker(), worker(), worker(), worker()])
  },
  patchThumbnail: function (index, src, label) {
    if (!this.data.items[index]) return
    var patch = {}; patch['items[' + index + '].thumbnail'] = src; patch['items[' + index + '].thumbnailLabel'] = label
    this.setData(patch)
  },
  onPrevious: function () { if (this.data.pageIndex > 0) { this.setData({ pageIndex: this.data.pageIndex - 1 }); this.renderActions(false); wx.pageScrollTo({ scrollTop: 0 }) } },
  onNext: function () { if (this.data.pageIndex + 1 < this.data.pageCount) { this.setData({ pageIndex: this.data.pageIndex + 1 }); this.renderActions(false); wx.pageScrollTo({ scrollTop: 0 }) } },
  onImageError: function (event) { var id = event.currentTarget.dataset.id, index = this.data.items.findIndex(function (row) { return row.id === id }); if (index >= 0) { media.invalidate(media.animation(id)); this.patchThumbnail(index, '', '插画暂不可用') } },
  onOpenLibrary: function () { require('../../../utils/tab-router').open(2, wx) }
})
