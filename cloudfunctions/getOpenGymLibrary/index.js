const cloud = require('wx-server-sdk')
const catalog = require('./opengym-catalog.json')
const manifest = require('./opengym-assets.json')
const root = 'cloud://cloud1-d9gjnumaka4a986dc.636c-cloud1-d9gjnumaka4a986dc-1496549956/'
const expectedRevision = '8fb98b16861a2728652302a7e6e30c50548493a0'
const byId = new Map(catalog.rows.map(row => [row[0], row]))
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event = {}) => {
  if (!cloud.getWXContext().OPENID) return { success: false, code: 'CONTEXT_REQUIRED' }
  if (catalog.revision !== expectedRevision || manifest.revision !== expectedRevision || manifest.prefix !== 'library/opengym-8fb98b16') return { success: false, code: 'CATALOG_MISMATCH' }
  if (event.action === 'index') return { success: true, revision: catalog.revision, rows: catalog.rows }
  if (typeof event.id !== 'string' || !/^og_\d{4,7}$/.test(event.id) || !byId.has(event.id)) return { success: false, code: 'NOT_FOUND' }
  if (event.action === 'detail') return { success: true, revision: catalog.revision, id: event.id, detail: catalog.details[event.id] }
  if (event.action !== 'media' || !['poster', 'media'].includes(event.variant)) return { success: false, code: 'INVALID_MEDIA' }
  const entry = manifest.assets[event.id]
  const clip = event.variant === 'media' && entry && entry.clip
  const item = clip || entry && entry.poster
  if (!item) return { success: false, code: 'NOT_FOUND' }
  const [relative, hash, bytes] = item
  const expectedPath = (clip ? 'clip/' : 'still/') + hash + (clip ? '.mp4' : '.webp')
  if (!/^[a-f0-9]{64}$/.test(hash) || relative !== expectedPath || !Number.isSafeInteger(bytes) || bytes < 1 || bytes > 20 * 1024 * 1024) return { success: false, code: 'INVALID_MEDIA' }
  try {
    const result = await cloud.getTempFileURL({ fileList: [root + manifest.prefix + '/' + relative] })
    const file = result.fileList && result.fileList[0]
    if (!file || file.status !== 0 || !/^https:\/\//.test(file.tempFileURL)) return { success: false, code: 'MEDIA_UNAVAILABLE' }
    return { success: true, revision: catalog.revision, id: event.id, hash, bytes, mime: clip ? 'video/mp4' : 'image/webp', url: file.tempFileURL }
  } catch (_) { return { success: false, code: 'MEDIA_UNAVAILABLE' } }
}
