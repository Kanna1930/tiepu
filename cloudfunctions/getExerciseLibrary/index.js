const cloud = require('wx-server-sdk')
const seed = require('./atlas-seed.json')
const aliases = require('./atlas-aliases.json')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const byId = new Map(seed.map(item => [item.id, item]))
// The atlas-only release never reads legacy DB records, private profiles or arbitrary media.
exports.main = async (event = {}) => {
  if (!cloud.getWXContext().OPENID) return { success: false, code: 'CONTEXT_REQUIRED' }
  const action = event.action || 'list'
  if (action === 'detail') {
    const id = byId.has(event.id) ? event.id : aliases[event.id]
    const item = byId.get(id)
    return item ? { success: true, item } : { success: false, code: 'REMOVED_EXERCISE' }
  }
  if (action !== 'list') return { success: false, code: 'RETIRED_OPERATION' }
  const offset = event.offset === undefined ? 0 : Number(event.offset)
  if (!Number.isInteger(offset) || offset < 0 || offset > seed.length) return { success: false, code: 'INVALID_REQUEST' }
  const items = seed.slice(offset, offset + 40).map(({ instructions, instructionsEn, safetyTips, attribution, ...item }) => item)
  return { success: true, items, offset, hasMore: offset + items.length < seed.length, sourceCount: seed.length, sourceVersion: 'purchased-atlas-only-zh-v3' }
}
