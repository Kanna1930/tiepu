function isValidKey(key) {
  return typeof key === 'string' && key.trim().length > 0
}

function safeGet(key, defaultVal) {
  if (!isValidKey(key) || typeof wx === 'undefined' || !wx.getStorageSync) {
    return defaultVal
  }

  try {
    const value = wx.getStorageSync(key)
    return value === undefined || value === null || value === '' ? defaultVal : value
  } catch (error) {
    console.warn(`[storage] 读取 ${key} 失败`, error)
    return defaultVal
  }
}

function safeSet(key, value) {
  if (!isValidKey(key) || typeof wx === 'undefined' || !wx.setStorageSync) {
    return false
  }

  try {
    wx.setStorageSync(key, value)
    return true
  } catch (error) {
    console.warn(`[storage] 写入 ${key} 失败`, error)
    return false
  }
}

module.exports = {
  safeGet,
  safeSet
}
