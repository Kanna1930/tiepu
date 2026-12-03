const { cloudEnvId } = require('./config/env')
const profileSync = require('./utils/profile-sync')
const storage = require('./utils/storage')
const SESSION_KEY = 'EXPLICIT_LOGIN_SESSION_V1'
const LEGACY_PAGE_REDIRECTS = {
  'pages/detail/detail': '/pkg-learn/pages/detail/detail',
  'pages/exercises/exercises': '/pkg-learn/pages/exercises/exercises',
  'pages/exercise/exercise': '/pkg-learn/pages/exercise/exercise',
  'pages/beginner/beginner': '/pkg-learn/pages/beginner/beginner',
  'pages/video/video': '/pkg-learn/pages/video/video',
  'pages/follow/follow': '/pkg-learn/pages/follow/follow',
  'pages/assessment/assessment': '/pkg-training/pages/assessment/assessment',
  'pages/routine/routine': '/pkg-training/pages/routine/routine',
  'pages/workout/workout': '/pkg-training/pages/workout/workout',
  'pages/history/history': '/pkg-training/pages/history/history',
  'pages/training-tools/training-tools': '/pkg-training/pages/training-tools/training-tools',
  'pages/warmup/warmup': '/pkg-training/pages/warmup/warmup'
}

function validOpenid(value) { return typeof value === 'string' && value.length > 0 && value.length <= 128 }

