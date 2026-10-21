// UI-only routing. Never persists or reads account/training records.
const ROOT = '/pages/shell/shell'
const PATHS = ['/pages/index/index', '/pages/plan/plan', '/pages/category/category', '/pages/mine/mine']
let host = null, pending = null
function valid(index) { return Number.isInteger(index) && index >= 0 && index < 4 }
function current() { const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []; return pages[pages.length - 1] }
function attach(page) { host = page }
function detach(page) { if (host === page) host = null }
function consume(fallback = 0) { const index = pending; pending = null; return valid(index) ? index : fallback }
function open(index, api) {
  if (!valid(index)) return false
  const runtime = api || (typeof wx !== 'undefined' ? wx : null)
  if (!runtime) return false
  // A standalone controller fixture/legacy host keeps the original route API.
  // In the app all ordinary Tab changes stay inside the one shell Page.
  if (typeof getCurrentPages !== 'function') { runtime.switchTab({ url: PATHS[index] }); return true }
  const page = current()
  if (host && page === host && host._pageVisible) { host.selectTab(index); return true }
  pending = index
  runtime.switchTab({ url: ROOT, fail() { pending = null; if (runtime.showToast) runtime.showToast({ title: '页面未打开，请重试', icon: 'none' }) } })
  return true
}
function legacyIndex() {
  const page = current()
  return page && page.route ? PATHS.indexOf('/' + page.route.replace(/^\//, '')) : -1
}
function legacy(definition) {
  // Old deep links remain valid; their controllers are also the panel source.
  return Object.assign({}, definition, {
    onLoad(options) {
      const index = legacyIndex()
      if (index >= 0) { this._shellRedirecting = true; open(index); return }
      if (definition.onLoad) return definition.onLoad.call(this, options)
    },
    onShow() {
      if (this._shellRedirecting) return
      if (definition.onShow) return definition.onShow.call(this)
    }
  })
}
module.exports = { ROOT, PATHS, valid, attach, detach, consume, open, legacy }
