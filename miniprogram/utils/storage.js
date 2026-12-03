const EMPTY = Symbol('empty')
const cache = Object.create(null)

function isValidKey(key) {
  return typeof key === 'string' && key.trim().length > 0
}

function cloneValue(value) {
  if (value === null || typeof value !== 'object') return value
  try {
    return JSON.parse(JSON.stringify(value))
  } catch (_) {
    return value
  }
}

function safeGet(key, defaultVal) {
  if (!isValidKey(key) || typeof wx === 'undefined' || !wx.getStorageSync) {
    return defaultVal
  }
  if (Object.prototype.hasOwnProperty.call(cache, key)) {
    const cached = cache[key]
    return cached === EMPTY ? defaultVal : cloneValue(cached)
  }

  try {
    const value = wx.getStorageSync(key)
    if (value === undefined || value === null || value === '') {
      cache[key] = EMPTY
      return defaultVal
    }
    const stored = cloneValue(value)
    cache[key] = stored
    return cloneValue(stored)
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
    cache[key] = value === undefined || value === null || value === '' ? EMPTY : cloneValue(value)
    return true
  } catch (error) {
    console.warn(`[storage] 写入 ${key} 失败`, error)
    return false
  }
}

function clearCache(key) {
  if (key === undefined) {
    Object.keys(cache).forEach(k => { delete cache[k] })
  } else if (isValidKey(key)) {
    delete cache[key]
  }
}

module.exports = {
  safeGet,
  safeSet,
  clearCache
}