App({
  getSessionVersion() { return this._sessionVersion || 0 },
  isLoginInFlight() { return !!this._loginRequest },
  onLaunch() {
    this._sessionVersion = 0
    this.globalData.authenticated = false
    this.globalData.openid = ''
    this.globalData.loginPromise = null
    this.globalData.localReady = profileSync.enterGuest()
    this.globalData.sessionRestoring = false
    this.globalData.sessionRestoreFailed = false
    this.globalData.sessionRestorePromise = Promise.resolve({ success: false, reason: 'NO_SAVED_SESSION' })
    this._rememberedOpenid = storage.safeGet(SESSION_KEY, '')
    if (!validOpenid(this._rememberedOpenid)) this._rememberedOpenid = ''
    if (this._rememberedOpenid) this.globalData.sessionRestorePromise = this.restoreSession(this._rememberedOpenid)
    if (wx.onNetworkStatusChange) wx.onNetworkStatusChange(({ isConnected }) => {
      if (!isConnected) return
      if (this.globalData.authenticated) { profileSync.syncNow(); require('./utils/training-sync').syncNow() }
      else if (this._rememberedOpenid && this.globalData.sessionRestoreFailed) {
        this.globalData.sessionRestorePromise = this.restoreSession(this._rememberedOpenid)
      }
    })
    // Native navigation and checkbox colors do not inherit WXSS theme variables.
    if (wx.onThemeChange) wx.onThemeChange(({ theme }) => {
      const pages = getCurrentPages()
      require('./utils/experience-mode').refreshTheme(pages[pages.length - 1], theme)
    })
  },

  onShow() {
    if (this._rememberedOpenid && !this.globalData.authenticated && this.globalData.sessionRestoreFailed) {
      this.globalData.sessionRestorePromise = this.restoreSession(this._rememberedOpenid)
    }
    if (this._restoreRequest) this._restoreRequest.then(result => {
      if (result && result.success) { profileSync.syncNow(); require('./utils/training-sync').syncNow() }
    })
    else if (this.globalData.authenticated) { profileSync.syncNow(); require('./utils/training-sync').syncNow() }
  },

  // A previous, explicit sign-in may be restored; it never reads profile data or auto-creates a session.
  restoreSession(expectedOpenid) {
    if (!validOpenid(expectedOpenid) || expectedOpenid !== this._rememberedOpenid) {
      return Promise.resolve({ success: false, reason: 'INVALID_SAVED_SESSION' })
    }
    if (this._restoreRequest) return this._restoreRequest
    const version = ++this._sessionVersion
    this.globalData.sessionRestoring = true
    this.globalData.sessionRestoreFailed = false
    const request = (async () => {
      let timer
      try {
        if (!this.globalData.localReady) return { success: false, message: '本机数据切换失败，请重启后重试。' }
        if (!wx.cloud) return { success: false, message: '当前微信版本不支持云开发。' }
        if (!this._cloudReady) {
          wx.cloud.init({ env: cloudEnvId, traceUser: false })
          this._cloudReady = true
        }
        const response = await Promise.race([
          wx.cloud.callFunction({ name: 'login', data: { action: 'restore', expectedOpenid } }),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('RESTORE_TIMEOUT')), 15000) })
        ])
        const result = response && response.result
        if (version !== this._sessionVersion) return { success: false, reason: 'SESSION_CHANGED' }
        if (result && result.success && result.restored === true) {
          if (!profileSync.bindAccount(expectedOpenid)) return { success: false, reason: 'LOCAL_BIND_FAILED' }
          this.globalData.openid = expectedOpenid
          this.globalData.authenticated = true
          this.globalData.loginPromise = Promise.resolve({ success: true, restored: true })
          this.globalData.sessionRestoreFailed = false
          return { success: true, restored: true }
        }
        if (result && result.success && result.restored === false) {
          storage.safeSet(SESSION_KEY, '')
          this._rememberedOpenid = ''
          this.globalData.sessionRestoreFailed = false
          return { success: false, reason: 'ACCOUNT_CHANGED' }
        }
        throw new Error('RESTORE_FAILED')
      } catch (error) {
        if (version === this._sessionVersion) {
          this.globalData.sessionRestoreFailed = true
          console.warn('[login] 上次登录状态暂未恢复', error.errCode || error.message || 'RESTORE_FAILED')
        }
        return { success: false, reason: error.message === 'RESTORE_TIMEOUT' ? 'RESTORE_TIMEOUT' : 'RESTORE_FAILED' }
      } finally {
        clearTimeout(timer)
        if (version === this._sessionVersion) this.globalData.sessionRestoring = false
      }
    })()
    this._restoreRequest = request.finally(() => { if (this._restoreRequest) this._restoreRequest = null })
    this.globalData.sessionRestorePromise = this._restoreRequest
    return this._restoreRequest
  },

  // Only a user-operated button creates a new session. Returning users restore a prior explicit session above.
  login() {
    if (this.globalData.authenticated) return Promise.resolve({ success: true })
    if (this._restoreRequest) return this._restoreRequest.then(result => result.success ? result : this.login())
    if (this._loginRequest) return this._loginRequest
    const version = ++this._sessionVersion
    const request = this.bootstrapSession(version).then(result => {
      if (this._loginRequest === request) this._loginRequest = null
      return result
    })
    this._loginRequest = request
    this.globalData.loginPromise = request
    return request
  },

  async bootstrapSession(version) {
    let timer
    try {
      if (!this.globalData.localReady) return { success: false, message: '本机数据切换失败，请重启后重试。' }
      if (!wx.cloud) return { success: false, message: '当前微信版本不支持云开发，请升级后重试。' }
      if (!this._cloudReady) {
        wx.cloud.init({ env: cloudEnvId, traceUser: false })
        this._cloudReady = true
      }
      const response = await Promise.race([
        wx.cloud.callFunction({ name: 'login', data: { action: 'login' } }),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('LOGIN_TIMEOUT')), 15000) })
      ])
      const result = response && response.result
      if (version !== this._sessionVersion) return { success: false, message: '登录已取消，请重新点击登录。' }
      if (!result || !result.success || typeof result.openid !== 'string' || !result.openid) {
        return { success: false, message: '未取得微信身份，请检查云函数配置后重试。' }
      }
      if (!profileSync.bindAccount(result.openid)) return { success: false, message: '本机资料保存失败，请检查存储空间后重试。' }
      if (!storage.safeSet(SESSION_KEY, result.openid)) {
        profileSync.enterGuest()
        return { success: false, message: '登录状态无法保存在本机，请检查存储空间后重试。' }
      }
      this._rememberedOpenid = result.openid
      this.globalData.openid = result.openid
      this.globalData.authenticated = true
      this.globalData.sessionRestoreFailed = false
      return { success: true }
    } catch (error) {
      console.warn('[login] 登录未完成', error.errCode || 'LOGIN_FAILED')
      return { success: false, message: error.message === 'LOGIN_TIMEOUT' ?
        '登录超时，请检查网络后重新点击登录。' : '微信登录失败，请检查网络及云函数部署后重试。' }
    } finally { clearTimeout(timer) }
  },

  logout() {
    const previousOpenid = this.globalData.openid || this._rememberedOpenid
    if (!storage.safeSet(SESSION_KEY, '')) return false
    if (!profileSync.enterGuest()) {
      if (previousOpenid) storage.safeSet(SESSION_KEY, previousOpenid)
      return false
    }
    ++this._sessionVersion
    this._loginRequest = null
    this._rememberedOpenid = ''
    this.globalData.sessionRestoring = false
    this.globalData.sessionRestoreFailed = false
    this.globalData.openid = ''
    this.globalData.authenticated = false
    this.globalData.loginPromise = null
    this.globalData.sessionRestorePromise = Promise.resolve({ success: false, reason: 'LOGGED_OUT' })
    return true
  },

  onPageNotFound(res) {
    const rawPath = String(res && res.path || '').replace(/^\/+/, '')
    const target = LEGACY_PAGE_REDIRECTS[rawPath]
    if (target) {
      const query = res && res.query && typeof res.query === 'object'
        ? Object.entries(res.query).filter(([, v]) => v !== undefined && v !== null)
          .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(String(v))).join('&')
        : ''
      const url = query ? target + '?' + query : target
      if (typeof wx !== 'undefined' && wx.redirectTo) {
        wx.redirectTo({ url, fail: () => { if (wx.reLaunch) wx.reLaunch({ url: '/pages/shell/shell' }) } })
        return
      }
    }
    if (typeof wx !== 'undefined' && wx.reLaunch) wx.reLaunch({ url: '/pages/shell/shell' })
  },

  globalData: {
    openid: '',
    authenticated: false,
    localReady: true,
    loginPromise: null
  }
})
