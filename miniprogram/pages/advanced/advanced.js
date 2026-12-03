const entry = require('../../utils/training-entry')
const { safeGet } = require('../../utils/storage')
const journal = require('../../utils/training-store'), schedule = require('../../utils/training-schedule'), progress = require('../../utils/training-analytics'), programmes = require('../../utils/training-programmes'), bodyWeight = require('../../utils/body-weight')
require('../../utils/tab-panel-definition').register('advanced', typeof Page === 'function' ? Page : null, {
  data: { section: 'train', sectionIndex: 0, metricIndex: 0, showCalendar: false, showTemplates: false, showDistribution: false, showBodyWeight: false, showStatsHelp: false, showMore: false, expandedProgrammeId: '', activeWorkout: null, nextTitle: '', nextLocation: null, planComplete: false, routines: [], recent: [], errorText: '',
    heroSummary: '', progressLatest: null,
    bodyWeightSummary: null, weightDraftKg: '', weightTargetDraft: '',
    muscleMode: 'volume', muscleModeIndex: 0, muscleModeChoices: [{ id: 'volume', label: '本周训练量' }, { id: 'recovering', label: '恢复中 ≤48h' }, { id: 'untrained', label: '长期未练 >7天' }], activeMuscles: [],
    schedule: null, overview: null, weekStrip: [], recentBarcode: [], programmeChoices: [], editingSchedule: false, scheduleMode: 'rotation', scheduleDraft: [], selectedDay: '', dayItems: [],
    progressIndex: 0, progressMetric: 'weight', progressTrend: null, metricChoices: [{ id: 'weight', label: '重量' }, { id: 'e1rm', label: '预估1RM' }, { id: 'volume', label: '记录量' }, { id: 'reps', label: '次数' }, { id: 'seconds', label: '时长' }] },
  onShow() { this.refreshTrainingEntry() },
  refreshTrainingEntry() {
    try {
      const state = journal.read(), owner = journal.owner(), planned = schedule.read(state.routines, state.sessions), overview = progress.overview(state.sessions), bw = bodyWeight.summary()
      const changedOwner = this._owner !== undefined && this._owner !== owner
      this._owner = owner
      const nextSection = changedOwner ? 'train' : this.data.section
      const muscleMode = changedOwner ? 'volume' : this.data.muscleMode
      const activeMuscles = overview.muscleStatus ? (overview.muscleStatus[muscleMode] || []) : []
      const index = Math.min(changedOwner ? 0 : this.data.progressIndex, Math.max(0, overview.choices.length - 1)), day = planned.week.find(d => d.key === (changedOwner ? '' : this.data.selectedDay)) || planned.week.find(d => d.today)
      const lastWeek = overview.heatmap && overview.heatmap.length ? overview.heatmap[overview.heatmap.length - 1].days : []
      const weekStrip = lastWeek.map((d, i) => ({ key: d.key, label: ['一', '二', '三', '四', '五', '六', '日'][i], active: d.count > 0, future: !!d.future }))
      const recentBarcode = (overview.heatmap ? overview.heatmap.slice(-2).flatMap(w => w.days) : []).map(d => ({ key: d.key, height: d.count ? Math.min(100, 32 + d.count * 26) : 16, active: d.count > 0 }))
      const entryData = entry.read()
      const heroSource = entryData.activeWorkout || planned.next || null
      const heroSummary = heroSource && Array.isArray(heroSource.exercises) && heroSource.exercises.length ? heroSource.exercises.slice(0, 4).map(ex => ex.name).join(' · ') : ''
      const progressTrend = overview.choices[index] ? progress.trend(state.sessions, overview.choices[index].id, this.data.progressMetric) : null
      const lastPt = progressTrend && progressTrend.points && progressTrend.points.length ? progressTrend.points[progressTrend.points.length - 1] : null
      const progressLatest = lastPt ? { date: lastPt.date, value: lastPt.value, unit: progressTrend.unit } : null
      const targetDraft = changedOwner
        ? (bw.targetKg !== null ? String(bw.targetKg) : '')
        : (this.data.weightTargetDraft || (bw.targetKg !== null ? String(bw.targetKg) : ''))
      this.setData({ ...entryData, heroSummary, progressLatest, schedule: planned, overview, weekStrip, recentBarcode, programmeChoices: programmes.list(safeGet('USER_PROFILE', null)), progressIndex: index,
        bodyWeightSummary: bw, weightTargetDraft: targetDraft,
        muscleMode, muscleModeIndex: Math.max(0, this.data.muscleModeChoices.findIndex(m => m.id === muscleMode)), activeMuscles,
        sectionIndex: Math.max(0, ['train', 'plan', 'progress'].indexOf(nextSection)),
        metricIndex: Math.max(0, this.data.metricChoices.findIndex(m => m.id === this.data.progressMetric)),
        progressTrend,
        selectedDay: day.key, dayItems: day.items, ...(changedOwner ? { editingSchedule: false, scheduleDraft: [], section: 'train', showCalendar: false, showTemplates: false, showDistribution: false, showBodyWeight: false, weightDraftKg: '', showStatsHelp: false, showMore: false } : {}) })
    } catch (error) { this.setData({ activeWorkout: null, nextLocation: null, nextTitle: '', planComplete: false, heroSummary: '', progressLatest: null, bodyWeightSummary: null, activeMuscles: [], routines: [], recent: [], overview: null, weekStrip: [], recentBarcode: [], schedule: null, progressTrend: null, progressIndex: 0, programmeChoices: [], dayItems: [], selectedDay: '', scheduleDraft: [], editingSchedule: false, errorText: error.message }) }
  },
  openRoutineWithWarmup(routineId) {
    if (journal.active()) return entry.openCurrent()
    const routine = journal.read().routines.find(r => r.id === routineId)
    const workoutUrl = '/pkg-training/pages/workout/workout?routine=' + encodeURIComponent(routineId)
    const isWarmupOnly = routine && Array.isArray(routine.exercises) && routine.exercises.length &&
      routine.exercises.every(ex => ex.kind === 'warmup')
    if (!routine || isWarmupOnly) return wx.navigateTo({ url: workoutUrl })
    const warmupRoutines = require('../../utils/warmup-routines')
    wx.navigateTo({
      url: warmupRoutines.buildPreWorkoutUrl({
        workoutUrl,
        exerciseIds: (routine.exercises || []).map(ex => ex.id),
        title: routine.title
      })
    })
  },
  onResume() { try { const state = journal.read(), planned = schedule.read(state.routines, state.sessions)
    if (journal.active()) return entry.openCurrent()
    if (planned.next) return this.openRoutineWithWarmup(planned.next.id)
    if (planned.mode !== 'manual') { this.setData({ section: 'plan' }); return }
    entry.openCurrent()
  } catch (error) { this.setData({ errorText: error.message }) } },
  onNext() { this.onResume() },
  onCreate() { wx.navigateTo({ url: '/pkg-training/pages/routine/routine' }) },
  onTemplate() { wx.navigateTo({ url: '/pkg-training/pages/routine/routine?templates=1' }) },
  onRoutine(event) { this.openRoutineWithWarmup(event.currentTarget.dataset.id) },
  onEdit(event) { wx.navigateTo({ url: '/pkg-training/pages/routine/routine?id=' + event.currentTarget.dataset.id }) },
  onHistory() { wx.navigateTo({ url: '/pkg-training/pages/history/history' }) },
  onOpen(event) { wx.navigateTo({ url: '/pkg-training/pages/workout/workout?id=' + event.currentTarget.dataset.id }) },
  onPlan() { require('../../utils/tab-router').open(1, wx) },
  onTools() { wx.navigateTo({ url: '/pkg-training/pages/training-tools/training-tools' }) },
  onWarmup() { wx.navigateTo({ url: '/pkg-training/pages/warmup/warmup' }) },
  onDisclosure(event) { const key = event.currentTarget.dataset.key; if (['showCalendar', 'showTemplates', 'showDistribution', 'showBodyWeight', 'showStatsHelp', 'showMore'].includes(key)) this.setData({ [key]: !this.data[key] }) },
  onMuscleMode(event) { const m = event.currentTarget.dataset.mode; const idx = this.data.muscleModeChoices.findIndex(c => c.id === m); if (idx >= 0) { this.setData({ muscleMode: m, muscleModeIndex: idx }); this.refreshTrainingEntry() } },
  onBodyWeightInput(event) { this.setData({ weightDraftKg: event.detail.value }) },
  onBodyWeightTargetInput(event) { this.setData({ weightTargetDraft: event.detail.value }) },
  onBodyWeightSave() {
    try {
      bodyWeight.log(this.data.weightDraftKg)
      this.setData({ weightDraftKg: '', errorText: '' })
      this.refreshTrainingEntry()
      if (typeof wx !== 'undefined' && wx.showToast) wx.showToast({ title: '体重已记录', icon: 'none' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onBodyWeightGoal(event) {
    try {
      bodyWeight.setGoal(event.currentTarget.dataset.goal, this.data.weightTargetDraft || null)
      this.setData({ errorText: '' })
      this.refreshTrainingEntry()
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onSection(event) { const section = event.currentTarget.dataset.section; const idx = ['train', 'plan', 'progress'].indexOf(section); if (idx >= 0) { this.setData({ section, sectionIndex: idx, errorText: '' }); this.refreshTrainingEntry() } },
  onDay(event) { const day = this.data.schedule && this.data.schedule.week.find(d => d.key === event.currentTarget.dataset.day); if (day) this.setData({ selectedDay: day.key, dayItems: day.items }) },
  onScheduleEdit() {
    const state = journal.read(), planned = schedule.read(state.routines, state.sessions)
    this._draftOwner = journal.owner(); this._draftVersions = JSON.stringify(state.routines.map(r => [r.id, r.updatedAt]))
    const draft = state.routines.slice().sort((a, b) => (a.schedule ? a.schedule.order : 999) - (b.schedule ? b.schedule.order : 999)).map(r => ({ id: r.id, title: r.title,
      enabled: !r.schedule || r.schedule.enabled, weekdays: r.schedule ? r.schedule.weekdays.slice() : [] }))
    this.setData({ editingSchedule: true, showCalendar: true, scheduleMode: planned.mode === 'manual' ? 'rotation' : planned.mode, scheduleDraft: draft, errorText: '' }); this.refreshScheduleDraft()
  },
  refreshScheduleDraft() { this.setData({ scheduleDraft: this.data.scheduleDraft.map(r => ({ ...r, days: schedule.weekdays.map((label, i) => ({ day: i + 1, label: label.slice(1), selected: r.weekdays.includes(i + 1) })) })) }) },
  onScheduleMode(event) { const mode = event.currentTarget.dataset.mode; if (['weekly', 'rotation', 'manual'].includes(mode)) this.setData({ scheduleMode: mode }) },
  onScheduleDay(event) { const { id, day } = event.currentTarget.dataset; this.setData({ scheduleDraft: this.data.scheduleDraft.map(r => r.id === id ? { ...r, weekdays: r.weekdays.includes(Number(day)) ? r.weekdays.filter(d => d !== Number(day)) : [...r.weekdays, Number(day)] } : r) }); this.refreshScheduleDraft() },
  onScheduleToggle(event) { this.setData({ scheduleDraft: this.data.scheduleDraft.map(r => r.id === event.currentTarget.dataset.id ? { ...r, enabled: !r.enabled } : r) }) },
  onScheduleMove(event) { const index = this.data.scheduleDraft.findIndex(r => r.id === event.currentTarget.dataset.id), other = index + Number(event.currentTarget.dataset.direction), draft = this.data.scheduleDraft.slice()
    if (index < 0 || other < 0 || other >= draft.length) return
    ;[draft[index], draft[other]] = [draft[other], draft[index]]; this.setData({ scheduleDraft: draft })
  },
  onScheduleCancel() { this.setData({ editingSchedule: false, scheduleDraft: [], errorText: '' }) },
  onScheduleSave() {
    try {
      const state = journal.read()
      if (journal.owner() !== this._draftOwner || JSON.stringify(state.routines.map(r => [r.id, r.updatedAt])) !== this._draftVersions) throw Error('账号或课表已变化，请取消并重新打开排课。')
      schedule.configure(this.data.scheduleMode, this.data.scheduleDraft)
      this.setData({ editingSchedule: false, scheduleDraft: [], errorText: '' }); this.refreshTrainingEntry(); require('../../utils/training-sync').syncNow()
      wx.showToast({ title: '排课已保存到本机', icon: 'none' })
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onProgramme(event) { try { programmes.install(event.currentTarget.dataset.id); this.setData({ section: 'plan', errorText: '' }); this.refreshTrainingEntry(); require('../../utils/training-sync').syncNow(); wx.showToast({ title: '已加入可编辑课表', icon: 'none' }) } catch (error) { this.setData({ errorText: error.message }) } },
  onPreviewProgramme(event) {
    const id = event.currentTarget.dataset.id
    this.setData({ expandedProgrammeId: this.data.expandedProgrammeId === id ? '' : id })
  },
  onProgressChoice(event) { const index = Number(event.detail.value); if (this.data.overview && this.data.overview.choices[index]) { this.setData({ progressIndex: index }); this.refreshTrainingEntry() } },
  onProgressMetric(event) { const metric = event.currentTarget.dataset.metric; const idx = this.data.metricChoices.findIndex(m => m.id === metric); if (idx >= 0) { this.setData({ progressMetric: metric, metricIndex: idx }); this.refreshTrainingEntry() } },
  onHeatmap(event) { const key = event.currentTarget.dataset.day; if (this.data.overview) { const day = this.data.overview.heatmap.flatMap(w => w.days).find(d => d.key === key); if (day) wx.showToast({ title: day.label, icon: 'none' }) } }
})
