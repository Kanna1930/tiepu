const { safeGet } = require('../../utils/storage')
const profileSync = require('../../utils/profile-sync')
const training = require('../../utils/training-progress')
const purchased = require('../../utils/purchased-media')
const motion = require('../../utils/tab-motion')
const tabWork = require('../../utils/tab-work')
const {
  buildPlanView,
  replaceExerciseAt,
  findExerciseAt
} = require('./plan-model')

require('../../utils/tab-panel-definition').register('plan', typeof Page === 'function' ? Page : null, {
  data: {
    resting: false,
    restRemaining: 0,
    restTotal: 60,
    restExerciseKey: '',
    restSetIndex: -1,
    teachingPosters: {},
    muscleFeedback: null,
    feedbackPulse: 0,
    latestLabel: '',
    latestMuscles: [],
    planInfoExpanded: false,
    showMuscleMap: false,
    activeSessionIndex: 0,
    today: '',
    syncText: '',
    expandedTeachingKey: '',
    textTeachingSteps: [],
    plan: null,
    hasPlan: false,
    planLoading: false,
    loadingHeader: null,
    weekTabs: [],
    activeWeek: null,
    activeWeekIndex: 0
  },

  onShow() {
    const tabBar = this._panelDock || (this.getTabBar && this.getTabBar())
    if (tabBar) tabBar.setSelected(1, this)
    this._visible = true
    const generation = this._showGeneration = (this._showGeneration || 0) + 1
    // Retain warm content. Cold visits reserve only the actual local header;
    // expensive view construction, bridge transfer and media wait for navigation.
    if (!this._viewSignature && motion.remaining() && !this.data.planLoading) {
      const plan = safeGet('CURRENT_USER_PLAN', null)
      if (plan && plan.weeklySchedule && plan.weeklySchedule.length) {
        this.setData({ planLoading: true, loadingHeader: { name: plan.planName,
          mode: plan.trainingModeLabel, days: plan.daysPerWeek, minutes: plan.sessionDurationMinutes,
          today: training.todayKey() } })
      }
    }
    const restore = getApp().globalData.sessionRestorePromise || Promise.resolve()
    const localRender = tabWork.run(this, () => {
      if (!this._visible || generation !== this._showGeneration) return false
      this.refreshPlan()
      return true
    })
    return localRender.then(rendered => rendered === false ? null : restore).then(() => {
      if (!this._visible || generation !== this._showGeneration) return null
      this.refreshPlan()
      const snapshot = safeGet('PROFILE_SNAPSHOT', null), app = getApp()
      const stamp = (app.globalData.openid || 'local') + '/' + (app._sessionVersion || 0)
      const snapshotVersion = snapshot && snapshot.pending ? snapshot.updatedAt : 0
      if (this._syncTask && this._syncStamp === stamp && this._syncSnapshotVersion === snapshotVersion) return this._syncTask
      // Avoid queueing identical full-profile loads on every rapid Tab visit.
      // Pending local changes always remain eligible for a sync/retry.
      if (this._lastSyncStamp === stamp && Date.now() - this._lastSyncAt < 30000 && !(snapshot && snapshot.pending)) return null
      this._syncStamp = this._lastSyncStamp = stamp
      this._syncSnapshotVersion = snapshotVersion
      this._lastSyncAt = Date.now()
      const task = this._syncTask = Promise.resolve(profileSync.syncNow())
      return task.then(result => { if (this._syncTask === task) this._syncTask = null; return result })
    }).then(result => {
      if (!result) return
      if (!this._visible || generation !== this._showGeneration) return
      this.refreshPlan()
      const syncText = result.success ? '云端备份已同步' : result.reason === 'LOGIN_REQUIRED' ?
        '本机计划 · 登录后可备份到云端' : '本地已保存 · 联网后重试备份'
      if (this.data.syncText !== syncText) this.setData({ syncText })
    })
  },

  onHide() { this._visible = false; tabWork.cancel(this); this._posterToken = (this._posterToken || 0) + 1 },
  onUnload() { this.onHide() },

  refreshPlan() {
    const plan = safeGet('CURRENT_USER_PLAN', null)
    const scope = safeGet('USER_OPENID', 'local') + '/' + (plan && plan.planId || 'legacy') + '/' + training.todayKey()
    if (this._progressScope && this._progressScope !== scope) {
      const timer = this.selectComponent && this.selectComponent('#rest-timer')
      if (timer) timer.stop()
      this.setData({ resting: false, restRemaining: 0, restExerciseKey: '', restSetIndex: -1,
        feedbackPulse: 0, latestLabel: '', latestMuscles: [] })
    }
    this._progressScope = scope
    const progress = training.loadProgress(plan)
    // Compare source state, not object identity: wx storage may return a clone.
    // Changes in account/date, prescriptions, selections and checked sets count.
    const signature = JSON.stringify([scope, plan, progress, this.data.activeWeekIndex, this.data.activeSessionIndex, this.data.latestMuscles])
    if (this._viewSignature === signature) return this.loadTeachingPosters()
    this._viewSignature = signature
    const view = buildPlanView(plan, this.data.activeWeekIndex, progress, this.data.activeSessionIndex, this.data.latestMuscles)
    this.setData({ plan, planLoading: false, loadingHeader: null, today: training.todayKey(), ...view })
    this.loadTeachingPosters()
  },

  onSelectWeek(event) {
    const activeWeekIndex = Number(event.currentTarget.dataset.index)
    this.setData({ expandedTeachingKey: '', feedbackPulse: 0, latestLabel: '', latestMuscles: [],
      ...buildPlanView(this.data.plan, activeWeekIndex, training.loadProgress(this.data.plan), 0) })
    this.loadTeachingPosters()
  },

  onSelectSession(event) {
    const index = Number(event.currentTarget.dataset.index)
    if (!Number.isInteger(index) || !this.data.activeWeek || !this.data.activeWeek.sessions[index]) return
    this.setData({ expandedTeachingKey: '', feedbackPulse: 0, latestLabel: '', latestMuscles: [],
      ...buildPlanView(this.data.plan, this.data.activeWeekIndex, training.loadProgress(this.data.plan), index) })
    this.loadTeachingPosters()
  },
  onTogglePlanInfo() { this.setData({ planInfoExpanded: !this.data.planInfoExpanded }) },
  onToggleMuscleMap() { this.setData({ showMuscleMap: !this.data.showMuscleMap }) },

  loadTeachingPosters() {
    if (!this._visible || !this.data.activeWeek) return Promise.resolve()
    const session = this.data.activeWeek.sessions[this.data.activeSessionIndex]
    const ids = [...new Set((session && session.sections || []).flatMap(section =>
      section.exercises.map(exercise => exercise.mediaId).filter(Boolean)))]
    const key = ids.join(',')
    if (this._posterLoading === this._posterToken && this._posterKey === key && this._posterPromise) return this._posterPromise
    const token = this._posterToken = (this._posterToken || 0) + 1
    this._posterLoading = token; this._posterKey = key
    this._posterPromise = Promise.all(ids.map(id => {
      if (this.data.teachingPosters[id]) return null
      return purchased.resolvePoster(purchased.animation(id)).catch(() => '').then(src => {
        if (!src || !this._visible || token !== this._posterToken) return
        this.setData({ teachingPosters: { ...this.data.teachingPosters, [id]: src } })
      })
    })).then(() => { if (this._posterLoading === token) { this._posterLoading = null; this._posterPromise = null } })
    return this._posterPromise
  },
  onPosterError(event) {
    this.setData({ teachingPosters: { ...this.data.teachingPosters, [event.currentTarget.dataset.id]: '' } })
  },

  findTeachingExercise(key) {
    const sessions = this.data.activeWeek ? this.data.activeWeek.sessions : []
    for (const session of sessions) for (const section of session.sections) {
      const found = section.exercises.find(exercise => exercise.teachingKey === key)
      if (found) return found
    }
    return null
  },
  onToggleTeaching(event) {
    const key = event.currentTarget.dataset.key
    const exercise = this.findTeachingExercise(key)
    if (!exercise) return
    const closing = this.data.expandedTeachingKey === key
    this.setData({ expandedTeachingKey: closing ? '' : key,
      textTeachingSteps: closing || exercise.atlasTeaching && !exercise.atlasTeaching.supplemental ? [] : require('../../utils/plan-text-teaching').steps(exercise) })
  },
  onOpenTutorial(event) {
    const exercise = this.findTeachingExercise(event.currentTarget.dataset.key)
    if (exercise && exercise.atlasTeaching && !exercise.atlasTeaching.supplemental) wx.navigateTo({ url: '/pages/exercise/exercise?id=' + encodeURIComponent(exercise.atlasTeaching.id) })
    else if (exercise && exercise.teaching) wx.navigateTo({ url: '/pages/detail/detail?id=' + encodeURIComponent(exercise.teaching.id) })
  },
  onStartAssessment() {
    wx.navigateTo({ url: '/pages/assessment/assessment' })
  },

  onSubstitute(event) {
    if (this.data.resting) {
      wx.showToast({ title: '请先完成或跳过休息', icon: 'none' })
      return
    }
    const location = {
      weekIndex: this.data.activeWeekIndex,
      sessionIndex: Number(event.currentTarget.dataset.sessionIndex),
      sectionIndex: Number(event.currentTarget.dataset.sectionIndex),
      exerciseIndex: Number(event.currentTarget.dataset.exerciseIndex)
    }
    const source = findExerciseAt(this.data.plan, location)
    if (!source) return
    const alternatives = source.alternatives || []

    if (!alternatives.length) {
      wx.showToast({ title: '暂无可用平替动作', icon: 'none' })
      return
    }

    const selectedPlan = this.data.plan
    const selectedOwner = safeGet('USER_OPENID', '')
    wx.showActionSheet({
      itemList: alternatives.map((item) => `${item.name} · ${item.reason}`),
      success: ({ tapIndex }) => {
        if (this.data.resting || this._visible === false || this.data.plan !== selectedPlan || safeGet('USER_OPENID', '') !== selectedOwner) return
        const selected = alternatives[tapIndex]
        if (!selected) return
        // Substitution is user initiated, not part of Tab initialization.
        const { LzhengFitness } = require('../../skills/lzheng-fitness/index')
        const profile = this.data.plan.profile || safeGet('USER_PROFILE', {})
        let replacement
        try { replacement = LzhengFitness.substituteExercise(source, selected.id, {
          bodyWeightKg: profile.weightKg ?? profile.weight,
          fitnessLevel: profile.fitnessLevel ?? profile.fitness_level,
          trainingEnvironment: profile.trainingEnvironment ?? profile.training_environment ?? this.data.plan.trainingEnvironment,
          postureIssues: profile.postureIssues ?? profile.posture_issues
        }) } catch (_) {
          wx.showToast({ title: '这项平替已不可用，请选择其他动作或重新评估', icon: 'none' })
          return
        }
        replacement.alternatives = LzhengFitness.findSubstitutions(replacement.id, {
          postureIssues: profile.postureIssues ?? profile.posture_issues,
          trainingEnvironment: profile.trainingEnvironment ?? profile.training_environment ?? this.data.plan.trainingEnvironment,
          preferMedia: true,
          limit: 2
        })

        const nextPlan = replaceExerciseAt(this.data.plan, location, replacement)
        if (!profileSync.saveLocal(safeGet('USER_PROFILE', {}), nextPlan)) {
          wx.showToast({ title: '平替保存失败，请重试', icon: 'none' })
          return
        }
        this.setData({
          plan: nextPlan,
          feedbackPulse: 0, latestLabel: '', latestMuscles: [],
          ...buildPlanView(nextPlan, location.weekIndex, training.loadProgress(nextPlan), this.data.activeSessionIndex)
        })
        this.loadTeachingPosters()
        profileSync.syncNow()
        wx.showToast({ title: `已换成${replacement.name}`, icon: 'success' })
      }
    })
  },

  onCompleteSet(event) {
    if (this.data.resting) return
    this.changeSet(event)
  },
  onToggleSet(event) {
    const index = Number(event.detail && event.detail.setIndex)
    if (!Number.isInteger(index)) return
    this.changeSet(event, index)
  },
  changeSet(event, setIndex = null) {
    if (this._completingSet || !this.data.plan) return
    const scope = safeGet('USER_OPENID', 'local') + '/' + (this.data.plan.planId || 'legacy') + '/' + training.todayKey()
    if (this._progressScope && this._progressScope !== scope) { this.refreshPlan(); return }
    const location = {
      weekIndex: this.data.activeWeekIndex,
      sessionIndex: Number(event.currentTarget.dataset.sessionIndex),
      sectionIndex: Number(event.currentTarget.dataset.sectionIndex),
      exerciseIndex: Number(event.currentTarget.dataset.exerciseIndex)
    }
    const exercise = findExerciseAt(this.data.plan, location)
    if (!exercise) return
    const exerciseKey = training.exerciseKey(location, exercise)
    const state = training.setState(training.loadProgress(this.data.plan)[exerciseKey], (exercise.prescription || {}).sets)
    const toggling = setIndex !== null
    if (toggling && (setIndex < 0 || setIndex >= state.total)) return
    if (this.data.resting && (!toggling || !state.checkedSets[setIndex])) return
    this._completingSet = true
    const result = toggling ? training.toggleSet(this.data.plan, location, setIndex) : training.completeSet(this.data.plan, location)
    if (!result.success) {
      this._completingSet = false
      wx.showToast({ title: result.complete ? '今日该动作已完成' : '打卡保存失败，请重试', icon: 'none' })
      return
    }
    const timer = this.selectComponent && this.selectComponent('#rest-timer')
    if (!result.checked) {
      if (this.data.restExerciseKey === exerciseKey && this.data.restSetIndex === result.setIndex) {
        try { if (timer) timer.stop() } catch (_) {}
        this.setData({ resting: false, restRemaining: 0, restExerciseKey: '', restSetIndex: -1 })
      }
      this.setData({ ...buildPlanView(this.data.plan, location.weekIndex, result.progress, this.data.activeSessionIndex),
        feedbackPulse: 0, latestLabel: '', latestMuscles: [] })
      this._completingSet = false
      wx.showToast({ title: '已取消第 ' + (result.setIndex + 1) + ' 组', icon: 'none' })
      return
    }
    const requested = Number(result.exercise.prescription && result.exercise.prescription.restSeconds)
    const restSeconds = Number.isFinite(requested) && requested > 0 ? Math.min(600, Math.ceil(requested)) : 60
    const muscles = result.exercise.targetMuscles || []
    this.setData({
      ...buildPlanView(this.data.plan, location.weekIndex, result.progress, this.data.activeSessionIndex, muscles),
      resting: true, restRemaining: restSeconds, restTotal: restSeconds,
      restExerciseKey: training.exerciseKey(location, result.exercise),
      restSetIndex: result.setIndex,
      feedbackPulse: this.data.feedbackPulse + 1, latestLabel: result.exercise.name, latestMuscles: muscles
    })
    try { if (wx.vibrateShort) wx.vibrateShort({ type: 'light', fail: () => {} }) } catch (_) {}
    try {
      if (!timer) throw Error('timer unavailable')
      timer.start(restSeconds, result.exercise.name + ' · 第 ' + (result.setIndex + 1) + ' 组已完成')
    }
    catch (_) {
      this.setData({ resting: false, restRemaining: 0, restExerciseKey: '', restSetIndex: -1 })
      wx.showToast({ title: '这一组已保存，计时暂不可用，请自行休息。', icon: 'none' })
    }
    finally { this._completingSet = false }
  },

  onRestState(event) {
    const detail = event.detail
    this.setData({ resting: !!detail.running,
      restRemaining: Number(detail.remaining) || 0, restTotal: Number(detail.totalSeconds) || this.data.restTotal,
      restExerciseKey: detail.running ? this.data.restExerciseKey : '', restSetIndex: detail.running ? this.data.restSetIndex : -1 })
  },
  onRestFinish() { wx.showToast({ title: '休息结束，准备下一组', icon: 'none' }) }
})
