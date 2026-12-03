var display = require('../../utils/display-profile')
var profileSync = require('../../utils/profile-sync')
var privacy = require('../../utils/privacy')

require('../../utils/tab-panel-definition').register('profile', typeof Page === 'function' ? Page : null, {
  data: { loggedIn: false, restoring: false, busy: false, consent: false, errorText: '', loginStatus: '未登录 · 本机计划仍可使用',
    nickname: '未登录', avatarPath: '', avatarReady: false, profileArrival: false, editing: false, draftNickname: '', draftAvatar: '', saving: false, syncText: '', keyboardHeight: 0, privacyVisible: false,
    experienceMode: 'A', accentColor: '#E05219', backupText: '', trainingSyncText: '历史场次与云端同步状态', verifyingBackup: false, syncError: false, accountDetails: false, serviceDetails: false },
  onAccountDetails: function () { this.setData({ accountDetails: !this.data.accountDetails }) },
  onServiceDetails: function () { this.setData({ serviceDetails: !this.data.serviceDetails }) },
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
    var runPendingSync = function () {
      if (!page._visible || !getApp().globalData.authenticated) return
      if (profileSync.backupStatus().pending) {
        profileSync.syncNow().then(function () { if (page._visible) page.refreshAccount() })
      }
      var ts = require('../../utils/training-sync')
      if (ts.consented() && ts.status().pending) {
        ts.syncNow().then(function () { if (page._visible) page.refreshAccount() })
      }
    }
    if (getApp().globalData.authenticated) runPendingSync()
    else if (restore) Promise.resolve(restore).then(function () {
      if (page._visible) { page.refreshAccount(); runPendingSync() }
    })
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
    var backup = profileSync.backupStatus()
    var tSync = require('../../utils/training-sync'), tStatus = tSync.status()
    var experience = require('../../utils/experience-mode'), selectedMode = experience.read().mode
    var trainingSyncText = !loggedIn ? '未登录 · 仅保存在本机' :
      !tStatus.consent ? '未开启云端同步 · 点击前往开启' :
      tStatus.conflicts ? '有 ' + tStatus.conflicts + ' 条冲突需选择版本' :
      tStatus.pending ? tStatus.pending + ' 条记录等待同步' :
      tStatus.lastSync ? '已同步 · ' + new Date(tStatus.lastSync).toLocaleTimeString() : '已开启云端备份 · 点击查看'
    this.setData({ experienceMode: selectedMode, accentColor: experience.appearance(selectedMode).accentColor,
      trainingSyncText: trainingSyncText,
      backupText: !loggedIn ? '登录后可将当前 4 周计划备份到云端' : !backup.hasPlan ? '还没有可备份的个人计划' : backup.pending ? '本机已保存，待联网自动备份' : backup.verified ? '已备份到云端 · ' + new Date(backup.verifiedAt).toLocaleString() : '尚未完成云端备份' })
    if (!loggedIn) this.setData({ editing: false, draftNickname: '', draftAvatar: '', syncText: '', syncError: false })
  },
  onSwitchMode: function () {
    var page = this
    wx.showActionSheet({ itemList: ['新手引导 · 边学边练', '进阶训练 · 专注记录'], success: function (result) {
      var mode = result.tapIndex === 1 ? 'B' : 'A'
      if (!require('../../utils/experience-mode').choose(mode)) { page.setData({ errorText: '模式保存失败，请重试。' }); return }
      page.refreshAccount(); require('../../utils/tab-router').open(0, wx)
    } })
  },
  onTrainingHistory: function () { wx.navigateTo({ url: '/pkg-training/pages/history/history' }) },
  onLoginPrompt: function () {
    this.setData({ errorText: '请先在上方勾选说明并点击「微信登录」，登录后即可备份 4 周训练计划。' })
    if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0 })
  },
  onVerifyBackup: async function () {
    if (this.data.verifyingBackup || !this.data.loggedIn) return
    var version = getApp().getSessionVersion()
    this.setData({ verifyingBackup: true, syncText: '正在备份并核对云端计划…', syncError: false, errorText: '' })
    try {
      var result = await profileSync.verifyBackup()
      if (!this._visible || version !== getApp().getSessionVersion()) return
      var reason = result.reason || 'CLOUD_UNAVAILABLE'
      if (!result.success) console.warn('[mine] plan backup incomplete:', reason)
      var reasons = { NO_PLAN: '还没有个人计划，请先制定计划。', PROFILE_CONFLICT: '云端与本机计划不一致，请到「计划」页选择要保留的版本。',
        CLOUD_VERSION_REQUIRED: '云端备份服务正在升级，当前计划已安全保存在本机，请稍后再试。',
        INVALID_PROFILE: '当前计划信息不完整，暂无法备份，已保留在本机。',
        PROFILE_TIMEOUT: '云端连接超时，请检查网络后重试，当前计划已留在本机。',
        CLOUD_UNAVAILABLE: '云端备份服务暂时繁忙，当前计划已安全保存在本机，请稍后重试。',
        READBACK_MISMATCH: '云端核对未一致，为保护数据暂未标记成功，请点击重试。', LOCAL_CHANGED: '备份期间本机计划有改动，请再点一次重试。' }
      var msg = reasons[reason] || '云端备份暂未完成，当前计划已安全保存在本机，请稍后重试。'
      this.setData({ syncText: result.success ? '个人计划已安全备份到云端。' : msg, syncError: !result.success })
      this.refreshAccount()
    } finally { if (!this._unloaded) this.setData({ verifyingBackup: false }) }
  },
  onConsentChange: function (event) { this.setData({ consent: event.detail.value.indexOf('agree') >= 0, errorText: '' }) },
  onLogin: async function () {
    if (this.data.busy || this.data.loggedIn || this.data.restoring) return
    if (!this.data.consent) { this.setData({ errorText: '请先阅读并勾选登录用途说明。' }); return }
    var page = this, turn = this._loginTurn = (this._loginTurn || 0) + 1
    this.setData({ busy: true, errorText: '' })
    try {
      await privacy.request(this)
      if (!this._visible) return
      var result = await getApp().login()
      if (!this._visible) return
      if (!result.success) { this.setData({ errorText: result.message || '登录失败，请重新点击登录。' }); return }
      if (!require('../../utils/training-store').adoptGuest()) this.setData({ errorText: '登录成功，游客训练记录迁移未完成，原记录仍保留。' })
      var experience = require('../../utils/experience-mode'), guestMode = require('../../utils/storage').safeGet('EXPERIENCE_MODE_V1_guest', null)
      if (!experience.read().chosen && guestMode && guestMode.chosen) experience.choose(guestMode.mode)
      this.refreshAccount()
      var ts = require('../../utils/training-sync')
      if (ts.consented()) ts.syncNow().then(function () { if (page._visible) page.refreshAccount() })
      var sessionVersion = getApp().getSessionVersion()
      this.setData({ busy: false, syncText: '正在同步个人计划…', syncError: false })
      var synced = await profileSync.verifyBackup()
      if (!synced.success && synced.reason && synced.reason !== 'NO_PLAN') console.warn('[mine] post-login backup:', synced.reason)
      if (this._visible && sessionVersion === getApp().getSessionVersion() && getApp().globalData.authenticated) this.setData({
        syncError: !synced.success && synced.reason !== 'NO_PLAN',
        syncText: synced.success ? '个人计划已备份到云端' :
          synced.reason === 'PROFILE_CONFLICT' ? '云端计划有更新，请到「计划」页选择要保留的版本' :
          synced.reason === 'NO_PLAN' ? '登录成功，制定计划后可自动备份' :
          '已登录 · 计划暂未完成云端备份，稍后可点重试' })
      this.refreshAccount()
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
