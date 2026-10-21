const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async (event = {}) => {
  try {
    const wxContext = cloud.getWXContext()
    const openid = wxContext && wxContext.OPENID

    if (!openid) {
      return {
        success: false,
        openid: null,
        appid: wxContext && wxContext.APPID ? wxContext.APPID : null,
        unionid: wxContext && wxContext.UNIONID ? wxContext.UNIONID : null,
        error: {
          code: 'OPENID_UNAVAILABLE',
          message: '当前调用上下文未包含 OPENID'
        }
      }
    }

    // A prior, user-approved session is restored with a comparison only; do not return identity again.
    if (event.action === 'restore') {
      const expectedOpenid = typeof event.expectedOpenid === 'string' ? event.expectedOpenid : ''
      return { success: true, restored: !!expectedOpenid && expectedOpenid === openid }
    }
    if (event.action && event.action !== 'login') return { success: false, code: 'INVALID_ACTION' }

    return {
      success: true,
      openid,
      appid: wxContext.APPID || null,
      unionid: wxContext.UNIONID || null
    }
  } catch (error) {
    console.error('[login] 获取微信调用上下文失败', error)
    return {
      success: false,
      openid: null,
      appid: null,
      unionid: null,
      error: {
        code: error && (error.errCode || error.code) ? (error.errCode || error.code) : 'GET_WX_CONTEXT_FAILED',
        message: error && error.message ? error.message : '获取微信身份失败'
      }
    }
  }
}
