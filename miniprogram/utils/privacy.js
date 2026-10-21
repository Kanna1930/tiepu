// Platform consent is separate from login/photo-purpose checkboxes. Never cache consent ourselves.
var pending = null
var registered = null
function failure(code, message) { var error = new Error(message); error.code = code; return error }
function request(page) {
  if (pending) return pending.page === page ? pending.promise : Promise.reject(failure('PRIVACY_BUSY', '另一页面正在处理隐私授权，请稍后重试。'))
  if (!wx.requirePrivacyAuthorize || !wx.onNeedPrivacyAuthorization) return Promise.reject(failure('PRIVACY_UNSUPPORTED', '请升级微信后使用登录、识别或个人资料；离线教学仍可使用。'))
  if (registered !== wx.onNeedPrivacyAuthorization) {
    wx.onNeedPrivacyAuthorization(function (resolve) {
      if (!pending) { resolve({ event: 'disagree' }); return }
      pending.resolvers.push(resolve)
      pending.page.setData({ privacyVisible: true })
    })
    registered = wx.onNeedPrivacyAuthorization
  }
  var resolvePromise, rejectPromise
  var context = { page: page, resolvers: [], promise: new Promise(function (resolve, reject) { resolvePromise = resolve; rejectPromise = reject }) }
  pending = context
  function finish(error) {
    if (pending !== context) return
    clearTimeout(context.timer); pending = null
    if (!page._unloaded) page.setData({ privacyVisible: false })
    if (error) rejectPromise(error); else resolvePromise()
  }
  context.finish = finish
  context.timer = setTimeout(function () { cancel(page, '隐私授权等待超时，请重新点击；离线教学仍可使用。') }, 120000)
  try {
    wx.requirePrivacyAuthorize({ success: function () { finish() }, fail: function () {
      finish(failure('PRIVACY_DENIED', '未完成微信隐私授权，本次操作已停止；离线教学仍可使用。'))
    } })
  } catch (_) { finish(failure('PRIVACY_FAILED', '微信隐私授权暂不可用，请稍后重试。')) }
  return context.promise
}
function agree(page, buttonId) {
  if (!pending || pending.page !== page || buttonId !== 'gymguide-privacy-agree') return
  // Called exclusively by the component's native bindagreeprivacyauthorization event.
  var resolvers = pending.resolvers.splice(0)
  resolvers.forEach(function (resolve) { resolve({ event: 'agree', buttonId: buttonId }) })
}
function cancel(page, message) {
  if (!pending || pending.page !== page) return
  var context = pending, resolvers = context.resolvers.splice(0)
  context.finish(failure('PRIVACY_DENIED', message || '已取消隐私授权；离线教学仍可使用。'))
  resolvers.forEach(function (resolve) { resolve({ event: 'disagree' }) })
}
function open(page) {
  if (!wx.openPrivacyContract) { page.setData({ errorText: '请升级微信后查看平台隐私保护指引。' }); return }
  wx.openPrivacyContract({ fail: function () { if (!page._unloaded) page.setData({ errorText: '平台隐私指引尚不可用，请联系运营者完成后台配置后重试。' }) } })
}
module.exports = { request: request, agree: agree, cancel: cancel, open: open }
