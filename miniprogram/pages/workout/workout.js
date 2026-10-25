const journal = require('../../utils/training-store')
const plans = require('../../utils/training-plan')
const sync = require('../../utils/training-sync')
const mode = require('../../utils/experience-mode')
const insights = require('../../utils/training-insights')
const units = require('../../utils/training-units')
const rest = require('../../utils/training-rest')
Page({
  data: { workout: null, specTitle: '', mode: 'A', prepared: false, summary: null, editingHistory: false,
    previous: null, suggestion: null, feedbackOptions: [{ id: 'easy', text: '太轻松' }, { id: 'right', text: '刚刚好' }, { id: 'hard', text: '太累了' }, { id: 'discomfort', text: '有不适' }],
    recoveryOptions: [{ id: 'good', text: '恢复不错' }, { id: 'some', text: '有些疲劳' }, { id: 'poor', text: '影响今天训练' }, { id: 'discomfort', text: '有不适' }], feedbackTargets: [], feedbackTargetIndex: 0,
    expanded: '', detailed: false, resting: false, restRemaining: 0, saveText: '记录保存在本机', errorText: '', next: null, adjustmentPreview: [], nextName: '', nextNumber: 0 },
  onLoad(options) {
    this._owner = journal.owner(); this.setData({ mode: mode.applyPage(this).mode })
    try {
      if (options.id) { this._id = options.id; this.refresh(); return }
      this._spec = options.repeat ? plans.fromHistory(options.repeat) : options.routine ? plans.fromRoutine(options.routine) : plans.fromPlan(Number(options.week || 0), Number(options.session || 0))
      const previous = journal.finished()[0] || null
      this.setData({ specTitle: this._spec.title, previous, suggestion: journal.proposal(previous), adjustmentPreview: journal.adjustmentPreview(this._spec, previous) })
      const active = journal.active()
      if (active) { this._id = active.id; this.refresh(); wx.showToast({ title: '先继续尚未结束的训练', icon: 'none' }) }
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onReady() { this._ready = true; this.restoreRest() },
  onShow() { mode.applyPage(this); if (journal.owner() !== this._owner) this.fail(Error('账号已切换，请返回重新打开训练。')); else if (this._id) { this.refresh(); if (this._ready) this.restoreRest() } },
  restoreRest() {
    try {
      this.guard()
      if (!this._id) return
      const timer = this.selectComponent && this.selectComponent('#rest-timer'), current = journal.session(this._id)
      if (!timer || !current) return
      if (current.status !== 'active') { if (timer.data && timer.data.visible) timer.stop(); rest.clear(this._id); return }
      const saved = rest.read(this._id)
      if (!saved) return
      const row = current.exercises.flatMap(ex => ex.rows).find(row => row.id === saved.rowId)
      if (!row || !row.done) { rest.clear(this._id); return }
      this._restRow = saved.rowId; timer.restore(saved)
    } catch (error) { this.fail(error) }
  },
  guard() { if (journal.owner() !== this._owner) throw Error('账号已切换，请返回重新打开训练。') },
  fail(error) {
    if (journal.owner() !== this._owner) {
      const timer = this.selectComponent && this.selectComponent('#rest-timer')
      if (timer) timer.stop()
      this.setData({ workout: null, previous: null, specTitle: '', suggestion: null, next: null, summary: null, resting: false, restRemaining: 0 })
    }
    this.setData({ errorText: error.message || '记录未保存，请重试。' })
  },
  refresh() {
    try {
      this.guard()
      const workout = journal.session(this._id)
      if (!workout) throw Error('训练记录不存在，请返回重新打开。')
      const targets = [{ id: 'all', name: '整次训练' }, ...workout.exercises.map(ex => ({ id: ex.id, name: ex.name }))]
      const next = journal.nextRow(workout), nextExercise = next && workout.exercises.find(ex => ex.id === next.entryId)
      const displayWorkout = { ...workout, exercises: workout.exercises.map(ex => ({ ...ex, repsLabel: units.repsLabel(ex) })) }
      this.setData({ workout: displayWorkout, summary: journal.summary(workout), next,
        nextName: nextExercise ? nextExercise.name : '', nextNumber: nextExercise ? nextExercise.rows.findIndex(row => row.id === next.rowId) + 1 : 0,
        feedbackTargets: targets, feedbackTargetIndex: workout.feedback ? Math.max(0, targets.findIndex(target => target.id === workout.feedback.target)) : this.data.feedbackTargetIndex,
        saveText: workout.pending ? '已保存在本机 · 尚未完成云端备份' : '已备份到云端' })
    } catch (error) { this.fail(error) }
  },
  onPrepared(event) { this.setData({ prepared: event.detail.value.includes('ready') }) },
  onStart() {
    try {
      this.guard()
      if (!this.data.prepared) throw Error('请先确认热身与当前训练状态。')
      if (!this._spec) throw Error('课表不可用，请返回重新选择。')
      const previous = this.data.previous
      if (journal.proposal(previous)?.kind === 'stop') throw Error('你记录了不适，请先确认是否适合继续，暂不直接开启本次课表。')
      const result = journal.start(journal.adjustedSpec(this._spec, previous))
      this._id = result.session.id; this.refresh(); this.setData({ errorText: '' })
      sync.syncNow()
    } catch (error) {
      if (journal.owner() !== this._owner) this.setData({ workout: null, previous: null, specTitle: '', suggestion: null, next: null })
      this.fail(error)
    }
  },
  onField(event) {
    const fieldKey = JSON.stringify(event.currentTarget.dataset)
    this._invalidFields = this._invalidFields || {}
    try {
      this.guard()
      if (this.data.workout.status !== 'active' && !this.data.editingHistory) return
      const { entry, row, field } = event.currentTarget.dataset
      journal.editRow(this._id, entry, row, field, event.detail.value)
      delete this._invalidFields[fieldKey]
      this.refresh(); this.setData({ errorText: '' })
    } catch (error) { this._invalidFields[fieldKey] = true; this.fail(error); this.refresh() }
  },
  onToggle(event) {
    try {
      this.guard()
      if (Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再记录完成。')
      const { entry, row } = event.currentTarget.dataset, item = journal.session(this._id), ex = item.exercises.find(ex => ex.id === entry), set = ex.rows.find(set => set.id === row)
      if (item.status !== 'active' && !this.data.editingHistory) return
      if (this.data.resting && !set.done) throw Error('请完成或跳过当前休息后再记录下一组。')
      const updated = journal.editRow(this._id, entry, row, 'done', !set.done)
      this.refresh(); this.setData({ errorText: '' })
      if (!set.done && item.status === 'active') {
        const seconds = journal.afterRest(updated, entry, row), timer = this.selectComponent('#rest-timer')
        if (seconds && timer) { this._restRow = row; timer.start(seconds, ex.group ? '本轮已记录 · 轮间休息' : ex.name + ' · 组间休息') }
      } else if (this._restRow === row) this.selectComponent('#rest-timer').stop()
      sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onRest(event) {
    if (journal.owner() !== this._owner) return
    this.setData({ resting: event.detail.running, restRemaining: event.detail.remaining })
    try { if (this._id) rest.save(this._id, event.detail, this._restRow) } catch (error) { this.fail(error) }
  },
  onRestFinish() { wx.showToast({ title: '休息结束', icon: 'none' }) },
  onFinish() {
    try {
      this.guard()
      if (Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再结束训练。')
      const item = journal.session(this._id), stats = journal.summary(item)
      if (!stats.done) throw Error('至少记录一组后再结束，或选择放弃本次训练。')
      wx.showModal({ title: stats.done < stats.total ? '结束这次训练？' : '保存训练小结？', content: '实际记录 ' + stats.done + ' / ' + stats.total + ' 组。未完成的组不会计为完成。', confirmText: '结束并保存', success: result => {
        if (!result.confirm) return
        try { this.guard(); journal.finish(this._id); this.selectComponent('#rest-timer').stop(); this.refresh(); sync.syncNow() } catch (error) { this.fail(error) }
      } })
    } catch (error) { this.fail(error) }
  },
  onAbandon() {
    wx.showModal({ title: '放弃本次训练？', content: '保留已经填写的记录，标记为已放弃，不计入完成训练。', confirmText: '放弃训练', success: result => {
      if (!result.confirm) return
      try { this.guard(); journal.abandon(this._id); this.selectComponent('#rest-timer').stop(); this.refresh(); sync.syncNow() } catch (error) { this.fail(error) }
    } })
  },
  onTarget(event) { this.setData({ feedbackTargetIndex: Number(event.detail.value) }) },
  onFeedback(event) {
    try { this.guard(); journal.feedback(this._id, event.currentTarget.dataset.value, this.data.feedbackTargets[this.data.feedbackTargetIndex].id); this.refresh(); sync.syncNow() } catch (error) { this.fail(error) }
  },
  onRecovery(event) {
    try {
      this.guard(); const previous = journal.recovery(this.data.previous.id, event.currentTarget.dataset.value)
      this.setData({ previous, suggestion: journal.proposal(previous), adjustmentPreview: journal.adjustmentPreview(this._spec, previous), errorText: '' }); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onDecision(event) {
    try { this.guard(); const previous = journal.decision(this.data.previous.id, event.currentTarget.dataset.value, this._spec.source); this.setData({ previous }); sync.syncNow() } catch (error) { this.fail(error) }
  },
  onTeaching(event) { const id = event.currentTarget.dataset.id; this.setData({ expanded: this.data.expanded === id ? '' : id }) },
  onDetails() { this.setData({ detailed: !this.data.detailed }) },
  onSetMenu(event) {
    try {
      this.guard()
      if (this.data.workout.status !== 'active' && !this.data.editingHistory) return
      const { entry, row } = event.currentTarget.dataset, ex = this.data.workout.exercises.find(ex => ex.id === entry), index = ex.rows.findIndex(set => set.id === row)
      const choices = index > 0 ? ['复制上一组的重量、次数与时长', '清空这一组并取消完成'] : ['清空这一组并取消完成']
      wx.showActionSheet({ itemList: choices, success: result => {
        try {
          this.guard()
          const clear = index === 0 || result.tapIndex === 1
          journal.copyPreviousRow(this._id, entry, row, clear)
          for (const field of ['weight', 'reps', 'seconds', 'rir']) delete (this._invalidFields || {})[JSON.stringify({ entry, row, field })]
          if (clear && this._restRow === row) this.selectComponent('#rest-timer').stop()
          this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
        } catch (error) { this.fail(error) }
      } })
    } catch (error) { this.fail(error) }
  },
  onExerciseHistory(event) { wx.navigateTo({ url: '/pages/history/history?exercise=' + encodeURIComponent(event.currentTarget.dataset.id) }) },
  onRepeat() { try { this.guard(); wx.navigateTo({ url: '/pages/workout/workout?repeat=' + this._id }) } catch (error) { this.fail(error) } },
  onCopy() { try { this.guard(); wx.setClipboardData({ data: insights.workoutText(journal.session(this._id)), fail: () => this.fail(Error('复制失败，请重试。')) }) } catch (error) { this.fail(error) } },
  onJumpNext() { if (this.data.next) wx.pageScrollTo({ selector: '#set-' + this.data.next.rowId, offsetTop: -20, duration: 200 }) },
  onEditHistory() {
    try {
      this.guard()
      const ending = this.data.editingHistory
      if (ending && Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再结束纠错。已保存的有效记录仍保留。')
      this.setData({ editingHistory: !ending, errorText: '' })
      if (ending) sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onHistory() { wx.navigateTo({ url: '/pages/history/history' }) }
})
