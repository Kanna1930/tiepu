var deadline = require('./request-timeout')
var running = {}, cached = {}
function valid(video) {
  return video && /^cloud:\/\/[^/]+\/library\/public-v1\/exercise-videos\/[a-f0-9]{64}\.mp4$/.test(video.fileID || '') &&
    /^[a-f0-9]{64}$/.test(video.sha256 || '') && video.fileID.indexOf(video.sha256 + '.mp4') !== -1 &&
    video.mime === 'video/mp4' && Number.isInteger(video.bytes) && video.bytes > 0 && video.bytes <= 20 * 1024 * 1024
}
function resolve(video, allowNetwork) {
  if (!valid(video) || !allowNetwork || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) return Promise.resolve('')
  var hash = video.sha256, previous = cached[hash]
  if (previous && previous.expiresAt > Date.now()) return Promise.resolve(previous.url)
  if (running[hash]) return running[hash]
  running[hash] = deadline.run(function () {
    return wx.cloud.callFunction({ name: 'getExerciseLibrary', data: { action: 'videoUrl', hash: hash } })
  }, 10000, 'VIDEO_TIMEOUT').then(function (response) {
    var result = response.result
    if (!result || !result.success || result.hash !== hash || result.bytes !== video.bytes ||
        typeof result.url !== 'string' || result.url.length > 4096 || !/^https:\/\/[^/]+\//.test(result.url)) return ''
    cached[hash] = { url: result.url, expiresAt: Date.now() + 5 * 60 * 1000 }
    return result.url
  }).catch(function () { return '' }).then(function (url) { delete running[hash]; return url })
  return running[hash]
}
module.exports = { resolve: resolve, valid: valid }
