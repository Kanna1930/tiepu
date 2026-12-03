function planHeader(plan) {
  if (!plan) return null
  const header = {}
  for (const key of ['planName', 'trainingModeLabel', 'daysPerWeek', 'sessionDurationMinutes', 'customizationTags', 'personalizationNotes',
    'schedulingNote', 'trainingGuidance', 'sourceAttribution', 'sources', 'sourceUrl']) {
    if (plan[key] !== undefined) header[key] = plan[key]
  }
  return header
}
const { safeGet } = require('../../utils/storage')
const profileSync = require('../../utils/profile-sync')
const training = require('../../utils/training-progress')
const trainingPlan = require('../../utils/training-plan')
const journal = require('../../utils/training-store')
const programmes = require('../../utils/training-programmes')
const warmupRoutines = require('../../utils/warmup-routines')
const purchased = require('../../utils/purchased-media')
const supplement = require('../../utils/opengym-library')
const motion = require('../../utils/tab-motion')
const tabWork = require('../../utils/tab-work')
const {
  buildPlanView,
  replaceExerciseAt,
  findExerciseAt
} = require('./plan-model')

function buildTodayCard(plan, prog, nextWeekIndex, nextSessionIndex, activeWorkout) {
  if (!plan || !Array.isArray(plan.weeklySchedule) || !plan.weeklySchedule.length) return null
  if (activeWorkout) {
    const ids = (activeWorkout.exercises || []).map(ex => ex.exerciseId || ex.id).filter(Boolean)
    return {
      mode: 'active',
      badge: '进行中 · 尚未结束',
      countText: prog.completedCount + ' / ' + prog.totalCount + ' 练已完成',
      title: activeWorkout.title || '继续本次训练',
      focus: '点击继续记录未完成的动作与组数',
      actionText: '继续未完成训练',
      warmupFocus: warmupRoutines.recommendedFocusFor(ids)
    }
  }
  const nextWeek = nextWeekIndex >= 0 ? plan.weeklySchedule[nextWeekIndex] : null
  const nextSession = nextWeek && nextWeek.sessions ? nextWeek.sessions[nextSessionIndex] : null
  if (nextSession) {
    const mainIds = (nextSession.sections || []).filter(s => s.type !== 'activation').flatMap(s => (s.exercises || []).map(ex => ex.id))
    return {
      mode: 'next',
      badge: '今日推荐 · 第 ' + (nextWeekIndex + 1) + ' 周 第 ' + (nextSessionIndex + 1) + ' 练',
      countText: prog.completedCount + ' / ' + prog.totalCount + ' 练已完成',
      title: nextSession.name,
      focus: nextSession.focus || ('约 ' + (nextSession.durationMinutes || 45) + ' 分钟 · 按顺序自由开练'),
      actionText: '开始今日训练',
      warmupFocus: warmupRoutines.recommendedFocusFor(mainIds)
    }
  }
  return {
    mode: 'complete',
    badge: '本轮 4 周已完成 ✓',
    countText: prog.totalCount + ' / ' + prog.totalCount + ' 练全部打卡',
    title: '已完成本轮全部计划',
    focus: '可下方挑选任意一练巩固，或重新评估生成新一轮课表',
    actionText: '重练第 1 周第 1 练',
    warmupFocus: 'fullbody'
  }
}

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
    syncConflict: false,
    expandedTeachingKey: '',
    textTeachingSteps: [],
    plan: null,
    hasPlan: false,
    planLoading: false,
    loadingHeader: null,
    weekTabs: [],
    activeWeek: null,
    activeWeekIndex: 0,
    nextWeekIndex: -1,
    nextSessionIndex: -1,
    todayCard: null,
    recommendedProgrammes: []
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
      const stamp = (app.globalData.openid || 'local') + '/' + app.getSessionVersion()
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
      const syncConflict = result.reason === 'PROFILE_CONFLICT'
      const syncText = syncConflict ? '云端计划已更新，本机版本已保留，请选择要使用的版本。' : result.success ? '云端备份已同步' : result.reason === 'LOGIN_REQUIRED' ?
        '本机计划 · 登录后可备份到云端' : '本地已保存 · 联网后重试备份'
      if (this.data.syncText !== syncText || this.data.syncConflict !== syncConflict) this.setData({ syncText, syncConflict })
    })
  },

  onHide() { this._visible = false; tabWork.cancel(this); this._posterToken = (this._posterToken || 0) + 1; this.clearPosterWaiters() },
  onUnload() { this.onHide() },
  waitForPoster(id) {
    this._posterWaiters = this._posterWaiters || Object.create(null)
    if (this._posterWaiters[id]) this.settlePosterWaiter(id)
    return new Promise(resolve => {
      const timer = setTimeout(() => this.settlePosterWaiter(id), 1500)
      this._posterWaiters[id] = { resolve, timer }
    })
  },
  settlePosterWaiter(id) {
    if (!id || !this._posterWaiters || !this._posterWaiters[id]) return
    const entry = this._posterWaiters[id]
    delete this._posterWaiters[id]
    clearTimeout(entry.timer)
    entry.resolve()
  },
  clearPosterWaiters() {
    if (!this._posterWaiters) return
    const waiters = this._posterWaiters
    this._posterWaiters = Object.create(null)
    Object.keys(waiters).forEach(key => {
      clearTimeout(waiters[key].timer)
      waiters[key].resolve()
    })
  },
  async onResolveConflict(event) {
    if (this._resolvingConflict) return
    this._resolvingConflict = true
    try {
      const result = await profileSync.resolveConflict(event.currentTarget.dataset.choice)
      if (!this._visible) return
      this.refreshPlan()
      this.setData({ syncConflict: !result.success, syncText: result.success ? '云端备份已同步 · 另一版本已保留在本机备份' : '版本同步未完成，本机备份已保留，请重试。' })
    } finally { this._resolvingConflict = false }
  },

  refreshPlan() {
    const snapshot = profileSync.currentSnapshot()
    const version = snapshot ? snapshot.updatedAt + '/' + (snapshot.revision ?? 'local') : null
    const plan = version !== null && this._plan && this._planVersion === version && this._planOwner === safeGet('USER_OPENID', '') ? this._plan : safeGet('CURRENT_USER_PLAN', null)
    this._plan = plan; this._planVersion = version; this._planOwner = safeGet('USER_OPENID', '')
    const scope = safeGet('USER_OPENID', 'local') + '/' + (plan && plan.planId || 'legacy') + '/' + training.todayKey()
    if (this._progressScope && this._progressScope !== scope) {
      const timer = this.selectComponent && this.selectComponent('#rest-timer')
      if (timer) timer.stop()
      this._userSelectedWeekSession = false
      this.setData({ resting: false, restRemaining: 0, restExerciseKey: '', restSetIndex: -1,
        feedbackPulse: 0, latestLabel: '', latestMuscles: [] })
    }
    this._progressScope = scope
    let prog = { completedCount: 0, totalCount: 0, completedKeys: [], nextLocation: null }
    try { if (plan) prog = trainingPlan.progressSummary() } catch (_) {}
    let activeWorkout = null
    try { activeWorkout = journal.active() } catch (_) {}
    const nextLoc = prog.nextLocation
    const validNext = Boolean(nextLoc && plan && Array.isArray(plan.weeklySchedule) &&
      plan.weeklySchedule[nextLoc.weekIndex] && Array.isArray(plan.weeklySchedule[nextLoc.weekIndex].sessions) &&
      plan.weeklySchedule[nextLoc.weekIndex].sessions[nextLoc.sessionIndex])
    const nextWeekIndex = validNext ? nextLoc.weekIndex : -1
    const nextSessionIndex = validNext ? nextLoc.sessionIndex : -1
    const weekIndex = !this._userSelectedWeekSession && validNext ? nextWeekIndex : this.data.activeWeekIndex
    const sessionIndex = !this._userSelectedWeekSession && validNext ? nextSessionIndex : this.data.activeSessionIndex
    const progress = training.loadProgress(plan)
    let recommendedProgrammes = []
    try {
      const profileForRec = (plan && plan.profile) || safeGet('USER_PROFILE', null)
      if (plan && profileForRec) recommendedProgrammes = programmes.recommendForProfile(profileForRec, 2)
    } catch (_) {}
    // Compare source state, not object identity: wx storage may return a clone.
    const signature = JSON.stringify([scope, version === null ? plan : version, progress, weekIndex, sessionIndex, nextWeekIndex, nextSessionIndex, prog.completedKeys, activeWorkout ? activeWorkout.id : '', this.data.latestMuscles, recommendedProgrammes.map(p => p.id + ':' + (p.installed ? 1 : 0))])
    if (this._viewSignature === signature) return this.loadTeachingPosters()
    this._viewSignature = signature
    const view = buildPlanView(plan, weekIndex, progress, sessionIndex, this.data.latestMuscles, prog.completedKeys)
    const todayCard = buildTodayCard(plan, prog, nextWeekIndex, nextSessionIndex, activeWorkout)
    this.setData({ plan: planHeader(plan), planLoading: false, loadingHeader: null, today: training.todayKey(),
      nextWeekIndex, nextSessionIndex, todayCard, recommendedProgrammes, ...view })
    this.loadTeachingPosters()
  },

  onSelectWeek(event) {
    this._userSelectedWeekSession = true
    const activeWeekIndex = Number(event.currentTarget.dataset.index)
    let completedKeys = []
    try { if (this._plan) completedKeys = trainingPlan.progressSummary().completedKeys } catch (_) {}
    this.setData({ expandedTeachingKey: '', feedbackPulse: 0, latestLabel: '', latestMuscles: [],
      ...buildPlanView(this._plan, activeWeekIndex, training.loadProgress(this._plan), 0, [], completedKeys) })
    this.loadTeachingPosters()
  },

  onSelectSession(event) {
    this._userSelectedWeekSession = true
    const index = Number(event.currentTarget.dataset.index)
    if (!Number.isInteger(index) || !this.data.activeWeek || !this.data.activeWeek.sessions[index]) return
    let completedKeys = []
    try { if (this._plan) completedKeys = trainingPlan.progressSummary().completedKeys } catch (_) {}
    this.setData({ expandedTeachingKey: '', feedbackPulse: 0, latestLabel: '', latestMuscles: [],
      ...buildPlanView(this._plan, this.data.activeWeekIndex, training.loadProgress(this._plan), index, [], completedKeys) })
    this.loadTeachingPosters()
  },
  onTogglePlanInfo() { this.setData({ planInfoExpanded: !this.data.planInfoExpanded }) },
  onToggleMuscleMap() { this.setData({ showMuscleMap: !this.data.showMuscleMap }) },

  loadTeachingPosters() {
    if (!this._visible || !this.data.activeWeek) return Promise.resolve()
    const session = this.data.activeWeek.sessions[this.data.activeSessionIndex]
    const ids = [...new Set((session && session.sections || [])
      .filter(section => section.type !== 'activation')
      .flatMap(section => section.exercises.map(exercise => exercise.mediaId).filter(Boolean)))]
    const key = ids.join(',')
    if (this._posterLoading === this._posterToken && this._posterKey === key && this._posterPromise) return this._posterPromise
    const token = this._posterToken = (this._posterToken || 0) + 1
    this._posterLoading = token; this._posterKey = key
    this.clearPosterWaiters()
    const queue = ids.filter(id => !this.data.teachingPosters[id])
    const needsSupplement = queue.some(id => supplement.idPattern.test(id) && !purchased.animation(id))
    let cursor = 0
    const worker = async () => {
      while (this._visible && token === this._posterToken && cursor < queue.length) {
        const id = queue[cursor++]
        const src = await purchased.resolvePoster(purchased.animation(id)).catch(() => '')
        if (src && this._visible && token === this._posterToken) {
          this.setData({ ['teachingPosters.' + id]: src })
          if (cursor < queue.length) await this.waitForPoster(id)
        }
      }
    }
    const ready = needsSupplement ? supplement.load().catch(() => false) : Promise.resolve(true)
    this._posterPromise = ready.then(() => {
      if (!this._visible || token !== this._posterToken) return
      return Promise.all([worker(), worker(), worker()])
    }).then(() => { if (this._posterLoading === token) { this._posterLoading = null; this._posterPromise = null } })
    return this._posterPromise
  },
  onPosterLoad(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id
    this.settlePosterWaiter(id)
  },
  onPosterError(event) {
    const id = event.currentTarget.dataset.id
    this.settlePosterWaiter(id)
    if (Object.prototype.hasOwnProperty.call(this.data.teachingPosters, id)) this.setData({ ['teachingPosters.' + id]: '' })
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
    if (exercise && exercise.atlasTeaching && !exercise.atlasTeaching.supplemental) wx.navigateTo({ url: '/pkg-learn/pages/exercise/exercise?id=' + encodeURIComponent(exercise.atlasTeaching.id) })
    else if (exercise && exercise.teaching) wx.navigateTo({ url: '/pkg-learn/pages/detail/detail?id=' + encodeURIComponent(exercise.teaching.id) })
  },
  onStartAssessment() {
    const open = () => {
      const timer = this.selectComponent && this.selectComponent('#rest-timer')
      if (this.data.resting && timer) try { timer.stop() } catch (_) {}
      wx.navigateTo({ url: '/pkg-training/pages/assessment/assessment' })
    }
    if (!this.data.hasPlan) return open()
    wx.showModal({
      title: '重新评估并生成计划？',
      content: '重新评估后将用新计划替换当前 4 周计划，旧计划会留在本机备份中。',
      confirmText: '继续重测',
      cancelText: '先不改',
      success: res => { if (res.confirm) open() }
    })
  },
  launchSessionWithWarmup(weekIndex, sessionIndex) {
    const timer = this.selectComponent && this.selectComponent('#rest-timer')
    if (this.data.resting && timer) try { timer.stop() } catch (_) {}
    let activeWorkout = null
    try { activeWorkout = journal.active() } catch (_) {}
    if (activeWorkout) {
      wx.navigateTo({ url: '/pkg-training/pages/workout/workout?id=' + encodeURIComponent(activeWorkout.id) })
      return
    }
    const spec = trainingPlan.fromPlan(weekIndex, sessionIndex)
    const workoutUrl = '/pkg-training/pages/workout/workout?week=' + weekIndex + '&session=' + sessionIndex
    wx.navigateTo({
      url: warmupRoutines.buildPreWorkoutUrl({
        workoutUrl,
        exerciseIds: spec.exercises.map(ex => ex.id),
        title: spec.title
      })
    })
  },
  onOpenWarmupZone() {
    const focus = (this.data.todayCard && this.data.todayCard.warmupFocus) || 'chest'
    wx.navigateTo({ url: '/pkg-training/pages/warmup/warmup?focus=' + encodeURIComponent(focus) })
  },
  onStartTodayWorkout() {
    const w = this.data.nextWeekIndex >= 0 ? this.data.nextWeekIndex : 0
    const s = this.data.nextSessionIndex >= 0 ? this.data.nextSessionIndex : 0
    this.launchSessionWithWarmup(w, s)
  },
  onStartWorkout() {
    this.launchSessionWithWarmup(this.data.activeWeekIndex, this.data.activeSessionIndex)
  },
  onInstallProgramme(event) {
    const id = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.id
    if (!id) return
    try {
      programmes.install(id)
      const profileForRec = (this._plan && this._plan.profile) || safeGet('USER_PROFILE', null)
      const recommendedProgrammes = profileForRec ? programmes.recommendForProfile(profileForRec, 2) : []
      this._viewSignature = ''
      this.setData({ recommendedProgrammes })
      if (wx.showToast) wx.showToast({ title: '已加入我的课表', icon: 'success' })
    } catch (error) {
      if (wx.showToast) wx.showToast({ title: (error && error.message) || '加入课表失败', icon: 'none' })
    }
  },
  onOpenRoutines() {
    wx.navigateTo({ url: '/pages/advanced/advanced' })
  },

  onSubstitute(event) {
    const location = {
      weekIndex: this.data.activeWeekIndex,
      sessionIndex: Number(event.currentTarget.dataset.sessionIndex),
      sectionIndex: Number(event.currentTarget.dataset.sectionIndex),
      exerciseIndex: Number(event.currentTarget.dataset.exerciseIndex)
    }
    const source = findExerciseAt(this._plan, location)
    if (!source) return
    const alternatives = source.alternatives || []

    if (!alternatives.length) {
      wx.showToast({ title: '暂无可用平替动作', icon: 'none' })
      return
    }

    const selectedPlan = this._plan
    const selectedOwner = safeGet('USER_OPENID', '')
    wx.showActionSheet({
      itemList: alternatives.map((item) => `${item.name} · ${item.reason}`),
      success: ({ tapIndex }) => {
        if (this._visible === false || this._plan !== selectedPlan || safeGet('USER_OPENID', '') !== selectedOwner) return
        const selected = alternatives[tapIndex]
        if (!selected) return
        // Substitution is user initiated, not part of Tab initialization.
        const { LzhengFitness } = require('../../skills/lzheng-fitness/index')
        const profile = this._plan.profile || safeGet('USER_PROFILE', {})
        let replacement
        try { replacement = LzhengFitness.substituteExercise(source, selected.id, {
          bodyWeightKg: profile.weightKg ?? profile.weight,
          fitnessLevel: profile.fitnessLevel ?? profile.fitness_level,
          gender: profile.gender,
          primaryGoal: profile.primaryGoal ?? profile.primary_goal,
          trainingEnvironment: profile.trainingEnvironment ?? profile.training_environment ?? this._plan.trainingEnvironment,
          postureIssues: profile.postureIssues ?? profile.posture_issues
        }) } catch (_) {
          wx.showToast({ title: '这项平替已不可用，请选择其他动作或重新评估', icon: 'none' })
          return
        }
        replacement.alternatives = LzhengFitness.findSubstitutions(replacement.id, {
          postureIssues: profile.postureIssues ?? profile.posture_issues,
          trainingEnvironment: profile.trainingEnvironment ?? profile.training_environment ?? this._plan.trainingEnvironment,
          preferMedia: true,
          limit: 2
        })

        const nextPlan = replaceExerciseAt(this._plan, location, replacement)
        if (!profileSync.saveLocal(safeGet('USER_PROFILE', {}), nextPlan)) {
          wx.showToast({ title: '平替保存失败，请重试', icon: 'none' })
          return
        }
        this._plan = nextPlan
        const snapshot = profileSync.currentSnapshot()
        this._planVersion = snapshot.updatedAt + '/' + (snapshot.revision ?? 'local')
        let completedKeys = []
        try { completedKeys = trainingPlan.progressSummary().completedKeys } catch (_) {}
        this.setData({
          plan: planHeader(nextPlan),
          feedbackPulse: 0, latestLabel: '', latestMuscles: [],
          ...buildPlanView(nextPlan, location.weekIndex, training.loadProgress(nextPlan), this.data.activeSessionIndex, [], completedKeys)
        })
        this.loadTeachingPosters()
        profileSync.syncNow()
        wx.showToast({ title: `已换成${replacement.name}`, icon: 'success' })
      }
    })
  },

  buildSessionStateWithProgress(weekIndex, progress, sessionIndex, muscles = []) {
    const initial = buildPlanView(this._plan, weekIndex, progress, sessionIndex, muscles)
    const targetSession = initial.activeWeek && initial.activeWeek.sessions[sessionIndex]
    const formalSections = targetSession ? (targetSession.sections || []).filter(s => s.type !== 'activation') : []
    const allFormalDone = formalSections.length > 0 && formalSections.every(s => (s.exercises || []).every(ex => ex.completed))
    let prog = { completedCount: 0, totalCount: 0, completedKeys: [], nextLocation: null }
    try {
      trainingPlan.markInlineSessionDone(this._plan, weekIndex, sessionIndex, allFormalDone)
      prog = trainingPlan.progressSummary()
    } catch (_) {}
    let activeWorkout = null
    try { activeWorkout = journal.active() } catch (_) {}
    const nextLoc = prog.nextLocation
    const nextWeekIndex = nextLoc ? nextLoc.weekIndex : -1
    const nextSessionIndex = nextLoc ? nextLoc.sessionIndex : -1
    const view = buildPlanView(this._plan, weekIndex, progress, sessionIndex, muscles, prog.completedKeys)
    const todayCard = buildTodayCard(this._plan, prog, nextWeekIndex, nextSessionIndex, activeWorkout)
    return { ...view, nextWeekIndex, nextSessionIndex, todayCard }
  },
  onCompleteSet(event) {
    this.changeSet(event)
  },
  onToggleSet(event) {
    const index = Number(event.detail && event.detail.setIndex)
    if (!Number.isInteger(index)) return
    this.changeSet(event, index)
  },
  changeSet(event, setIndex = null) {
    if (this._completingSet || !this._plan) return
    const scope = safeGet('USER_OPENID', 'local') + '/' + (this._plan.planId || 'legacy') + '/' + training.todayKey()
    if (this._progressScope && this._progressScope !== scope) { this.refreshPlan(); return }
    const location = {
      weekIndex: this.data.activeWeekIndex,
      sessionIndex: Number(event.currentTarget.dataset.sessionIndex),
      sectionIndex: Number(event.currentTarget.dataset.sectionIndex),
      exerciseIndex: Number(event.currentTarget.dataset.exerciseIndex)
    }
    const exercise = findExerciseAt(this._plan, location)
    if (!exercise) return
    const exerciseKey = training.exerciseKey(location, exercise)
    const state = training.setState(training.loadProgress(this._plan)[exerciseKey], (exercise.prescription || {}).sets)
    const toggling = setIndex !== null
    if (toggling && (setIndex < 0 || setIndex >= state.total)) return
    this._completingSet = true
    const result = toggling ? training.toggleSet(this._plan, location, setIndex) : training.completeSet(this._plan, location)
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
      this.setData({ ...this.buildSessionStateWithProgress(location.weekIndex, result.progress, this.data.activeSessionIndex),
        feedbackPulse: 0, latestLabel: '', latestMuscles: [] })
      this._completingSet = false
      wx.showToast({ title: '已取消第 ' + (result.setIndex + 1) + ' 组', icon: 'none' })
      return
    }
    const requested = Number(result.exercise.prescription && result.exercise.prescription.restSeconds)
    const restSeconds = Number.isFinite(requested) && requested > 0 ? Math.min(600, Math.ceil(requested)) : 60
    const muscles = result.exercise.targetMuscles || []
    this.setData({
      ...this.buildSessionStateWithProgress(location.weekIndex, result.progress, this.data.activeSessionIndex, muscles),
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
