var manifest = null
function catalog() { if (!manifest) manifest = require('../data/purchased-media'); return manifest }
var deadline = require('./request-timeout')
var supplement = require('./opengym-library')
var env = require('../config/env').cloudEnvId
var running = {}, urls = {}
var animationByKey, animationById, assetById
function prepareIndex() {
  if (animationByKey) return
  animationByKey = Object.create(null); animationById = Object.create(null); assetById = Object.create(null)
  catalog().animations.forEach(function (item) {
    animationById[item.id] = item; assetById[item.id] = item
    ;(item.exerciseIds || []).concat(item.equipmentIds || []).forEach(function (id) {
      if (!Object.prototype.hasOwnProperty.call(animationByKey, id)) animationByKey[id] = item
    })
  })
  catalog().videos.forEach(function (item) { assetById[item.id] = item })
}
function animation(id) {
  if (!catalog().enabled || typeof id !== 'string') return null
  if (supplement.idPattern.test(id)) return supplement.asset(id)
  prepareIndex()
  return Object.prototype.hasOwnProperty.call(animationByKey, id) ? animationByKey[id] : null
}
function videos() { return catalog().enabled ? catalog().videos.slice() : [] }
function video(id) { return videos().filter(function (item) { return item.id === id })[0] || null }
function examples() { return catalog().enabled ? catalog().animations.filter(function (item) { return (item.exerciseIds || []).length > 0 }).slice(0, 6) : [] }
function videoForTutorial(id) { return videos().filter(function (item) { return item.equipmentId === id || (item.exerciseIds || []).indexOf(id) !== -1 })[0] || null }
function known(asset) {
  if (asset && asset.source === 'opengym') return supplement.known(asset)
  prepareIndex()
  var entry = asset && assetById[asset.id]
  return asset && catalog().enabled && entry && entry.fileID === asset.fileID && entry.sha256 === asset.sha256 &&
    entry.bytes === asset.bytes && entry.mime === asset.mime && /^cloud:\/\/[^/]+\/library\/purchased-(?:pilot|atlas|gif)-v1\/[a-f0-9]{64}\.(gif|mp4)$/.test(asset.fileID || '') &&
    /^[a-f0-9]{64}$/.test(asset.sha256 || '') && asset.fileID.indexOf('/' + asset.sha256 + '.') !== -1 &&
    Number.isInteger(asset.bytes) && asset.bytes > 0 && asset.bytes <= (asset.mime === 'image/gif' ? 2 : 20) * 1024 * 1024
}
function poster(asset) {
  var entry = known(asset) && asset.poster
  var fixed = entry && animationById[asset.id]
  var saved = fixed && fixed.poster
  return entry && saved && entry.fileID === saved.fileID && entry.sha256 === saved.sha256 && entry.bytes === saved.bytes &&
    entry.mime === saved.mime && entry.mime === 'image/jpeg' && /^[a-f0-9]{64}$/.test(entry.sha256 || '') &&
    Number.isInteger(entry.bytes) && entry.bytes > 0 && entry.bytes <= 2 * 1024 * 1024 &&
    new RegExp('^cloud://[^/]+/library/purchased-atlas-v1/' + entry.sha256 + '\\.jpg$').test(entry.fileID || '') ? entry : null
}
function resolve(asset, variant) {
  if (asset && asset.source === 'opengym') return supplement.resolve(asset, variant || 'media')
  if (!known(asset) || typeof wx === 'undefined' || !wx.cloud || !wx.cloud.callFunction) return Promise.resolve('')
  var selected = variant === 'poster' ? poster(asset) : asset
  if (!selected) return Promise.resolve('')
  var key = asset.id + (variant === 'poster' ? ':poster' : ''), previous = urls[key]
  if (previous && previous.expires > Date.now()) return Promise.resolve(previous.url)
  if (running[key]) return running[key]
  // Public teaching media needs a cloud context, not an implicit user/profile sign-in.
  running[key] = deadline.run(function () {
    if (!wx.getNetworkType) return true
    return new Promise(function (resolve) { wx.getNetworkType({ success: function (result) { resolve(result.networkType !== 'none') }, fail: function () { resolve(false) } }) })
  }, 1500, 'MEDIA_NETWORK_TIMEOUT').then(function (connected) {
    if (!connected) return null
    return deadline.run(function () {
    wx.cloud.init({ env: env, traceUser: false })
    return wx.cloud.callFunction({ name: 'getPurchasedMedia', data: { id: asset.id, variant: variant === 'poster' ? 'poster' : 'media' } })
    }, 13000, 'PILOT_MEDIA_TIMEOUT')
  }).then(function (response) {
    var result = response && response.result
    if (!result || !result.success || result.id !== key || result.hash !== selected.sha256 || result.bytes !== selected.bytes ||
        result.mime !== selected.mime || typeof result.url !== 'string' || result.url.length > 4096 || !/^https:\/\/[^/]+\//.test(result.url)) return ''
    var keys = Object.keys(urls)
    while (keys.length >= 240) delete urls[keys.shift()]
    urls[key] = { url: result.url, expires: Date.now() + 30 * 60 * 1000 }
    return result.url
  }).catch(function () { return '' }).then(function (url) { delete running[key]; return url })
  return running[key]
}
function invalidate(asset) { if (asset && asset.source === 'opengym') return supplement.invalidate(asset); if (asset && known(asset)) { delete urls[asset.id]; delete urls[asset.id + ':poster'] } }
module.exports = { animation: animation, examples: examples, videos: videos, video: video, videoForTutorial: videoForTutorial,
  resolve: resolve, resolvePoster: function (asset) { return resolve(asset, 'poster') }, known: known, invalidate: invalidate }
