const entry = require('../../utils/training-entry')
const journal = require('../../utils/training-store'), schedule = require('../../utils/training-schedule'), progress = require('../../utils/training-analytics'), programmes = require('../../utils/training-programmes')
require('../../utils/tab-panel-definition').register('advanced', typeof Page === 'function' ? Page : null, {
  data: { section: 'train', showCalendar: false, showTemplates: false, showDistribution: false, showStatsHelp: false, showMore: false, activeWorkout: null, nextTitle: '', nextLocation: null, planComplete: false, routines: [], recent: [], errorText: '',
    schedule: null, overview: null, programmeChoices: [], editingSchedule: false, scheduleMode: 'rotation', scheduleDraft: [], selectedDay: '', dayItems: [],
    progressIndex: 0, progressMetric: 'weight', progressTrend: null, metricChoices: [{ id: 'weight', label: '重量' }, { id: 'volume', label: '记录量' }, { id: 'reps', label: '次数' }, { id: 'seconds', label: '时长' }] },
  onShow() { this.refreshTrainingEntry() },
  refreshTrainingEntry() {
    try {
      const state = journal.read(), owner = journal.owner(), planned = schedule.read(state.routines, state.sessions), overview = progress.overview(state.sessions)
      const changedOwner = this._owner !== undefined && this._owner !== owner
      this._owner = owner
      const index = Math.min(changedOwner ? 0 : this.data.progressIndex, Math.max(0, overview.choices.length - 1)), day = planned.week.find(d => d.key === (changedOwner ? '' : this.data.selectedDay)) || planned.week.find(d => d.today)
      this.setData({ ...entry.read(), schedule: planned, overview, programmeChoices: programmes.list(), progressIndex: index,
        progressTrend: overview.choices[index] ? progress.trend(state.sessions, overview.choices[index].id, this.data.progressMetric) : null,
        selectedDay: day.key, dayItems: day.items, ...(changedOwner ? { editingSchedule: false, scheduleDraft: [], section: 'train', showCalendar: false, showTemplates: false, showDistribution: false, showStatsHelp: false, showMore: false } : {}) })
    } catch (error) { this.setData({ activeWorkout: null, nextLocation: null, nextTitle: '', planComplete: false, routines: [], recent: [], overview: null, schedule: null, progressTrend: null, progressIndex: 0, programmeChoices: [], dayItems: [], selectedDay: '', scheduleDraft: [], editingSchedule: false, errorText: error.message }) }
  },
  onResume() { try { const state = journal.read(), planned = schedule.read(state.routines, state.sessions)
    if (journal.active()) return entry.openCurrent()
    if (planned.next) return wx.navigateTo({ url: '/pages/workout/workout?routine=' + planned.next.id })
    if (planned.mode !== 'manual') { this.setData({ section: 'plan' }); return }
    entry.openCurrent()
  } catch (error) { this.setData({ errorText: error.message }) } },
  onNext() { this.onResume() },
  onCreate() { wx.navigateTo({ url: '/pages/routine/routine' }) },
  onTemplate() { wx.navigateTo({ url: '/pages/routine/routine?templates=1' }) },
  onRoutine(event) { wx.navigateTo({ url: '/pages/workout/workout?routine=' + event.currentTarget.dataset.id }) },
  onEdit(event) { wx.navigateTo({ url: '/pages/routine/routine?id=' + event.currentTarget.dataset.id }) },
  onHistory() { wx.navigateTo({ url: '/pages/history/history' }) },
  onOpen(event) { wx.navigateTo({ url: '/pages/workout/workout?id=' + event.currentTarget.dataset.id }) },
  onPlan() { require('../../utils/tab-router').open(1, wx) },
  onTools() { wx.navigateTo({ url: '/pages/training-tools/training-tools' }) },
  onDisclosure(event) { const key = event.currentTarget.dataset.key; if (['showCalendar', 'showTemplates', 'showDistribution', 'showStatsHelp', 'showMore'].includes(key)) this.setData({ [key]: !this.data[key] }) },
  onSection(event) { const section = event.currentTarget.dataset.section; if (['train', 'plan', 'progress'].includes(section)) { this.setData({ section, errorText: '' }); this.refreshTrainingEntry() } },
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
  onProgressChoice(event) { const index = Number(event.detail.value); if (this.data.overview && this.data.overview.choices[index]) { this.setData({ progressIndex: index }); this.refreshTrainingEntry() } },
  onProgressMetric(event) { const metric = event.currentTarget.dataset.metric; if (this.data.metricChoices.some(m => m.id === metric)) { this.setData({ progressMetric: metric }); this.refreshTrainingEntry() } },
  onHeatmap(event) { const key = event.currentTarget.dataset.day; if (this.data.overview) { const day = this.data.overview.heatmap.flatMap(w => w.days).find(d => d.key === key); if (day) wx.showToast({ title: day.label, icon: 'none' }) } }
})
