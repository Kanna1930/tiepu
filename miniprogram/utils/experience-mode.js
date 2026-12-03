const storage = require('./storage')
function key() { return 'EXPERIENCE_MODE_V1_' + (storage.safeGet('USER_OPENID', '') || 'guest') }
function read() {
  const saved = storage.safeGet(key(), null)
  if (saved && ['A', 'B'].includes(saved.mode)) return saved
  // Preserve existing users' entry point. New visitors make an explicit choice.
  return { mode: 'A', chosen: !!storage.safeGet('CURRENT_USER_PLAN', null) }
}
function choose(mode) { return ['A', 'B'].includes(mode) && storage.safeSet(key(), { mode, chosen: true }) }
function systemTheme() {
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync()
    return info.theme === 'dark' ? 'dark' : 'light'
  } catch (_) { return 'light' }
}
function appearance(mode, theme = systemTheme()) {
  const dark = theme === 'dark', professional = mode === 'B'
  return {
    backgroundColor: professional ? (dark ? '#132238' : '#F3F7FF') : (dark ? '#17191C' : '#F6F4F1'),
    frontColor: dark ? '#ffffff' : '#000000',
    accentColor: professional ? (dark ? '#8CB9FF' : '#2563EB') : (dark ? '#F78343' : '#C94612')
  }
}
function applyChrome(mode = read().mode, theme = systemTheme()) {
  if (typeof wx === 'undefined') return
  const { backgroundColor, frontColor } = appearance(mode, theme)
  if (wx.setNavigationBarColor) wx.setNavigationBarColor({ frontColor, backgroundColor, fail() {} })
  if (wx.setBackgroundColor) wx.setBackgroundColor({ backgroundColor, backgroundColorTop: backgroundColor, backgroundColorBottom: backgroundColor, fail() {} })
}
function applyPage(page) {
  const selected = read()
  page.setData({ experienceMode: selected.mode, accentColor: appearance(selected.mode).accentColor })
  applyChrome(selected.mode)
  return selected
}
function refreshTheme(page, theme) {
  if (!page || !page.data || !['A', 'B'].includes(page.data.experienceMode)) return
  const mode = page.data.modeRequired ? 'A' : page.data.experienceMode, colors = appearance(mode, theme)
  page.setData({ accentColor: colors.accentColor })
  applyChrome(mode, theme)
  const profile = page.selectComponent && page.selectComponent('#panel-3')
  if (profile) profile.setData({ accentColor: colors.accentColor })
}
module.exports = { read, choose, applyChrome, applyPage, appearance, refreshTheme }
