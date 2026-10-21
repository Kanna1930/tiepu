var display = require('../../utils/display-profile')
var profileSync = require('../../utils/profile-sync')
var privacy = require('../../utils/privacy')

require('../../utils/tab-panel-definition').register('profile', typeof Page === 'function' ? Page : null, {
  data: { loggedIn: false, restoring: false, busy: false, consent: false, errorText: '', loginStatus: '未登录 · 本机计划仍可使用',
    nickname: '未登录', avatarPath: '', avatarReady: false, profileArrival: false, editing: false, draftNickname: '', draftAvatar: '', saving: false, syncText: '', keyboardHeight: 0, privacyVisible: false },
  onLoad: function () {
    this._unloaded = false
    var page = this
    this._keyboardListener = function (event) {
      if (page._visible && page.data.editing) page.setData({ keyboardHeight: Number.isFinite(event.height) ? Math.max(0, event.height) : 0 })
    }
    if (wx.onKeyboardHeightChange) wx.onKeyboardHeightChange(this._keyboardListener)
  },
  onShow: function () {
    var tabBar = this._panelDock || (this.getTabBar && this.getTabBar())
    if (tabBar) tabBar.setSelected(3, this)
    this._visible = true
    this.refreshAccount()
    this.setData({ busy: getApp().isLoginInFlight(), saving: !!this._saving })
    var page = this, restore = getApp().globalData.sessionRestorePromise
    if (restore) Promise.resolve(restore).then(function () { if (page._visible) page.refreshAccount() })
  },
  onHide: function () { privacy.cancel(this); this._visible = false; this.setData({ keyboardHeight: 0 }) },
  onUnload: function () {
    privacy.cancel(this)
    this._visible = false; this._unloaded = true
    if (wx.offKeyboardHeightChange && this._keyboardListener) wx.offKeyboardHeightChange(this._keyboardListener)
  },
  noop: function () {},
  onReady: function () { this.refreshSkeleton() },
  refreshSkeleton: function () { var layer = this.selectComponent && this.selectComponent('#feed-skeleton'); if (layer && layer.refresh) layer.refresh() },
  onPageScroll: function () { var layer = this.selectComponent && this.selectComponent('#feed-skeleton'); if (layer && layer.pauseForScroll) layer.pauseForScroll() },
  onPrivacyAgree: function (event) { privacy.agree(this, event.detail.buttonId) },
  onPrivacyReject: function () { privacy.cancel(this) },
  onOpenPrivacy: function () { privacy.open(this) },
  refreshAccount: function () {
    var app = getApp(), loggedIn = !!app.globalData.authenticated, restoring = !!app.globalData.sessionRestoring
    var profile = display.load(app.globalData.openid)
    if (restoring) this._profileWasRestoring = true
    var arrival = !!(this._profileWasRestoring && !restoring)
    this.setData({ loggedIn: loggedIn, nickname: profile.nickname, avatarPath: profile.avatarPath,
      avatarReady: profile.avatarPath === this.data.avatarPath && this.data.avatarReady,
      profileArrival: arrival,
      restoring: restoring, loginStatus: loggedIn ? '微信身份已验证' : restoring ? '正在验证并恢复上次登录…' :
        app.globalData.sessionRestoreFailed ? '上次登录暂未恢复 · 联网后会自动重试' : '未登录 · 本机计划仍可使用' }, () => this.refreshSkeleton())
    if (!loggedIn) this.setData({ editing: false, draftNickname: '', draftAvatar: '', syncText: '' })
  },
  onConsentChange: function (event) { this.setData({ consent: event.detail.value.indexOf('agree') >= 0, errorText: '' }) },
  onLogin: async function () {
    if (this.data.busy || this.data.loggedIn || this.data.restoring) return
    if (!this.data.consent) { this.setData({ errorText: '请先阅读并勾选登录用途说明。' }); return }
    var turn = this._loginTurn = (this._loginTurn || 0) + 1
    this.setData({ busy: true, errorText: '' })
    try {
      await privacy.request(this)
      if (!this._visible) return
      var result = await getApp().login()
      if (!this._visible) return
      if (!result.success) { this.setData({ errorText: result.message || '登录失败，请重新点击登录。' }); return }
      this.refreshAccount()
      var sessionVersion = getApp().getSessionVersion()
      this.setData({ busy: false, syncText: '正在同步个人计划…' })
      var synced = await profileSync.syncNow()
      if (this._visible && sessionVersion === getApp().getSessionVersion() && getApp().globalData.authenticated) this.setData({ syncText: synced.success ?
        '个人计划已同步' : synced.reason === 'PROFILE_CONFLICT' ? '云端计划有更新，请到计划页选择要使用的版本' : '已登录 · 计划暂未同步，联网后重试' })
    } catch (error) {
      if (this._visible && turn === this._loginTurn) this.setData({ errorText: error.code && /^PRIVACY_/.test(error.code) ? error.message : '登录未完成，请检查网络后重试。' })
    } finally { if (this._visible && turn === this._loginTurn) this.setData({ busy: false }) }
  },
  onEditProfile: async function () {
    if (!this.data.loggedIn || this.data.busy) return
    this.setData({ busy: true, errorText: '' })
    var owner = getApp().globalData.openid
    try {
      await privacy.request(this)
      if (!this._visible || !getApp().globalData.authenticated || owner !== getApp().globalData.openid) return
      this.setData({ editing: true, draftNickname: this.data.nickname === 'GymGuide 用户' ? '' : this.data.nickname,
        draftAvatar: '', errorText: '', keyboardHeight: 0 })
    } catch (error) { if (this._visible) this.setData({ errorText: error.message }) }
    finally { if (!this._unloaded) this.setData({ busy: false }) }
  },
  onNicknameInput: function (event) { this.setData({ draftNickname: event.detail.value, errorText: '' }) },
  onChooseAvatar: function (event) {
    if (!this.data.loggedIn || this.data.saving) return
    this.setData({ draftAvatar: event.detail.avatarUrl || '', errorText: '' })
  },
  onAvatarError: function () { this.setData({ avatarPath: '', avatarReady: false, draftAvatar: '' }, () => this.refreshSkeleton()) },
  onAvatarLoad: function (event) {
    if (event.currentTarget.dataset.src !== this.data.avatarPath || this.data.avatarReady) return
    this.setData({ avatarReady: true }, () => this.refreshSkeleton())
  },
  onCancelEdit: function () {
    if (this.data.saving) return
    if (wx.hideKeyboard) wx.hideKeyboard()
    this.setData({ editing: false, draftAvatar: '', errorText: '', keyboardHeight: 0 })
  },
  onSaveProfile: async function (event) {
    if (!this.data.loggedIn || this.data.saving) return
    var nickname = event && event.detail && event.detail.value ? event.detail.value.nickname : this.data.draftNickname
    this._saving = true
    this.setData({ saving: true, errorText: '' })
    try {
      await display.save(getApp().globalData.openid, nickname, this.data.draftAvatar)
      if (!this._unloaded) {
        if (wx.hideKeyboard) wx.hideKeyboard()
        this.refreshAccount(); this.setData({ editing: false, draftAvatar: '', keyboardHeight: 0 })
      }
    } catch (error) { if (!this._unloaded) this.setData({ errorText: error.message || '资料保存失败，请重试。' }) }
    finally { this._saving = false; if (!this._unloaded) this.setData({ saving: false }) }
  },
  onLogout: function () {
    if (this.data.busy || this.data.saving) return
    var page = this
    wx.showModal({ title: '退出当前登录？', content: '退出后不再同步个人资料。账号计划和本机头像昵称会保留，重新登录后可恢复；本机计划仍可使用。',
      confirmText: '退出登录', success: function (result) {
        if (!result.confirm) return
        if (!getApp().logout()) { page.setData({ errorText: '本机资料切换失败，尚未退出，请重试。' }); return }
        page._loginTurn = (page._loginTurn || 0) + 1
        page.setData({ consent: false, errorText: '', editing: false }); page.refreshAccount()
      } })
  }
})
