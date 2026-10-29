const copy = value => JSON.parse(JSON.stringify(value))
const setTypes = require('./training-sets')
const RULE_VERSION = 'subjective-lighter-v4'
const difficulty = { easy: '太轻松', right: '刚刚好', hard: '太累', discomfort: '有不适', skipped: '已跳过' }
const recovery = { good: '恢复不错', some: '有些疲劳', poor: '影响本次训练', discomfort: '有不适', cleared: '已重新确认当前状态', skipped: '已跳过' }
function evidenceKey(past, legacy = false) {
  return JSON.stringify([past.feedback, past.recovery, past.exercises.map(ex => [ex.id, ex.exerciseId, ex.kind, ex.equipment, ex.weightMeaning, ex.repsMeaning || 'unspecified', ex.group, ex.targetReps,
    ex.rows.map(row => legacy ? [row.id, row.done, row.weight, row.reps, row.seconds, row.rir] : [row.id, setTypes.done(row), row.weight, row.reps, row.seconds, row.rir, setTypes.kind(ex, row)])])])
}
function basis(past) {
  const f = past.feedback, r = past.recovery, work = past.exercises.flatMap(setTypes.workRows)
  const target = f && f.target !== 'all' && past.exercises.find(ex => ex.id === f.target)
  return { sessionId: past.id, title: past.title, difficulty: f ? difficulty[f.value] || '旧回答未识别' : '未回答', scope: target ? target.name : f && f.target && f.target !== 'all' ? '原动作范围不可用' : '整次训练',
    recovery: r ? recovery[r.value] || '旧回答未识别' : '未回答', reason: f && f.reason || '', completedSets: work.length,
    numericSets: work.filter(row => [row.weight, row.reps, row.seconds, row.rir].some(value => value !== null && value !== undefined)).length }
}
function proposal(past) {
  if (!past || !past.feedback && !past.recovery) return null
  const f = past.feedback || { value: 'skipped', target: 'all' }, r = past.recovery, result = { basis: basis(past), kind: 'hold', text: '沿用原安排；你可以在训练前调整。' }
  const answers = [...(past.feedbackHistory || []), ...(past.recoveryHistory || []), past.feedback, past.recovery].filter(Boolean)
  let discomfortAt = -1, clearedAt = -1
  for (const answer of answers) {
    const at = Number.isFinite(answer.at) ? answer.at : 0
    if (answer.value === 'discomfort') discomfortAt = Math.max(discomfortAt, at)
    if (answer.value === 'cleared') clearedAt = Math.max(clearedAt, at)
  }
  if (discomfortAt >= 0 && clearedAt <= discomfortAt) return { ...result, kind: 'stop', text: '你曾记录不适，尚未重新确认当前状态，暂不自动调整训练。跳过回答不会清除不适记录。先确认是否适合继续，必要时寻求专业评估。处理后可重新确认，原记录会保留。' }
  if (r && r.value === 'cleared') return { ...result, text: '已记录你对当前状态的重新确认。原不适反馈仍保留，本次不自动增加强度；这项确认不代表医学评估。' }
  if (f.value === 'hard' || r && r.value === 'poor') {
    if (!result.basis.completedSets) return { ...result, text: '尚无已完成的正式组，暂不生成组数调整。保留原安排，也可以手动改选课表。' }
    return { ...result, kind: 'lighter', target: r && r.value === 'poor' ? 'all' : f.target, text: '可以为当前选择的下一场减少相关正式组各一组，重量保持。准备活动和拉伸不变，是否使用由你选择。' }
  }
  if (f.value === 'easy') return { ...result, text: '已记录偏轻松。先结合实际次数、余力与恢复确认进阶条件，本次不自动加重。' }
  return result
}
function lighterSpec(spec, past) {
  const result = copy(spec), hint = proposal(past)
  if (!hint || hint.kind !== 'lighter') return result
  const targets = past.exercises.filter(ex => setTypes.workRows(ex).length && (hint.target === 'all' || ex.id === hint.target)).map(ex => ex.exerciseId)
  const groups = result.exercises.filter(ex => targets.includes(ex.id) && ex.group).map(ex => ex.group)
  const removeAt = new Map()
  for (const ex of result.exercises) {
    if (!(hint.target === 'all' || targets.includes(ex.id) || ex.group && groups.includes(ex.group))) continue
    const kinds = setTypes.planned(ex)
    if (!ex.group) { if (kinds.filter(kind => kind === 'work').length >= 2) removeAt.set(ex, kinds.lastIndexOf('work')); continue }
    const pair = result.exercises.filter(part => part.group === ex.group), all = pair.map(setTypes.planned)
    if (pair.length !== 2 || !all.every(list => list.length === kinds.length && list.filter(kind => kind === 'work').length >= 2)) continue
    for (let i = kinds.length - 1; i >= 0; i--) if (all.every(list => list[i] === 'work')) { pair.forEach(part => removeAt.set(part, i)); break }
  }
  result.exercises = result.exercises.map(ex => {
    const kinds = setTypes.planned(ex)
    if (!removeAt.has(ex)) return ex
    // Keep warmups/cooldown in position; remove the last formal set only.
    kinds.splice(removeAt.get(ex), 1)
    return { ...ex, sets: ex.sets - 1, ...(ex.setKinds === undefined ? {} : { setKinds: kinds }) }
  })
  return result
}
function preview(spec, past) {
  const lighter = lighterSpec(spec, past)
  return lighter.exercises.flatMap((ex, index) => ex.sets !== spec.exercises[index].sets ? [{ key: 'change_' + index, name: ex.name, before: spec.exercises[index].sets, after: ex.sets,
    linked: !!ex.group, reason: ex.group ? '超级组保持相同轮数' : '所选正式组' }] : [])
}
function used(past) {
  return !!past && (past.consumedEvidenceKey === evidenceKey(past) || past.exercises.every(ex => ex.rows.every(row => row.skipped !== true && (row.kind === undefined || row.kind === ex.kind))) && past.consumedEvidenceKey === evidenceKey(past, true))
}
function state(spec, past) {
  const hint = proposal(past), changes = hint ? preview(spec, past) : [], choice = past && past.adjustment
  if (used(past)) return { kind: 'used', canDecide: false, canUndo: false, text: '这条建议已用于一场训练，本次不会再次套用。已开始的训练与历史保持不变。' }
  const valid = choice && choice.id && choice.ruleVersion === RULE_VERSION && choice.basedOn === evidenceKey(past) && JSON.stringify(choice.targetSource) === JSON.stringify(spec.source) &&
    (choice.choice !== 'apply' || hint && hint.kind === 'lighter' && changes.length)
  const kind = choice ? valid ? choice.choice === 'apply' ? 'applied' : 'kept' : 'stale' : 'none'
  const messages = { none: '', applied: '已选择较轻安排，仅在本次开始时使用。开始前可以撤销。', kept: '已保留原安排。', stale: '上次选择与当前课表或依据不一致，不会生效，请重新选择。' }
  return { kind, canDecide: !!hint && hint.kind === 'lighter' && !!changes.length, canUndo: !!valid, text: messages[kind] }
}
function adjustedSpec(spec, past) {
  if (state(spec, past).kind !== 'applied') return copy(spec)
  return { ...lighterSpec(spec, past), appliedAdjustment: { sourceSessionId: past.id, decisionId: past.adjustment.id, basedOn: evidenceKey(past) } }
}
function event(current, type, detail = {}) {
  current.adjustmentHistory = [...(current.adjustmentHistory || []), { type, at: Date.now(), ruleVersion: RULE_VERSION, ...copy(detail) }]
}
function invalidate(current, reason) {
  if (!current.adjustment) return
  const { id, choice, targetSource, changes, basis } = current.adjustment
  event(current, 'invalidate', { decisionId: id || 'legacy', choice, targetSource, changes: changes || [], basis: basis || null, reason })
  current.adjustment = null
}
module.exports = { RULE_VERSION, evidenceKey, basis, proposal, preview, state, adjustedSpec, used, event, invalidate }
