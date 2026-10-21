const cloud = require('wx-server-sdk')
const baseManifest = require('./manifest.json')
const manifest = { ...baseManifest, animations: baseManifest.animations.concat(require('./additional-gifs.json')), videos: require('./video-manifest.json') }
const byId = new Map(manifest.animations.concat(manifest.videos).map(item => [item.id, item]))
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
// Owner-purchased teaching assets are available to EVERY signed-in user.
// "purchased" describes asset provenance, not a user subscription or paywall.
// The server whitelist remains authoritative; callers cannot supply fileIDs.
exports.main = async event => {
  if (!cloud.getWXContext().OPENID) return { success: false, code: 'CONTEXT_REQUIRED' }
  if (!manifest.enabled || !event || typeof event.id !== 'string') return { success: false, code: 'INVALID_MEDIA' }
  const entry = byId.get(event.id)
  if (event.variant !== undefined && !['media', 'poster'].includes(event.variant)) return { success: false, code: 'INVALID_MEDIA' }
  const asset = event.variant === 'poster' ? entry && entry.poster : entry
  const ext = asset && { 'image/gif': 'gif', 'video/mp4': 'mp4', 'image/jpeg': 'jpg' }[asset.mime]
  if (!asset || !ext || !/^[a-f0-9]{64}$/.test(asset.sha256 || '') || !Number.isInteger(asset.bytes) || asset.bytes <= 0 ||
      !/^cloud:\/\/[^/]+\/library\/purchased-(?:pilot|atlas|gif)-v1\/[a-f0-9]{64}\.(gif|mp4|jpg)$/.test(asset.fileID || '') ||
      !asset.fileID.endsWith('/' + asset.sha256 + '.' + ext)) return { success: false, code: 'INVALID_MEDIA' }
  try {
    const result = await cloud.getTempFileURL({ fileList: [asset.fileID] })
    const file = result.fileList && result.fileList[0]
    if (!file || file.status !== 0 || typeof file.tempFileURL !== 'string' || !/^https:\/\/[^/]+\//.test(file.tempFileURL)) throw Error('URL_UNAVAILABLE')
    return { success: true, id: entry.id + (event.variant === 'poster' ? ':poster' : ''), hash: asset.sha256, bytes: asset.bytes, mime: asset.mime, url: file.tempFileURL }
  } catch (_) {
    console.error('[getPurchasedMedia]', { id: entry.id, code: 'MEDIA_UNAVAILABLE' })
    return { success: false, code: 'MEDIA_UNAVAILABLE' }
  }
}
