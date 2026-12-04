var library = require('../../utils/exercise-library')
var supplement = require('../../utils/opengym-library')
var equipment = require('../../data/equipment')
var purchased = require('../../utils/purchased-media')
var filters = require('../../data/atlas-filters')
var recognition = require('../../utils/recognition-catalog')
var motion = require('../../utils/tab-motion')
var tabWork = require('../../utils/tab-work')
var POSTER_CONCURRENCY = 3
var POSTER_WAIT_TIMEOUT = 1500
var EXERCISE_PAGE_SIZE = 12
var MACHINE_PAGE_SIZE = 12
// Machine families shown as a picture grid; same catalog the photo finder suggests from.
// Built on first use so the exercise list never pays for it.
var machineList = null
var machineMap = null
function machines() {
  if (!machineList) {
    machineMap = Object.create(null)
    machineList = recognition.listEquipment().map(function (item) {
      var entry = { id: item.id, name: item.name, actionCount: item.exerciseIds.length, initial: item.name.slice(0, 1),
        asset: purchased.animation(item.id) || item.exerciseIds.map(purchased.animation).filter(Boolean)[0] || null }
      machineMap[item.id] = entry
      return entry
    })
  }
  return machineList
}
function machineAssetById(id) {
  machines()
  return machineMap && machineMap[id] ? machineMap[id].asset : null
}
// One understandable UI choice; source action identities remain unchanged.
var equipmentOptions = filters.equipmentTypes.filter(function (type) { return type.id !== 'resistance band' }).map(function (type) {
  return Object.assign({}, type, { sourceIds: type.id === 'band' ? ['band', 'resistance band'] : [type.id] })
})
function equipmentMatches(type, item) { return type.id === 'all' || (type.sourceIds || [type.id]).indexOf(item.equipmentType) !== -1 }
require('../../utils/tab-panel-definition').register('library', typeof Page === 'function' ? Page : null, {
  data: {
    categories: filters.categories, equipmentTypes: equipmentOptions,
    selected: 'all', query: '', machineQuery: '', equipmentType: 'all', equipmentIndex: 0, equipmentTypeName: '全部器械', hasFilters: false, pageIndex: 0, pageCount: 1, matchedCount: 0,
    mode: 'exercise', machineCount: 0, machines: [], machinePageIndex: 0, machinePageCount: 1, machineMatchedCount: 0, catalogLoading: false,
    items: [], visibleItems: [], exerciseCount: 0, syncText: ''
  },
  onLoad: function () {
    this._unloaded = false
    this._exercises = library.list()
    this._searchText = null
    this.setData({ exerciseCount: this._exercises.length, machineCount: recognition.listEquipment().length,
      syncText: '新包完整图鉴 · ' + this._exercises.length.toLocaleString('en-US') + ' 个动作 · 云端插画按需加载' })
    if (motion.remaining()) {
      // Same IDs, text wrapping and image geometry as the real first page.
      // No full-catalog filtering, asset indexing or URL requests during motion.
      this._initPending = true
      var visible = this._exercises.slice(0, EXERCISE_PAGE_SIZE).map(function (item) {
        return { id: item.id, name: String(item.name || '').replace(/（[男女]性示范）$/, ''), equipmentLabel: item.equipmentLabel,
          targetMusclesText: (item.targetMuscles || []).join('、'), type: 'exercise',
          anatomicalSrc: '', posterReady: false, thumbnailLabel: '插画加载中' }
      })
      this.setData({ catalogLoading: true, matchedCount: this._exercises.length,
        pageCount: Math.max(1, Math.ceil(this._exercises.length / EXERCISE_PAGE_SIZE)), visibleItems: visible })
      return
    }
    this.setData({ categories: filters.categories, equipmentTypes: equipmentOptions, machineCount: recognition.listEquipment().length })
    this.applyFilter(true)
  },
  onShow: function () {
    this._visible = true
    var bar = this._panelDock || (this.getTabBar && this.getTabBar()); if (bar) bar.setSelected(2, this)
    this.refreshSkeleton()
    // Filters and posters are unchanged by a Tab switch. Keep the rendered rows.
    if (this._exercises) return tabWork.run(this, () => {
      if (this._visible === false || this._unloaded) return
      this.loadSupplement()
      if (this._initPending) return this.applyFilter(true, true)
      if (this._filteredQuery !== this.data.query) return this.applyFilter(true)
      return Promise.resolve(this.flushLoadedPosters()).then(() => {
        if (this._visible === false || this._unloaded) return
        return this.data.mode === 'equipment' ? this.loadMachineThumbnails() : this.loadVisibleAnatomy()
      })
    })
  },
  loadSupplement: function () {
    if (this._supplementApplied || this._supplementRequest) return
    this._supplementRequest = supplement.load().then(ready => {
      if (!ready || this._unloaded || this._visible === false) return
      const additions = supplement.list()
      if (!additions.length) return
      this._supplementApplied = true
      this._exercises = library.list()
      this._searchText = null
      const categories = filters.categories.slice()
      if (additions.some(item => item.categoryId === 'full_body')) categories.push({ id: 'full_body', name: '全身' })
      const types = equipmentOptions.slice(), known = new Set(types.flatMap(type => type.sourceIds || [type.id]))
      for (const item of additions) {
        if (known.has(item.equipmentType)) continue
        known.add(item.equipmentType)
        types.push({ id: item.equipmentType, name: item.equipmentLabel })
      }
      this.setData({ categories, equipmentTypes: types })
      this.applyFilter(false, true)
    }).finally(() => { this._supplementRequest = null })
  },
  onHide: function () {
    this._visible = false
    tabWork.cancel(this)
    clearTimeout(this._searchTimer)
    this._anatomyToken = (this._anatomyToken || 0) + 1
    this._machineToken = (this._machineToken || 0) + 1
    this._machinesLoading = false
    this._pendingViewPatch = null
    this.clearPosterWaiters()
  },
  waitForPoster: function (key) {
    var page = this
    this._posterWaiters = this._posterWaiters || Object.create(null)
    if (this._posterWaiters[key]) this.settlePosterWaiter(key)
    return new Promise(function (resolve) {
      var timer = setTimeout(function () { page.settlePosterWaiter(key) }, POSTER_WAIT_TIMEOUT)
      page._posterWaiters[key] = { resolve: resolve, timer: timer }
    })
  },
  settlePosterWaiter: function (key) {
    if (!this._posterWaiters || !this._posterWaiters[key]) return
    var entry = this._posterWaiters[key]
    delete this._posterWaiters[key]
    clearTimeout(entry.timer)
    entry.resolve()
  },
  clearPosterWaiters: function () {
    if (!this._posterWaiters) return
    var waiters = this._posterWaiters
    this._posterWaiters = Object.create(null)
    Object.keys(waiters).forEach(function (key) {
      clearTimeout(waiters[key].timer)
      waiters[key].resolve()
    })
  },
  onUnload: function () { this._unloaded = true; this.onHide() },
  onReady: function () { this.refreshSkeleton() },
  refreshSkeleton: function () { var layer = this.selectComponent && this.selectComponent('#feed-skeleton'); if (layer && layer.refresh) layer.refresh() },
  onPageScroll: function () { var layer = this.selectComponent && this.selectComponent('#feed-skeleton'); if (layer && layer.pauseForScroll) layer.pauseForScroll() },
  onSearch: function (event) {
    this.setData({ query: event.detail.value })
    clearTimeout(this._searchTimer)
    this._searchTimer = setTimeout(() => { if (!this._unloaded && this._visible !== false) this.applyFilter(true) }, 200)
  },
  onClearSearch: function () { this.setData({ query: '' }); return this.applyFilter(true) },
  onMachineSearch: function (event) {
    this.setData({ machineQuery: event.detail.value })
    return this.applyMachineFilter(true)
  },
  onClearMachineSearch: function () {
    this.setData({ machineQuery: '' })
    return this.applyMachineFilter(true)
  },
  applyMachineFilter: function (reset) {
    this._machineToken = (this._machineToken || 0) + 1
    this._machinesLoading = false
    this._machinesLoaded = false
    this._pendingViewPatch = null
    this.clearPosterWaiters()
    var query = (this.data.machineQuery || '').trim().toLowerCase()
    var matched = machines().filter(function (item) {
      return !query || item.name.toLowerCase().indexOf(query) !== -1
    })
    var count = Math.max(1, Math.ceil(matched.length / MACHINE_PAGE_SIZE))
    var pageIndex = reset ? 0 : Math.min(this.data.machinePageIndex || 0, count - 1)
    var visible = matched.slice(pageIndex * MACHINE_PAGE_SIZE, (pageIndex + 1) * MACHINE_PAGE_SIZE).map(function (item) {
      return { id: item.id, name: item.name, actionCount: item.actionCount, initial: item.initial, thumbnail: '', posterReady: false, posterFailed: !item.asset }
    })
    this.setData({ machines: visible, machineMatchedCount: matched.length, machinePageIndex: pageIndex, machinePageCount: count }, () => this.refreshSkeleton())
    return this.loadMachineThumbnails()
  },
  onResetFilters: function () { this.setData({ selected: 'all', query: '', equipmentType: 'all' }); return this.applyFilter(true) },
  onSelectCategory: function (event) { if (!this.data.categories.some(function (x) { return x.id === event.currentTarget.dataset.id })) return
    this.setData({ selected: event.currentTarget.dataset.id }); this.applyFilter(true) },
  onSelectEquipment: function (event) { if (!this.data.equipmentTypes.some(function (x) { return x.id === event.currentTarget.dataset.id })) return
    this.setData({ equipmentType: event.currentTarget.dataset.id }); this.applyFilter(true) },
  onEquipmentChange: function (event) {
    var index = Number(event.detail.value)
    if (!isFinite(index) || index < 0 || index % 1 !== 0 || index >= this.data.equipmentTypes.length) return
    this.setData({ equipmentType: this.data.equipmentTypes[index].id })
    return this.applyFilter(true)
  },
  applyFilter: function (reset, initialized) {
    if (this._initPending && !initialized) return
    var copyArrival = !!this._initPending
    clearTimeout(this._searchTimer)
    this._filteredQuery = this.data.query
    this._initPending = false
    this._anatomyToken = (this._anatomyToken || 0) + 1
    this._pendingViewPatch = null
    this.clearPosterWaiters()
    if (!this._searchText) {
      this._searchText = Object.create(null)
      var searchIndex = this._searchText
      this._exercises.forEach(function (item) {
        searchIndex[item.id] = [item.name, item.nameEn, item.equipmentLabel].concat(item.targetMuscles || [], item.aliases || []).filter(Boolean).join(' ').toLowerCase()
      })
    }
    var data = this.data, query = data.query.trim().toLowerCase(), searchText = this._searchText
    function matches(item) { return (data.selected === 'all' || item.categoryId === data.selected) &&
      (!query || (searchText[item.id] || '').indexOf(query) !== -1) }
    // All cards are source actions, without duplicate legacy adjustment entries.
    var guides = []
    var actions = (this._exercises || []).filter(matches)
    var all = guides.concat(actions), byType = Object.create(null)
    all.forEach(function (item) { byType[item.equipmentType] = (byType[item.equipmentType] || 0) + 1 })
    var types = data.equipmentTypes.map(function (type) {
      var count = type.id === 'all' ? all.length : (type.sourceIds || [type.id]).reduce(function (sum, id) { return sum + (byType[id] || 0) }, 0)
      return Object.assign({}, type, { count: count })
    })
    var chosenType = types.filter(function (type) { return type.id === data.equipmentType })[0] || types[0]
    var matchesList = all.filter(function (item) { return equipmentMatches(chosenType, item) })
    var count = Math.max(1, Math.ceil(matchesList.length / EXERCISE_PAGE_SIZE)), pageIndex = reset ? 0 : Math.min(data.pageIndex, count - 1)
    var visible = matchesList.slice(pageIndex * EXERCISE_PAGE_SIZE, (pageIndex + 1) * EXERCISE_PAGE_SIZE).map(function (item) {
      return Object.assign({}, item, { name: String(item.name || '').replace(/（[男女]性示范）$/, ''), type: 'exercise', targetMusclesText: (item.targetMuscles || []).join('、'),
        anatomicalAsset: purchased.animation(item.id), anatomicalSrc: '', posterReady: false, copyArrival: copyArrival, thumbnailLabel: '插画加载中' })
    })
    var equipmentIndex = types.map(function (type) { return type.id }).indexOf(data.equipmentType)
    if (equipmentIndex < 0) equipmentIndex = 0
    this.setData({ catalogLoading: false, items: guides, equipmentTypes: types, equipmentIndex: equipmentIndex, equipmentTypeName: types[equipmentIndex].name,
      hasFilters: !!query || data.selected !== 'all' || data.equipmentType !== 'all', exerciseCount: (this._exercises || []).length,
      matchedCount: matchesList.length, pageCount: count, pageIndex: pageIndex, visibleItems: visible }, () => this.refreshSkeleton())
    return this.loadVisibleAnatomy()
  },
  loadVisibleAnatomy: function () {
    if (this.data.catalogLoading || this._visible === false || this._unloaded) return Promise.resolve()
    if (this._anatomyLoading === this._anatomyToken && this._anatomyPromise) return this._anatomyPromise
    var page = this, token = this._anatomyToken = (this._anatomyToken || 0) + 1
    var queue = this.data.visibleItems.map(function (item, index) { return { item: item, index: index } })
      .filter(function (row) { return !row.item.anatomicalSrc }), cursor = 0
    if (!queue.length) return Promise.resolve()
    this._anatomyLoading = token
    this._posterRetries = {}
    function worker() {
      if (page._unloaded || page._anatomyToken !== token || cursor >= queue.length) return Promise.resolve()
      var next = queue[cursor++], item = next.item
      return purchased.resolvePoster(item.anatomicalAsset).catch(function () { return '' }).then(function (src) {
        if (page._unloaded || page._anatomyToken !== token) return
        page.patchPoster(next.index, src || '', src ? '' : '联网查看插画')
        if (src && cursor < queue.length) return page.waitForPoster('visibleItems:' + item.id).then(worker)
        return worker()
      })
    }
    this._anatomyPromise = Promise.all(Array.from({ length: POSTER_CONCURRENCY }, worker)).then(function () {
      if (page._anatomyLoading === token) { page._anatomyLoading = null; page._anatomyPromise = null }
    })
    return this._anatomyPromise
  },
  patchPoster: function (index, src, label) {
    var patch = {}
    // Only small scalar fields cross the bridge, never the 24 full rows.
    patch['visibleItems[' + index + '].anatomicalSrc'] = src
    patch['visibleItems[' + index + '].thumbnailLabel'] = label
    var item = this.data.visibleItems[index]
    var ready = !!(src && this._loadedPosters && this._loadedPosters[item.id] === src)
    patch['visibleItems[' + index + '].posterReady'] = ready
    return this.queuePosterPatch(patch)
  },
  queuePosterPatch: function (patch) {
    // Coalesce the four concurrent image completions into one small bridge write.
    // No timer, no frame-by-frame animation updates and no extra network delay.
    this._pendingViewPatch = Object.assign(this._pendingViewPatch || {}, patch)
    if (this._viewFlushPromise) return this._viewFlushPromise
    var page = this
    this._viewFlushPromise = Promise.resolve().then(function () {
      var pending = page._pendingViewPatch
      page._pendingViewPatch = null; page._viewFlushPromise = null
      if (pending && !page._unloaded && page._visible !== false) page.setData(pending, function () { page.refreshSkeleton() })
    })
    return this._viewFlushPromise
  },
  onAnatomyError: function (event) {
    if (this._unloaded) return Promise.resolve()
    var page = this, dataset = event.currentTarget.dataset, id = dataset.id
    this.settlePosterWaiter('visibleItems:' + id)
    var index = this.data.visibleItems.map(function (item) { return item.id }).indexOf(id)
    var selected = this.data.visibleItems[index]
    if (!selected || dataset.src && selected.anatomicalSrc !== dataset.src) return Promise.resolve()
    if (this._loadedPosters) delete this._loadedPosters[id]
    purchased.invalidate(selected.anatomicalAsset)
    if (this._visible === false) {
      this._deferredPosterErrors = this._deferredPosterErrors || Object.create(null)
      this._deferredPosterErrors[id] = selected.anatomicalSrc
      return Promise.resolve()
    }
    this.patchPoster(index, '', '插画暂不可用')
    this._posterRetries = this._posterRetries || {}
    if (this._posterRetries[id]) return Promise.resolve()
    this._posterRetries[id] = true
    var token = this._anatomyToken
    return purchased.resolvePoster(selected.anatomicalAsset).then(function (src) {
      if (page._unloaded || page._visible === false || token !== page._anatomyToken) return
      page.patchPoster(index, src || '', src ? '' : '插画暂不可用')
    }).catch(function () {})
  },
  onSwitchMode: function (event) {
    if (this.data.catalogLoading) return
    var mode = event.currentTarget.dataset.mode
    if (['equipment', 'exercise'].indexOf(mode) < 0 || mode === this.data.mode) return
    this.setData({ mode: mode })
    this.clearPosterWaiters()
    if (mode === 'equipment') {
      this._anatomyToken = (this._anatomyToken || 0) + 1
      return this.applyMachineFilter(false)
    }
    this._machineToken = (this._machineToken || 0) + 1; this._machinesLoading = false
    return this.applyFilter(false)
  },
  // Three requests at a time, gated by image load; failures keep the initial letter.
  loadMachineThumbnails: function () {
    if (this._visible === false || this._machinesLoading || this._machinesLoaded) return Promise.resolve()
    var page = this, token = this._machineToken = (this._machineToken || 0) + 1
    var queue = (this.data.machines || []).map(function (item, index) {
      return { item: item, asset: machineAssetById(item.id), index: index }
    }).filter(function (row) {
      return row.asset && !row.item.thumbnail
    }), cursor = 0
    if (!queue.length) { this._machinesLoaded = true; return Promise.resolve() }
    this._machinesLoading = true
    function worker() {
      if (page._unloaded || page._visible === false || page._machineToken !== token || cursor >= queue.length) return Promise.resolve()
      var next = queue[cursor++], item = next.item
      return purchased.resolvePoster(next.asset).catch(function () { return '' }).then(function (src) {
        if (page._unloaded || page._visible === false || page._machineToken !== token) return
        var patch = {}
        var alreadyLoaded = !!(src && page._loadedPosters && page._loadedPosters[item.id] === src)
        patch['machines[' + next.index + '].thumbnail'] = src || ''
        patch['machines[' + next.index + '].posterFailed'] = !src
        patch['machines[' + next.index + '].posterReady'] = alreadyLoaded
        page.queuePosterPatch(patch)
        if (src && cursor < queue.length) return page.waitForPoster('machines:' + item.id).then(worker)
        return worker()
      })
    }
    return Promise.all(Array.from({ length: POSTER_CONCURRENCY }, worker)).then(function () {
      if (page._machineToken !== token) return
      page._machinesLoading = false
      page._machinesLoaded = !page._unloaded
    })
  },
  // Signed poster URLs expire; fall back to the letter and allow a reload next time.
  onMachineImageError: function (event) {
    if (this._unloaded) return
    var dataset = event.currentTarget.dataset, id = dataset.id
    this.settlePosterWaiter('machines:' + id)
    this._machinesLoaded = false
    var index = this.data.machines.map(function (row) { return row.id }).indexOf(id)
    if (index < 0 || dataset.src && this.data.machines[index].thumbnail !== dataset.src) return
    var asset = machineAssetById(id)
    if (asset) purchased.invalidate(asset)
    if (this._loadedPosters) delete this._loadedPosters[id]
    if (this._visible === false) {
      this._deferredPosterErrors = this._deferredPosterErrors || Object.create(null)
      this._deferredPosterErrors[id] = this.data.machines[index].thumbnail
      return
    }
    if (index >= 0) { var patch = {}; patch['machines[' + index + '].thumbnail'] = ''; patch['machines[' + index + '].posterFailed'] = true; patch['machines[' + index + '].posterReady'] = false; this.setData(patch, () => this.refreshSkeleton()) }
  },
  onExercisePosterLoad: function (event) { return this.recordPosterLoad(event, 'visibleItems') },
  onMachinePosterLoad: function (event) { return this.recordPosterLoad(event, 'machines') },
  recordPosterLoad: function (event, list) {
    if (this._unloaded) return
    var data = event.currentTarget.dataset, rows = this.data[list]
    this.settlePosterWaiter(list + ':' + data.id)
    var index = rows.map(function (row) { return row.id }).indexOf(data.id), row = rows[index]
    if (!row || (list === 'machines' ? row.thumbnail : row.anatomicalSrc) !== data.src || row.posterReady) return
    this._loadedPosters = this._loadedPosters || Object.create(null)
    this._loadedPosters[row.id] = data.src
    var keys = Object.keys(this._loadedPosters)
    while (keys.length > 96) delete this._loadedPosters[keys.shift()]
    if (this._visible === false) return
    var patch = {}; patch[list + '[' + index + '].posterReady'] = true
    return this.queuePosterPatch(patch)
  },
  flushLoadedPosters: function () {
    var page = this, patch = {}
    ;['visibleItems', 'machines'].forEach(function (list) {
      page.data[list].forEach(function (row, index) {
        var src = list === 'machines' ? row.thumbnail : row.anatomicalSrc
        if (src && page._deferredPosterErrors && page._deferredPosterErrors[row.id] === src) {
          patch[list + '[' + index + '].posterReady'] = false
          patch[list + '[' + index + '].' + (list === 'machines' ? 'thumbnail' : 'anatomicalSrc')] = ''
          if (list === 'machines') { patch['machines[' + index + '].posterFailed'] = true; page._machinesLoaded = false }
          else { patch['visibleItems[' + index + '].thumbnailLabel'] = '插画暂不可用' }
          delete page._deferredPosterErrors[row.id]
          return
        }
        if (!row.posterReady && src && page._loadedPosters && page._loadedPosters[row.id] === src) {
          patch[list + '[' + index + '].posterReady'] = true
        }
      })
    })
    if (Object.keys(patch).length) return this.queuePosterPatch(patch)
  },
  onOpenMachine: function (event) {
    var id = event.currentTarget.dataset.id
    if (recognition.find(id)) wx.navigateTo({ url: '/pkg-learn/pages/exercises/exercises?equipmentId=' + encodeURIComponent(id) })
  },
  onMachinePrevious: function () { if (this.data.machinePageIndex > 0) { this.setData({ machinePageIndex: this.data.machinePageIndex - 1 }); this.applyMachineFilter(false); if (this.scrollToTop) this.scrollToTop(); else wx.pageScrollTo({ scrollTop: 0 }) } },
  onMachineNext: function () { if (this.data.machinePageIndex + 1 < this.data.machinePageCount) { this.setData({ machinePageIndex: this.data.machinePageIndex + 1 }); this.applyMachineFilter(false); if (this.scrollToTop) this.scrollToTop(); else wx.pageScrollTo({ scrollTop: 0 }) } },
  onPrevious: function () { if (this.data.pageIndex > 0) { this.setData({ pageIndex: this.data.pageIndex - 1 }); this.applyFilter(false); if (this.scrollToTop) this.scrollToTop(); else wx.pageScrollTo({ scrollTop: 0 }) } },
  onNext: function () { if (this.data.pageIndex + 1 < this.data.pageCount) { this.setData({ pageIndex: this.data.pageIndex + 1 }); this.applyFilter(false); if (this.scrollToTop) this.scrollToTop(); else wx.pageScrollTo({ scrollTop: 0 }) } },
  onOpenTutorial: function (event) {
    var id = event.currentTarget.dataset.id, type = event.currentTarget.dataset.type
    if (type === 'equipment' && equipment.getEquipmentById(id)) wx.navigateTo({ url: '/pkg-learn/pages/detail/detail?id=' + encodeURIComponent(id) })
    else if (library.find(id)) wx.navigateTo({ url: '/pkg-learn/pages/exercise/exercise?id=' + encodeURIComponent(library.canonical(id)) })
  }
})
