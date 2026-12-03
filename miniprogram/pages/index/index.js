var equipmentStore = require('../../utils/recognition-catalog')
var compression = require('../../utils/image-compression')
var privacy = require('../../utils/privacy')
var deadline = require('../../utils/request-timeout')
var purchasedMedia = require('../../utils/purchased-media')
var candidateSelection = require('../../utils/recognition-candidates')
var trainingEntry = require('../../utils/training-entry')

function cloudCall(data) {
  return deadline.run(function () {
    return wx.cloud.callFunction({ name: 'identifyEquipment', data: data })
  }, data.action === 'cancel' ? 8000 : 40000, 'RECOGNITION_TIMEOUT').then(function (response) {
    var result = response.result
    if (!result || !result.success) throw new Error(result && result.message || '云服务暂不可用，请稍后重试')
    return result
  })
}

require('../../utils/tab-panel-definition').register('home', typeof Page === 'function' ? Page : null, {
  data: {
    trainingEntry: null, trainingEntryError: '',
    privacyVisible: false, consentVisible: false, consentError: '',
    equipmentCount: equipmentStore.listEquipment().length, cameraUnavailable: false,
    allEquipment: equipmentStore.listEquipment().map(function (item) { return { id: item.id, name: item.name } }),
    bodyArea: 'auto',
    bodyAreas: [
      { id: 'auto', label: '自动' },
      { id: 'chest', label: '胸' },
      { id: 'back', label: '背' },
      { id: 'legs', label: '腿臀' },
      { id: 'shoulders_arms', label: '肩臂' },
      { id: 'core', label: '核心' },
      { id: 'cardio', label: '有氧' }
    ],
    consent: false, busy: false, statusText: '', errorText: '',
    photoPath: '', photoSize: '', match: null, candidates: [], resultClue: '', confidenceText: '', confirming: false, heroThumbnail: '', manualPick: false
  },

  onShow: function () {
    this.syncTabBar()
    this.refreshTrainingEntry()
  },
  refreshTrainingEntry: function () {
    try { this.setData({ trainingEntry: trainingEntry.read(), trainingEntryError: '' }) }
    catch (error) { this.setData({ trainingEntry: null, trainingEntryError: '训练记录暂不可用，已有数据已保留。请到训练记录核对。' }) }
  },
  onTrainingEntry: function () {
    if (this.data.busy || this.data.confirming || this.data.consentVisible || this.data.privacyVisible) return
    try { trainingEntry.openCurrent() } catch (error) { this.setData({ trainingEntryError: error.message }) }
  },
  onTrainingHistory: function () { wx.navigateTo({ url: '/pkg-training/pages/history/history' }) },
  syncTabBar: function () {
    var tabBar = this._panelDock || (this.getTabBar && this.getTabBar())
    if (tabBar) {
      if (typeof tabBar.setSelected === 'function') tabBar.setSelected(0, this)
      else tabBar.setData({ selected: 0 })
      tabBar.setData({ hidden: !!(this.data.consentVisible || this.data.privacyVisible) })
    }
  },
  hideTabBarForPrivacy: function () {
    var tabBar = this._panelDock || (this.getTabBar && this.getTabBar())
    if (tabBar) tabBar.setData({ hidden: true })
  },

  onLoad: function () {
    this._unloaded = false
    var page = this, asset = purchasedMedia.animation('ax_0577')
    purchasedMedia.resolvePoster(asset).catch(function () { return '' }).then(function (src) { if (!page._unloaded) page.setData({ heroThumbnail: src || '' }) })
  },
  onHeroImageError: function () { this.setData({ heroThumbnail: '' }) },
  onHide: function () {
    privacy.cancel(this)
    if (this.data.consentVisible) this.onCancelPhotoConsent()
  },
  onUnload: function () {
    privacy.cancel(this)
    this._unloaded = true
    // Do not delete the source photo while the server is archiving a confirmed sample.
    if (!this.data.confirming) this.cleanupRecognition()
  },
  onConsentChange: function (event) {
    this.setData({ consent: event.detail.value.indexOf('agree') >= 0, consentError: '' })
  },
  onContinuePhotoConsent: function () {
    if (!this.data.consentVisible || !this._pendingSourceType) return
    if (!this.data.consent) { this.setData({ consentError: '请先勾选照片用途说明。' }); return }
    var sourceType = this._pendingSourceType
    this._pendingSourceType = null
    this.setData({ consentVisible: false, consentError: '' })
    return this.recognize(sourceType)
  },
  onCancelPhotoConsent: function () {
    this._pendingSourceType = null
    this.setData({ consentVisible: false, consent: false, consentError: '' })
    this.syncTabBar()
  },
  onOpenAssessment: function () { wx.navigateTo({ url: '/pkg-training/pages/assessment/assessment' }) },
  onOpenLibrary: function () { require('../../utils/tab-router').open(2, wx) },
  onLensInfo: function () {
    var page = this
    wx.showActionSheet({
      itemList: ['照片用途与保存说明', '训练安全说明', '隐私保护指引'],
      success: function (result) {
        if (page._unloaded) return
        if (result.tapIndex === 2) { privacy.open(page); return }
        wx.showModal({
          title: result.tapIndex === 0 ? '照片用途与保存说明' : '训练安全说明',
          content: result.tapIndex === 0 ?
            '器械照片需联网上传云端并发送智谱进行识别。只有你核对并确认器械后，压缩照片及标签才会保存为训练样本，供后续评估改善；取消或未确认不加入训练集。保存样本不会自动训练模型。请只拍器械，避开人脸。' :
            '本小程序提供一般训练教学，不提供医疗诊断或治疗，也不替代医生或教练的评估。首次训练从轻重量开始；出现锐痛、胸闷或麻木时立即停止。',
          showCancel: false, confirmText: '我知道了', confirmColor: '#C94612'
        })
      }
    })
  },
  onPreviewError: function () { this.setData({ photoPath: '' }) },
  noop: function () {},
  onPrivacyAgree: function (event) { privacy.agree(this, event.detail.buttonId) },
  onPrivacyReject: function () { privacy.cancel(this) },
  onOpenPrivacy: function () { privacy.open(this) },
  onSelectBodyArea: function (event) {
    if (this.data.busy || this.data.confirming) return
    var id = event.currentTarget.dataset.id
    if (id) this.setData({ bodyArea: id })
  },
  onTakePhoto: function () { return this.recognize(['camera']) },
  onChoosePhoto: function () { return this.recognize(['album']) },

  recognize: async function (sourceType) {
    if (this.data.busy || this.data.match || this.data.candidates.length || this.data.confirming) return
    this._noSuggestion = false
    if (this.data.manualPick) this.setData({ manualPick: false })
    if (!getApp().globalData.authenticated) {
      this.setData({ errorText: '请先登录后使用拍照识别；未登录也可直接浏览器械库。' })
      wx.showModal({
        title: '登录后可使用拍照识别',
        content: 'AI 识器械需要联网上传照片；未登录也可直接浏览器械库与动作图鉴。',
        confirmText: '去登录',
        cancelText: '先看看',
        success: function (res) {
          if (res.confirm) require('../../utils/tab-router').open(3, wx)
        }
      })
      return
    }
    if (!this.data.consent) {
      this._pendingSourceType = sourceType
      this.setData({ consentVisible: true, consentError: '', errorText: '' })
      this.syncTabBar()
      return
    }
    if (!wx.cloud || !wx.chooseMedia) { this.setData({ errorText: '当前微信版本不支持拍照识别，请使用器械库。' }); return }
    this._pendingSourceType = null
    this.setData({ consentVisible: false, busy: true, errorText: '', statusText:
      sourceType[0] === 'camera' ? '正在打开相机…' : '正在打开相册…' })
    var pickingPhoto = false
    try {
      this.hideTabBarForPrivacy()
      await privacy.request(this)
      this.syncTabBar()
      if (this._unloaded) throw new Error('cancel')
      var app = getApp()
      var login = await app.globalData.loginPromise
      if (!app.globalData.authenticated || !login || !login.success) throw new Error('请到“我的”重新点击微信登录；离线时可使用本机训练计划。')
      pickingPhoto = true
      var selected = await new Promise(function (resolve, reject) {
        wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: sourceType,
          sizeType: ['original'], camera: 'back', success: resolve, fail: reject })
      })
      pickingPhoto = false
      if (this._unloaded) throw new Error('cancel')
      if (!selected.tempFiles || !selected.tempFiles[0] || !selected.tempFiles[0].tempFilePath) throw new Error('未取得照片，请重新选择。')
      this.setData({ statusText: '正在压缩照片…' })
      var photo = await compression.compressPhoto(selected.tempFiles[0].tempFilePath)
      if (this._unloaded) throw new Error('cancel')
      this.setData({ photoPath: photo.path, photoSize: Math.ceil(photo.bytes / 1024) + 'KB', statusText: '正在识别器械…',
        cameraUnavailable: sourceType[0] === 'camera' ? false : this.data.cameraUnavailable })
      var prepared = await cloudCall({ action: 'prepare', consent: true, bodyArea: this.data.bodyArea || 'auto' })
      this._ticketId = prepared.ticketId
      if (prepared.catalogVersion !== equipmentStore.VERSION) throw new Error('云端识别目录尚未更新，请管理员重新部署 identifyEquipment；暂时可使用器械库。')
      var awaitingUpload = true
      var uploaded
      try {
        uploaded = await deadline.run(function () {
          return wx.cloud.uploadFile({ cloudPath: prepared.uploadPath, filePath: photo.path }).then(function (result) {
            // An upload can finish after the deadline. It was never identified/confirmed; clean it best-effort.
            if (!awaitingUpload && result.fileID) {
              try { Promise.resolve(wx.cloud.deleteFile({ fileList: [result.fileID] })).catch(function () {}) } catch (_) {}
            }
            return result
          })
        }, 20000, 'UPLOAD_TIMEOUT')
      } finally { awaitingUpload = false }
      this._uploadedFileID = uploaded.fileID
      if (this._unloaded) throw new Error('cancel')
      var identified = await cloudCall({ action: 'identify', ticketId: this._ticketId, fileID: uploaded.fileID })
      if (this._unloaded) throw new Error('cancel')
      // Suggestions only: the model never decides alone. The user picks one card,
      // then confirms on the HUD before any sample is saved.
      var result = identified.result || {}
      var candidates = candidateSelection.rankedCandidates(result, equipmentStore)
      if (!candidates.length) {
        this._noSuggestion = true
        var reasons = { multiple: '画面中有多个主体，请只拍一台器械。', unsupported: '这台器械暂不在识别目录中，可在下方手动选择。', unclear: '关键结构不清晰，请斜侧 45° 拍全器械或拍到机身铭牌，或在下方手动选择。' }
        throw new Error(reasons[result.reason] || '暂时无法判断，请换侧前方角度重拍，或在下方手动选择器械。')
      }
      if (!this._unloaded) this.setData({ match: null, candidates: candidates, resultClue: result.clue || '', errorText: '' })
      this.loadCandidateThumbnails()
    } catch (error) {
      await this.cleanupRecognition()
      var cancelled = /cancel/i.test(error.errMsg || error.message || '')
      var cameraFailed = pickingPhoto && sourceType[0] === 'camera' && !cancelled
      if (!this._unloaded) this.setData({ photoPath: '', photoSize: '', resultClue: '', manualPick: !!this._noSuggestion,
        cameraUnavailable: cameraFailed || this.data.cameraUnavailable,
        errorText: cancelled ? '' : cameraFailed ? '相机暂时无法使用。可以从相册选图，或到器械库搜索名称。' :
          pickingPhoto ? '相册暂时无法使用，请检查微信权限，或到器械库搜索名称。' :
            error.message || '识别未完成，请检查网络后重试。' })
    } finally {
      if (!this._unloaded) {
        this.setData({ busy: false, statusText: '' })
        this.syncTabBar()
      }
    }
  },

  // Similar machines are easier to tell apart by picture than by text. Posters
  // load in the background; a missing one just keeps the numbered placeholder.
  loadCandidateThumbnails: function () {
    var page = this, token = this._thumbToken = (this._thumbToken || 0) + 1
    var supplement = require('../../utils/opengym-library')
    var needRemote = false
    this.data.candidates.forEach(function (item) {
      var asset = purchasedMedia.animation(item.id) ||
        (item.exerciseIds || []).map(purchasedMedia.animation).filter(Boolean)[0]
      if (!asset) {
        if ((item.exerciseIds || []).some(function (id) { return supplement.idPattern.test(id) })) needRemote = true
        return
      }
      purchasedMedia.resolvePoster(asset).catch(function () { return '' }).then(function (src) {
        if (!src || page._unloaded || page._thumbToken !== token) return
        page.setData({ candidates: page.data.candidates.map(function (row) {
          return row.id === item.id ? Object.assign({}, row, { thumbnail: src }) : row
        }) })
      })
    })
    if (needRemote) {
      supplement.load().then(function (ok) {
        if (!ok || page._unloaded || page._thumbToken !== token) return
        page.data.candidates.forEach(function (item) {
          if (item.thumbnail) return
          var asset = purchasedMedia.animation(item.id) ||
            (item.exerciseIds || []).map(purchasedMedia.animation).filter(Boolean)[0]
          if (!asset) return
          purchasedMedia.resolvePoster(asset).catch(function () { return '' }).then(function (src) {
            if (!src || page._unloaded || page._thumbToken !== token) return
            page.setData({ candidates: page.data.candidates.map(function (row) {
              return row.id === item.id ? Object.assign({}, row, { thumbnail: src }) : row
            }) })
          })
        })
      })
    }
  },
  onCandidateImageError: function (event) {
    var id = event.currentTarget.dataset.id
    this.setData({ candidates: this.data.candidates.map(function (item) {
      return item.id === id ? Object.assign({}, item, { thumbnail: '' }) : item
    }) })
  },

  cleanupRecognition: async function () {
    var ticket = this._ticketId, fileID = this._uploadedFileID
    if (ticket && wx.cloud) {
      try { await cloudCall({ action: 'cancel', ticketId: ticket }) } catch (_) { return false }
    }
    this._ticketId = ''; this._uploadedFileID = ''
    if (fileID && wx.cloud) { try { await deadline.run(function () { return wx.cloud.deleteFile({ fileList: [fileID] }) }, 8000, 'CLEANUP_TIMEOUT') } catch (_) {} }
    return true
  },

  // HUD "不是": return to the suggestion list instead of discarding the photo.
  onBackToCandidates: function () {
    if (this.data.confirming || this.data.busy) return
    this.setData({ match: null, errorText: '' })
  },
  onRejectMatch: async function () {
    if (this.data.confirming || this.data.busy) return
    this.setData({ busy: true })
    var cancelled = await this.cleanupRecognition()
    if (!this._unloaded) {
      if (cancelled) this.setData({ match: null, candidates: [], resultClue: '', photoPath: '', photoSize: '', busy: false,
        errorText: '已取消，该照片不会加入训练集。可以重新拍照。' })
      else this.setData({ busy: false, errorText: '云端尚未确认取消，请稍后重试；若刚才已经确认保存，请联系管理员撤回样本。' })
    }
  },
  onSelectCandidate: function (event) {
    if (this.data.busy || this.data.confirming) return
    var item = this.data.candidates.filter(function (row) { return row.id === event.currentTarget.dataset.id })[0]
    if (!item) return
    this.setData({ match: item, confidenceText: item.confidenceText, errorText: '' })
  },
  // "None of these": open the chosen machine's exercises directly. The photo is
  // discarded, never saved as a sample, because the label was not suggested.
  onPickEquipment: async function (event) {
    if (this.data.busy || this.data.confirming) return
    var item = this.data.allEquipment[Number(event.detail.value)]
    if (!item) return
    this.setData({ busy: true })
    var cancelled = await this.cleanupRecognition()
    if (this._unloaded) return
    if (!cancelled) {
      this.setData({ busy: false, errorText: '云端尚未确认取消，请稍后重试；照片暂未加入训练集。' })
      return
    }
    this.setData({ match: null, candidates: [], resultClue: '', photoPath: '', photoSize: '', busy: false, errorText: '' })
    wx.navigateTo({ url: '/pkg-learn/pages/exercises/exercises?equipmentId=' + encodeURIComponent(item.id) })
  },
  onConfirmMatch: async function () {
    if (!this.data.match || this.data.confirming || this.data.busy || !this._ticketId) return
    var confirmedId = this.data.match.id
    this.setData({ confirming: true, errorText: '' })
    try {
      var result = await cloudCall({ action: 'confirm', ticketId: this._ticketId, equipmentId: confirmedId })
      this._ticketId = ''; this._uploadedFileID = ''
      if (!this._unloaded) {
        this.setData({ match: null, candidates: [], resultClue: '', photoPath: '', photoSize: '' })
        wx.navigateTo({ url: '/pkg-learn/pages/exercises/exercises?equipmentId=' + encodeURIComponent(result.equipment_id || confirmedId) })
      }
    } catch (error) {
      if (!this._unloaded) this.setData({ errorText: error.message || '样本保存失败，请重试确认或取消。' })
    } finally { if (!this._unloaded) this.setData({ confirming: false }) }
  }
})
