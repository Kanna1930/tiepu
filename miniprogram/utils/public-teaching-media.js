// Bounded cache exclusively for public teaching pictures. Never touches avatars or user photos.
var storage = require('./storage')
var deadline = require('./request-timeout')
var KEY = 'PUBLIC_TEACHING_MEDIA_V1', running = {}
var MAX_BYTES = 8 * 1024 * 1024, MAX_FILES = 64
function hashOf(asset) { var found = asset && (asset.fileID || '').match(/^cloud:\/\/[^/]+\/library\/public-v1\/free-exercise-db\/([a-f0-9]{64})\.jpg$/); return found ? found[1] : '' }
function invoke(object, method, options) { return new Promise(function (resolve, reject) { object[method](Object.assign({}, options, { success: resolve, fail: reject })) }) }
function entries() { var value = storage.safeGet(KEY, {}); return value && typeof value === 'object' && !Array.isArray(value) ? value : {} }
function directory() { return wx.env.USER_DATA_PATH + '/gg-public-teaching' }
function localPath(hash) { return directory() + '/' + hash + '.jpg' }
function invalidate(asset) {
  var hash = hashOf(asset)
  if (!hash) return
  // Forget only our public-picture index, never remove user files or login state.
  var all = entries()
  if (all[hash] && all[hash].fileID === asset.fileID) { delete all[hash]; storage.safeSet(KEY, all) }
}
function cachedPath(asset) {
  var hash = hashOf(asset)
  if (!hash || typeof wx === 'undefined' || !wx.env || !wx.getFileSystemManager) return Promise.resolve('')
  var saved = entries()[hash]
  if (!saved || saved.fileID !== asset.fileID) return Promise.resolve('')
  return deadline.run(function () { return invoke(wx.getFileSystemManager(), 'stat', { path: localPath(hash) }) }, 1500, 'CACHE_TIMEOUT')
    .then(function (result) {
      if (!result.stats || result.stats.size !== saved.bytes || saved.bytes !== asset.bytes) { invalidate(asset); return '' }
      var all = entries(); all[hash] = Object.assign({}, saved, { used: Date.now() }); storage.safeSet(KEY, all)
      return localPath(hash)
    }).catch(function () { invalidate(asset); return '' })
}
function resolve(asset, allowNetwork) {
  var hash = hashOf(asset)
  if (!hash) return Promise.resolve('')
  if (running[hash]) return running[hash]
  running[hash] = cachedPath(asset).then(function (previous) {
    if (previous || !allowNetwork) return previous
    if (!wx.cloud || !wx.getFileSystemManager || !wx.env) return ''
    var files = wx.getFileSystemManager(), target = localPath(hash)
    var partial = directory() + '/' + hash + '.part'
    return deadline.run(function () { return wx.cloud.downloadFile({ fileID: asset.fileID }) }, 8000, 'MEDIA_TIMEOUT').catch(function () {
      if (!wx.cloud.callFunction) throw Error('MEDIA_UNAVAILABLE')
      return deadline.run(function () { return wx.cloud.callFunction({ name: 'getExerciseLibrary', data: { action: 'media', hash: hash } }) }, 8000, 'MEDIA_TIMEOUT')
        .then(function (response) {
          var value = response.result
          if (!value || !value.success || value.hash !== hash || value.bytes !== asset.bytes || !Number.isInteger(value.bytes) ||
              value.bytes <= 0 || value.bytes > 2 * 1024 * 1024 || typeof value.base64 !== 'string' ||
              value.base64.length !== 4 * Math.ceil(value.bytes / 3) || !/^[A-Za-z0-9+/]+={0,2}$/.test(value.base64)) throw Error('MEDIA_INVALID')
          return deadline.run(function () { return invoke(files, 'mkdir', { dirPath: directory(), recursive: true }) }, 1500, 'CACHE_TIMEOUT')
            .catch(function (error) { if (!/exist|已存在/i.test(error.errMsg || '')) throw error })
            .then(function () { return deadline.run(function () { return invoke(files, 'writeFile', { filePath: partial, data: value.base64, encoding: 'base64' }) }, 1500, 'CACHE_TIMEOUT') })
            .then(function () { return { tempFilePath: partial } })
        })
    }).then(function (result) {
      return deadline.run(function () { return invoke(files, 'stat', { path: result.tempFilePath }) }, 1500, 'CACHE_TIMEOUT').then(function (stat) {
        var bytes = stat.stats.size
        if (!Number.isInteger(bytes) || bytes <= 0 || bytes > 2 * 1024 * 1024 || bytes !== asset.bytes) throw Error('MEDIA_INVALID')
        return deadline.run(function () { return invoke(files, 'mkdir', { dirPath: directory(), recursive: true }) }, 1500, 'CACHE_TIMEOUT').catch(function (error) {
          if (!/exist|已存在/i.test(error.errMsg || '')) throw error
        }).then(function () { return deadline.run(function () { return invoke(files, 'copyFile', { srcPath: result.tempFilePath, destPath: target }) }, 1500, 'CACHE_TIMEOUT') }).then(function () {
          var all = entries()
          all[hash] = { fileID: asset.fileID, bytes: bytes, used: Date.now() }
          var keys = Object.keys(all).filter(function (key) { return /^[a-f0-9]{64}$/.test(key) && all[key] && hashOf(all[key]) === key })
          keys.sort(function (a, b) { return (all[a].used || 0) - (all[b].used || 0) })
          var total = keys.reduce(function (sum, key) { return sum + (Number(all[key].bytes) || 0) }, 0)
          while (keys.length > MAX_FILES || total > MAX_BYTES) {
            var candidate = keys.findIndex(function (key) { return key !== hash && !running[key] })
            if (candidate < 0) { delete all[hash]; files.unlink({ filePath: target, fail: function () {} }); storage.safeSet(KEY, all); return result.tempFilePath === partial ? '' : result.tempFilePath }
            var removed = keys.splice(candidate, 1)[0]
            total -= Number(all[removed].bytes) || 0
            delete all[removed]
            // The path is derived solely from an allowed hash in our own cache namespace.
            files.unlink({ filePath: localPath(removed), fail: function () {} })
          }
          storage.safeSet(KEY, all)
          return target
        })
      })
    }).catch(function () { return '' }).then(function (value) { files.unlink({ filePath: partial, fail: function () {} }); return value })
  }).then(function (result) { delete running[hash]; return result })
  return running[hash]
}
module.exports = { resolve: resolve, cachedPath: cachedPath, hashOf: hashOf, invalidate: invalidate }
