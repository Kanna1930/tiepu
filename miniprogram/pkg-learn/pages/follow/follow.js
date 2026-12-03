const course = require('../../../utils/tanchengyi-course')
const training = require('../../../utils/training-progress')
const readiness = require('../../../utils/training-readiness')
const { safeGet, safeSet } = require('../../../utils/storage')
const { checkSafety } = require('../../../skills/lzheng-fitness/engine/coaching')

const FOLLOW_ORDER = ['push', 'pull', 'legs']
function lastDoneKey() {
  return 'FOLLOW_LAST_DONE_' + (safeGet('USER_OPENID', '') || 'local')
}
function dayTitleOf(id) {
  const found = course.days().find(d => d.id === id)
  return found ? found.title : id
}

Page({
  onReady() { require('../../../utils/share').enable(this, 'follow') },
  onShareAppMessage() { return require('../../../utils/share').friend(this, 'follow') },
  onShareTimeline() { return require('../../../utils/share').timeline(this, 'follow') },
  data: { days: [], activeDay: 'push', recommendedDay: 'push', followBanner: '', dayTitle: '', dayFocus: '', lessons: [], activeLesson: null,
    today: '', completedDaySets: 0, totalDaySets: 0, dayComplete: false,
    trainingStarted: false, readyToTrain: false, readinessError: '', courseError: '', teachingExpanded: false,
    resting: false, restRemaining: 0, restTotal: 120, restExerciseKey: '', restSetIndex: -1 },
  resolveRecommendation() {
    const last = safeGet(lastDoneKey(), null)
    const today = training.todayKey()
    if (!last || !FOLLOW_ORDER.includes(last.day)) {
      return {
        recommendedDay: 'push',
        bannerText: '首次跟练 · 今日推荐「推日」（按 推 → 拉 → 腿 顺序自由推进，不限星期）'
      }
    }
    const nextDay = FOLLOW_ORDER[(FOLLOW_ORDER.indexOf(last.day) + 1) % FOLLOW_ORDER.length]
    if (last.date === today) {
      return {
        recommendedDay: last.day,
        bannerText: '今日已完成「' + dayTitleOf(last.day) + '」· 下次推荐「' + dayTitleOf(nextDay) + '」'
      }
    }
    return {
      recommendedDay: nextDay,
      bannerText: '上次已完成「' + dayTitleOf(last.day) + '」（' + last.date + '）· 今日推荐「' + dayTitleOf(nextDay) + '」'
    }
  },
  onLoad(options = {}) {
    this._visible = true
    try { this._plan = course.trainingPlan() } catch (_) { this._plan = null }
    const rec = this.resolveRecommendation()
    this.setData({ days: course.days(), recommendedDay: rec.recommendedDay, followBanner: rec.bannerText })
    const initial = course.days().some(day => day.id === options.day) ? options.day : rec.recommendedDay
    this.selectDay(initial)
  },
  onShow() {
    this._visible = true; this.refreshTraining()
    const generation = this._showGeneration = (this._showGeneration || 0) + 1
    const app = typeof getApp === 'function' ? getApp() : null
    Promise.resolve(app && app.globalData && app.globalData.sessionRestorePromise).then(() => {
      if (this._visible && generation === this._showGeneration) this.refreshTraining()
    })
  },
  onHide() { this._visible = false },
  onUnload() { this._visible = false; this._showGeneration = (this._showGeneration || 0) + 1 },
  currentScope() { return this._plan ? training.storageKey(this._plan) : '' },
  stopRest() {
    const timer = this.selectComponent && this.selectComponent('#rest-timer')
    if (timer) timer.stop()
    this.setData({ resting: false, restRemaining: 0, restExerciseKey: '', restSetIndex: -1 })
  },
  selectDay(id) {
    const day = course.days().find(item => item.id === id)
    if (!day || !this._plan) return
    this.stopRest()
    this.setData({ activeDay: id, dayTitle: day.title, dayFocus: day.focus, activeLesson: null,
      trainingStarted: false, readyToTrain: false, readinessError: '', teachingExpanded: false })
    this.refreshTraining()
  },
  refreshTraining(progress) {
    try { return this.buildTraining(progress) } catch (_) {
      this.stopRest()
      this.setData({ lessons: [], activeLesson: null, trainingStarted: false, readyToTrain: false,
        completedDaySets: 0, totalDaySets: 0, dayComplete: false, courseError: '课程数据暂不可用，请返回后重试。' })
    }
  },
  buildTraining(progress) {
    if (!this._plan) throw new Error('COURSE_UNAVAILABLE')
    const scope = this.currentScope()
    const previousScope = this._scope
    this._scope = scope
    if (previousScope && previousScope !== scope) {
      this.stopRest(); this.setData({ trainingStarted: false, readyToTrain: false, readinessError: '' })
    }
    const sessionIndex = course.days().findIndex(day => day.id === this.data.activeDay)
    if (sessionIndex < 0) return
    const exercises = this._plan.weeklySchedule[0].sessions[sessionIndex].sections[0].exercises
    const sourceLessons = course.lessons(this.data.activeDay)
    if (!Array.isArray(exercises) || !sourceLessons.length || exercises.length !== sourceLessons.length ||
        exercises.some(exercise => !exercise || !exercise.prescription || !Number.isInteger(exercise.prescription.sets) ||
          exercise.prescription.sets < 1 || !exercise.guidance)) throw new Error('COURSE_UNAVAILABLE')
    const saved = progress || training.loadProgress(this._plan)
    const lessons = sourceLessons.map((lesson, index) => {
      const location = { weekIndex: 0, sessionIndex, sectionIndex: 0, exerciseIndex: index }
      const exercise = exercises[index], key = training.exerciseKey(location, exercise)
      const state = training.setState(saved[key], exercise.prescription.sets)
      return { ...lesson, sourceTitle: lesson.title, title: exercise.name, location, exerciseKey: key,
        prescription: exercise.prescription, guidance: exercise.guidance,
        checkedSets: state.checkedSets, completedSets: state.count, totalSets: state.total,
        completed: state.count === state.total, setDescription: exercise.prescription.reps + ' 次' + (exercise.guidance.sideNote ? ' / 侧' : '') }
    })
    const selected = this.data.activeLesson && lessons.find(item => item.id === this.data.activeLesson.id)
    const done = lessons.reduce((sum, item) => sum + item.completedSets, 0), total = lessons.reduce((sum, item) => sum + item.totalSets, 0)
    const dayComplete = total > 0 && done === total
    let safe = true
    try { checkSafety(safeGet('USER_PROFILE', {}) || {}) } catch (_) { safe = false }
    const autoStarted = !this.data.trainingStarted && readiness.isAcknowledged() && safe
    const trainingStarted = autoStarted ? true : this.data.trainingStarted
    const readyToTrain = autoStarted ? true : this.data.readyToTrain
    const rec = this.resolveRecommendation()
    this.setData({ courseError: '', today: training.todayKey(), lessons,
      recommendedDay: rec.recommendedDay, followBanner: rec.bannerText,
      activeLesson: selected || (autoStarted ? lessons.find(item => !item.completed) : null) || lessons[0],
      completedDaySets: done, totalDaySets: total, dayComplete,
      trainingStarted, readyToTrain })
  },
  onDay(event) {
    const id = event.currentTarget.dataset.id
    if (id === this.data.activeDay) return
    this.selectDay(id)
  },
  onLesson(event) {
    const lesson = this.data.lessons.find(item => item.id === event.currentTarget.dataset.id)
    if (lesson) { this.setData({ activeLesson: lesson, teachingExpanded: false }); this.scrollToTraining() }
  },
  scrollToTraining() { if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 }) },
  onReadiness(event) { this.setData({ readyToTrain: (event.detail.value || []).indexOf('ready') !== -1, readinessError: '' }) },
  safetyAllowed() {
    try { checkSafety(safeGet('USER_PROFILE', {}) || {}); return true }
    catch (_) { this.stopRest(); this.setData({ trainingStarted: false, readinessError: '当前资料含训练限制，请先获得专业评估；动作教学仍可查看。' }); return false }
  },
  onStartTraining() {
    if (!this._visible || !this._plan || this.data.courseError || !this.data.activeLesson) return
    if (this._scope !== this.currentScope()) { this.refreshTraining(); return }
    if (!this.data.readyToTrain) { this.setData({ readinessError: '请先确认训练适用范围，并完成热身。' }); return }
    if (!this.safetyAllowed()) return
    readiness.acknowledge()
    const next = this.data.lessons.find(item => !item.completed) || this.data.activeLesson
    this.setData({ trainingStarted: true, activeLesson: next, teachingExpanded: false, readinessError: '' })
  },
  onToggleTeaching() { this.setData({ teachingExpanded: !this.data.teachingExpanded }) },
  onCompleteSet(event) { this.changeSet(event) },
  onToggleSet(event) {
    const index = Number(event.detail && event.detail.setIndex)
    if (Number.isInteger(index)) this.changeSet(event, index)
  },
  changeSet(event, setIndex = null) {
    if (!this._visible || this._saving || !this.data.trainingStarted || !this._plan) return
    if (this._scope !== this.currentScope()) { this.refreshTraining(); return }
    const lesson = this.data.activeLesson
    if (!lesson || !event.currentTarget || event.currentTarget.dataset.lessonId !== lesson.id || !this.safetyAllowed()) return
    if (setIndex !== null && (setIndex < 0 || setIndex >= lesson.totalSets)) return
    this._saving = true
    try {
      const result = setIndex === null ? training.completeSet(this._plan, lesson.location) : training.toggleSet(this._plan, lesson.location, setIndex)
      if (!result.success) { wx.showToast({ title: result.complete ? '今日该动作已完成' : '这一组保存失败，请重试', icon: 'none' }); return }
      this.refreshTraining(result.progress)
      if (this.data.dayComplete) {
        safeSet(lastDoneKey(), { day: this.data.activeDay, date: training.todayKey(), at: Date.now() })
        const rec = this.resolveRecommendation()
        this.setData({ recommendedDay: rec.recommendedDay, followBanner: rec.bannerText })
      }
      if (!result.checked) {
        if (this.data.restExerciseKey === lesson.exerciseKey && this.data.restSetIndex === result.setIndex) this.stopRest()
        wx.showToast({ title: '已取消第 ' + (result.setIndex + 1) + ' 组', icon: 'none' }); return
      }
      const seconds = result.exercise.prescription.restSeconds
      this.setData({ resting: true, restRemaining: seconds, restTotal: seconds, restExerciseKey: lesson.exerciseKey, restSetIndex: result.setIndex })
      const timer = this.selectComponent && this.selectComponent('#rest-timer')
      try {
        if (!timer) throw Error('timer unavailable')
        timer.start(seconds, result.exercise.name + ' · 第 ' + (result.setIndex + 1) + ' 组已保存')
      } catch (_) { this.stopRest(); wx.showToast({ title: '这一组已保存，请自行计时休息', icon: 'none' }) }
    } finally { this._saving = false }
  },
  onRestState(event) {
    if (this._scope !== this.currentScope()) { this.refreshTraining(); return }
    const detail = event.detail
    this.setData({ resting: !!detail.running, restRemaining: Number(detail.remaining) || 0,
      restTotal: Number(detail.totalSeconds) || this.data.restTotal,
      restExerciseKey: detail.running ? this.data.restExerciseKey : '', restSetIndex: detail.running ? this.data.restSetIndex : -1 })
  },
  onRestFinish() { if (this._visible && this._scope === this.currentScope()) wx.showToast({ title: '休息结束，准备下一组', icon: 'none' }) },
  onNextLesson() {
    if (!this.data.trainingStarted || !this.data.activeLesson.completed) return
    const next = this.data.lessons.find(item => !item.completed)
    if (next) { this.setData({ activeLesson: next, teachingExpanded: false }); this.scrollToTraining() }
  },
  onFinishFollow() {
    this.stopRest()
    if (typeof wx !== 'undefined' && wx.showModal) {
      wx.showModal({
        title: '今日' + this.data.dayTitle + '跟练完成！',
        content: '已完成 ' + this.data.lessons.length + ' 个动作（共 ' + this.data.totalDaySets + ' 组），记录已保存在本机。好好拉伸放松、补充水分。',
        confirmText: '返回首页',
        cancelText: '留在本页',
        success: res => { if (res.confirm) this.onBackHome() }
      })
    }
  },
  onBackHome() { require('../../../utils/tab-router').open(0, wx) },
  onOpenPlan() { require('../../../utils/tab-router').open(1, wx) },
  onAssessment() { wx.navigateTo({ url: '/pkg-training/pages/assessment/assessment' }) }
})
