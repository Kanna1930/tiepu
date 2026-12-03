var directory = require('../../../utils/video-directory')
Page({
  onReady: function () { require('../../../utils/share').enable(this, 'beginner') },
  onShareAppMessage: function () { return require('../../../utils/share').friend(this, 'beginner') },
  onShareTimeline: function () { return require('../../../utils/share').timeline(this, 'beginner') },
  data: { categories: [], selectedCategory: 'all', visibleLessons: [], query: '', watchedCount: 0, pageIndex: 0, pageCount: 1, matchedCount: 0 },
  onLoad: function (options) { var categories = directory.videoCategories(), selected = options && options.category || 'all'
    this.setData({ categories: categories, selectedCategory: categories.some(function (x) { return x.id === selected }) ? selected : 'all' }); this.refresh() },
  onShow: function () { this.refresh() },
  refresh: function () { var lessons = this._lessons = directory.videoLessons(); this.setData({ categories: directory.videoCategories(), watchedCount: lessons.filter(function (x) { return x.watched }).length }); this.applyFilter(false) },
  applyFilter: function (reset) { var data = this.data, query = data.query.trim().toLowerCase()
    var matches = (this._lessons || []).filter(function (item) { return (data.selectedCategory === 'all' || item.categoryId === data.selectedCategory) && (!query || [item.title, item.group].join(' ').toLowerCase().indexOf(query) !== -1) })
    var count = Math.max(1, Math.ceil(matches.length / 24)), pageIndex = reset ? 0 : Math.min(data.pageIndex, count - 1)
    this.setData({ matchedCount: matches.length, pageCount: count, pageIndex: pageIndex, visibleLessons: matches.slice(pageIndex * 24, (pageIndex + 1) * 24) }) },
  onCategory: function (event) { var id = event.currentTarget.dataset.id; if (!this.data.categories.some(function (x) { return x.id === id })) return; this.setData({ selectedCategory: id }); this.applyFilter(true) },
  onSearch: function (event) { this.setData({ query: event.detail.value }); this.applyFilter(true) },
  onPosterError: function (event) { var id = event.currentTarget.dataset.id, index = this.data.visibleLessons.findIndex(function (item) { return item.id === id }); if (index !== -1) this.setData({ ['visibleLessons[' + index + '].posterFailed']: true }) },
  onOpen: function (event) { var id = event.currentTarget.dataset.id; if (!this.data.visibleLessons.some(function (item) { return item.id === id })) return; var url = directory.videoUrl(id); if (url) wx.navigateTo({ url: url }) },
  onPrevious: function () { if (this.data.pageIndex > 0) { this.setData({ pageIndex: this.data.pageIndex - 1 }); this.applyFilter(false); wx.pageScrollTo({ scrollTop: 0 }) } },
  onNext: function () { if (this.data.pageIndex + 1 < this.data.pageCount) { this.setData({ pageIndex: this.data.pageIndex + 1 }); this.applyFilter(false); wx.pageScrollTo({ scrollTop: 0 }) } }
})
