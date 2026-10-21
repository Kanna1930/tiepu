var storage = require('./storage')
function owns(openid) {
  var app = typeof getApp === 'function' ? getApp() : null
  return !!(openid && app && app.globalData.authenticated && app.globalData.openid === openid)
}
function localPath(value) {
  return typeof value === 'string' && /^(wxfile:\/\/|https?:\/\/(usr|store)(\/|_))/.test(value)
}
function load(openid) {
  if (!owns(openid)) return { nickname: '未登录', avatarPath: '' }
  var stored = storage.safeGet('DISPLAY_PROFILE_' + openid, {})
  return { nickname: stored.owner === openid && typeof stored.nickname === 'string' ? stored.nickname : 'GymGuide 用户',
    avatarPath: stored.owner === openid && localPath(stored.avatarPath) ? stored.avatarPath : '' }
}
async function save(openid, nickname, avatarTemp) {
  if (!owns(openid)) throw new Error('登录状态已变化，请重新登录。')
  nickname = typeof nickname === 'string' ? nickname.trim() : ''
  if (!nickname || Array.from(nickname).length > 20 || /[\u0000-\u001f\u007f]/.test(nickname)) throw new Error('请输入1至20字的昵称。')
  var avatarPath = load(openid).avatarPath
  if (avatarTemp) {
    if (!localPath(avatarTemp) && !/^https?:\/\/tmp(\/|_)/.test(avatarTemp)) throw new Error('头像路径无效，请重新选择。')
    var fs = wx.getFileSystemManager()
    var saved = await new Promise(function (resolve, reject) {
      fs.saveFile({ tempFilePath: avatarTemp, success: resolve, fail: reject })
    }).catch(function () { throw new Error('头像本机保存失败，请检查空间后重新选择。') })
    if (!localPath(saved.savedFilePath)) throw new Error('头像保存失败，请重新选择。')
    avatarPath = saved.savedFilePath
  }
  if (!owns(openid)) throw new Error('登录状态已变化，资料未保存，请重新登录。')
  if (!storage.safeSet('DISPLAY_PROFILE_' + openid, { owner: openid, nickname: nickname, avatarPath: avatarPath })) throw new Error('资料本机保存失败，请检查存储空间。')
  return { nickname: nickname, avatarPath: avatarPath }
}
module.exports = { load: load, save: save }
