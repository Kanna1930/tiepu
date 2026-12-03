const journal = require('../../../utils/training-store')
const plans = require('../../../utils/training-plan')
const sync = require('../../../utils/training-sync')
const mode = require('../../../utils/experience-mode')
const insights = require('../../../utils/training-insights')
const units = require('../../../utils/training-units')
const rest = require('../../../utils/training-rest')
const adjustments = require('../../../utils/training-adjustments')
const weightInput = require('../../../utils/training-weight')
const setTypes = require('../../../utils/training-sets')
const flow = require('../../../utils/training-flow')
const readiness = require('../../../utils/training-readiness')
const weightLimits = require('../../../utils/exercise-weight-limits')
const analytics = require('../../../utils/training-analytics')
const taxonomy = require('../../../skills/lzheng-fitness/rules/exercise-taxonomy')
const media = require('../../../utils/plan-media')
const storage = require('../../../utils/storage')
function keepAwakePrefKey(owner) { return 'KEEP_AWAKE_PREF_' + (owner || 'guest') }
function gymModePrefKey(owner) { return 'GYM_MODE_PREF_' + (owner || 'guest') }
const EQUIPMENT_LABELS = { machine: '固定器械', pin_loaded_machine: '插销器械', plate_loaded_machine: '挂片器械', assisted_machine: '助力器械', barbell: '杠铃', dumbbell: '哑铃', cable: '绳索', bodyweight: '徒手', resistance_band: '弹力带', stability_ball: '瑞士球' }
function findSwapCandidates(exerciseId, limit = 6) {
  const all = taxonomy.EXERCISES || []
  const current = taxonomy.getExerciseById(exerciseId)
  if (!current) return all.filter(item => item.id !== exerciseId).slice(0, limit)
  const targetSet = new Set(current.targetMuscles || [])
  return all
    .filter(item => item.id !== exerciseId)
    .map(item => {
      const overlap = (item.targetMuscles || []).filter(m => targetSet.has(m)).length
      const samePattern = item.movementPattern && item.movementPattern === current.movementPattern ? 3 : 0
      return { item, score: samePattern + overlap * 2 }
    })
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(entry => entry.item)
}
function computeLiveVolume(workout) {
  if (!workout || !Array.isArray(workout.exercises)) return 0
  let total = 0
  for (const ex of workout.exercises) {
    if (ex.weightMeaning === 'assistance') continue
    const stats = insights.loadStats(ex)
    if (stats && Number.isFinite(stats.volume) && stats.volume > 0) total += stats.volume
  }
  return Math.round(total)
}
function detectFocusPr(workout, entryId, rowId, finishedSessions) {
  if (!workout || !entryId || !rowId) return null
  const ex = (workout.exercises || []).find(item => item.id === entryId)
  const row = ex && (ex.rows || []).find(item => item.id === rowId)
  if (!ex || !row || !setTypes.done(row) || setTypes.kind(ex, row) !== 'work') return null
  if (ex.weightMeaning === 'assistance' || !Number.isFinite(row.weight) || row.weight <= 0) return null
  const targetScope = analytics.scope(ex)
  let pastMaxWeight = 0
  let pastMaxE1rm = 0
  for (const s of (finishedSessions || [])) {
    if (!s || s.id === workout.id || s.status !== 'finished') continue
    for (const item of (s.exercises || [])) {
      if (analytics.scope(item) !== targetScope) continue
      for (const r of setTypes.workRows(item)) {
        if (Number.isFinite(r.weight) && r.weight > pastMaxWeight) pastMaxWeight = r.weight
        const est = analytics.estimateE1rm(r.weight, r.reps)
        if (est !== null && est > pastMaxE1rm) pastMaxE1rm = est
      }
    }
  }
  if (pastMaxWeight > 0 && row.weight > pastMaxWeight) {
    return { entryId: ex.id, kind: 'weight', name: ex.name, value: row.weight, prev: pastMaxWeight,
      label: '新重量 PR！' + ex.name + ' ' + row.weight + ' kg（原 ' + pastMaxWeight + ' kg）' }
  }
  const currentE1rm = analytics.estimateE1rm(row.weight, row.reps)
  const roundedCur = currentE1rm !== null ? Math.round(currentE1rm * 10) / 10 : null
  const roundedPrev = pastMaxE1rm > 0 ? Math.round(pastMaxE1rm * 10) / 10 : 0
  if (roundedCur !== null && roundedPrev > 0 && roundedCur > roundedPrev) {
    return { entryId: ex.id, kind: 'e1rm', name: ex.name, value: roundedCur, prev: roundedPrev,
      label: '新预估 1RM！' + ex.name + ' ' + roundedCur + ' kg（原 ' + roundedPrev + ' kg）' }
  }
  return null
}
function resolveWeightRange(limit, choices, row, historyWeights, overrideMax) {
  const ceiling = Number(limit && limit.max) || 140
  const rowW = Math.min(ceiling, Number.isFinite(row && row.weight) ? row.weight : 0)
  if (Number.isFinite(overrideMax) && overrideMax > 0) return Math.min(ceiling, Math.max(overrideMax, rowW))
  const validHistory = (historyWeights || []).filter(w => Number.isFinite(w) && w <= ceiling)
  const maxKnown = Math.max(limit.defaultMax, rowW, ...validHistory)
  const tier = (choices || []).find(v => v >= maxKnown)
  return Math.min(ceiling, tier || ceiling)
}
function snapCapsuleValue(kind, ratio, focusState) {
  const r = Math.max(0, Math.min(1, Number(ratio) || 0))
  if (kind === 'weight') {
    const step = Number(focusState.step) > 0 ? Number(focusState.step) : 2.5
    const maxW = Number(focusState.sliderMaxWeight) || 60
    const ceiling = Number(focusState.maxWeightCeiling) || 2000
    const snapped = Math.round((r * maxW) / step) * step
    return Math.max(0, Math.min(ceiling, 2000, Math.round(snapped * 100) / 100))
  }
  if (kind === 'seconds') {
    const maxS = Number(focusState.sliderMaxSeconds) || 45
    const ceilingS = Number(focusState.maxSecondsCeiling) || 180
    const snapped = Math.round((r * maxS) / 5) * 5
    return Math.max(0, Math.min(ceilingS, 86400, snapped))
  }
  const maxR = Number(focusState.sliderMaxReps) || 15
  const ceilingR = Number(focusState.maxRepsCeiling) || 30
  return Math.max(0, Math.min(ceilingR, 1000, Math.round(r * maxR)))
}
function pickNextExercise(exercises, currentIndex) {
  if (!exercises || exercises.length <= 1) return null
  for (let offset = 1; offset < exercises.length; offset += 1) {
    const candidate = exercises[(currentIndex + offset) % exercises.length]
    const unfinished = candidate.rows.some(r => !r.done && !r.skipped)
    if (unfinished) {
      return {
        id: candidate.id,
        name: candidate.name,
        doneCount: candidate.rows.filter(r => r.done).length,
        totalCount: candidate.rows.length
      }
    }
  }
  return null
}
const WEIGHT_MEANING_LABELS = {
  per_dumbbell: '每只哑铃 kg',
  assistance: '助力 kg（越大越省力）',
  bodyweight_added: '额外负重 kg'
}
function sliderPercent(value, max) {
  return value > 0 ? Math.min(100, Math.round((value / max) * 1000) / 10) : 0
}
function resolveFocusTarget(displayWorkout, next, focusEntryId, focusRowId) {
  const exercises = displayWorkout.exercises
  let ex = exercises.find(item => item.id === focusEntryId)
  let row = ex && ex.rows.find(item => item.id === focusRowId)
  if (ex && row) return { ex, row }
  ex = (next && exercises.find(item => item.id === next.entryId)) || exercises[exercises.length - 1]
  row = (next && ex && ex.rows.find(item => item.id === next.rowId))
    || (ex && ex.rows.find(item => !item.done && !item.skipped))
    || (ex && ex.rows[ex.rows.length - 1])
  return ex && row ? { ex, row } : null
}
function resolveFocusWeightMeta(ex, kind, workoutId, row, weightRanges) {
  let prefs = { step: 2.5, common: [] }
  try { prefs = weightInput.preferences({ ...ex, kind }) } catch (_) {}
  let ref = null
  try { ref = weightInput.reference(journal.finished(), { ...ex, kind }, workoutId) } catch (_) {}
  const historyWeights = ref
    ? [...new Set(ref.rows.map(r => r.weight).filter(w => Number.isFinite(w) && w >= 0 && w <= 2000))].slice(0, 3)
    : []
  const merged = [...new Set([...prefs.common, ...historyWeights])]
  const limit = weightLimits.limitFor(ex)
  const weightRangeChoices = weightLimits.rangeChoices(limit)
  const overrideMax = weightRanges && weightRanges[ex.id]
  const sliderMaxWeight = resolveWeightRange(limit, weightRangeChoices, row, merged, overrideMax)
  const anchor = Number.isFinite(row && row.weight) && row.weight > 0 ? row.weight : (historyWeights.length ? historyWeights[0] : null)
  const defaults = weightLimits.quickWeightsFor(sliderMaxWeight)
  let quickWeights
  if (!merged.length && anchor === null) {
    quickWeights = defaults
  } else {
    const step = Number(prefs.step) > 0 ? Number(prefs.step) : 2.5
    const pool = new Set(merged)
    if (anchor !== null) {
      for (const offset of [0, -step, step, step * 2]) {
        const val = Math.round((anchor + offset) * 100) / 100
        if (val > 0 && val <= limit.max) pool.add(val)
      }
    }
    for (const val of defaults) {
      if (pool.size >= 6) break
      if (val <= limit.max) pool.add(val)
    }
    quickWeights = [...pool].sort((a, b) => a - b).slice(0, 6)
  }
  return {
    step: prefs.step,
    sliderMaxWeight,
    maxWeightCeiling: limit.max,
    maxWeightSource: limit.source,
    weightRangeChoices,
    quickWeights,
    hasSavedWeights: merged.length > 0
  }
}
function buildCopyCompleteState(ex, row, setIndex) {
  const prev = setIndex > 0 ? ex.rows[setIndex - 1] : null
  const prevHasValues = Boolean(prev && (prev.weight !== null || prev.reps !== null || prev.seconds !== null))
  const isCurrentBlank = row.weight === null && row.reps === null && row.seconds === null
  const canCopyAndComplete = Boolean(setIndex > 0 && !row.done && !row.skipped && prevHasValues && isCurrentBlank)
  if (!canCopyAndComplete) return { canCopyAndComplete: false, copyCompleteLabel: '沿用上组并完成 ✓' }
  if (prev.weight !== null && prev.reps !== null) return { canCopyAndComplete: true, copyCompleteLabel: '按上组 ' + prev.weight + 'kg × ' + prev.reps + '次 完成 ✓' }
  if (prev.weight !== null) return { canCopyAndComplete: true, copyCompleteLabel: '按上组 ' + prev.weight + 'kg 完成 ✓' }
  if (prev.reps !== null) return { canCopyAndComplete: true, copyCompleteLabel: '按上组 ' + prev.reps + '次 完成 ✓' }
  if (prev.seconds !== null) return { canCopyAndComplete: true, copyCompleteLabel: '按上组 ' + prev.seconds + '秒 完成 ✓' }
  return { canCopyAndComplete: true, copyCompleteLabel: '沿用上组并完成 ✓' }
}
function buildFocusModeMetrics(ex, row, kind, sliderMaxWeight) {
  const targetStr = String(ex.targetReps || '')
  const isTimed = /秒/.test(targetStr)
  const targetMatch = targetStr.match(/\d+/)
  const defaultReps = targetMatch ? Math.min(30, Math.max(1, Number(targetMatch[0]))) : 10
  const defaultSeconds = isTimed && targetMatch ? Math.min(180, Math.max(5, Number(targetMatch[0]))) : 30
  const repsRange = weightLimits.repsRangeFor(ex.targetReps, row.reps)
  const secRange = weightLimits.secondsRangeFor(ex.targetReps, row.seconds)
  const isWarmup = kind === 'warmup'
  const isSimpleSet = isWarmup || kind === 'cooldown'
  const zeroOrEmptyWeight = row.weight === null || row.weight === 0
  return {
    isTimed, isWarmup, isSimpleSet, defaultReps, defaultSeconds,
    hideWeightByDefault: Boolean((isSimpleSet || (isTimed && ex.weightMeaning === 'bodyweight_added')) && zeroOrEmptyWeight),
    simpleDefaultLabel: isTimed ? defaultSeconds + ' 秒' : defaultReps + ' 次',
    simpleAutoComplete: Boolean(isSimpleSet && !row.done && !row.skipped && row.reps === null && row.seconds === null),
    weightPercent: sliderPercent(row.weight, sliderMaxWeight),
    sliderReps: row.reps === null ? 0 : row.reps,
    sliderMaxReps: repsRange.sliderMax,
    maxRepsCeiling: repsRange.ceiling,
    repsPercent: sliderPercent(row.reps, repsRange.sliderMax),
    sliderSeconds: row.seconds === null ? 0 : row.seconds,
    sliderMaxSeconds: secRange.sliderMax,
    maxSecondsCeiling: secRange.ceiling,
    secondsPercent: sliderPercent(row.seconds, secRange.sliderMax)
  }
}
function formatFocusPillLabel(r, idx) {
  if (r.skipped) return '跳过'
  if (!r.done) return '组' + (idx + 1)
  if (r.weight !== null && r.reps !== null) return r.weight + '×' + r.reps
  if (r.seconds !== null && r.reps === null) return r.seconds + 's'
  return '✓'
}
function buildFocusNavigation(displayWorkout, ex, row) {
  return {
    exerciseTabs: displayWorkout.exercises.map(item => ({
      id: item.id,
      name: item.name,
      active: item.id === ex.id,
      doneCount: item.rows.filter(r => r.done).length,
      totalCount: item.rows.length,
      allDone: item.rows.every(r => r.done || r.skipped)
    })),
    setPills: ex.rows.map((r, idx) => ({
      id: r.id,
      number: idx + 1,
      active: r.id === row.id,
      done: r.done,
      skipped: !!r.skipped,
      label: formatFocusPillLabel(r, idx)
    }))
  }
}
function buildFocusState(displayWorkout, next, focusEntryId, focusRowId, summary, weightRanges) {
  if (!displayWorkout || displayWorkout.status !== 'active' || !displayWorkout.exercises.length) return null
  const target = resolveFocusTarget(displayWorkout, next, focusEntryId, focusRowId)
  if (!target) return null
  const { ex, row } = target
  const exerciseIndex = displayWorkout.exercises.indexOf(ex)
  const setIndex = ex.rows.indexOf(row)
  const kind = setTypes.kind(ex, row)
  const weightMeta = resolveFocusWeightMeta(ex, kind, displayWorkout.id, row, weightRanges)
  const copyState = buildCopyCompleteState(ex, row, setIndex)
  const metrics = buildFocusModeMetrics(ex, row, kind, weightMeta.sliderMaxWeight)
  const nav = buildFocusNavigation(displayWorkout, ex, row)
  const allSettled = Boolean(summary && summary.total > 0 && summary.done + summary.skipped >= summary.total && summary.done > 0)
  return {
    entryId: ex.id, rowId: row.id, exerciseId: ex.exerciseId, exerciseName: ex.name, swappedFrom: ex.swappedFrom || '',
    exerciseIndex, exerciseCount: displayWorkout.exercises.length,
    group: ex.group || '', targetReps: ex.targetReps || '按计划',
    weightMeaning: ex.weightMeaning, repsLabel: ex.repsLabel,
    repsHint: ex.repsMeaning === 'per_side' ? '（每侧）' : '',
    weightMeaningLabel: WEIGHT_MEANING_LABELS[ex.weightMeaning] || '显示／总重量 kg',
    cue: ex.cue || '', mediaId: ex.mediaId || '',
    isBarbell: /杠铃|barbell/i.test(ex.name || '') || ex.equipment === 'barbell',
    setIndex, setTotal: ex.rows.length, setKindLabel: row.kindLabel,
    weight: row.weight, reps: row.reps, seconds: row.seconds, done: row.done, skipped: !!row.skipped,
    allSettled,
    sliderWeight: row.weight === null ? 0 : row.weight,
    ...weightMeta, ...metrics, ...copyState, ...nav,
    nextExercise: pickNextExercise(displayWorkout.exercises, exerciseIndex)
  }
}
Page({
  data: { workout: null, specTitle: '', mode: 'A', prepared: false, readinessAcknowledged: false, reconfirmRequired: false, summary: null, editingHistory: false,
    focusMode: true, gymMode: false, gymAdjustOpen: false, showFocusDemo: true, showWarmupAdjust: false, focusEntryId: '', focusRowId: '', focusState: null, percentDone: 0, liveVolume: 0, prBanner: null, draggingCapsule: '', forceShowWeight: false, weightRanges: {},
    reasonOptions: ['未补充原因', '动作或发力不熟悉', '重量或次数不合适', '整场节奏或休息不合适', '今天整体状态不同'], reasonIndex: 0,
    adjustmentState: null, adjustmentEvents: [], showAdjustmentHistory: false, showSuggestionBasis: false, showFeedbackDetail: false, specChanged: false, editingRecovery: false, recoveryText: '',
    previous: null, suggestion: null, feedbackOptions: [{ id: 'easy', text: '太轻松' }, { id: 'right', text: '刚刚好' }, { id: 'hard', text: '太累了' }, { id: 'discomfort', text: '有不适' }],
    recoveryOptions: [{ id: 'good', text: '恢复不错' }, { id: 'some', text: '有些疲劳' }, { id: 'poor', text: '影响今天训练' }, { id: 'discomfort', text: '有不适' }], feedbackTargets: [], feedbackTargetIndex: 0,
    weightEntry: '', weightTools: null, weightStepDraft: '', customStep: false, showWeightSettings: false, groupProgress: [], showGroupId: '',
    weightStepOptions: [...weightInput.steps.map(value => value + ' kg'), '自定义步进'],
    expanded: '', infoEntry: '', showSessionOptions: false, detailed: false, keepAwake: false, keepAwakePref: false, resting: false, restRemaining: 0, saveText: '记录保存在本机', errorText: '', next: null, adjustmentPreview: [], nextName: '', nextNumber: 0 },
  onLoad(options) {
    this._owner = journal.owner()
    const keepAwakePref = storage.safeGet(keepAwakePrefKey(this._owner), false) === true
    const gymMode = storage.safeGet(gymModePrefKey(this._owner), false) === true
    this.setData({ mode: mode.applyPage(this).mode, keepAwakePref, gymMode })
    try {
      if (options.id) {
        this._id = options.id; this.refresh()
        if (keepAwakePref && this.data.workout && this.data.workout.status === 'active') {
          this.setData({ keepAwake: true }); this.setScreenAwake(true)
        }
        return
      }
      this._spec = options.repeat ? plans.fromHistory(options.repeat) : options.warmup ? plans.fromWarmup(options.warmup) : options.routine ? plans.fromRoutine(options.routine) : plans.fromPlan(Number(options.week || 0), Number(options.session || 0))
      const prep = this.refreshPreparation()
      const active = journal.active()
      if (active) {
        this._id = active.id; this.refresh()
        if (keepAwakePref) { this.setData({ keepAwake: true }); this.setScreenAwake(true) }
        wx.showToast({ title: '先继续尚未结束的训练', icon: 'none' }); return
      }
      const needsPrep = !prep.acknowledged || (prep.past && !prep.past.recovery) || (prep.suggestion && prep.suggestion.kind === 'stop') || (prep.adjustmentState && (prep.adjustmentState.canDecide || prep.adjustmentState.kind === 'stale')) || prep.specChanged
      if (!needsPrep) this.onStart()
    } catch (error) { this.setData({ errorText: error.message }) }
  },
  onReady() { this._ready = true; this.restoreRest(); this.measureCapsuleTracks() },
  onShow() { this.setData({ mode: mode.applyPage(this).mode }); if (journal.owner() !== this._owner) this.fail(Error('账号已切换，请返回重新打开训练。')); else if (this._id) { this.refresh(); if (this._ready) this.restoreRest(); if (this.data.keepAwake) this.setScreenAwake(true) } else if (this._spec) this.refreshPreparation() },
  onHide() { this.stopPaddleRepeat(); this.setScreenAwake(false) },
  onUnload() { this.stopPaddleRepeat(); this.setScreenAwake(false) },
  setScreenAwake(value) { if (typeof wx.setKeepScreenOn === 'function') wx.setKeepScreenOn({ keepScreenOn: value === true, fail: () => { if (value) this.setData({ keepAwake: false, errorText: '暂时无法保持屏幕常亮，可继续记录训练。' }) } }) },
  onKeepAwakePref(event) {
    const val = event.detail.value === true
    storage.safeSet(keepAwakePrefKey(this._owner), val)
    this.setData({ keepAwakePref: val })
  },
  onKeepAwake(event) {
    try {
      this.guard()
      if (!this.data.workout || this.data.workout.status !== 'active') return
      const val = event.detail.value === true
      storage.safeSet(keepAwakePrefKey(this._owner), val)
      this.setData({ keepAwake: val, keepAwakePref: val })
      this.setScreenAwake(val)
    } catch (error) { this.fail(error) }
  },
  refreshPreparation(previous) {
    const past = previous || journal.finished()[0] || null
    const acknowledged = readiness.isAcknowledged()
    const suggestion = journal.proposal(past)
    const adjustmentState = adjustments.state(this._spec, past)
    const specChanged = !plans.isCurrent(this._spec)
    const prepared = this.data.reconfirmRequired ? this.data.prepared : (acknowledged ? true : this.data.prepared)
    this.setData({ specTitle: this._spec.title, previous: past, suggestion, adjustmentPreview: journal.adjustmentPreview(this._spec, past),
      adjustmentState, specChanged, readinessAcknowledged: acknowledged, prepared })
    return { past, suggestion, adjustmentState, specChanged, acknowledged }
  },
  onReloadSpec() {
    try { this.guard(); this._spec = plans.refreshSpec(this._spec); this.setData({ prepared: false, reconfirmRequired: true, errorText: '' }); this.refreshPreparation() } catch (error) { this.fail(error) }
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
      if (!saved) {
        const expired = Boolean(this._restId)
        this._restId = null; if (timer.data && timer.data.visible) timer.stop(); this.setData({ resting: false, restRemaining: 0 })
        if (expired) {
          try { if (wx.vibrateLong) wx.vibrateLong({ fail: () => {} }) } catch (_) {}
          if (wx.showToast) wx.showToast({ title: '休息已结束，可以开始下一组', icon: 'none' })
        }
        return
      }
      if (this._restId === saved.id && timer.data && timer.data.visible && timer.deadline === saved.deadline) return
      this._restRow = saved.rowId; this._restId = saved.id
      this._restSavedSignature = JSON.stringify([saved.id, true, saved.deadline, saved.totalSeconds])
      timer.restore(saved)
    } catch (error) { this.fail(error) }
  },
  guard() { if (journal.owner() !== this._owner) throw Error('账号已切换，请返回重新打开训练。') },
  fail(error) {
    this.stopPaddleRepeat()
    if (journal.owner() !== this._owner) {
      this.setScreenAwake(false); this.setData({ keepAwake: false, gymAdjustOpen: false })
      const timer = this.selectComponent && this.selectComponent('#rest-timer')
      if (timer) timer.stop()
      this.setData({ workout: null, previous: null, specTitle: '', suggestion: null, next: null, summary: null, resting: false, restRemaining: 0, adjustmentState: null, adjustmentEvents: [], adjustmentPreview: [], specChanged: true, weightEntry: '', weightTools: null, weightStepDraft: '', customStep: false, groupProgress: [], showWeightSettings: false, showSuggestionBasis: false, showFeedbackDetail: false, reconfirmRequired: false, focusEntryId: '', focusRowId: '', focusState: null, percentDone: 0, weightRanges: {} })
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
        rows: ex.rows.map((row, index) => {
          const prev = index > 0 ? ex.rows[index - 1] : null
          const prevHasData = Boolean(prev && (prev.weight !== null || prev.reps !== null || prev.seconds !== null))
          const differsFromPrev = Boolean(prevHasData && (row.weight !== prev.weight || row.reps !== prev.reps || row.seconds !== prev.seconds))
          const done = setTypes.done(row)
          const canCopyPrev = index > 0 && !done && row.skipped !== true && differsFromPrev
          let copyHint = '沿用上一组'
          if (canCopyPrev) {
            if (prev.weight !== null && prev.reps !== null) copyHint = '沿用上一组（' + prev.weight + 'kg × ' + prev.reps + '次）'
            else if (prev.weight !== null) copyHint = '沿用上一组（' + prev.weight + 'kg）'
            else if (prev.reps !== null) copyHint = '沿用上一组（' + prev.reps + '次）'
          }
          return { ...row, done, kindLabel: setTypes.label(setTypes.kind(ex, row)), canCopyPrev, copyHint }
        }) })) }
      const summary = journal.summary(workout)
      const focusState = buildFocusState(displayWorkout, next, this.data.focusEntryId, this.data.focusRowId, summary, this.data.weightRanges)
      const percentDone = summary.total ? Math.round((summary.done / summary.total) * 100) : 0
      const liveVolume = computeLiveVolume(workout)
      this.setData({ workout: displayWorkout, summary, next, groupProgress: flow.groups(workout),
        focusState, focusEntryId: focusState ? focusState.entryId : '', focusRowId: focusState ? focusState.rowId : '', percentDone, liveVolume,
        recoveryText: workout.recovery ? adjustments.basis(workout).recovery : '',
        reasonIndex: Math.max(0, this.data.reasonOptions.indexOf(workout.feedback && workout.feedback.reason)),
        adjustmentEvents: (workout.adjustmentHistory || []).map((event, index) => ({ key: 'event_' + index, label: { apply: '选择较轻安排', keep: '保留原安排', undo: '撤销选择', invalidate: '原选择失效', consume: '已用于训练' }[event.type] || '调整记录',
          at: new Date(event.at).toLocaleString(), reason: event.reason || '', targetTitle: event.targetTitle || '', usedBy: event.usedBy || '',
          basisText: event.basis ? event.basis.scope + ' · ' + event.basis.difficulty + '；恢复：' + event.basis.recovery + (event.basis.reason ? '；原因：' + event.basis.reason : '') : '旧记录未保存依据快照',
          changesText: (event.changes || []).map(change => change.name + '：' + change.before + ' → ' + change.after + ' 组').join('；') })),
        nextName: nextExercise ? nextExercise.name : '', nextNumber: nextExercise ? nextExercise.rows.findIndex(row => row.id === next.rowId) + 1 : 0,
        feedbackTargets: targets, feedbackTargetIndex: workout.feedback ? Math.max(0, targets.findIndex(target => target.id === workout.feedback.target)) : this.data.feedbackTargetIndex,
        saveText: workout.pending ? '已保存在本机 · 尚未完成云端备份' : '已备份到云端' }, () => this.measureCapsuleTracks())
      if (this.data.weightEntry) this.refreshWeightTools(workout)
    } catch (error) { this.fail(error) }
  },
  onPrepared(event) { this.setData({ prepared: event.detail.value.includes('ready') }) },
  onAppendSet(event) { try { this.guard(); journal.appendSet(this._id, event.currentTarget.dataset.entry); this.refresh(); this.setData({ errorText: '' }); sync.syncNow() } catch (error) { this.fail(error) } },
  onStart() {
    try {
      this.guard()
      if (this._id && this.data.workout && this.data.workout.status === 'active') return
      if (!this.data.prepared) throw Error('请先确认热身与当前训练状态。')
      if (!this._spec) throw Error('课表不可用，请返回重新选择。')
      if (!plans.isCurrent(this._spec)) throw Error('课表已变化，请返回重新打开并确认当前安排。')
      const previous = this.data.previous ? journal.session(this.data.previous.id) : null
      if (journal.proposal(previous)?.kind === 'stop') throw Error('你记录了不适，请先确认是否适合继续，暂不直接开启本次课表。')
      if (previous && previous.adjustment && previous.adjustment.choice === 'apply' && adjustments.state(this._spec, previous).kind === 'stale') throw Error('建议依据已变化，请重新应用、保留原安排或撤销旧选择。')
      const result = journal.start(journal.adjustedSpec(this._spec, previous))
      readiness.acknowledge()
      this._id = result.session.id; this.refresh(); this.setData({ readinessAcknowledged: true, reconfirmRequired: false, errorText: '' })
      if (this.data.keepAwakePref) { this.setData({ keepAwake: true }); this.setScreenAwake(true) }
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
  onCopyPrev(event) {
    try {
      this.guard()
      if (this.data.workout.status !== 'active' && !this.data.editingHistory) return
      const { entry, row } = event.currentTarget.dataset
      journal.copyPreviousRow(this._id, entry, row, false)
      for (const field of ['weight', 'reps', 'seconds', 'rir']) delete (this._invalidFields || {})[JSON.stringify({ entry, row, field })]
      this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onToggle(event) {
    try {
      this.guard()
      if (Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再记录完成。')
      const { entry, row } = event.currentTarget.dataset, item = journal.session(this._id)
      if (!item) throw Error('未找到这次训练，请返回重新打开。')
      const ex = item.exercises.find(ex => ex.id === entry), set = ex && ex.rows.find(set => set.id === row)
      if (!ex || !set) throw Error('这组记录已变动，请重新打开。')
      if (item.status !== 'active' && !this.data.editingHistory) return
      if (set.skipped) { this.skipRow(entry, row, false); return }
      journal.editRow(this._id, entry, row, 'done', !setTypes.done(set))
      this.refresh(); this.setData({ errorText: '' })
      if (item.status === 'active') this.restoreRest()
      sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onFocusModeToggle() { this.stopPaddleRepeat(); this.setData({ focusMode: !this.data.focusMode }, () => this.measureCapsuleTracks()) },
  onGymModeToggle() {
    this.stopPaddleRepeat()
    const next = !this.data.gymMode
    storage.safeSet(gymModePrefKey(this._owner), next)
    this.setData({ gymMode: next, gymAdjustOpen: false }, () => this.measureCapsuleTracks())
  },
  onToggleGymAdjust() {
    this.stopPaddleRepeat()
    this.setData({ gymAdjustOpen: !this.data.gymAdjustOpen }, () => this.measureCapsuleTracks())
  },
  onToggleFocusDemo() { this.setData({ showFocusDemo: !this.data.showFocusDemo }) },
  onToggleWarmupAdjust() { this.setData({ showWarmupAdjust: !this.data.showWarmupAdjust }, () => this.measureCapsuleTracks()) },
  onOpenPlateCalc() {
    const w = this.data.focusState && this.data.focusState.weight > 0 ? this.data.focusState.weight : ''
    wx.navigateTo({ url: '/pkg-training/pages/training-tools/training-tools' + (w ? '?weight=' + encodeURIComponent(String(w)) : '') })
  },
  onShowFocusWeight() { this.setData({ forceShowWeight: true, showWarmupAdjust: true }, () => this.measureCapsuleTracks()) },
  setWeightRange(entryId, maxWeight) {
    if (!entryId || !Number.isFinite(Number(maxWeight))) return
    this.setData({ ['weightRanges.' + entryId]: Number(maxWeight) })
    this.triggerHaptic()
    this.refresh()
  },
  onChooseWeightRange() {
    const fs = this.data.focusState
    if (!fs || typeof wx === 'undefined' || !wx.showActionSheet) return
    const choices = fs.weightRangeChoices || [40, 60]
    const labels = choices.map((val, idx) => idx === choices.length - 1 ? val + ' kg（' + fs.maxWeightSource + '）' : val + ' kg')
    wx.showActionSheet({
      itemList: labels,
      success: res => {
        const picked = choices[res.tapIndex]
        if (picked) this.setWeightRange(fs.entryId, picked)
      }
    })
  },
  onFocusExercise(event) {
    try {
      this.guard()
      this.stopPaddleRepeat()
      const workout = this.data.workout
      if (!workout) return
      const ex = workout.exercises.find(item => item.id === event.currentTarget.dataset.entry)
      if (!ex || !ex.rows.length) return
      const targetRow = ex.rows.find(r => !r.done && !r.skipped) || ex.rows[0]
      this.setData({ focusEntryId: ex.id, focusRowId: targetRow.id, forceShowWeight: false, showWarmupAdjust: false, gymAdjustOpen: false }); this.refresh()
    } catch (error) { this.fail(error) }
  },
  onFocusRow(event) {
    try {
      this.guard()
      this.stopPaddleRepeat()
      const rowId = event.currentTarget.dataset.row
      if (rowId) { this.setData({ focusRowId: rowId, forceShowWeight: false, showWarmupAdjust: false, gymAdjustOpen: false }); this.refresh() }
    } catch (error) { this.fail(error) }
  },
  stepFocusField(kind, dir, syncNow = true) {
    try {
      this.guard()
      const fs = this.data.focusState
      if (!fs || ![1, -1].includes(dir)) return
      const { entryId, rowId } = fs
      let nextVal
      if (kind === 'weight') {
        const ceiling = Number(fs.maxWeightCeiling) || 2000
        nextVal = fs.weight === null ? (dir > 0 ? Math.min(ceiling, fs.step) : 0) : Math.max(0, Math.min(ceiling, 2000, Math.round((fs.weight + dir * fs.step) * 100) / 100))
      } else if (kind === 'seconds') {
        const ceiling = Number(fs.maxSecondsCeiling) || 180
        nextVal = fs.seconds === null ? (dir > 0 ? Math.min(ceiling, fs.defaultSeconds) : 0) : Math.max(0, Math.min(ceiling, 86400, fs.seconds + dir * 5))
      } else if (kind === 'reps') {
        const ceiling = Number(fs.maxRepsCeiling) || 30
        nextVal = fs.reps === null ? (dir > 0 ? Math.min(ceiling, fs.defaultReps) : 0) : Math.max(0, Math.min(ceiling, 1000, fs.reps + dir))
      } else {
        return
      }
      journal.editRow(this._id, entryId, rowId, kind, nextVal)
      delete (this._invalidFields || {})[JSON.stringify({ entry: entryId, row: rowId, field: kind })]
      this.triggerHaptic()
      this.refresh()
      this.setData({ errorText: '' })
      if (syncNow) sync.syncNow()
      else this._paddleDirty = true
    } catch (error) {
      this.stopPaddleRepeat()
      this.fail(error)
    }
  },
  stopPaddleRepeat() {
    if (this._paddleTimer) {
      clearInterval(this._paddleTimer)
      this._paddleTimer = null
    }
    if (this._paddleDirty) {
      this._paddleDirty = false
      sync.syncNow()
    }
  },
  onPaddleLongPress(event) {
    this.stopPaddleRepeat()
    const { kind, direction } = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const dir = Number(direction)
    if (!['weight', 'reps', 'seconds'].includes(kind) || ![1, -1].includes(dir) || !this.data.focusState) return
    this._suppressNextTap = true
    this._paddleTicks = 0
    this.stepFocusField(kind, dir, false)
    this._paddleTimer = setInterval(() => {
      this._paddleTicks = (this._paddleTicks || 0) + 1
      if (!this.data.focusState || this._paddleTicks > 40) { this.stopPaddleRepeat(); return }
      this.stepFocusField(kind, dir, false)
    }, 140)
  },
  onPaddleTouchEnd() {
    this.stopPaddleRepeat()
    if (this._suppressNextTap) {
      setTimeout(() => { this._suppressNextTap = false }, 60)
    }
  },
  onFocusWeightStep(event) {
    if (this._suppressNextTap) { this._suppressNextTap = false; return }
    this.stepFocusField('weight', Number(event.currentTarget.dataset.direction), true)
  },
  onFocusWeightSliding(event) {
    if (!this.data.focusState) return
    const val = Math.round(Number(event.detail.value) * 100) / 100
    if (Number.isFinite(val)) this.setData({ 'focusState.weight': val, 'focusState.sliderWeight': val })
  },
  onFocusWeightSlider(event) {
    try {
      this.guard()
      if (!this.data.focusState) return
      const { entryId, rowId } = this.data.focusState
      const val = Math.max(0, Math.min(2000, Math.round(Number(event.detail.value) * 100) / 100))
      journal.editRow(this._id, entryId, rowId, 'weight', val)
      delete (this._invalidFields || {})[JSON.stringify({ entry: entryId, row: rowId, field: 'weight' })]
      this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onFocusQuickWeight(event) {
    try {
      this.guard()
      if (!this.data.focusState) return
      const { entryId, rowId } = this.data.focusState
      const val = Number(event.currentTarget.dataset.weight)
      journal.editRow(this._id, entryId, rowId, 'weight', val)
      delete (this._invalidFields || {})[JSON.stringify({ entry: entryId, row: rowId, field: 'weight' })]
      this.triggerHaptic()
      this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onFocusRepsStep(event) {
    if (this._suppressNextTap) { this._suppressNextTap = false; return }
    this.stepFocusField('reps', Number(event.currentTarget.dataset.direction), true)
  },
  onFocusSecondsStep(event) {
    if (this._suppressNextTap) { this._suppressNextTap = false; return }
    this.stepFocusField('seconds', Number(event.currentTarget.dataset.direction), true)
  },
  onFocusRepsSliding(event) {
    if (!this.data.focusState) return
    const val = Math.round(Number(event.detail.value))
    if (Number.isFinite(val)) this.setData({ 'focusState.reps': val, 'focusState.sliderReps': val })
  },
  onFocusRepsSlider(event) {
    try {
      this.guard()
      if (!this.data.focusState) return
      const { entryId, rowId } = this.data.focusState
      const val = Math.max(0, Math.min(1000, Math.round(Number(event.detail.value))))
      journal.editRow(this._id, entryId, rowId, 'reps', val)
      delete (this._invalidFields || {})[JSON.stringify({ entry: entryId, row: rowId, field: 'reps' })]
      this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onSkipRest() {
    const timer = this.selectComponent && this.selectComponent('#rest-timer')
    if (timer) timer.stop()
  },
  triggerHaptic() {
    const now = Date.now()
    if (now - (this._lastHapticAt || 0) < 35) return
    this._lastHapticAt = now
    try { if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'light', fail() {} }) } catch (_) {}
  },
  measureCapsuleTracks() {
    if (typeof wx === 'undefined' || typeof wx.createSelectorQuery !== 'function') return
    this._capsuleRects = this._capsuleRects || {}
    const kinds = ['weight', 'reps', 'seconds']
    const query = wx.createSelectorQuery()
    for (const kind of kinds) query.select('#focus-' + kind + '-track').boundingClientRect()
    query.exec(res => {
      if (!Array.isArray(res)) return
      kinds.forEach((kind, idx) => {
        const rect = res[idx]
        if (rect && rect.width > 0) {
          this._capsuleRects[kind] = rect
          const pendingX = this._pendingTouch && this._pendingTouch[kind]
          if (Number.isFinite(pendingX)) {
            delete this._pendingTouch[kind]
            const ratio = (pendingX - rect.left) / rect.width
            this._capsuleLastRatio = this._capsuleLastRatio || {}
            this._capsuleLastRatio[kind] = ratio
            this.applyCapsuleRatio(kind, ratio, false)
          }
        }
      })
    })
  },
  applyCapsuleRatio(kind, ratio, commit) {
    try {
      const focusState = this.data.focusState
      if (!focusState || !['weight', 'reps', 'seconds'].includes(kind)) return
      const val = snapCapsuleValue(kind, ratio, focusState)
      this._capsuleLastVal = this._capsuleLastVal || {}
      const prevVal = this._capsuleLastVal[kind]
      if (!commit && prevVal === val) return
      if (!commit && prevVal !== val) this.triggerHaptic()
      this._capsuleLastVal[kind] = val
      if (kind === 'weight') {
        const pct = val > 0 ? Math.min(100, Math.round((val / focusState.sliderMaxWeight) * 1000) / 10) : 0
        this.setData({ 'focusState.weight': val, 'focusState.sliderWeight': val, 'focusState.weightPercent': pct })
      } else if (kind === 'seconds') {
        const pct = val > 0 ? Math.min(100, Math.round((val / focusState.sliderMaxSeconds) * 1000) / 10) : 0
        this.setData({ 'focusState.seconds': val, 'focusState.sliderSeconds': val, 'focusState.secondsPercent': pct })
      } else {
        const pct = val > 0 ? Math.min(100, Math.round((val / focusState.sliderMaxReps) * 1000) / 10) : 0
        this.setData({ 'focusState.reps': val, 'focusState.sliderReps': val, 'focusState.repsPercent': pct })
      }
      if (commit) {
        this.guard()
        const { entryId, rowId } = focusState
        journal.editRow(this._id, entryId, rowId, kind, val)
        delete (this._invalidFields || {})[JSON.stringify({ entry: entryId, row: rowId, field: kind })]
        this.refresh(); this.setData({ errorText: '' }); sync.syncNow()
      }
    } catch (error) { this.fail(error) }
  },
  onCapsuleTouchStart(event) {
    const kind = event.currentTarget.dataset.kind
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0])
    if (!kind || !this.data.focusState) return
    this._capsuleRects = this._capsuleRects || {}
    this._capsuleLastVal = this._capsuleLastVal || {}
    this._pendingTouch = this._pendingTouch || {}
    this._capsuleLastVal[kind] = this.data.focusState[kind]
    this.setData({ draggingCapsule: kind })
    const rect = this._capsuleRects[kind]
    if (rect && rect.width > 0 && touch && Number.isFinite(touch.clientX)) {
      const ratio = (touch.clientX - rect.left) / rect.width
      this._capsuleLastRatio = this._capsuleLastRatio || {}
      this._capsuleLastRatio[kind] = ratio
      this.applyCapsuleRatio(kind, ratio, false)
    } else if (touch && Number.isFinite(touch.clientX)) {
      this._pendingTouch[kind] = touch.clientX
    }
    this.measureCapsuleTracks()
  },
  onCapsuleTouchMove(event) {
    const kind = event.currentTarget.dataset.kind
    const touch = (event.touches && event.touches[0]) || (event.changedTouches && event.changedTouches[0])
    if (!kind || !touch || !Number.isFinite(touch.clientX)) return
    const rect = this._capsuleRects && this._capsuleRects[kind]
    if (rect && rect.width > 0) {
      const ratio = (touch.clientX - rect.left) / rect.width
      this._capsuleLastRatio = this._capsuleLastRatio || {}
      this._capsuleLastRatio[kind] = ratio
      this.applyCapsuleRatio(kind, ratio, false)
    } else {
      this._pendingTouch = this._pendingTouch || {}
      this._pendingTouch[kind] = touch.clientX
    }
  },
  onCapsuleTouchEnd(event) {
    const kind = event.currentTarget.dataset.kind
    if (!kind) return
    if (this._pendingTouch) delete this._pendingTouch[kind]
    const rect = this._capsuleRects && this._capsuleRects[kind]
    const touch = (event.changedTouches && event.changedTouches[0]) || (event.touches && event.touches[0])
    let ratio = this._capsuleLastRatio && this._capsuleLastRatio[kind]
    if (rect && rect.width > 0 && touch && Number.isFinite(touch.clientX)) {
      ratio = (touch.clientX - rect.left) / rect.width
    }
    this.setData({ draggingCapsule: '' })
    if (Number.isFinite(ratio)) this.applyCapsuleRatio(kind, ratio, true)
  },
  onFocusComplete() {
    try {
      this.guard()
      this.stopPaddleRepeat()
      if (!this.data.focusState) return
      const { entryId, rowId, done, skipped, simpleAutoComplete, isTimed, defaultReps, defaultSeconds } = this.data.focusState
      if (Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再记录完成。')
      const item = journal.session(this._id)
      if (!item || item.status !== 'active') return
      if (skipped) { this.skipRow(entryId, rowId, false); return }
      const willComplete = !done
      if (willComplete && simpleAutoComplete) {
        const field = isTimed ? 'seconds' : 'reps'
        const val = isTimed ? defaultSeconds : defaultReps
        journal.editRow(this._id, entryId, rowId, field, val)
        delete (this._invalidFields || {})[JSON.stringify({ entry: entryId, row: rowId, field })]
      }
      journal.editRow(this._id, entryId, rowId, 'done', willComplete)
      let prBanner = this.data.prBanner
      if (willComplete) {
        const updatedSession = journal.session(this._id)
        const pr = detectFocusPr(updatedSession, entryId, rowId, journal.finished())
        if (pr) {
          prBanner = pr
          try { if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'medium', fail() {} }) } catch (_) {}
        }
        const nextAfter = journal.nextRow(updatedSession)
        if (nextAfter) this.setData({ focusEntryId: nextAfter.entryId, focusRowId: nextAfter.rowId })
        try { if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: 'light', fail() {} }) } catch (_) {}
      }
      this.setData({ prBanner, gymAdjustOpen: false })
      this.refresh(); this.setData({ errorText: '' })
      this.restoreRest()
      sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onFocusCopyAndComplete() {
    try {
      this.guard()
      this.stopPaddleRepeat()
      if (!this.data.focusState) return
      const { entryId, rowId } = this.data.focusState
      if (Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再记录完成。')
      const item = journal.session(this._id)
      if (!item || item.status !== 'active') return
      journal.copyPreviousRow(this._id, entryId, rowId, false)
      journal.editRow(this._id, entryId, rowId, 'done', true)
      for (const field of ['weight', 'reps', 'seconds', 'rir']) delete (this._invalidFields || {})[JSON.stringify({ entry: entryId, row: rowId, field })]
      const updatedSession = journal.session(this._id)
      const pr = detectFocusPr(updatedSession, entryId, rowId, journal.finished())
      if (pr) this.setData({ prBanner: pr })
      const nextAfter = journal.nextRow(updatedSession)
      if (nextAfter) this.setData({ focusEntryId: nextAfter.entryId, focusRowId: nextAfter.rowId })
      try { if (typeof wx !== 'undefined' && wx.vibrateShort) wx.vibrateShort({ type: pr ? 'medium' : 'light', fail() {} }) } catch (_) {}
      this.setData({ gymAdjustOpen: false })
      this.refresh(); this.setData({ errorText: '' })
      this.restoreRest()
      sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onDismissPr() { this.setData({ prBanner: null }) },
  swapCurrentExercise(replacementId) {
    this.guard()
    if (!this.data.focusState) throw Error('当前没有可替换的动作。')
    const { entryId } = this.data.focusState
    const candidate = taxonomy.getExerciseById(replacementId)
    if (!candidate) throw Error('未找到指定的替代动作。')
    const teaching = media.teaching(candidate.id)
    const weightMeaning = plans.meaning(candidate)
    const repsMeaning = /single_arm|single_leg|bulgarian/.test(candidate.id) ? 'per_side' : 'total'
    journal.swapExercise(this._id, entryId, {
      id: candidate.id,
      name: candidate.name,
      equipment: candidate.equipment,
      weightMeaning,
      repsMeaning,
      mediaId: teaching ? teaching.id : '',
      cue: candidate.cues && candidate.cues[0] ? candidate.cues[0] : ''
    })
    for (const key of Object.keys(this._invalidFields || {})) {
      if (key.includes(entryId)) delete this._invalidFields[key]
    }
    this.setData({ ['weightRanges.' + entryId]: null, prBanner: null })
    this.refresh()
    this.setData({ errorText: '' })
    sync.syncNow()
    return candidate
  },
  onSwapExercise() {
    try {
      this.guard()
      const fs = this.data.focusState
      if (!fs || typeof wx === 'undefined' || !wx.showActionSheet) return
      const candidates = findSwapCandidates(fs.exerciseId, 6)
      if (!candidates.length) { wx.showToast({ title: '暂无可选同类替代动作', icon: 'none' }); return }
      wx.showActionSheet({
        itemList: candidates.map(c => c.name + ' · ' + (EQUIPMENT_LABELS[c.equipment] || c.equipment)),
        success: res => {
          const picked = candidates[res.tapIndex]
          if (!picked) return
          try {
            const done = this.swapCurrentExercise(picked.id)
            if (typeof wx.showToast === 'function') wx.showToast({ title: '已临时换为 ' + done.name, icon: 'none' })
          } catch (error) { this.fail(error) }
        }
      })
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
      this.stopPaddleRepeat()
      if (Object.keys(this._invalidFields || {}).length) throw Error('请先修正输入错误，再结束训练。')
      const item = journal.session(this._id)
      if (!item) throw Error('未找到这次训练，请返回重新打开。')
      const stats = journal.summary(item)
      if (!stats.done) throw Error('至少记录一组后再结束，或选择放弃本次训练。')
      if (stats.done + stats.skipped >= stats.total) {
        journal.finish(this._id)
        const timer = this.selectComponent && this.selectComponent('#rest-timer')
        if (timer) timer.stop()
        this.refresh(); sync.syncNow()
        wx.showToast({ title: '训练已保存', icon: 'none' })
        return
      }
      wx.showModal({ title: '结束这次训练？', content: '实际完成 ' + stats.done + ' / ' + stats.total + ' 组，已跳过 ' + stats.skipped + ' 组。跳过和待记录不会计为完成。', confirmText: '结束并保存', success: result => {
        if (!result.confirm) return
        try { this.guard(); journal.finish(this._id); const timer = this.selectComponent && this.selectComponent('#rest-timer'); if (timer) timer.stop(); this.refresh(); sync.syncNow() } catch (error) { this.fail(error) }
      } })
    } catch (error) { this.fail(error) }
  },
  onAbandon() {
    this.stopPaddleRepeat()
    wx.showModal({ title: '放弃本次训练？', content: '保留已经填写的记录，标记为已放弃，不计入完成训练。', confirmText: '放弃训练', success: result => {
      if (!result.confirm) return
      try { this.guard(); journal.abandon(this._id); const timer = this.selectComponent && this.selectComponent('#rest-timer'); if (timer) timer.stop(); this.refresh(); sync.syncNow() } catch (error) { this.fail(error) }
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
      this.guard()
      if (!this.data.previous || !this.data.previous.id) throw Error('未找到上次训练记录，请返回重新打开。')
      const previous = journal.recovery(this.data.previous.id, event.currentTarget.dataset.value)
      this.refreshPreparation(previous); this.setData({ errorText: '' }); sync.syncNow()
    } catch (error) { this.fail(error) }
  },
  onDecision(event) {
    try { this.guard()
      if (!this.data.previous || !this.data.previous.id) throw Error('未找到上次训练记录，请返回重新打开。')
      const choice = event.currentTarget.dataset.value; if (choice !== 'undo' && !plans.isCurrent(this._spec)) throw Error('课表已变化，请读取最新安排。')
      const previous = journal.decision(this.data.previous.id, choice, this._spec); this.refreshPreparation(previous); this.setData({ errorText: '' }); sync.syncNow() } catch (error) { this.fail(error) }
  },
  onAdjustmentHistory() { this.setData({ showAdjustmentHistory: !this.data.showAdjustmentHistory }) },
  onToggleSuggestionBasis() { this.setData({ showSuggestionBasis: !this.data.showSuggestionBasis }) },
  onToggleFeedbackDetail() { this.setData({ showFeedbackDetail: !this.data.showFeedbackDetail }) },
  onWeightSettings() { this.setData({ showWeightSettings: !this.data.showWeightSettings }) },
  onEditRecovery() { this.setData({ editingRecovery: !this.data.editingRecovery }) },
  onCorrectRecovery(event) {
    try { this.guard(); journal.recovery(this._id, event.currentTarget.dataset.value); this.refresh(); this.setData({ editingRecovery: false, errorText: '' }); sync.syncNow() } catch (error) { this.fail(error) }
  },
  onAdjustmentSource(event) { try { this.guard(); wx.navigateTo({ url: '/pkg-training/pages/workout/workout?id=' + encodeURIComponent(event.currentTarget.dataset.id) }) } catch (error) { this.fail(error) } },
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
    const rows = ex.rows.map((row, index) => ({ id: row.id, shortName: '第 ' + (index + 1) + ' 组', name: '第 ' + (index + 1) + ' 组 · ' + setTypes.label(setTypes.kind(ex, row)) + (row.done ? ' · 已完成' : ' · 未完成') }))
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
      if (this.data.weightEntry === entry) { this.setData({ weightEntry: '', weightTools: null, customStep: false, showWeightSettings: false }); return }
      const item = journal.session(this._id)
      if (!item || item.status !== 'active' && !this.data.editingHistory) throw Error('请先开启历史纠错，再使用快捷录入。')
      const ex = item.exercises.find(ex => ex.id === entry)
      if (!ex) throw Error('动作不存在，请重新打开。')
      this.setData({ weightEntry: entry, weightTools: null, customStep: false, showWeightSettings: false, weightStepDraft: '', errorText: '' }); this.refreshWeightTools(item)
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
      if (!this.data.workout || this.data.workout.status !== 'active' && !this.data.editingHistory) return
      const { entry, row } = event.currentTarget.dataset, ex = this.data.workout.exercises.find(ex => ex.id === entry), index = ex ? ex.rows.findIndex(set => set.id === row) : -1
      if (!ex || index < 0) throw Error('这组记录已变动，请重新打开。')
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
  onExerciseHistory(event) { wx.navigateTo({ url: '/pkg-training/pages/history/history?exercise=' + encodeURIComponent(event.currentTarget.dataset.id) }) },
  onRepeat() { try { this.guard(); wx.navigateTo({ url: '/pkg-training/pages/workout/workout?repeat=' + this._id }) } catch (error) { this.fail(error) } },
  onCopy() { try { this.guard(); const item = journal.session(this._id); if (!item) throw Error('未找到这次训练，请返回重新打开。'); wx.setClipboardData({ data: insights.workoutText(item), fail: () => this.fail(Error('复制失败，请重试。')) }) } catch (error) { this.fail(error) } },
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
  onHistory() { wx.navigateTo({ url: '/pkg-training/pages/history/history' }) }
})
