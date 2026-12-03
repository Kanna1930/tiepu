var purchased = require('../../../utils/purchased-media')
var directory = require('../../../utils/video-directory')
Page({
  onReady: function () { require('../../../utils/share').enable(this, 'video') },
  onShareAppMessage: function () { return require('../../../utils/share').friend(this, 'video') },
  onShareTimeline: function () { return require('../../../utils/share').timeline(this, 'video') },
  data: { lesson: null, src: '', loading: false, playing: false, watched: false, error: '', unavailable: false },
  onLoad: function (options) {
    this._hidden = false; this._token = (this._token || 0) + 1; this._lesson = null; this._currentTime = 0
    this.setData({ lesson: null, src: '', loading: false, playing: false, error: '', unavailable: false })
    var lesson = purchased.video(options && options.id)
    if (!lesson || !purchased.known(lesson)) { this.setData({ unavailable: true }); return }
    this._lesson = lesson
    this.setData({ lesson: { id: lesson.id, title: lesson.title, group: lesson.group, tips: lesson.tips || [], posterPath: '/pkg-learn/images/video-posters/' + lesson.id + '.jpg' }, watched: directory.watchedVideos().indexOf(lesson.id) !== -1, initialTime: 0 })
    return this.onPlay()
  },
  onShow: function () { var wasHidden = this._hidden; this._hidden = false; if (wasHidden && this._lesson) return this.onPlay() },
  onPlay: function () {
    if (!this._lesson || this._hidden || this.data.loading) return Promise.resolve()
    var page = this, token = this._token = (this._token || 0) + 1
    if (this.data.src) { this.playContext(); return Promise.resolve() }
    this.setData({ loading: true, error: '' })
    return purchased.resolve(this._lesson).then(function (src) {
      if (page._hidden || token !== page._token) return
      page.setData({ loading: false, src: src || '', initialTime: page._currentTime || 0, error: src ? '' : '视频暂不可用，请联网后重试；器械库中的文字指导仍可查看。' }, function () { if (src && !page._hidden && token === page._token) page.playContext() })
    }).catch(function () { if (!page._hidden && token === page._token) page.setData({ loading: false, error: '视频加载失败，请稍后重试。' }) })
  },
  playContext: function () { if (!this._hidden && this.data.src && wx.createVideoContext) wx.createVideoContext('lesson-video', this).play() },
  onPlaying: function () { if (!this._hidden) this.setData({ playing: true }) },
  onPause: function () { this.setData({ playing: false }) },
  onTimeUpdate: function (event) { if (this._hidden || !this.data.src) return; var seconds = Number(event && event.detail && event.detail.currentTime); if (Number.isFinite(seconds) && seconds >= 0) this._currentTime = seconds },
  onVideoError: function (event) { if (this._hidden || event && event.currentTarget && event.currentTarget.dataset.src !== this.data.src) return; purchased.invalidate(this._lesson); this.setData({ playing: false, src: '', loading: false, error: '视频无法播放，请重新加载；也可查看器械库的文字指导。' }) },
  onRetry: function () { purchased.invalidate(this._lesson); this.setData({ src: '' }); return this.onPlay() },
  onMarkWatched: function () { if (!this._lesson || this.data.watched) return; if (directory.markVideoWatched(this._lesson.id)) this.setData({ watched: true }); else wx.showToast({ title: '本机记录保存失败，请重试', icon: 'none' }) },
  onHide: function () { this._hidden = true; this._token = (this._token || 0) + 1; if (this.data.src && wx.createVideoContext) wx.createVideoContext('lesson-video', this).pause(); this.setData({ src: '', loading: false, playing: false }) },
  onUnload: function () { this.onHide() },
  onOpenDirectory: function () { wx.redirectTo({ url: '/pkg-learn/pages/beginner/beginner?mode=video' }) },
  onOpenAnimations: function () { require('../../../utils/tab-router').open(2) }
})
