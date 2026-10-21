var recognition = require('../../utils/recognition-catalog')
var media = require('../../utils/purchased-media')
Page({
  onReady: function () { require('../../utils/share').enable(this, 'exercises') },
  onShareAppMessage: function () { return require('../../utils/share').friend(this, 'exercises') },
  onShareTimeline: function () { return require('../../utils/share').timeline(this, 'exercises') },
  data: { family: null, query: '', items: [], total: 0, pageIndex: 0, pageCount: 1 },
  onLoad: function (options) {
    this._unloaded = false
    var family = recognition.find(options && options.equipmentId)
    this._actions = family ? recognition.actions(family.id) : []
    this.setData({ family: family })
    return this.renderActions(true)
  },
  onUnload: function () { this._unloaded = true; this._token = (this._token || 0) + 1 },
  onHide: function () { this._hidden = true; this._token = (this._token || 0) + 1 },
  onShow: function () { if (this._hidden) { this._hidden = false; return this.renderActions(false) } },
  onSearch: function (event) { this.setData({ query: event.detail.value }); return this.renderActions(true) },
  renderActions: function (reset) {
    var page = this, token = this._token = (this._token || 0) + 1
    var query = this.data.query.trim(), filtered = (this._actions || []).filter(function (row) {
      return !query || [row.name].concat(row.targetMuscles).join(' ').indexOf(query) >= 0
    })
    var count = Math.max(1, Math.ceil(filtered.length / 24)), index = reset ? 0 : Math.min(this.data.pageIndex, count - 1)
    var items = filtered.slice(index * 24, (index + 1) * 24).map(function (row) {
      return { id: row.id, name: row.name, muscles: (row.targetMuscles || []).join('、'), thumbnail: '', thumbnailLabel: '插画加载中' }
    })
    this.setData({ total: filtered.length, pageCount: count, pageIndex: index, items: items })
    var cursor = 0
    function worker() {
      if (page._unloaded || page._token !== token || cursor >= items.length) return Promise.resolve()
      var item = items[cursor++]
      return media.resolvePoster(media.animation(item.id)).catch(function () { return '' }).then(function (src) {
        if (page._unloaded || page._token !== token) return
        page.setData({ items: page.data.items.map(function (row) { return row.id === item.id ? Object.assign({}, row, { thumbnail: src || '', thumbnailLabel: src ? '' : '联网查看插画' }) : row }) })
        return worker()
      })
    }
    return Promise.all([worker(), worker(), worker(), worker()])
  },
  onPrevious: function () { if (this.data.pageIndex > 0) { this.setData({ pageIndex: this.data.pageIndex - 1 }); this.renderActions(false); wx.pageScrollTo({ scrollTop: 0 }) } },
  onNext: function () { if (this.data.pageIndex + 1 < this.data.pageCount) { this.setData({ pageIndex: this.data.pageIndex + 1 }); this.renderActions(false); wx.pageScrollTo({ scrollTop: 0 }) } },
  onImageError: function (event) { var id = event.currentTarget.dataset.id; this.setData({ items: this.data.items.map(function (row) { return row.id === id ? Object.assign({}, row, { thumbnail: '', thumbnailLabel: '插画暂不可用' }) : row }) }) },
  onOpenLibrary: function () { require('../../utils/tab-router').open(2, wx) }
})
