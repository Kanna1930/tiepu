const journal = require('../../utils/training-store')
const plans = require('../../utils/training-plan')
const sync = require('../../utils/training-sync')
const mode = require('../../utils/experience-mode')
const insights = require('../../utils/training-insights')
const units = require('../../utils/training-units')
const rest = require('../../utils/training-rest')
const adjustments = require('../../utils/training-adjustments')
const weightInput = require('../../utils/training-weight')
const setTypes = require('../../utils/training-sets')
const flow = require('../../utils/training-flow')
Page({
  data: { workout: null, specTitle: '', mode: 'A', prepared: false, summary: null, editingHistory: false,
    reasonOptions: ['未补充原因', '动作或发力不熟悉', '重量或次数不合适', '整场节奏或休息不合适', '今天整体状态不同'], reasonIndex: 0,
    adjustmentState: null, adjustmentEvents: [], showAdjustmentHistory: false, specChanged: false, editingRecovery: false, recoveryText: '',
    previous: null, suggestion: null, feedbackOptions: [{ id: 'easy', text: '太轻松' }, { id: 'right', text: '刚刚好' }, { id: 'hard', text: '太累了' }, { id: 'discomfort', text: '有不适' }],
    recoveryOptions: [{ id: 'good', text: '恢复不错' }, { id: 'some', text: '有些疲劳' }, { id: 'poor', text: '影响今天训练' }, { id: 'discomfort', text: '有不适' }], feedbackTargets: [], feedbackTargetIndex: 0,
    weightEntry: '', weightTools: null, weightStepDraft: '', customStep: false, groupProgress: [], showGroupId: '',
    weightStepOptions: [...weightInput.steps.map(value => value + ' kg'), '自定义步进'],
    expanded: '', infoEntry: '', showSessionOptions: false, detailed: false, keepAwake: false, resting: false, restRemaining: 0, saveText: '记录保存在本机', errorText: '', next: null, adjustmentPreview: [], nextName: '', nextNumber: 0 },
  onLoad(options) {
    this._owner = journal.owner(); this.setData({ mode: mode.applyPage(this).mode })
    try {
      if (options.id) { this._id = options.id; this.refresh(); return }
      this._spec = options.repeat ? plans.fromHistory(options.repeat) : options.routine ? plans.fromRoutine(options.routine) : plans.fromPlan(Number(options.week || 0), Number(options.session || 0))
      this.refreshPreparation()
      const active = journal.active()
      if (active) { this._id = active.id; this.refresh(); wx.showToast({ title: '先继续尚未结束的训练', icon: 'none' }) }
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onReady() { this._ready = true; this.restoreRest() },
  onShow() { this.setData({ mode: mode.applyPage(this).mode }); if (journal.owner() !== this._owner) this.fail(Error('账号已切换，请返回重新打开训练。')); else if (this._id) { this.refresh(); if (this._ready) this.restoreRest(); if (this.data.keepAwake) this.setScreenAwake(true) } else if (this._spec) this.refreshPreparation() },
  onHide() { this.setScreenAwake(false) },
  onUnload() { this.setScreenAwake(false) },
  setScreenAwake(value) { if (typeof wx.setKeepScreenOn === 'function') wx.setKeepScreenOn({ keepScreenOn: value === true, fail: () => { if (value) this.setData({ keepAwake: false, errorText: '暂时无法保持屏幕常亮，可继续记录训练。' }) } }) },
  onKeepAwake(event) { try { this.guard(); if (!this.data.workout || this.data.workout.status !== 'active') return; this.setData({ keepAwake: event.detail.value === true }); this.setScreenAwake(this.data.keepAwake) } catch (error) { this.fail(error) } },
  refreshPreparation(previous) {
    const past = previous || journal.finished()[0] || null
    this.setData({ specTitle: this._spec.title, previous: past, suggestion: journal.proposal(past), adjustmentPreview: journal.adjustmentPreview(this._spec, past),
      adjustmentState: adjustments.state(this._spec, past), specChanged: !plans.isCurrent(this._spec) })
  },
  onReloadSpec() {
    try { this.guard(); this._spec = plans.refreshSpec(this._spec); this.setData({ prepared: false, errorText: '' }); this.refreshPreparation() } catch (error) { this.fail(error) }
  },
  restoreRest() {
    try {
      this.guard()
      if (!this._id) return
      const timer = this.selectComponent && this.selectComponent('#rest-timer'), current = journal.session(this._id)
      if (!timer || !current) return
      if (current.status !== 'active') { if (timer.data && timer.data.visible) timer.stop(); rest.clear(this._id); return }
      if (!current.restState) journal.importLegacyRest(this._id, rest.read(this._id))
      rest.clear(this._id)
      const saved = journal.readRest(this._id)
      if (!saved) { if (timer.data && timer.data.visible) timer.stop(); this._restId = null; this.setData({ resting: false, restRemaining: 0 }); return }
      if (this._restId === saved.id && timer.data && timer.data.visible && timer.deadline === saved.deadline) return
      this._restRow = saved.rowId; this._restId = saved.id
      this._restSavedSignature = JSON.stringify([saved.id, true, saved.deadline, saved.totalSeconds])
      timer.restore(saved)
    } catch (error) { this.fail(error) }
  },
  guard() { if (journal.owner() !== this._owner) throw Error('账号已切换，请返回重新打开训练。') },
  fail(error) {
    if (journal.owner() !== this._owner) {
      this.setScreenAwake(false); this.setData({ keepAwake: false })
      const timer = this.selectComponent && this.selectComponent('#rest-timer')
      if (timer) timer.stop()
      this.setData({ workout: null, previous: null, specTitle: '', suggestion: null, next: null, summary: null, resting: false, restRemaining: 0, adjustmentState: null, adjustmentEvents: [], adjustmentPreview: [], specChanged: true, weightEntry: '', weightTools: null, weightStepDraft: '', customStep: false, groupProgress: [] })
    }
    this.setData({ errorText: error.message || '记录未保存，请重试。' })
  },
  refresh() {
    try {
      this.guard()
      const workout = journal.session(this._id)
      if (!workout) throw Error('训练记录不存在，请返回重新打开。')
      if (workout.status !== 'active' && this.data.keepAwake) { this.setScreenAwake(false); this.setData({ keepAwake: false }) }
      const targets = [{ id: 'all', name: '整次训练' }, ...workout.exercises.map(ex => ({ id: ex.id, name: ex.name }))]
      const next = journal.nextRow(workout), nextExercise = next && workout.exercises.find(ex => ex.id === next.entryId)
      const displayWorkout = { ...workout, exercises: workout.exercises.map(ex => ({ ...ex, repsLabel: units.repsLabel(ex), loadText: insights.loadStats(ex).text,
        rows: ex.rows.map(row => ({ ...row, done: setTypes.done(row), kindLabel: setTypes.label(setTypes.kind(ex, row)) })) })) }
      this.setData({ workout: displayWorkout, summary: journal.summary(workout), next, groupProgress: flow.groups(workout),
        recoveryText: workout.recovery ? adjustments.basis(workout).recovery : '',
        reasonIndex: Math.max(0, this.data.reasonOptions.indexOf(workout.feedback && workout.feedback.reason)),
        adjustmentEvents: (workout.adjustmentHistory || []).map((event, index) => ({ key: 'event_' + index, label: { apply: '选择较轻安排', keep: '保留原安排', undo: '撤销选择', invalidate: '原选择失效', consume: '已用于训练' }[event.type] || '调整记录',
          at: new Date(event.at).toLocaleString(), reason: event.reason || '', targetTitle: event.targetTitle || '', usedBy: event.usedBy || '',
          basisText: event.basis ? event.basis.scope + ' · ' + event.basis.difficulty + '；恢复：' + event.basis.recovery + (event.basis.reason ? '；原因：' + event.basis.reason : '') : '旧记录未保存依据快照',
          changesText: (event.changes || []).map(change => change.name + '：' + change.before + ' → ' + change.after + ' 组').join('；') })),
        nextName: nextExercise ? nextExercise.name : '', nextNumber: nextExercise ? nextExercise.rows.findIndex(row => row.id === next.rowId) + 1 : 0,
        feedbackTargets: targets, feedbackTargetIndex: workout.feedback ? Math.max(0, targets.findIndex(target => target.id === workout.feedback.target)) : this.data.feedbackTargetIndex,
        saveText: workout.pending ? '已保存在本机 · 尚未完成云端备份' : '已备份到云端' })
      if (this.data.weightEntry) this.refreshWeightTools(workout)
    } catch (error) { this.fail(error) }
  },
  onPrepared(event) { this.setData({ prepared: event.detail.value.includes('ready') }) },
  onAppendSet(event) { try { this.guard(); journal.appendSet(this._id, event.currentTarget.dataset.entry); this.refresh(); this.setData({ errorText: '' }); sync.syncNow() } catch (error) { this.fail(error) } },
  onStart() {
    try {
      this.guard()
      if (!this.data.prepared) throw Error('请先确认热身与当前训练状态。')
      if (!this._spec) throw Error('课表不可用，请返回重新选择。')
      if (!plans.isCurrent(this._spec)) throw Error('课表已变化，请返回重新打开并确认当前安排。')
      const previous = this.data.previous ? journal.session(this.data.previous.id) : null
      if (journal.proposal(previous)?.kind === 'stop') throw Error('你记录了不适，请先确认是否适合继续，暂不直接开启本次课表。')
      if (previous && previous.adjustment && previous.adjustment.choice === 'apply' && adjustments.state(this._spec, previous).kind === 'stale') throw Error('建议依据已变化，请重新应用、保留原安排或撤销旧选择。')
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
      if (set.skipped) { this.skipRow(entry, row, false); return }
      if (this.data.resting && !setTypes.done(set)) throw Error('请完成或跳过当前休息后再记录下一组。')
      journal.editRow(this._id, entry, row, 'done', !setTypes.done(set))
      this.refresh(); this.setData({ errorText: '' })
      if (item.status === 'active') this.restoreRest()
      sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onRest(event) {
    if (journal.owner() !== this._owner) return
    this.setData({ resting: event.detail.running, restRemaining: event.detail.remaining })
    const signature = JSON.stringify([this._restId, event.detail.running, event.detail.deadline, event.detail.totalSeconds])
    if (!this._id || !this._restId || this._restSavedSignature === signature) return
    try {
      const before = journal.session(this._id), saved = journal.setRest(this._id, this._restId, event.detail)
      this._restSavedSignature = signature
      if (saved.updatedAt !== before.updatedAt) { this.setData({ saveText: '已保存在本机 · 尚未完成云端备份' }); sync.syncNow() }
    } catch (error) {
      this._restSavedSignature = null; this.fail(error)
      if (!this._restRecovering) { this._restRecovering = true; try { this.restoreRest() } finally { this._restRecovering = false } }
    }
  },
  onRestFinish() { wx.showToast({ title: '休息结束', icon: 'none' }) },
  onFinish() {
    try {
      this.guard()
      if (Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再结束训练。')
      const item = journal.session(this._id), stats = journal.summary(item)
      if (!stats.done) throw Error('至少记录一组后再结束，或选择放弃本次训练。')
      wx.showModal({ title: stats.done < stats.total ? '结束这次训练？' : '保存训练小结？', content: '实际完成 ' + stats.done + ' / ' + stats.total + ' 组，已跳过 ' + stats.skipped + ' 组。跳过和待记录不会计为完成。', confirmText: '结束并保存', success: result => {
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
  onTarget(event) {
    try {
      this.guard(); const index = Number(event.detail.value)
      if (!this.data.feedbackTargets[index]) throw Error('反馈范围已变化，请重新选择。')
      this.setData({ feedbackTargetIndex: index })
      const f = this.data.workout.feedback
      if (f && f.value !== 'skipped') { journal.feedback(this._id, f.value, this.data.feedbackTargets[index].id, f.reason || ''); this.refresh(); sync.syncNow() }
    } catch (error) { this.fail(error) }
  },
  onFeedback(event) {
    try { this.guard(); const value = event.currentTarget.dataset.value, reason = ['easy', 'hard'].includes(value) && this.data.workout.feedback ? this.data.workout.feedback.reason || '' : ''
      journal.feedback(this._id, value, this.data.feedbackTargets[this.data.feedbackTargetIndex].id, reason); this.refresh(); sync.syncNow() } catch (error) { this.fail(error) }
  },
  onFeedbackReason(event) {
    try {
      this.guard(); const index = Number(event.detail.value), f = this.data.workout.feedback
      if (!f || !['easy', 'hard'].includes(f.value) || !this.data.reasonOptions[index]) return
      journal.feedback(this._id, f.value, f.target, index === 0 ? '' : this.data.reasonOptions[index]); this.refresh(); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onRecovery(event) {
    try {
      this.guard(); const previous = journal.recovery(this.data.previous.id, event.currentTarget.dataset.value)
      this.refreshPreparation(previous); this.setData({ errorText: '' }); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onDecision(event) {
    try { this.guard(); const choice = event.currentTarget.dataset.value; if (choice !== 'undo' && !plans.isCurrent(this._spec)) throw Error('课表已变化，请读取最新安排。')
      const previous = journal.decision(this.data.previous.id, choice, this._spec); this.refreshPreparation(previous); this.setData({ errorText: '' }); sync.syncNow() } catch (error) { this.fail(error) }
  },
  onAdjustmentHistory() { this.setData({ showAdjustmentHistory: !this.data.showAdjustmentHistory }) },
  onEditRecovery() { this.setData({ editingRecovery: !this.data.editingRecovery }) },
  onCorrectRecovery(event) {
    try { this.guard(); journal.recovery(this._id, event.currentTarget.dataset.value); this.refresh(); this.setData({ editingRecovery: false, errorText: '' }); sync.syncNow() } catch (error) { this.fail(error) }
  },
  onAdjustmentSource(event) { try { this.guard(); wx.navigateTo({ url: '/pages/workout/workout?id=' + encodeURIComponent(event.currentTarget.dataset.id) }) } catch (error) { this.fail(error) } },
  onTeaching(event) { const id = event.currentTarget.dataset.id; this.setData({ expanded: this.data.expanded === id ? '' : id }) },
  onDetails() { this.setData({ detailed: !this.data.detailed }) },
  onSessionOptions() { this.setData({ showSessionOptions: !this.data.showSessionOptions }) },
  onExerciseInfo(event) { const entry = event.currentTarget.dataset.entry; this.setData({ infoEntry: this.data.infoEntry === entry ? '' : entry }) },
  onGroupProgress(event) { const id = event.currentTarget.dataset.id; this.setData({ showGroupId: this.data.showGroupId === id ? '' : id }) },
  weightContext() {
    this.guard()
    const item = journal.session(this._id)
    if (!item || item.status !== 'active' && !this.data.editingHistory) throw Error('请先进入训练或开启历史纠错。')
    const ex = item.exercises.find(entry => entry.id === this.data.weightEntry), row = ex && ex.rows.find(set => set.id === this.data.weightTools?.rowId)
    if (!row) throw Error('快捷录入的目标组已变化，请重新打开。')
    return { item, ex: { ...ex, kind: setTypes.kind(ex, row) }, row }
  },
  refreshWeightTools(item) {
    const ex = item.exercises.find(entry => entry.id === this.data.weightEntry)
    if (!ex) { this.setData({ weightEntry: '', weightTools: null }); return }
    const rows = ex.rows.map((row, index) => ({ id: row.id, name: '第 ' + (index + 1) + ' 组 · ' + setTypes.label(setTypes.kind(ex, row)) + (row.done ? ' · 已完成' : ' · 未完成') }))
    let index = ex.rows.findIndex(row => row.id === this.data.weightTools?.rowId)
    if (index < 0) { index = ex.rows.findIndex(row => !row.done); if (index < 0) index = 0 }
    const row = ex.rows[index], kind = setTypes.kind(ex, row), scope = { ...ex, kind }, preferences = weightInput.preferences(scope), last = weightInput.reference(journal.finished(), scope, item.id)
    const history = last ? last.rows.filter(row => Number.isFinite(row.weight) && row.weight >= 0 && row.weight <= 2000).slice(0, 5) : []
    this.setData({ weightTools: { entryId: ex.id, rowId: row.id, rowIndex: index, rows, weight: row.weight,
      kind, step: preferences.step, common: preferences.common, isCommon: preferences.common.includes(row.weight), direction: weightInput.directionText(ex),
      canMinus: row.weight !== null && row.weight >= preferences.step, canPlus: row.weight !== null && row.weight + preferences.step <= 2000,
      history, historyTitle: last ? last.title + ' · ' + new Date(last.at).toLocaleDateString() : '', historySessionId: last ? last.sessionId : '',
      stepIndex: weightInput.steps.includes(preferences.step) ? weightInput.steps.indexOf(preferences.step) : weightInput.steps.length } })
  },
  onWeightTools(event) {
    try {
      this.guard()
      const entry = event.currentTarget.dataset.entry
      if (this.data.weightEntry === entry) { this.setData({ weightEntry: '', weightTools: null, customStep: false }); return }
      const item = journal.session(this._id)
      if (!item || item.status !== 'active' && !this.data.editingHistory) throw Error('请先开启历史纠错，再使用快捷录入。')
      const ex = item.exercises.find(ex => ex.id === entry)
      if (!ex) throw Error('动作不存在，请重新打开。')
      this.setData({ weightEntry: entry, weightTools: null, customStep: false, weightStepDraft: '', errorText: '' }); this.refreshWeightTools(item)
    } catch (error) { this.fail(error) }
  },
  onWeightRow(event) {
    try {
      const { item, ex } = this.weightContext(), index = Number(event.detail.value)
      if (!ex.rows[index]) throw Error('请选择有效的目标组。')
      this.setData({ 'weightTools.rowId': ex.rows[index].id }); this.refreshWeightTools(item)
    } catch (error) { this.fail(error) }
  },
  writeWeight(value) {
    const { item, ex, row } = this.weightContext()
    if (ex.kind !== this.data.weightTools.kind) { this.refreshWeightTools(item); throw Error('本组类型已变化，请核对后再填入重量。') }
    journal.editRow(this._id, ex.id, row.id, 'weight', weightInput.amount(value))
    delete (this._invalidFields || {})[JSON.stringify({ entry: ex.id, row: row.id, field: 'weight' })]
    this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
  },
  onWeightStep(event) {
    try {
      const { item, ex, row } = this.weightContext(), prefs = weightInput.preferences(ex)
      if (row.weight !== this.data.weightTools.weight || prefs.step !== this.data.weightTools.step || ex.kind !== this.data.weightTools.kind) { this.refreshWeightTools(item); throw Error('这组重量、类型或步进已变化，请核对后再操作。') }
      this.writeWeight(weightInput.stepped(row.weight, prefs.step, Number(event.currentTarget.dataset.direction)))
    } catch (error) { this.fail(error) }
  },
  onWeightCommon(event) {
    try {
      const { ex } = this.weightContext(), value = Number(event.currentTarget.dataset.weight)
      if (!weightInput.preferences(ex).common.includes(value)) throw Error('常用重量已变化，请重新选择。')
      this.writeWeight(value)
    } catch (error) { this.fail(error) }
  },
  onWeightHistory(event) {
    try {
      const { item, ex } = this.weightContext(), last = weightInput.reference(journal.finished(), ex, item.id)
      const row = last && last.rows.find(row => row.id === event.currentTarget.dataset.row)
      const shown = this.data.weightTools.history.find(row => row.id === event.currentTarget.dataset.row)
      if (!row || !shown || last.sessionId !== this.data.weightTools.historySessionId || row.weight !== shown.weight) { this.refreshWeightTools(item); throw Error('历史参考已变化，请核对后重新选择。') }
      this.writeWeight(row.weight)
    } catch (error) { this.fail(error) }
  },
  onWeightRemember() {
    try {
      const { item, ex, row } = this.weightContext(), value = weightInput.amount(row.weight), prefs = weightInput.preferences(ex)
      prefs.common = prefs.common.includes(value) ? prefs.common.filter(weight => weight !== value) : [...prefs.common, value]
      weightInput.savePreferences(ex, prefs); this.refreshWeightTools(item); this.setData({ errorText: '' })
    } catch (error) { this.fail(error) }
  },
  onWeightStepChoice(event) {
    try {
      const { item, ex } = this.weightContext(), index = Number(event.detail.value)
      if (index === weightInput.steps.length) { this.setData({ customStep: true, weightStepDraft: String(this.data.weightTools.step) }); return }
      if (weightInput.steps[index] === undefined) throw Error('请选择有效步进。')
      weightInput.savePreferences(ex, { ...weightInput.preferences(ex), step: weightInput.steps[index] }); this.refreshWeightTools(item); this.setData({ customStep: false, errorText: '' })
    } catch (error) { this.fail(error) }
  },
  onWeightStepDraft(event) { this.setData({ weightStepDraft: event.detail.value }) },
  onWeightStepSave() {
    try {
      const { item, ex } = this.weightContext()
      weightInput.savePreferences(ex, { ...weightInput.preferences(ex), step: this.data.weightStepDraft }); this.refreshWeightTools(item); this.setData({ customStep: false, errorText: '' })
    } catch (error) { this.fail(error) }
  },
  onSetMenu(event) {
    try {
      this.guard()
      if (this.data.workout.status !== 'active' && !this.data.editingHistory) return
      const { entry, row } = event.currentTarget.dataset, ex = this.data.workout.exercises.find(ex => ex.id === entry), index = ex.rows.findIndex(set => set.id === row)
      const choices = this.data.mode === 'B' ? index > 0 ? ['复制上一组的重量、次数与时长', '清空这一组并取消完成'] : ['清空这一组并取消完成'] : []
      const typeIndex = this.data.mode === 'B' ? choices.length : -1; if (typeIndex >= 0) choices.push('更改本组类型（仅本次）')
      const skipIndex = choices.length; choices.push(ex.rows[index].skipped ? '恢复为待记录（不标完成）' : '跳过这一组（保留填写值）')
      wx.showActionSheet({ itemList: choices, success: result => {
        try {
          this.guard()
          const current = journal.session(this._id)
          if (!current || current.status !== 'active' && !this.data.editingHistory) throw Error('训练状态已变化，请开启历史纠错后再修改。')
          if (!Number.isInteger(result.tapIndex) || !choices[result.tapIndex]) return
          if (result.tapIndex === typeIndex) { this.chooseSetKind(entry, row); return }
          if (result.tapIndex === skipIndex) { this.skipRow(entry, row, ex.rows[index].skipped !== true); return }
          const clear = index === 0 || result.tapIndex === 1
          journal.copyPreviousRow(this._id, entry, row, clear)
          for (const field of ['weight', 'reps', 'seconds', 'rir']) delete (this._invalidFields || {})[JSON.stringify({ entry, row, field })]
          if (current.status === 'active') this.restoreRest()
          this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
        } catch (error) { this.fail(error) }
      } })
    } catch (error) { this.fail(error) }
  },
  skipRow(entry, row, skipped) {
    this.guard()
    const current = journal.session(this._id)
    if (!current || current.status !== 'active' && !this.data.editingHistory) throw Error('请先开启历史纠错。')
    journal.setSkipped(this._id, entry, row, skipped); this.refresh(); this.setData({ errorText: '' })
    for (const field of ['weight', 'reps', 'seconds', 'rir']) delete (this._invalidFields || {})[JSON.stringify({ entry, row, field })]
    if (current.status === 'active') this.restoreRest()
    sync.syncNow()
  },
  chooseSetKind(entry, row) {
    wx.showActionSheet({ itemList: setTypes.labels.map(label => '设为' + label), success: result => {
      try { this.setRowKind(entry, row, setTypes.values[result.tapIndex]) } catch (error) { this.fail(error) }
    } })
  },
  setRowKind(entry, row, kind) {
    this.guard()
    const current = journal.session(this._id)
    if (!current || current.status !== 'active' && !this.data.editingHistory) throw Error('请开启历史纠错后再修改组类型。')
    journal.editRow(this._id, entry, row, 'kind', kind)
    this.setData({ weightEntry: '', weightTools: null }); this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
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
