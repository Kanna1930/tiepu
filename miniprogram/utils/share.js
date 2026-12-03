// Public-only share payloads. Never serialize page data, profile, photo or progress.
const HOME = '/pages/shell/shell'
const FRIEND_IMAGE = '/images/share/tiepu-friends-v1.jpg'
const TIMELINE_IMAGE = '/images/share/tiepu-timeline-v1.jpg'
const TITLE = '铁谱｜器械教学与逐组跟练'
function home(library) { return { title: library ? '铁谱｜器械与动作图鉴' : TITLE,
  path: HOME, query: 'tab=' + (library ? 'library' : 'home') } }
function info(page, kind) {
  const data = page && page.data || {}
  if (kind === 'shell') return home(data.activeIndex === 2)
  if (kind === 'home' || kind === 'category') return home(kind === 'category')
  if (kind === 'follow') {
    const titles = { push: '推日', pull: '拉日', legs: '腿日' }
    const day = ['push', 'pull', 'legs'].includes(data.activeDay) ? data.activeDay : 'push'
    return { title: '铁谱｜' + titles[day] + '跟练课表', path: '/pkg-learn/pages/follow/follow', query: 'day=' + day }
  }
  if (kind === 'exercise') {
    const library = require('./exercise-library'), item = library.find(library.canonical(page && page._id))
    return item ? { title: '铁谱｜' + item.name + '动作教学', path: '/pkg-learn/pages/exercise/exercise', query: 'id=' + encodeURIComponent(item.id) } : null
  }
  if (kind === 'detail') {
    const item = require('../data/equipment').listEquipment().find(row => row.id === data.equipmentId)
    return item ? { title: '铁谱｜' + item.name + '使用教学', path: '/pkg-learn/pages/detail/detail', query: 'id=' + encodeURIComponent(item.id) } : null
  }
  if (kind === 'exercises') {
    const family = require('./recognition-catalog').find(data.family && data.family.id)
    return family ? { title: '铁谱｜' + family.name + '动作目录', path: '/pkg-learn/pages/exercises/exercises', query: 'equipmentId=' + encodeURIComponent(family.id) } : null
  }
  if (kind === 'video') {
    const asset = require('./purchased-media').video(data.lesson && data.lesson.id)
    return asset ? { title: '铁谱｜' + asset.title + '视频教学', path: '/pkg-learn/pages/video/video', query: 'id=' + encodeURIComponent(asset.id) } : null
  }
  if (kind === 'beginner') {
    const groups = require('./video-directory').videoCategories()
    const group = groups.find(item => item.id === data.selectedCategory) || groups[0]
    return { title: group.id === 'all' ? '铁谱｜新手视频教学' : '铁谱｜' + group.name + '视频教学',
      path: '/pkg-learn/pages/beginner/beginner', query: 'category=' + encodeURIComponent(group.id) }
  }
  return null
}
function friend(page, kind) {
  const item = info(page, kind) || home(false)
  return { title: item.title, path: item.path + '?' + item.query, imageUrl: FRIEND_IMAGE }
}
function timeline(page, kind) {
  const item = info(page, kind) || home(false)
  // WeChat uses the current Page path for timeline, not a caller-provided path.
  return { title: item.title, query: item.query, imageUrl: TIMELINE_IMAGE }
}
function enable(page, kind) {
  if (typeof wx === 'undefined') return
  const menus = ['shareAppMessage', 'shareTimeline']
  try {
    if (!info(page, kind)) { if (wx.hideShareMenu) wx.hideShareMenu({ menus, fail() {} }); return }
    if (wx.showShareMenu) wx.showShareMenu({ menus, withShareTicket: false, fail() {} })
  } catch (_) { /* Sharing must never prevent local pages from opening. */ }
}
// Used only for legacy Page registration, never to monkey-patch global Page/Component.
function legacyPage(definition, kind) {
  const ready = definition.onReady
  return Object.assign({}, definition, {
    onReady() { enable(this, kind); if (ready) return ready.apply(this, arguments) },
    onShareAppMessage() { return friend(this, kind) },
    onShareTimeline() { return timeline(this, kind) }
  })
}
module.exports = { friend, timeline, enable, legacyPage, FRIEND_IMAGE, TIMELINE_IMAGE }
