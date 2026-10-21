const cloud = require('wx-server-sdk')
const seed = require('./seed.json')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
// Fixed atlas-only adjustment directory. Never read or overwrite legacy curator/user collections.
exports.main = async (event = {}) => {
  if (!cloud.getWXContext().OPENID) return { success: false, code: 'CONTEXT_REQUIRED' }
  if ((event.action || 'list') !== 'list') return { success: false, code: 'RETIRED_OPERATION' }
  return { success: true, items: seed, count: seed.length, sourceVersion: 'purchased-atlas-only-zh-v3' }
}
